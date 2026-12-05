// app/lib/search-service.ts
// ค้นหาแบบแบ่งหน้าฝั่งเซิร์ฟเวอร์:
//  1) ดึงเฉพาะคอลัมน์ "เบา" ที่ใช้คำนวณ facet/กรอง/เรียง ของทุกรายการที่ตรงกับคำค้น (ไม่มีบทคัดย่อ/embedding)
//  2) คำนวณ facet, กรอง, เรียง และตัดหน้าที่เซิร์ฟเวอร์
//  3) ดึงข้อมูลเต็มเฉพาะรายการในหน้าที่แสดง
import 'server-only';
import type { z } from 'zod';
import { isMissingFunction } from './db-errors';
import { getHybridSearchConfig, getSemanticSearchConfig } from './env';
import { AppError } from './errors';
import { embedText } from './openai';
import {
  FACET_COLUMNS, RELEVANCE_COLUMNS, type Facets, type Row, type SortOption,
  computeDynamicFacets, reciprocalRankFusion, relevanceScore, matchesFilters, matchesRefine, paginate, refineColumns, sortRows,
} from './search-facets';
import { buildCondition, notColumnsForField, parseBooleanQuery, relevanceTerms, toIlikePattern } from './search-query';
import { rerank, searchRerankEnabled } from './rerank';
import { getPublicSupabase } from './supabase';
import { PUBLIC_THESIS_SELECT } from './thesis';
import type { searchRequestSchema } from './validation';

export type SearchRequest = z.infer<typeof searchRequestSchema>;

export interface SearchResponse {
  results: Record<string, unknown>[];
  /** จำนวนผลลัพธ์หลังใช้ตัวกรอง */
  total: number;
  /** จำนวนผลลัพธ์ของคำค้น (ก่อนใช้ตัวกรอง) */
  baseTotal: number;
  page: number;
  pageSize: number;
  totalPages: number;
  facets: Facets;
  /** โหมดที่ใช้จริง (เช่น ขอ Hybrid แต่มีเงื่อนไขขั้นสูง → keyword) */
  mode: EffectiveMode;
}

const FETCH_STEP = 1000;
const RECENT_LIMIT = 20;
const ID_BATCH = 300;

// ---- แคช embedding ของคำค้น (เปลี่ยนหน้า/ตัวกรองไม่ต้องเรียก OpenAI ซ้ำ) ----
const EMBED_CACHE_MAX = 200;
const embedCache = new Map<string, Promise<number[]>>();

function cachedEmbedding(text: string): Promise<number[]> {
  const key = text.trim().toLowerCase();
  const hit = embedCache.get(key);
  if (hit) {
    embedCache.delete(key);
    embedCache.set(key, hit); // ย้ายไปท้าย (LRU)
    return hit;
  }
  const promise = embedText(text);
  promise.catch(() => embedCache.delete(key));
  embedCache.set(key, promise);
  if (embedCache.size > EMBED_CACHE_MAX) embedCache.delete(embedCache.keys().next().value as string);
  return promise;
}

function lightSelect(req: SearchRequest): string {
  return [...new Set<string>([...FACET_COLUMNS, ...RELEVANCE_COLUMNS, ...refineColumns(req.refine)])].join(', ');
}

