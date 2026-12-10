// app/api/search/route.ts
// API สาธารณะ: ค้นหา (Keyword / Semantic), ดึงรายการเดียว, สถิติการใช้งาน, บันทึกยอดวิว/ดาวน์โหลด
import { NextResponse, after } from 'next/server';
import { AppError, handleRouteError, readJson } from '../../lib/errors';
import { isMissingFunction } from '../../lib/db-errors';
import { RATE_LIMITS, enforceRateLimit } from '../../lib/rate-limit';
import { logSearch } from '../../lib/search-log';
import { runSearch } from '../../lib/search-service';
import { getPublicSupabase } from '../../lib/supabase';
import { PUBLIC_THESIS_SELECT } from '../../lib/thesis';
import { idSchema, searchRequestSchema, statsRequestSchema, trackStatSchema } from '../../lib/validation';

type Body = Record<string, unknown>;
type CountRow = { id: string | number; title_th: string; author: string | null; download_count?: number; view_count?: number };

async function getById(id: unknown) {
  const { data, error } = await getPublicSupabase().from('theses').select(PUBLIC_THESIS_SELECT).eq('id', idSchema.parse(id)).maybeSingle();
  if (error) throw error;
  if (!data) throw new AppError(404, 'ไม่พบรายการที่ต้องการ');
  return NextResponse.json({ thesis: data });
}

async function getStats(body: Body) {
  const { timeframe, startDate, endDate } = statsRequestSchema.parse(body);
  const supabase = getPublicSupabase();

  // ไม่ระบุช่วงวันที่ = สถิติตลอดกาล
  if (timeframe === 'all' || !startDate || !endDate) {
    const [dls, vws, visits] = await Promise.all([
      supabase.from('theses').select('id, title_th, author, download_count').order('download_count', { ascending: false, nullsFirst: false }).gt('download_count', 0).limit(10),
      supabase.from('theses').select('id, title_th, author, view_count').order('view_count', { ascending: false, nullsFirst: false }).gt('view_count', 0).limit(10),
      supabase.from('usage_logs').select('*', { count: 'exact', head: true }).eq('action_type', 'view'),
    ]);
    for (const r of [dls, vws, visits]) if (r.error) throw r.error;
    return NextResponse.json({
      topDownloads: ((dls.data || []) as CountRow[]).map((d) => ({ ...d, total_count: d.download_count })),
      topViews: ((vws.data || []) as CountRow[]).map((v) => ({ ...v, total_count: v.view_count })),
      totalVisits: visits.count || 0,
    });
  }

  const [dls, vws, visits] = await Promise.all([
    supabase.rpc('get_top_stats_by_date', { action_filter: 'download', start_date: startDate, end_date: endDate }),
    supabase.rpc('get_top_stats_by_date', { action_filter: 'view', start_date: startDate, end_date: endDate }),
    supabase
      .from('usage_logs')
      .select('*', { count: 'exact', head: true })
      .eq('action_type', 'view')
      .gte('created_at', startDate)
      .lte('created_at', endDate),
  ]);
  for (const r of [dls, vws, visits]) if (r.error) throw r.error;
  return NextResponse.json({ topDownloads: dls.data || [], topViews: vws.data || [], totalVisits: visits.count || 0 });
}

/** บวกยอดวิว/ดาวน์โหลดแบบ atomic ในฐานข้อมูล (กดพร้อมกันกี่ครั้งก็ไม่ตกหล่น) */
async function trackStat(body: Body) {
  const { id, type } = trackStatSchema.parse(body);
  const supabase = getPublicSupabase();
  const { data, error } = await supabase.rpc('increment_thesis_stat', { p_id: id, p_type: type });
  if (!error) return NextResponse.json({ success: true, count: data ?? null });
  if (!isMissingFunction(error)) throw error;

  // ยังไม่ได้รัน migration 20261205000004: ใช้วิธีเดิม (อ่านแล้วเขียน) ไปก่อน
  console.warn('[search/trackStat] ไม่พบ RPC increment_thesis_stat — กรุณารัน migration 20261205000004');
  const field = type === 'view' ? 'view_count' : 'download_count';
  const current = await supabase.from('theses').select(field).eq('id', id).maybeSingle();
  if (current.error) throw current.error;
  if (!current.data) throw new AppError(404, 'ไม่พบรายการที่ต้องการ');
  const next = (Number((current.data as Record<string, unknown>)[field]) || 0) + 1;
  const updated = await supabase.from('theses').update({ [field]: next }).eq('id', id);
  if (updated.error) throw updated.error;
  const logged = await supabase.from('usage_logs').insert({ thesis_id: id, action_type: type });
  if (logged.error) throw logged.error;
  return NextResponse.json({ success: true, count: next });
}

async function getMajors() {
  const { data, error } = await getPublicSupabase().from('view_major_counts').select('*');
  if (error) throw error;
  return NextResponse.json({ majors: data || [] });
}

async function search(body: Body, req: Request) {
  const request = searchRequestSchema.parse(body);
  const usesAi = !request.fetchAll && (request.mode === 'Semantic' || request.mode === 'Hybrid');
  await enforceRateLimit(req, usesAi ? RATE_LIMITS.aiSearch : RATE_LIMITS.search);

  const result = await runSearch(request);

  // บันทึกคำค้น 1 ครั้งต่อการกดค้นหา (searchId เดิม = เปลี่ยนหน้า/ตัวกรอง ไม่บันทึกซ้ำ) หลังส่งผลให้ผู้ใช้แล้ว
  const query = request.query.trim();
  if (request.searchId && query && !request.fetchAll) {
    const searchId = request.searchId;
    after(() => logSearch({ searchId, query, mode: result.mode, field: request.searchField, results: result.baseTotal }));
  }
  return NextResponse.json(result);
}

export async function POST(req: Request) {
  try {
    const body = (await readJson(req)) as Body;
    if (!body || typeof body !== 'object') throw new AppError(400, 'รูปแบบข้อมูลไม่ถูกต้อง');
    if (body.getById) return await getById(body.getById);
    if (body.getStats) return await getStats(body);
    if (body.trackStat) return await trackStat(body);
    if (body.getMajors) return await getMajors();
    return await search(body, req);
  } catch (err) {
    return handleRouteError(err, 'search');
  }
}
