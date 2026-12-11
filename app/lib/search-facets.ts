// app/lib/search-facets.ts
// ตรรกะของตัวกรอง (facet), การคัดกรองผลลัพธ์, เรียงลำดับ และแบ่งหน้า — ทำงานฝั่งเซิร์ฟเวอร์ (ไม่มีการเรียก DB)
import { comparableYear } from './thesis';

export const SAMPLE_BUCKETS = [
  '1 - 100 คน', '101 - 200 คน', '201 - 300 คน', '301 - 400 คน', '401 - 500 คน', '501 - 1,000 คน', 'มากกว่า 1,000 คน',
] as const;

/** คอลัมน์ที่ต้องใช้ในการคำนวณ facet / คัดกรอง / เรียงลำดับ (ไม่รวมบทคัดย่อ) */
export const FACET_COLUMNS = [
  'id', 'title_th', 'publish_year', 'resource_type', 'major', 'advisor_1', 'advisor_2', 'advisor_3',
  'research_type', 'sample_size', 'instruments', 'statistics',
] as const;

/** น้ำหนักของแต่ละช่องเมื่อคำนวณความเกี่ยวข้อง (โหมด Keyword) */
export const RELEVANCE_WEIGHTS: Record<string, number> = {
  title_th: 6, title_en: 4, keywords: 4, author: 3, advisor_1: 2, advisor_2: 2, advisor_3: 2, call_number: 2, major: 1,
};
export const RELEVANCE_COLUMNS = Object.keys(RELEVANCE_WEIGHTS);

const normalizeForMatch = (v: unknown) => str(v).toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * คะแนนความเกี่ยวข้องของ 1 แถวกับคำค้น: พบคำในช่องที่สำคัญกว่าได้คะแนนมากกว่า
 * ชื่อเรื่องตรงทั้งหมด/ขึ้นต้นด้วยคำค้นได้คะแนนเพิ่ม (แถวที่พบเฉพาะในบทคัดย่อได้ 0 แต่ยังอยู่ในผลลัพธ์)
 */
export function relevanceScore(row: Row, terms: readonly string[]): number {
  let score = 0;
  for (const term of terms) {
    const words = normalizeForMatch(term).split(' ').filter(Boolean);
    if (words.length === 0) continue;
    for (const [col, weight] of Object.entries(RELEVANCE_WEIGHTS)) {
      const value = normalizeForMatch(row[col]);
      if (value && words.every((w) => value.includes(w))) score += weight;
    }
    const title = normalizeForMatch(row.title_th);
    const phrase = words.join(' ');
    if (title === phrase) score += 10;
    else if (title.startsWith(phrase)) score += 3;
  }
  return score;
}

/** คอลัมน์ที่ช่อง "ค้นหาในผลลัพธ์" แต่ละแบบใช้ */
const REFINE_COLUMNS: Record<string, string[]> = {
  all: ['title_th', 'title_en', 'author', 'keywords', 'subject_headings', 'major', 'abstract_th'],
  title: ['title_th', 'title_en'],
  author: ['author'],
  year: ['publish_year'],
  major: ['major'],
  advisor: ['advisor_1', 'advisor_2', 'advisor_3'],
  keyword: ['keywords'],
  subject: ['subject_headings'],
  education_level: ['education_level'],
  call_number: ['call_number'],
};

export type Row = Record<string, unknown> & { id: string | number };

export interface RefineQuery {
  text: string;
  field: string;
  operator: string;
}

export interface Filters {
  resources: string[];
  years: string[];
  advisors: string[];
  majors: string[];
  researchTypes: string[];
  sampleRanges: string[];
  instruments: string[];
  statistics: string[];
  yearMin?: number | null;
  yearMax?: number | null;
}

export const EMPTY_FILTERS: Filters = {
  resources: [], years: [], advisors: [], majors: [], researchTypes: [], sampleRanges: [], instruments: [], statistics: [],
};

export interface FacetValue {
  val: string;
  count: number;
}

export interface Facets {
  resources: FacetValue[];
  years: FacetValue[];
  advisors: FacetValue[];
  majors: FacetValue[];
  researchTypes: FacetValue[];
  sampleRanges: FacetValue[];
  instruments: FacetValue[];
  statistics: FacetValue[];
}

const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const normalizeSpaces = (v: unknown) => str(v).trim().replace(/\s+/g, ' ');

export function getSampleBucket(text?: unknown): string | null {
  const s = str(text);
  if (!s) return null;
  const match = s.replace(/,/g, '').match(/\d+/);
  if (!match) return null;
  const num = parseInt(match[0], 10);
  if (isNaN(num) || num <= 0) return null;
  if (num <= 100) return SAMPLE_BUCKETS[0];
  if (num <= 200) return SAMPLE_BUCKETS[1];
  if (num <= 300) return SAMPLE_BUCKETS[2];
  if (num <= 400) return SAMPLE_BUCKETS[3];
  if (num <= 500) return SAMPLE_BUCKETS[4];
  if (num <= 1000) return SAMPLE_BUCKETS[5];
  return SAMPLE_BUCKETS[6];
}

