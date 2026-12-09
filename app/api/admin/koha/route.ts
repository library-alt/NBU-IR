// app/api/admin/koha/route.ts
// ค้นเลขเรียกหนังสือจาก Koha OPAC ด้วยชื่อเรื่อง (ข้อมูลสาธารณะ ไม่ใช้รหัสผ่าน Koha)
// ผ่านเซิร์ฟเวอร์เรา: เบราว์เซอร์เรียก Koha ตรงไม่ได้ (CORS) และเก็บผลไว้ 10 นาทีไม่ให้ยิง Koha ซ้ำ
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { assertAdmin } from '../../../lib/admin-auth';
import { getKohaOpacUrl } from '../../../lib/env';
import { AppError, handleRouteError } from '../../../lib/errors';
import {
  extractBiblionumbers, kohaDetailUrl, kohaKeywordSearchUrl, kohaRecordsUrl, kohaSearchUrl, parseKohaRecords,
} from '../../../lib/koha';

export const dynamic = 'force-dynamic';

const querySchema = z.string().trim().min(2, 'กรุณาพิมพ์ชื่อเรื่องอย่างน้อย 2 ตัวอักษร').max(300);
const TIMEOUT_MS = 12_000;
const CACHE_MS = 10 * 60_000;
const MAX_RECORDS = 8;
const cache = new Map<string, { at: number; body: unknown }>();

async function fetchText(url: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'User-Agent': 'NBU-IR/1.0 (call number lookup)' }, cache: 'no-store' });
  } catch (err) {
    const timeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    throw new AppError(502, timeout ? 'Koha ตอบช้าเกินไป ลองใหม่อีกครั้ง' : 'เชื่อมต่อ Koha ไม่ได้ (เซิร์ฟเวอร์ห้องสมุดอาจปิดหรือไม่เปิดให้เข้าจากภายนอก)');
  }
  if (!res.ok) throw new AppError(502, `Koha ตอบกลับผิดพลาด (HTTP ${res.status})`);
  return res.text();
}

export async function GET(req: Request) {
  try {
    assertAdmin(req);
    const q = querySchema.parse(new URL(req.url).searchParams.get('q') ?? '');
    const key = q.toLowerCase();
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return NextResponse.json(hit.body);

    const base = getKohaOpacUrl();
    let ids = extractBiblionumbers(await fetchText(kohaSearchUrl(base, q)), MAX_RECORDS);
    if (ids.length === 0) ids = extractBiblionumbers(await fetchText(kohaKeywordSearchUrl(base, q)), MAX_RECORDS);

    let records: ReturnType<typeof parseKohaRecords> = [];
    if (ids.length > 0) {
      const xml = await fetchText(kohaRecordsUrl(base, ids));
      if (!/<(?:marc:)?record\b/.test(xml)) {
        throw new AppError(502, 'Koha ไม่ส่งรายละเอียดระเบียนกลับมา (ต้องเปิด syspref ILS-DI ใน Koha)');
      }
      records = parseKohaRecords(xml, ids);
    }
    const body = {
      query: q,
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
