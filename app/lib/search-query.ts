// app/lib/search-query.ts
// สร้างเงื่อนไขค้นหาแบบ PostgREST (.or / .not) จากคำค้นของผู้ใช้

export const SEARCH_FIELDS = [
  'all', 'title', 'author', 'advisor', 'year', 'major', 'education_level', 'keyword', 'subject', 'call_number',
] as const;
export type SearchField = (typeof SEARCH_FIELDS)[number];

const FIELD_COLUMNS: Record<SearchField, string[]> = {
  title: ['title_th', 'title_en'],
  author: ['author'],
  advisor: ['advisor_1', 'advisor_2', 'advisor_3'],
  year: ['publish_year'],
  major: ['major'],
  education_level: ['education_level'],
  keyword: ['keywords'],
  subject: ['subject_headings'],
  call_number: ['call_number'],
  all: [
    'title_th', 'title_en', 'keywords', 'subject_headings', 'author', 'major', 'advisor_1', 'advisor_2', 'advisor_3',
    'resource_type', 'call_number', 'abstract_th',
  ],
};

/** คอลัมน์ที่ใช้กับเงื่อนไข NOT (คงพฤติกรรมเดิม) */
const NOT_COLUMNS: Partial<Record<SearchField, string[]>> = {
  title: ['title_th', 'title_en'],
  author: ['author'],
  year: ['publish_year'],
  major: ['major'],
};
const DEFAULT_NOT_COLUMNS = ['title_th', 'keywords'];

export function columnsForField(field: string): string[] {
  return FIELD_COLUMNS[(field as SearchField)] ?? FIELD_COLUMNS.all;
}

export function notColumnsForField(field: string): string[] {
  return NOT_COLUMNS[field as SearchField] ?? DEFAULT_NOT_COLUMNS;
}

/**
 * แปลงคำค้นเป็น pattern ของ ilike: ตัดอักขระที่ทำให้ไวยากรณ์ตัวกรอง PostgREST เสีย
 * ( , ( ) " ' \ ) และให้ช่องว่างหมายถึง "อะไรก็ได้คั่นกลาง"
 * คืน null ถ้าไม่เหลือคำค้น
 */
export function toIlikePattern(text: string): string | null {
  const clean = text.trim().replace(/[,()"'\\]/g, '').replace(/\s+/g, '%');
  return clean ? `%${clean}%` : null;
}

/** เงื่อนไข OR ของหนึ่งคำค้นในหนึ่งช่องค้นหา เช่น "title_th.ilike.%x%,title_en.ilike.%x%" */
export function buildCondition(field: string, text: string): string | null {
  const pattern = toIlikePattern(text);
  if (!pattern) return null;
  return columnsForField(field).map((col) => `${col}.ilike.${pattern}`).join(',');
}

/** คำค้นทั้งหมดที่ใช้ให้คะแนนความเกี่ยวข้อง (ไม่รวมเงื่อนไข NOT) */
export function relevanceTerms(query: string, extras: readonly { text: string; operator: string }[] = []): string[] {
  const main = parseBooleanQuery(query).flat();
  const extra = extras.filter((e) => e.operator !== 'NOT' && e.text.trim()).map((e) => e.text.trim());
  return [...main, ...extra].map((t) => t.replace(/[,()"'\\]/g, ' ').trim()).filter(Boolean);
}

/**
 * แยกคำค้นแบบ Boolean อย่างง่าย: "a AND (b OR c)" → [["a"], ["b","c"]]
 * กลุ่มนอกเชื่อมด้วย AND, คำในกลุ่มเชื่อมด้วย OR
 */
export function parseBooleanQuery(query: string): string[][] {
  return query
    .split(/\s+AND\s+/i)
    .map((group) =>
      group
        .replace(/^\(|\)$/g, '')
        .trim()
        .split(/\s+OR\s+/i)
        .map((t) => t.trim())
        .filter(Boolean),
    )
    .filter((terms) => terms.length > 0);
}
