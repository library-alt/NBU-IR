// app/lib/assistant.ts
// ผู้ช่วย AI (ปุ่มลอยหน้าแรก): ชนิดข้อมูลและตัวช่วยที่ใช้ได้ทั้งฝั่งเซิร์ฟเวอร์และหน้าเว็บ
import { HELP_ALLOWED_LINKS, HELP_TOPICS, type HelpLink } from './help-content';

export interface AssistantSearchHit {
  id: string;
  title: string;
  author: string | null;
  year: string | null;
}

export interface AssistantSearchResult {
  /** คำค้นที่ใช้ค้นจริง */
  query: string;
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

/** ผล AI ช่วยค้นหา → คำค้นหลัก + คำแนะนำ (กันค่าแปลก ๆ) */
export function normalizeSearchPlan(data: Record<string, unknown>, question: string): { query: string; keywords: string[]; tip: string } {
  const query = clean(data.query, 120) || question.trim().slice(0, 120);
  const seen = new Set([query.toLowerCase()]);
  const keywords: string[] = [];
  for (const k of Array.isArray(data.keywords) ? data.keywords : []) {
    const w = clean(k, 60);
    if (!w || seen.has(w.toLowerCase())) continue;
    seen.add(w.toLowerCase());
    keywords.push(w);
    if (keywords.length >= 4) break;
  }
  return { query, keywords, tip: clean(data.tip, 300) };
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

/** ลิงก์หน้าแรกพร้อมผลค้นหา (ค้นแบบผสม) */
export function searchPageHref(query: string): string {
  return `/?${new URLSearchParams({ q: query, mode: 'hybrid' })}`;
}
