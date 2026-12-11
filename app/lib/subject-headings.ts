// app/lib/subject-headings.ts
// ค้นหัวเรื่องจากระบบ Smart Subject Finder (subjectheading.vercel.app/api/search)
// ฟังก์ชันล้วน ทดสอบได้ — ส่วนที่เรียกเครือข่ายอยู่ใน app/api/admin/subject-headings/route.ts
import { z } from 'zod';
import { splitSubjectHeadings } from './thesis';

export const SUBJECT_HEADING_MODES = ['all', 'keyword', 'vector'] as const;
export type SubjectHeadingMode = (typeof SUBJECT_HEADING_MODES)[number];

export interface SubjectHeadingResult {
  id: string;
  thai: string | null;
  english: string | null;
  /** 0–1 ยิ่งมากยิ่งใกล้เคียง (1 = ตรงตัว) */
  similarity: number | null;
  exact: boolean;
  source: string | null;
  usedCount: number;
}

export interface SubjectHeadingSearch {
  query: string;
  mode: SubjectHeadingMode;
  /** โหมดที่ใช้จริง: ถ้าโมเดลค้นตามความหมายยังไม่พร้อม ระบบหัวเรื่องจะค้นแบบตรงตัวแทน */
  modeUsed: SubjectHeadingMode;
  results: SubjectHeadingResult[];
  hasMore: boolean;
}

/** URL ของ API ค้นหัวเรื่อง */
export function subjectHeadingSearchUrl(base: string, q: string, mode: SubjectHeadingMode, limit: number): string {
  const url = new URL('/api/search', base);
  url.searchParams.set('q', q);
  url.searchParams.set('mode', mode);
  url.searchParams.set('limit', String(limit));
  return url.toString();
}

const text = z.string().nullish().transform((v) => (v ?? '').replace(/\s+/g, ' ').trim() || null);

const apiResponseSchema = z.object({
  query: z.string(),
  mode: z.enum(SUBJECT_HEADING_MODES),
  mode_used: z.enum(SUBJECT_HEADING_MODES).optional(),
  has_more: z.boolean().optional(),
  results: z.array(
    z.object({
      id: z.union([z.number(), z.string()]),
      thai_heading: text,
      english_heading: text,
      similarity: z.number().nullish(),
      exact: z.boolean().optional(),
      source: text,
      used_count: z.number().nullish(),
    }),
  ),
});

/** ตรวจและแปลงคำตอบของ API (โยน ZodError ถ้ารูปแบบไม่ตรง) — ตัดรายการที่ไม่มีทั้งชื่อไทยและอังกฤษ */
export function parseSubjectHeadingResponse(body: unknown): SubjectHeadingSearch {
  const data = apiResponseSchema.parse(body);
  return {
    query: data.query,
    mode: data.mode,
    modeUsed: data.mode_used ?? data.mode,
    hasMore: data.has_more ?? false,
    results: data.results
      .filter((r) => r.thai_heading || r.english_heading)
      .map((r) => ({
        id: String(r.id),
        thai: r.thai_heading,
        english: r.english_heading,
        similarity: r.similarity ?? null,
        exact: r.exact ?? r.similarity === 1,
        source: r.source,
        usedCount: r.used_count ?? 0,
      })),
  };
}

/** เพิ่มหัวเรื่องเป็นบรรทัดใหม่ (ไม่ซ้ำกับที่มีอยู่) — คืนค่าเดิมถ้ามีอยู่แล้ว */
export function addSubjectHeading(current: string | null | undefined, heading: string): string {
  const list = splitSubjectHeadings(current);
  const clean = heading.replace(/\s+/g, ' ').trim();
  if (!clean || list.includes(clean)) return list.join('\n');
  return [...list, clean].join('\n');
}

/** หัวเรื่องนี้อยู่ในช่องแล้วหรือยัง */
export function hasSubjectHeading(current: string | null | undefined, heading: string | null): boolean {
  if (!heading) return false;
  return splitSubjectHeadings(current).includes(heading.replace(/\s+/g, ' ').trim());
}

/** คำค้นตั้งต้น: คำสืบค้นคำแรก ถ้าไม่มีใช้ชื่อเรื่อง */
export function initialSubjectQuery(keywords: string | null | undefined, title: string | null | undefined): string {
  const firstKeyword = (keywords ?? '').split(/[,;\n、]/).map((k) => k.trim()).find((k) => k.length >= 2);
  return (firstKeyword || (title ?? '').replace(/\s+/g, ' ').trim()).slice(0, 300);
}
