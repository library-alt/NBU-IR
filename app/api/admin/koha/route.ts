// app/api/admin/koha/route.ts
// ค้นเลขเรียกหนังสือจาก Koha OPAC ด้วยชื่อเรื่อง (ข้อมูลสาธารณะ ไม่ใช้รหัสผ่าน Koha)
// ผ่านเซิร์ฟเวอร์เรา: เบราว์เซอร์เรียก Koha ตรงไม่ได้ (CORS) และเก็บผลไว้ 10 นาทีไม่ให้ยิง Koha ซ้ำ
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { assertAdmin } from '../../../lib/admin-auth';
import { getKohaAccessKey, getKohaOpacUrl } from '../../../lib/env';
import { AppError, handleRouteError } from '../../../lib/errors';
import {
  type KohaSearchBy, biblionumberFromDetailUrl, extractBiblionumbers, kohaDetailUrl, kohaKeywordSearchUrl, kohaRecordsUrl, kohaSearchUrl, parseKohaRecords, withKohaAccessKey,
} from '../../../lib/koha';

export const dynamic = 'force-dynamic';

const querySchema = z.string().trim().min(2, 'กรุณาพิมพ์คำค้นอย่างน้อย 2 ตัวอักษร').max(300);
const bySchema = z.enum(['title', 'author']).catch('title');
const TIMEOUT_MS = 12_000;
const CACHE_MS = 10 * 60_000;
const MAX_RECORDS = 8;
const cache = new Map<string, { at: number; body: unknown }>();

type FetchResult = { ok: true; text: string; url: string } | { ok: false; status: number | 'timeout' | 'network'; detail: string };

/** ข้อความสั้นๆ จากหน้า error ของ Koha (ช่วยผู้ดูแลหาสาเหตุ) */
const snippet = (body: string) =>
  body.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);

/** รหัสข้อผิดพลาดเครือข่าย (เช่น ECONNREFUSED, ECONNRESET) ช่วยบอกว่าถูกปฏิเสธที่ไฟร์วอลล์หรือเซิร์ฟเวอร์ */
function networkDetail(err: unknown): string {
  const cause = err instanceof Error ? (err.cause as { code?: string; message?: string } | undefined) : undefined;
  return [cause?.code, cause?.message ?? (err instanceof Error ? err.message : '')].filter(Boolean).join(' ').slice(0, 160);
}

async function tryFetch(url: string): Promise<FetchResult> {
  try {
    // ไม่ตามลิงก์ redirect: ค้นแล้วพบเล่มเดียว Koha จะส่ง 302 ไปหน้า opac-detail.pl
    // เราต้องการแค่เลข biblionumber จาก Location จึงไม่ต้องโหลดหน้านั้น (ลดภาระ Koha ด้วย)
    const res = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'User-Agent': 'NBU-IR/1.0 (call number lookup)' },
      cache: 'no-store',
      redirect: 'manual',
    });
    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel();
      return { ok: true, text: '', url: new URL(location, url).toString() };
    }
    const text = await res.text();
    return res.ok ? { ok: true, text, url: res.url || url } : { ok: false, status: res.status, detail: snippet(text) };
  } catch (err) {
    const timeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    if (!timeout) console.error('[admin/koha] fetch failed', url, err);
    return { ok: false, status: timeout ? 'timeout' : 'network', detail: timeout ? '' : networkDetail(err) };
  }
}

const describeFailure = (step: string, r: Extract<FetchResult, { ok: false }>) =>
  `${step}: ${r.status === 'timeout' ? 'ตอบช้าเกินไป' : r.status === 'network' ? 'เชื่อมต่อไม่ได้' : `HTTP ${r.status}`}${r.detail ? ` — ${r.detail}` : ''}`;

