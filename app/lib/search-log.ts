// app/lib/search-log.ts
// ประวัติคำค้น (ไม่เก็บ IP/ข้อมูลผู้ใช้) + คำแนะนำระหว่างพิมพ์ — ใช้ RPC จาก migration 20261205000007
// ถ้ายังไม่ได้รัน migration: บันทึกไม่ได้/ไม่มีคำแนะนำ แต่การค้นหาทำงานตามปกติ
import 'server-only';
import { isMissingFunction } from './db-errors';
import { getAdminSupabase, getPublicSupabase } from './supabase';

export type SuggestionKind = 'query' | 'keyword' | 'title' | 'major' | 'advisor' | 'author';

export interface Suggestion {
  text: string;
  kind: SuggestionKind;
  hits: number;
}

export interface SearchLogRow {
  query: string;
  searches: number;
  zeroResults: number;
  avgResults: number | null;
  lastSearched: string;
}

let missingWarned = false;
function warnMissing(fn: string) {
  if (missingWarned) return;
  missingWarned = true;
  console.warn(`[search-log] ไม่พบ RPC ${fn} — กรุณารัน migration 20261205000007`);
}

export async function logSearch(entry: { searchId: string; query: string; mode: string; field: string; results: number }) {
  const { error } = await getPublicSupabase().rpc('log_search', {
    p_search_id: entry.searchId,
    p_query: entry.query,
    p_mode: entry.mode,
    p_field: entry.field,
    p_results: entry.results,
  });
  if (error) {
    if (isMissingFunction(error)) warnMissing('log_search');
    else console.warn('[search-log] log_search:', error.message);
  }
}

export async function getSuggestions(prefix: string, limit = 8): Promise<Suggestion[]> {
  const { data, error } = await getPublicSupabase().rpc('search_suggestions', { p_prefix: prefix, p_limit: limit });
  if (error) {
    if (isMissingFunction(error)) {
      warnMissing('search_suggestions');
      return [];
    }
    throw error;
  }
  return ((data || []) as { suggestion: string; kind: SuggestionKind; hits: number | string }[]).map((r) => ({
    text: r.suggestion,
    kind: r.kind,
    hits: Number(r.hits) || 0,
  }));
}

/** สรุปคำค้นสำหรับแอดมิน (null = ยังไม่ได้รัน migration) */
export async function getSearchLogSummary(days: number, limit: number): Promise<SearchLogRow[] | null> {
  const { data, error } = await getAdminSupabase().rpc('search_log_summary', { p_days: days, p_limit: limit });
  if (error) {
    if (isMissingFunction(error)) return null;
    throw error;
  }
  return ((data || []) as { query: string; searches: number | string; zero_results: number | string; avg_results: number | string | null; last_searched: string }[])
    .map((r) => ({
      query: r.query,
      searches: Number(r.searches) || 0,
      zeroResults: Number(r.zero_results) || 0,
      avgResults: r.avg_results === null ? null : Number(r.avg_results),
      lastSearched: r.last_searched,
    }));
}