/** แยกแท็ก (เครื่องมือ/สถิติ) ด้วยจุลภาค หรือคำว่า "และ"/"and" และตัดข้อความในวงเล็บ */
export function splitTags(text?: unknown): string[] {
  const s = str(text);
  if (!s) return [];
  return s
    .replace(/\([^)]*\)/g, '')
    .split(/[,，、]|\s+และ\s+|\s+and\s+/i)
    .map((t) => t.trim())
    .filter((t) => t.length > 1);
}

const advisorsOf = (row: Row) => [row.advisor_1, row.advisor_2, row.advisor_3].map(str).filter(Boolean);

export function computeFacets(rows: readonly Row[]): Facets {
  const counters = {
    resources: new Map<string, number>(), years: new Map<string, number>(), advisors: new Map<string, number>(),
    majors: new Map<string, number>(), researchTypes: new Map<string, number>(), sampleRanges: new Map<string, number>(),
    instruments: new Map<string, number>(), statistics: new Map<string, number>(),
  };
  const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) || 0) + 1);

  for (const row of rows) {
    if (str(row.resource_type)) bump(counters.resources, str(row.resource_type));
    if (str(row.publish_year)) bump(counters.years, str(row.publish_year));
    for (const a of advisorsOf(row)) bump(counters.advisors, a);
    const major = normalizeSpaces(row.major);
    if (major) bump(counters.majors, major);
    if (str(row.research_type)) bump(counters.researchTypes, str(row.research_type));
    const bucket = getSampleBucket(row.sample_size);
    if (bucket) bump(counters.sampleRanges, bucket);
    for (const t of splitTags(row.instruments)) bump(counters.instruments, t);
    for (const t of splitTags(row.statistics)) bump(counters.statistics, t);
  }

  const list = (m: Map<string, number>) => Array.from(m, ([val, count]) => ({ val, count }));
  const byName = (a: FacetValue, b: FacetValue) => a.val.localeCompare(b.val);
  const byCount = (a: FacetValue, b: FacetValue) => b.count - a.count;
  const sampleIndex = (v: string) => (SAMPLE_BUCKETS as readonly string[]).indexOf(v);

  return {
    resources: list(counters.resources).sort(byName),
    years: list(counters.years).sort((a, b) => (comparableYear(b.val) ?? 0) - (comparableYear(a.val) ?? 0) || Number(b.val) - Number(a.val)),
    advisors: list(counters.advisors).sort(byName),
    majors: list(counters.majors).sort(byName),
    researchTypes: list(counters.researchTypes).sort(byName),
    sampleRanges: list(counters.sampleRanges).sort((a, b) => sampleIndex(a.val) - sampleIndex(b.val)),
    instruments: list(counters.instruments).sort(byCount),
    statistics: list(counters.statistics).sort(byCount),
  };
}

type FacetGroup = keyof Facets;
const FACET_GROUPS: FacetGroup[] = ['resources', 'years', 'advisors', 'majors', 'researchTypes', 'sampleRanges', 'instruments', 'statistics'];

/** ตัวกรองทั้งหมด ยกเว้นของกลุ่มที่ระบุ (กลุ่มปีรวมช่วงปีด้วย) */
function withoutGroup(f: Filters, group: FacetGroup): Filters {
  const rest: Filters = { ...f, [group]: [] };
  if (group === 'years') { rest.yearMin = null; rest.yearMax = null; }
  return rest;
}

/**
 * นับ facet แบบปรับตามตัวกรองที่เลือก (disjunctive faceting):
 * แต่ละกลุ่มนับจากแถวที่ผ่านตัวกรองของ "กลุ่มอื่น" — ค่าที่ไม่เกี่ยวข้องจะหายไป
 * แต่ตัวเลือกในกลุ่มเดียวกันยังอยู่ให้เลือกเพิ่มได้ (OR) และค่าที่ติ๊กไว้จะแสดงเสมอแม้เหลือ 0
 */
export function computeDynamicFacets(rows: readonly Row[], f: Filters): Facets {
  const facets = {} as Facets;
  for (const group of FACET_GROUPS) {
    const others = withoutGroup(f, group);
    const counted = computeFacets(rows.filter((r) => matchesFilters(r, others)))[group];
    const present = new Set(counted.map((v) => v.val));
    const selectedMissing = f[group].filter((v) => !present.has(v)).map((val) => ({ val, count: 0 }));
    facets[group] = [...counted, ...selectedMissing];
  }
  return facets;
}

/** คอลัมน์ที่ต้องดึงเพิ่มเพื่อใช้ "ค้นหาในผลลัพธ์" */
export function refineColumns(refine: readonly RefineQuery[]): string[] {
  const cols = new Set<string>();
  for (const q of refine) if (q.text.trim()) for (const c of REFINE_COLUMNS[q.field] ?? REFINE_COLUMNS.all) cols.add(c);
  return [...cols];
}