/** ค้นตามช่องที่เลือก (ชื่อเรื่อง/ผู้แต่ง) ก่อน ถ้าไม่พบค่อยค้นทุกช่อง (ยิงหน้า opac-search.pl ไม่เกิน 2 ครั้ง กัน mod_evasive บล็อก) */
async function searchIds(base: string, q: string, by: KohaSearchBy): Promise<{ ids: string[]; failures: string[]; anyOk: boolean }> {
  const attempts: [string, string][] = [
    [by === 'author' ? 'ค้นชื่อผู้แต่ง' : 'ค้นชื่อเรื่อง', kohaSearchUrl(base, q, by)],
    ['ค้นทุกช่อง', kohaKeywordSearchUrl(base, q)],
  ];
  const failures: string[] = [];
  const key = getKohaAccessKey();
  let anyOk = false;
  for (const [step, url] of attempts) {
    const r = await tryFetch(withKohaAccessKey(url, key));
    if (!r.ok) {
      failures.push(describeFailure(step, r));
      continue;
    }
    anyOk = true;
    const single = biblionumberFromDetailUrl(r.url);
    if (single) return { ids: [single], failures, anyOk };
    const ids = extractBiblionumbers(r.text, MAX_RECORDS);
    if (ids.length > 0) return { ids, failures, anyOk };
  }
  return { ids: [], failures, anyOk };
}

export async function GET(req: Request) {
  try {
    assertAdmin(req);
    const params = new URL(req.url).searchParams;
    const q = querySchema.parse(params.get('q') ?? '');
    const by = bySchema.parse(params.get('by') ?? 'title');
    const key = `${by}:${q.toLowerCase()}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return NextResponse.json(hit.body);

    const base = getKohaOpacUrl();
    const opacSearch = kohaKeywordSearchUrl(base, q);
    const { ids, failures, anyOk } = await searchIds(base, q, by);
    if (!anyOk) {
      throw new AppError(502, 'ค้นใน Koha ไม่ได้ — เซิร์ฟเวอร์ห้องสมุดไม่อนุญาตให้เว็บนี้ค้นหา', {
        steps: failures,
        hint: failures.some((f) => f.includes('เชื่อมต่อไม่ได้'))
          ? 'เชื่อมต่อเครื่อง Koha ไม่ได้ — IP ของเซิร์ฟเวอร์เว็บอาจถูก fail2ban แบน ให้ผู้ดูแล Koha ปลดแบน และตั้ง KOHA_ACCESS_KEY + ignoreregex (ดู README)'
          : 'ให้ผู้ดูแล Koha ตรวจว่ามีไฟร์วอลล์/การตั้งค่าที่บล็อกคำขอจากเซิร์ฟเวอร์ภายนอก (Vercel) หรือไม่',
        opacSearch,
      });
    }

    let records: ReturnType<typeof parseKohaRecords> = [];
    if (ids.length > 0) {
      const r = await tryFetch(kohaRecordsUrl(base, ids));
      if (!r.ok) {
        throw new AppError(502, `พบ ${ids.length} รายการ แต่ดึงรายละเอียดผ่าน ILS-DI ไม่ได้`, {
          steps: [describeFailure('ILS-DI GetRecords', r)],
          hint: r.status === 403 ? 'ผู้ดูแล Koha อาจจำกัด IP ไว้ที่ syspref ILS-DI:AuthorizedIPs' : undefined,
          opacSearch,
        });
      }
      if (!/<(?:marc:)?record\b/.test(r.text)) {
        throw new AppError(502, 'Koha ไม่ส่งรายละเอียดระเบียนกลับมา (ต้องเปิด syspref ILS-DI ใน Koha)', { steps: [snippet(r.text)], opacSearch });
      }
      records = parseKohaRecords(r.text, ids);
    }
    const body = {
      query: q,
      by,
      opac: base,
      records: records.map((r) => ({ ...r, url: kohaDetailUrl(base, r.biblionumber) })),
    };
    cache.set(key, { at: Date.now(), body });
    if (cache.size > 200) cache.delete(cache.keys().next().value as string);
    return NextResponse.json(body);
  } catch (err) {
    return handleRouteError(err, 'admin/koha');
  }
}
