// app/api/favorites/route.ts
// รายการงานวิจัยที่ถูกใจของสมาชิก (ต้องเข้าสู่ระบบ) — สิทธิ์ตาม RLS: เห็น/แก้ได้เฉพาะของตัวเอง
// GET            → { ids: [...] }                     (ใช้ระบายสีปุ่มหัวใจ)
// GET ?full=1    → { items: [{ thesis, saved_at }] }  (หน้า "รายการที่ถูกใจ")
// POST   { thesisId } → เพิ่ม
// DELETE { thesisId } → ลบ
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { AppError, handleRouteError, readJson } from '../../lib/errors';
import { assertSameOrigin, requireMember } from '../../lib/member';
import { RATE_LIMITS, enforceRateLimit } from '../../lib/rate-limit';
import { isUniqueViolation } from '../../lib/db-errors';
import { getPublicSupabase } from '../../lib/supabase';

export const dynamic = 'force-dynamic';

/** จำนวนรายการที่ถูกใจสูงสุดต่อคน (กันการใช้พื้นที่ฐานข้อมูลเกินจำเป็น) */
export const MAX_FAVORITES = 1000;

const THESIS_COLUMNS =
  'id, pid, doi, title_th, title_en, author, publish_year, education_level, major, resource_type, abstract_th, abstract_en, keywords, advisor_1, advisor_2, advisor_3, call_number, drive_url, tdc_url, view_count, download_count';

const bodySchema = z.object({
  thesisId: z.union([z.number().int().positive(), z.string().trim().regex(/^[0-9A-Za-z-]{1,64}$/)]),
});

const noStore = { headers: { 'Cache-Control': 'no-store' } };

export async function GET(req: Request) {
  try {
    await enforceRateLimit(req, RATE_LIMITS.favorites);
    const { supabase } = await requireMember();
    const full = new URL(req.url).searchParams.get('full') === '1';

    const { data, error } = await supabase
      .from('user_favorites')
      .select('thesis_id, created_at')
      .order('created_at', { ascending: false })
      .limit(MAX_FAVORITES);
    if (error) throw error;
    const rows = (data ?? []) as { thesis_id: string | number; created_at: string }[];
    if (!full) return NextResponse.json({ ids: rows.map((r) => r.thesis_id) }, noStore);
    if (rows.length === 0) return NextResponse.json({ items: [] }, noStore);

    // ข้อมูลงานวิจัยเป็นข้อมูลสาธารณะ: อ่านด้วยสิทธิ์เดียวกับหน้าอื่นของเว็บ (anon)
    // ไม่ใช้สิทธิ์ผู้ใช้ เพราะนโยบาย RLS ของ theses อาจเปิดให้อ่านเฉพาะ anon
    const theses = await getPublicSupabase().from('theses').select(THESIS_COLUMNS).in('id', rows.map((r) => r.thesis_id));
    if (theses.error) throw theses.error;
    const byId = new Map((theses.data ?? []).map((t) => [String((t as { id: unknown }).id), t]));
    const items = rows
      .filter((r) => byId.has(String(r.thesis_id)))
      .map((r) => ({ thesis: byId.get(String(r.thesis_id)), saved_at: r.created_at }));
    return NextResponse.json({ items }, noStore);
  } catch (err) {
    return handleRouteError(err, 'favorites');
  }
}

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    await enforceRateLimit(req, RATE_LIMITS.favorites);
    const { supabase, user } = await requireMember();
    const { thesisId } = bodySchema.parse(await readJson(req));

    const { count, error: countError } = await supabase.from('user_favorites').select('thesis_id', { count: 'exact', head: true });
    if (countError) throw countError;
    if ((count ?? 0) >= MAX_FAVORITES) throw new AppError(400, `บันทึกรายการที่ถูกใจได้สูงสุด ${MAX_FAVORITES.toLocaleString()} รายการ`);

    const { error } = await supabase.from('user_favorites').insert({ user_id: user.id, thesis_id: thesisId });
    if (error && !isUniqueViolation(error)) {
      if (error.code === '23503') throw new AppError(404, 'ไม่พบรายการที่ต้องการ');
      throw error;
    }
    return NextResponse.json({ success: true, favorite: true });
  } catch (err) {
    return handleRouteError(err, 'favorites');
  }
}

export async function DELETE(req: Request) {
  try {
    assertSameOrigin(req);
    await enforceRateLimit(req, RATE_LIMITS.favorites);
    const { supabase, user } = await requireMember();
    const { thesisId } = bodySchema.parse(await readJson(req));
    const { error } = await supabase.from('user_favorites').delete().eq('user_id', user.id).eq('thesis_id', thesisId);
    if (error) throw error;
    return NextResponse.json({ success: true, favorite: false });
  } catch (err) {
    return handleRouteError(err, 'favorites');
  }
}
