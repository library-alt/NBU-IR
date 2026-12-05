// app/api/search/route.ts
// API สาธารณะ: ค้นหา (Keyword / Semantic), ดึงรายการเดียว, สถิติการใช้งาน, บันทึกยอดวิว/ดาวน์โหลด
import { NextResponse } from 'next/server';
import { AppError, handleRouteError, readJson } from '../../lib/errors';
import { embedText } from '../../lib/openai';
import { buildCondition, notColumnsForField, parseBooleanQuery, toIlikePattern } from '../../lib/search-query';
import { getPublicSupabase } from '../../lib/supabase';
import { PUBLIC_THESIS_SELECT } from '../../lib/thesis';
import { idSchema, searchRequestSchema, statsRequestSchema, trackStatSchema } from '../../lib/validation';

const FETCH_STEP = 1000;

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

  if (timeframe === 'all') {
    const [dls, vws, visits] = await Promise.all([
      supabase.from('theses').select('id, title_th, author, download_count').order('download_count', { ascending: false }).limit(10),
      supabase.from('theses').select('id, title_th, author, view_count').order('view_count', { ascending: false }).limit(10),
      supabase.from('usage_logs').select('*', { count: 'exact', head: true }).eq('action_type', 'view'),
    ]);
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
      .gte('created_at', startDate ?? '')
      .lte('created_at', endDate ?? ''),
  ]);
  return NextResponse.json({ topDownloads: dls.data || [], topViews: vws.data || [], totalVisits: visits.count || 0 });
}

async function trackStat(body: Body) {
  const { id, type } = trackStatSchema.parse(body);
  const supabase = getPublicSupabase();
  const field = type === 'view' ? 'view_count' : 'download_count';
  const { data } = await supabase.from('theses').select(field).eq('id', id).maybeSingle();
  if (data) {
    const current = Number((data as Record<string, unknown>)[field]) || 0;
    await supabase.from('theses').update({ [field]: current + 1 }).eq('id', id);
  }
  await supabase.from('usage_logs').insert({ thesis_id: id, action_type: type });
  return NextResponse.json({ success: true });
}

async function getMajors() {
  const { data, error } = await getPublicSupabase().from('view_major_counts').select('*');
  if (error) throw error;
  return NextResponse.json({ majors: data || [] });
}

async function search(body: Body) {
  const { query, searchField, mode, extraQueries, isExactMatch, fetchAll } = searchRequestSchema.parse(body);
  const rawQuery = query.replace(/[\r\n]+/g, ' ').trim();
  const activeExtras = extraQueries.filter((q) => q.text.trim());

  if (!rawQuery && activeExtras.length === 0 && !fetchAll) throw new AppError(400, 'กรุณาใส่คำค้นหา');
  const supabase = getPublicSupabase();

  if (mode === 'Semantic') {
    if (!rawQuery) throw new AppError(400, 'กรุณาใส่คำค้นหา');
    const embedding = await embedText(rawQuery);
    const { data, error } = await supabase.rpc('match_theses', { query_embedding: embedding, match_threshold: 0.05, match_count: 5000 });
    if (error) throw error;
    return NextResponse.json({ results: data || [] });
  }

  if (fetchAll) {
    const { data, error } = await supabase.from('theses').select(PUBLIC_THESIS_SELECT).order('id', { ascending: false }).limit(20);
    if (error) throw error;
    return NextResponse.json({ results: data || [] });
  }

  const exactMajor = isExactMatch && searchField === 'major' && Boolean(rawQuery);
  let dbQuery = supabase.from('theses').select(PUBLIC_THESIS_SELECT);

  if (exactMajor) {
    for (const part of rawQuery.split(/\s+/)) {
      const pattern = toIlikePattern(part);
      if (pattern) dbQuery = dbQuery.ilike('major', pattern);
    }
  } else {
    for (const terms of parseBooleanQuery(rawQuery)) {
      const conditions = terms.map((t) => buildCondition(searchField, t)).filter((c): c is string => Boolean(c));
      if (conditions.length > 0) dbQuery = dbQuery.or(conditions.join(','));
    }
    for (const extra of activeExtras) {
      if (extra.operator === 'NOT') {
        const pattern = toIlikePattern(extra.text);
        if (!pattern) continue;
        for (const col of notColumnsForField(extra.field)) dbQuery = dbQuery.not(col, 'ilike', pattern);
      } else {
        const condition = buildCondition(extra.field, extra.text);
        if (condition) dbQuery = dbQuery.or(condition);
      }
    }
  }

  let results: Record<string, unknown>[] = [];
  for (let from = 0; ; from += FETCH_STEP) {
    const { data, error } = await dbQuery.range(from, from + FETCH_STEP - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    results = results.concat(data as unknown as Record<string, unknown>[]);
    if (data.length < FETCH_STEP) break;
  }

  if (exactMajor) {
    const target = rawQuery.replace(/\s+/g, ' ').trim();
    results = results.filter((item) => String(item.major || '').replace(/\s+/g, ' ').trim() === target);
  }
  return NextResponse.json({ results });
}

export async function POST(req: Request) {
  try {
    const body = (await readJson(req)) as Body;
    if (!body || typeof body !== 'object') throw new AppError(400, 'รูปแบบข้อมูลไม่ถูกต้อง');
    if (body.getById) return await getById(body.getById);
    if (body.getStats) return await getStats(body);
    if (body.trackStat) return await trackStat(body);
    if (body.getMajors) return await getMajors();
    return await search(body);
  } catch (err) {
    return handleRouteError(err, 'search');
  }
}
