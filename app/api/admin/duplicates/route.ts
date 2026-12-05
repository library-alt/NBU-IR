// app/api/admin/duplicates/route.ts
// ตรวจหาคู่รายการที่อาจซ้ำกันด้วย embedding (สแกนทีละช่วงเพื่อไม่ให้ชน timeout)
import { NextResponse } from 'next/server';
import { assertAdmin } from '../../../lib/admin-auth';
import { countEmbeddedTheses, dismissDuplicate, findSimilarByEmbedding, scanDuplicateBatch } from '../../../lib/duplicates';
import { getDuplicateThreshold } from '../../../lib/env';
import { AppError, handleRouteError, readJson } from '../../../lib/errors';
import { getAdminSupabase } from '../../../lib/supabase';
import { duplicateDismissSchema, duplicateScanSchema, idSchema } from '../../../lib/validation';

export const dynamic = 'force-dynamic';

const SUMMARY_SELECT =
  'id, title_th, title_en, author, publish_year, major, resource_type, education_level, advisor_1, call_number, abstract_th';

async function fetchSummaries(ids: string[]) {
  if (ids.length === 0) return {};
  const { data, error } = await getAdminSupabase().from('theses').select(SUMMARY_SELECT).in('id', ids);
  if (error) throw error;
  return Object.fromEntries(((data || []) as unknown as { id: string | number }[]).map((row) => [String(row.id), row]));
}

/**
 * GET ?threshold=&offset=&batchSize=  → สแกน 1 ช่วง คืนคู่ที่พบ + ข้อมูลสรุปของแต่ละรายการ
 * GET ?id=123                          → รายการที่คล้ายกับเล่มนี้
 */
export async function GET(req: Request) {
  try {
    assertAdmin(req);
    const { searchParams } = new URL(req.url);

    const singleId = searchParams.get('id');
    if (singleId) {
      const id = idSchema.parse(singleId);
      const { data, error } = await getAdminSupabase().from('theses').select('embedding').eq('id', id).maybeSingle();
      if (error) throw error;
      const raw = (data as { embedding?: string | number[] } | null)?.embedding;
      if (!raw) throw new AppError(404, 'รายการนี้ยังไม่มี embedding');
      const embedding = typeof raw === 'string' ? (JSON.parse(raw) as number[]) : raw;
      const threshold = Number(searchParams.get('threshold')) || getDuplicateThreshold();
      const matches = await findSimilarByEmbedding(embedding, threshold, id, 10);
      if (matches === null) throw new AppError(500, 'ยังไม่ได้ติดตั้งฟังก์ชันตรวจข้อมูลซ้ำ (รัน supabase/migrations ก่อน)');
      return NextResponse.json({ matches });
    }

    const { threshold, offset, batchSize } = duplicateScanSchema.parse(Object.fromEntries(searchParams));
    const [total, pairs] = await Promise.all([countEmbeddedTheses(), scanDuplicateBatch(threshold, offset, batchSize)]);
    const items = await fetchSummaries(Array.from(new Set(pairs.flatMap((p) => [p.a, p.b]))));
    const nextOffset = offset + batchSize;
    return NextResponse.json({ total, nextOffset: nextOffset < total ? nextOffset : null, pairs, items });
  } catch (err) {
    return handleRouteError(err, 'admin/duplicates:scan');
  }
}

/** ยืนยันว่า "ไม่ใช่ข้อมูลซ้ำ" — คู่นี้จะไม่แสดงอีก */
export async function POST(req: Request) {
  try {
    assertAdmin(req);
    const { idA, idB, note } = duplicateDismissSchema.parse(await readJson(req));
    await dismissDuplicate(idA, idB, note);
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleRouteError(err, 'admin/duplicates:dismiss');
  }
}
