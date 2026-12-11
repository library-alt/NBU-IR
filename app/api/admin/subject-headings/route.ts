// app/api/admin/subject-headings/route.ts
// ค้นหัวเรื่องจากระบบ Smart Subject Finder ผ่านเซิร์ฟเวอร์เรา:
// เก็บ API key ไว้ฝั่งเซิร์ฟเวอร์ และเก็บผลไว้ 10 นาทีไม่ให้ยิงคำค้นเดิมซ้ำ
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { assertAdmin } from '../../../lib/admin-auth';
import { getSubjectHeadingApiKey, getSubjectHeadingApiUrl } from '../../../lib/env';
import { AppError, handleRouteError } from '../../../lib/errors';
import { SUBJECT_HEADING_MODES, parseSubjectHeadingResponse, subjectHeadingSearchUrl } from '../../../lib/subject-headings';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const querySchema = z.string().trim().min(2, 'กรุณาพิมพ์คำค้นอย่างน้อย 2 ตัวอักษร').max(300, 'คำค้นยาวเกิน 300 ตัวอักษร');
const modeSchema = z.enum(SUBJECT_HEADING_MODES).catch('all');
const LIMIT = 20;
// ระบบหัวเรื่องอาจใช้เวลาโหลดโมเดลค้นตามความหมาย (~20 วินาที) ในครั้งแรกหลังเซิร์ฟเวอร์เริ่ม
const TIMEOUT_MS = 30_000;
const CACHE_MS = 10 * 60_000;
const cache = new Map<string, { at: number; body: unknown }>();

export async function GET(req: Request) {
  try {
    assertAdmin(req);
    const params = new URL(req.url).searchParams;
    const q = querySchema.parse(params.get('q') ?? '');
    const mode = modeSchema.parse(params.get('mode') ?? 'all');
    const cacheKey = `${mode}:${q.toLowerCase()}`;
    const cached = cache.get(cacheKey);
    if (cached && Date.now() - cached.at < CACHE_MS) return NextResponse.json(cached.body);

    const base = getSubjectHeadingApiUrl();
    const apiKey = getSubjectHeadingApiKey();
    let res: Response;
    try {
      res = await fetch(subjectHeadingSearchUrl(base, q, mode, LIMIT), {
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { Accept: 'application/json', 'User-Agent': 'NBU-IR/1.0 (subject heading lookup)', ...(apiKey ? { 'X-API-Key': apiKey } : {}) },
        cache: 'no-store',
      });
    } catch (err) {
      const timeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      if (!timeout) console.error('[admin/subject-headings] fetch failed', err);
      throw new AppError(502, timeout ? 'ระบบหัวเรื่องตอบช้าเกินไป ลองใหม่อีกครั้ง หรือเลือกค้นแบบ "คำตรงตัว"' : 'เชื่อมต่อระบบหัวเรื่องไม่ได้', { source: base });
    }

    const raw: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const apiMessage = raw && typeof raw === 'object' && 'error' in raw ? (raw as { error?: { message?: unknown } }).error?.message : undefined;
      const message =
        res.status === 429 ? 'ค้นหัวเรื่องถี่เกินไป กรุณารอสักครู่แล้วลองใหม่'
        : res.status === 503 ? 'โมเดลค้นตามความหมายของระบบหัวเรื่องยังไม่พร้อม ลองใหม่อีกครั้ง หรือเลือกค้นแบบ "คำตรงตัว"'
        : typeof apiMessage === 'string' && apiMessage ? `ระบบหัวเรื่อง: ${apiMessage}`
        : `ระบบหัวเรื่องตอบกลับผิดพลาด (HTTP ${res.status})`;
      throw new AppError(res.status === 429 ? 429 : 502, message, { source: base });
    }

    let body: ReturnType<typeof parseSubjectHeadingResponse>;
    try {
      body = parseSubjectHeadingResponse(raw);
    } catch (err) {
      console.error('[admin/subject-headings] unexpected response', err);
      throw new AppError(502, 'ระบบหัวเรื่องส่งข้อมูลกลับมาในรูปแบบที่ไม่รู้จัก', { source: base });
    }

    // ผลที่ได้จากการค้นแบบตรงตัวแทน (โมเดลยังไม่พร้อม) ไม่เก็บไว้ ครั้งหน้าจะได้ผลค้นตามความหมาย
    if (body.modeUsed === body.mode) {
      cache.set(cacheKey, { at: Date.now(), body });
      if (cache.size > 200) cache.delete(cache.keys().next().value as string);
    }
    return NextResponse.json(body);
  } catch (err) {
    return handleRouteError(err, 'admin/subject-headings');
  }
}
