// app/utils/highlight.ts
// หาและแบ่งข้อความตามคำค้น เพื่อไฮไลต์บนการ์ดผลการค้นหา

export interface TextPart {
  text: string;
  match: boolean;
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** แยกคำค้นเป็นคำย่อย (ตัดช่องว่าง) ไม่ซ้ำ และเรียงยาว→สั้น เพื่อให้คำยาวถูกจับก่อน */
export function highlightWords(terms: readonly string[]): string[] {
  const words = terms.flatMap((t) => t.toLowerCase().split(/\s+/)).map((w) => w.trim()).filter((w) => w.length > 0);
  return [...new Set(words)].sort((a, b) => b.length - a.length);
}

function wordsRegex(words: readonly string[]): RegExp | null {
  return words.length ? new RegExp(`(${words.map(escapeRegExp).join("|")})`, "gi") : null;
}

export function splitByTerms(text: string, words: readonly string[]): TextPart[] {
  const re = wordsRegex(words);
  if (!text || !re) return text ? [{ text, match: false }] : [];
  return text
    .split(re)
    .filter((s) => s.length > 0)
    .map((s) => ({ text: s, match: words.includes(s.toLowerCase()) }));
}

export function containsAny(text: string | null | undefined, words: readonly string[]): boolean {
  if (!text) return false;
  const lower = text.toLowerCase();
  return words.some((w) => lower.includes(w));
}

/** ตัดข้อความรอบคำค้นที่พบครั้งแรก (ใช้แสดงบทคัดย่อเมื่อคำค้นไม่อยู่ในชื่อเรื่อง) */
export function snippetAround(text: string | null | undefined, words: readonly string[], radius = 80): string | null {
  if (!text) return null;
  const clean = text.replace(/\s+/g, " ").trim();
  const lower = clean.toLowerCase();
  let at = -1;
  let len = 0;
  for (const w of words) {
    const i = lower.indexOf(w);
    if (i >= 0 && (at < 0 || i < at)) { at = i; len = w.length; }
  }
  if (at < 0) return null;
  const start = Math.max(0, at - radius);
  const end = Math.min(clean.length, at + len + radius);
  return `${start > 0 ? "…" : ""}${clean.slice(start, end).trim()}${end < clean.length ? "…" : ""}`;
}