/** ขั้นที่ 1 (Keyword): ดึงทุกแถวที่ตรงคำค้น เฉพาะคอลัมน์เบา เรียงตาม id เพื่อให้ช่วง range ไม่ซ้ำ/ไม่ตกหล่น */
async function keywordRows(req: SearchRequest, rawQuery: string, select: string): Promise<Row[]> {
  const supabase = getPublicSupabase();
  const activeExtras = req.extraQueries.filter((q) => q.text.trim());
  const exactMajor = req.isExactMatch && req.searchField === 'major' && Boolean(rawQuery);

  const build = () => {
    let q = supabase.from('theses').select(select);
    if (exactMajor) {
      for (const part of rawQuery.split(/\s+/)) {
        const pattern = toIlikePattern(part);
        if (pattern) q = q.ilike('major', pattern);
      }
      return q;
    }
    for (const terms of parseBooleanQuery(rawQuery)) {
      const conditions = terms.map((t) => buildCondition(req.searchField, t)).filter((c): c is string => Boolean(c));
      if (conditions.length > 0) q = q.or(conditions.join(','));
    }
    for (const extra of activeExtras) {
      if (extra.operator === 'NOT') {
        const pattern = toIlikePattern(extra.text);
        if (!pattern) continue;
        for (const col of notColumnsForField(extra.field)) q = q.not(col, 'ilike', pattern);
      } else {
        const condition = buildCondition(extra.field, extra.text);
        if (condition) q = q.or(condition);
      }
    }
    return q;
  };

  let rows: Row[] = [];
  for (let from = 0; ; from += FETCH_STEP) {
    const { data, error } = await build().order('id', { ascending: false }).range(from, from + FETCH_STEP - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows = rows.concat(data as unknown as Row[]);
    if (data.length < FETCH_STEP) break;
  }

  if (exactMajor) {
    const target = rawQuery.replace(/\s+/g, ' ').trim();
    rows = rows.filter((r) => String(r.major || '').replace(/\s+/g, ' ').trim() === target);
  }
  return rows;
}

async function recentRows(select: string): Promise<Row[]> {
  const { data, error } = await getPublicSupabase()
    .from('theses')
    .select(select)
    .order('id', { ascending: false })
    .limit(RECENT_LIMIT);
  if (error) throw error;
  return (data || []) as unknown as Row[];
}

/** ดึงคอลัมน์เบาของรายการตาม id (ทีละชุด) */
async function rowsByIds(ids: (string | number)[], select: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (let i = 0; i < ids.length; i += ID_BATCH) {
    const { data, error } = await getPublicSupabase().from('theses').select(select).in('id', ids.slice(i, i + ID_BATCH));
    if (error) throw error;
    rows.push(...((data || []) as unknown as Row[]));
  }
  return rows;
}

type Match = { id: string | number; similarity: number };

/** หา id + similarity ด้วย match_thesis_ids (ถ้ายังไม่ได้รัน migration 20261205000006 ใช้ match_theses เดิม) */
async function semanticMatches(rawQuery: string, minSimilarity: number, maxResults: number): Promise<Match[]> {
  const embedding = await cachedEmbedding(rawQuery);
  const args = { query_embedding: embedding, match_threshold: minSimilarity, match_count: maxResults };
  const supabase = getPublicSupabase();

  const res = await supabase.rpc('match_thesis_ids', args);
  if (!res.error) return ((res.data || []) as Match[]).map((m) => ({ id: m.id, similarity: Number(m.similarity) || 0 }));
  if (!isMissingFunction(res.error)) throw res.error;

  console.warn('[search] ไม่พบ RPC match_thesis_ids — กรุณารัน migration 20261205000006');
  const legacy = await supabase.rpc('match_theses', args);
  if (legacy.error) throw legacy.error;
  return ((legacy.data || []) as Row[]).map((r) => ({ id: r.id, similarity: Number(r.similarity) || 0 }));
}

/** ขั้นที่ 1 (Semantic): รายการที่ใกล้เคียงทางความหมาย + คอลัมน์เบาที่ตัวกรองต้องใช้ */
async function semanticRows(rawQuery: string, select: string): Promise<Row[]> {
  const { minSimilarity, maxResults } = getSemanticSearchConfig();
  const matches = await semanticMatches(rawQuery, minSimilarity, maxResults);
  const similarity = new Map(matches.map((m) => [String(m.id), m.similarity]));
  const rows = await rowsByIds(matches.map((m) => m.id), select);
  return rows.map((r) => ({ ...r, similarity: similarity.get(String(r.id)) ?? 0 }));
}

/** ใช้โหมดผสมได้เฉพาะการค้น "ทุกเขตข้อมูล" แบบไม่มีเงื่อนไขขั้นสูง (เงื่อนไข AND/NOT ใช้กับผลความหมายไม่ได้) */
export function canUseHybrid(req: SearchRequest, rawQuery: string): boolean {
  return Boolean(rawQuery) && !req.fetchAll && req.searchField === 'all' && !req.isExactMatch
    && !req.extraQueries.some((q) => q.text.trim());
}

/**
 * ขั้นที่ 1 (Hybrid): ผลคำค้น ∪ ผลความหมาย แล้วรวมลำดับด้วย Reciprocal Rank Fusion
 * - ผลคำค้นเรียงตามคะแนนความเกี่ยวข้องของฟิลด์ / ผลความหมายเรียงตาม similarity
 * - ถ้าค้นแบบความหมายไม่สำเร็จ (เช่น OpenAI ล่ม) ยังได้ผลคำค้นตามปกติ
 */
async function hybridRows(req: SearchRequest, rawQuery: string, select: string): Promise<Row[]> {
  const { minSimilarity, maxSemantic } = getHybridSearchConfig();
  const [keyword, matches] = await Promise.all([
    keywordRows(req, rawQuery, select),
    semanticMatches(rawQuery, minSimilarity, maxSemantic).catch((err: unknown) => {
      console.warn('[search:hybrid] ค้นแบบความหมายไม่สำเร็จ ใช้ผลคำค้นอย่างเดียว:', err instanceof Error ? err.message : err);
      return [] as Match[];
    }),
  ]);

  const terms = relevanceTerms(rawQuery, req.extraQueries);
  const keywordScore = new Map(keyword.map((r) => [String(r.id), relevanceScore(r, terms)]));
  const byId = new Map(keyword.map((r) => [String(r.id), r]));
  const missing = matches.filter((m) => !byId.has(String(m.id))).map((m) => m.id);
  for (const r of missing.length > 0 ? await rowsByIds(missing, select) : []) byId.set(String(r.id), r);

  const keywordRanking = keyword
    .map((r) => String(r.id))
    .sort((a, b) => (keywordScore.get(b) ?? 0) - (keywordScore.get(a) ?? 0) || Number(b) - Number(a));
  const fused = reciprocalRankFusion([keywordRanking, matches.map((m) => String(m.id))]);
  const similarity = new Map(matches.map((m) => [String(m.id), m.similarity]));

  return [...byId.values()].map((r) => {
    const id = String(r.id);
    const row: Row = { ...r, score: fused.get(id) ?? 0 };
    if (similarity.has(id)) row.similarity = similarity.get(id);
    return row;
  });
}

// ---- Rerank ผลการค้นหาช่วงบน (เมื่อเปิดใช้) ----
const RERANK_TOP = 30;
const rerankCache = new Map<string, Promise<string[] | null>>();

async function rerankOrder(query: string, ids: (string | number)[]): Promise<string[] | null> {
  const { data, error } = await getPublicSupabase()
    .from('theses')
    .select('id, title_th, title_en, keywords, abstract_th')
    .in('id', ids);
  if (error) throw error;
  const docs = ((data || []) as unknown as Row[]).map((r) => ({
    id: String(r.id),
    text: [r.title_th, r.title_en, r.keywords, String(r.abstract_th ?? '').slice(0, 1200)].filter(Boolean).join('\n'),
  }));
  const ranked = await rerank(query, docs);
  return ranked ? ranked.map((r) => r.id) : null;
}

/** จัดลำดับ RERANK_TOP รายการแรกใหม่ด้วย reranker (แคชผลไว้ เปลี่ยนหน้าแล้วลำดับไม่กระโดด) */
async function applySearchRerank(query: string, sorted: Row[]): Promise<Row[]> {
  const head = sorted.slice(0, RERANK_TOP);
  if (head.length < 2) return sorted;
  const ids = head.map((r) => String(r.id));
  const key = `${query.trim().toLowerCase()}\n${ids.join(',')}`;
  let pending = rerankCache.get(key);
  if (!pending) {
    pending = rerankOrder(query, head.map((r) => r.id)).catch((err: unknown) => {
      console.warn('[search:rerank]', err instanceof Error ? err.message : err);
      return null;
    });
    rerankCache.set(key, pending);
    if (rerankCache.size > EMBED_CACHE_MAX) rerankCache.delete(rerankCache.keys().next().value as string);
  }
  const order = await pending;
  if (!order) return sorted;
  const rank = new Map(order.map((id, i) => [id, i]));
  const reordered = [...head].sort((a, b) => (rank.get(String(a.id)) ?? RERANK_TOP) - (rank.get(String(b.id)) ?? RERANK_TOP));
  return [...reordered, ...sorted.slice(RERANK_TOP)];
}

/** ขั้นที่ 3: ดึงข้อมูลเต็มของรายการในหน้า โดยคงลำดับเดิมและค่า similarity */
async function hydrate(pageRows: Row[]): Promise<Record<string, unknown>[]> {
  if (pageRows.length === 0) return [];
  const { data, error } = await getPublicSupabase()
    .from('theses')
    .select(PUBLIC_THESIS_SELECT)
    .in('id', pageRows.map((r) => r.id));
  if (error) throw error;
  const byId = new Map(((data || []) as unknown as Row[]).map((r) => [String(r.id), r]));
  return pageRows.flatMap((r) => {
    const full = byId.get(String(r.id));
    if (!full) return [];
    return [r.similarity === undefined ? full : { ...full, similarity: r.similarity }];
  });
}

export type EffectiveMode = 'recent' | 'keyword' | 'semantic' | 'hybrid';

export function effectiveMode(req: SearchRequest, rawQuery: string): EffectiveMode {
  if (req.fetchAll) return 'recent';
  if (req.mode === 'Semantic') return 'semantic';
  if (req.mode === 'Hybrid' && canUseHybrid(req, rawQuery)) return 'hybrid';
  return 'keyword';
}

export async function runSearch(req: SearchRequest): Promise<SearchResponse> {
  const rawQuery = req.query.replace(/[\r\n]+/g, ' ').trim();
  const hasExtras = req.extraQueries.some((q) => q.text.trim());
  const mode = effectiveMode(req, rawQuery);

  if (mode !== 'recent' && !rawQuery && (mode === 'semantic' || !hasExtras)) throw new AppError(400, 'กรุณาใส่คำค้นหา');

  const select = lightSelect(req);
  let base: Row[];
  if (mode === 'recent') base = await recentRows(select);
  else if (mode === 'semantic') base = await semanticRows(rawQuery, select);
  else if (mode === 'hybrid') base = await hybridRows(req, rawQuery, select);
  else {
    base = await keywordRows(req, rawQuery, select);
    const terms = relevanceTerms(rawQuery, req.extraQueries);
    for (const row of base) row.score = relevanceScore(row, terms);
  }

  const refined = base.filter((r) => matchesRefine(r, req.refine));
  const filtered = refined.filter((r) => matchesFilters(r, req.filters));
  const sortBy: SortOption = mode === 'semantic' ? 'relevance' : req.sortBy;
  let sorted = sortRows(filtered, sortBy);
  if (sortBy === 'relevance' && (mode === 'semantic' || mode === 'hybrid') && searchRerankEnabled()) {
    sorted = await applySearchRerank(rawQuery, sorted);
  }
  const { items, page, totalPages } = paginate(sorted, req.page, req.pageSize);

  return {
    results: await hydrate(items),
    total: filtered.length,
    baseTotal: base.length,
    page,
    pageSize: req.pageSize,
    totalPages,
    facets: computeDynamicFacets(refined, req.filters),
    mode,
  };
}
