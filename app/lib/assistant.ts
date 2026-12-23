// app/lib/assistant.ts
// ผู้ช่วย AI (ปุ่มลอยหน้าแรก): ชนิดข้อมูลและตัวช่วยที่ใช้ได้ทั้งฝั่งเซิร์ฟเวอร์และหน้าเว็บ
import { HELP_ALLOWED_LINKS, HELP_TOPICS, type HelpLink } from './help-content';

export interface AssistantSearchHit {
  id: string;
  title: string;
  author: string | null;
  year: string | null;
  /** true = ไม่มีคำค้นตรงตัว แต่เนื้อหาใกล้เคียง (จากการค้นแบบความหมาย) */
  related?: boolean;
}

export interface AssistantSearchResult {
  /** คำค้นที่ใช้ค้นจริง (คำหลักเชื่อมด้วย OR) */
  query: string;
  /** คำหลักที่ใช้ค้น */
  terms: string[];
  /** คำค้นอื่นที่แนะนำให้ลอง */
  keywords: string[];
  /** คำแนะนำสั้น ๆ จาก AI */
  tip: string;
  total: number;
  results: AssistantSearchHit[];
}

export interface AssistantHelpResult {
  answer: string;
  links: HelpLink[];
}

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** คำกว้าง ๆ ที่ทำให้ค้นเจอทุกเล่ม (เช่น "งานวิจัยเกี่ยวกับอากาศ" → "อากาศ") */
const GENERIC_PREFIX = /^(?:(?:งาน|ผล)?วิจัย|การศึกษา|ศึกษา|วิทยานิพนธ์|สารนิพนธ์|ค้นคว้าอิสระ|ปริญญานิพนธ์|หัวข้อ|เรื่อง|เกี่ยวกับ|ด้าน|ที่|ของ|อยากได้|อยากหา|หา|ขอ|research(?:\s+on)?|study(?:\s+of)?|thesis(?:\s+on)?|about)\s*/i;
const GENERIC_ONLY = /^(?:งานวิจัย|วิจัย|การศึกษา|วิทยานิพนธ์|สารนิพนธ์|research|study|thesis)$/i;

/** ตัดคำกว้าง ๆ ที่ขึ้นต้นคำค้นออก (ทำซ้ำจนหมด) */
export function stripGenericWords(term: string): string {
  let t = term.replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 5; i++) {
    const next = t.replace(GENERIC_PREFIX, '').trim();
    if (next === t) break;
    t = next;
  }
  return GENERIC_ONLY.test(t) ? '' : t;
}

/** ผล AI ช่วยค้นหา → คำหลักสำหรับค้นตรงตัว + ประโยคสำหรับค้นแบบความหมาย + คำแนะนำ */
export function normalizeSearchPlan(
  data: Record<string, unknown>,
  question: string,
): { terms: string[]; concept: string; keywords: string[]; tip: string } {
  const seen = new Set<string>();
  const uniq = (list: unknown, max: number, len: number) => {
    const out: string[] = [];
    for (const v of Array.isArray(list) ? list : []) {
      const w = stripGenericWords(clean(v, len));
      if (w.length < 2 || seen.has(w.toLowerCase())) continue;
      seen.add(w.toLowerCase());
      out.push(w);
      if (out.length >= max) break;
    }
    return out;
  };
  let terms = uniq(data.terms, 5, 60);
  if (terms.length === 0) terms = uniq([data.query, question], 1, 60);
  if (terms.length === 0) terms = [clean(question, 60)];
  const keywords = uniq(data.keywords, 4, 60);
  const concept = clean(data.concept, 200) || terms.join(' ');
  return { terms, concept, keywords, tip: clean(data.tip, 300) };
}

/** ผล AI ตอบเรื่องการใช้ระบบ → ใช้เฉพาะลิงก์ภายในที่อนุญาต */
export function normalizeHelpAnswer(data: Record<string, unknown>): AssistantHelpResult {
  const answer = typeof data.answer === 'string' ? data.answer.trim().slice(0, 1500) : '';
  const allowed = [...HELP_ALLOWED_LINKS, ...HELP_TOPICS.flatMap((t) => t.links ?? [])];
  const hrefs = new Set<string>();
  const links: HelpLink[] = [];
  for (const l of Array.isArray(data.links) ? data.links : []) {
    const href = typeof l === 'string' ? l : l && typeof l === 'object' ? (l as { href?: unknown }).href : null;
    const match = allowed.find((a) => a.href === href);
    if (match && !hrefs.has(match.href)) {
      hrefs.add(match.href);
      links.push(match);
    }
  }
  return { answer: answer || 'ขออภัย ตอบคำถามนี้ไม่ได้ กรุณาติดต่อสำนักหอสมุด', links };
}

/** ลิงก์หน้าแรกพร้อมผลค้นหา (ค่าเริ่มต้น: ค้นตามคำค้น) */
export function searchPageHref(query: string, mode: 'keyword' | 'hybrid' = 'keyword'): string {
  const params = new URLSearchParams({ q: query });
  if (mode !== 'keyword') params.set('mode', mode);
  return `/?${params}`;
}