/** ประเมินเงื่อนไข "ค้นหาในผลลัพธ์" จากซ้ายไปขวา (AND / OR / NOT) แบบเดียวกับระบบเดิม */
export function matchesRefine(row: Row, refine: readonly RefineQuery[]): boolean {
  const active = refine.filter((q) => q.text.trim() !== '');
  if (active.length === 0) return true;
  let result = false;
  active.forEach((q, idx) => {
    const text = q.text.toLowerCase();
    const cols = REFINE_COLUMNS[q.field] ?? REFINE_COLUMNS.all;
    const hit = cols.some((c) => str(row[c]).toLowerCase().includes(text));
    if (idx === 0) result = q.operator === 'NOT' ? !hit : hit;
    else if (q.operator === 'AND') result = result && hit;
    else if (q.operator === 'OR') result = result || hit;
    else if (q.operator === 'NOT') result = result && !hit;
  });
  return result;
}

export function matchesFilters(row: Row, f: Filters): boolean {
  if (f.resources.length && !f.resources.includes(str(row.resource_type))) return false;
  if (f.majors.length && !f.majors.includes(normalizeSpaces(row.major))) return false;
  if (f.researchTypes.length && !f.researchTypes.includes(str(row.research_type))) return false;
  if (f.advisors.length && !advisorsOf(row).some((a) => f.advisors.includes(a))) return false;
  if (f.sampleRanges.length) {
    const bucket = getSampleBucket(row.sample_size);
    if (!bucket || !f.sampleRanges.includes(bucket)) return false;
  }
  if (f.instruments.length) {
    const tags = splitTags(row.instruments);
    if (!f.instruments.some((t) => tags.includes(t))) return false;
  }
  if (f.statistics.length) {
    const tags = splitTags(row.statistics);
    if (!f.statistics.some((t) => tags.includes(t))) return false;
  }
  if (f.years.length) return f.years.includes(str(row.publish_year));
  const hasMin = typeof f.yearMin === 'number';
  const hasMax = typeof f.yearMax === 'number';
  if (hasMin || hasMax) {
    const year = comparableYear(str(row.publish_year));
    if (year === null) return false;
    if (hasMin && year < (f.yearMin as number)) return false;
    if (hasMax && year > (f.yearMax as number)) return false;
  }
  return true;
}

export const SORT_OPTIONS = ['newest', 'oldest', 'alphabeticalAsc', 'alphabeticalDesc', 'relevance'] as const;
export type SortOption = (typeof SORT_OPTIONS)[number];

/** เรียงลำดับแบบคงที่ (ค่าเท่ากันเรียงตาม id ใหม่→เก่า) เพื่อให้การแบ่งหน้าไม่สลับรายการ */
export function sortRows<T extends Row>(rows: T[], sortBy: SortOption): T[] {
  const idDesc = (a: Row, b: Row) => {
    const na = Number(a.id), nb = Number(b.id);
    return !isNaN(na) && !isNaN(nb) ? nb - na : str(b.id).localeCompare(str(a.id));
  };
  const year = (r: Row) => comparableYear(str(r.publish_year)) ?? 0;
  const cmp: Record<SortOption, (a: Row, b: Row) => number> = {
    relevance: (a, b) =>
      (Number(b.score ?? b.similarity) || 0) - (Number(a.score ?? a.similarity) || 0) || year(b) - year(a),
    newest: (a, b) => year(b) - year(a),
    oldest: (a, b) => year(a) - year(b),
    alphabeticalAsc: (a, b) => str(a.title_th).localeCompare(str(b.title_th)),
    alphabeticalDesc: (a, b) => str(b.title_th).localeCompare(str(a.title_th)),
  };
  return [...rows].sort((a, b) => cmp[sortBy](a, b) || idDesc(a, b));
}

export function paginate<T>(rows: readonly T[], page: number, pageSize: number) {
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(Math.max(1, page), totalPages);
  return { items: rows.slice((current - 1) * pageSize, current * pageSize), page: current, totalPages };
}

/**
 * Reciprocal Rank Fusion: รวมหลายลำดับ (เช่น ผลคำค้น + ผลความหมาย) เป็นคะแนนเดียว
 * คะแนน = ผลรวมของ 1 / (k + อันดับ) จากทุกลำดับที่รายการนั้นปรากฏ (อันดับเริ่มที่ 1)
 * รายการที่ติดอันดับดีในทั้งสองแบบจะขึ้นมาก่อน โดยไม่ต้องปรับสเกลคะแนนของแต่ละแบบให้เท่ากัน
 */
export function reciprocalRankFusion(rankings: readonly (readonly string[])[], k = 60): Map<string, number> {
  const scores = new Map<string, number>();
  for (const ranking of rankings) {
    ranking.forEach((id, index) => scores.set(id, (scores.get(id) ?? 0) + 1 / (k + index + 1)));
  }
  return scores;
}
