// app/lib/summary-format.ts
// จัดบรรทัดบทสรุป AI: บางครั้ง AI ส่งบทสรุปมาเป็นบรรทัดเดียวยาว (### หัวข้อ - ข้อย่อย - ...)
// ฟังก์ชันนี้แยกหัวข้อขึ้นบรรทัดใหม่ เว้นบรรทัดระหว่างหัวข้อ และแยก bullet ทีละบรรทัด

/** Emoji หัวข้อทั้ง 6 ส่วนของบทสรุป */
const SECTION_EMOJI = ['📌', '🎯', '🧩', '🛠️', '🛠', '📊', '💡'];
const EMOJI_ALT = SECTION_EMOJI.map((e) => e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');

/** จัดรูปแบบบทสรุปให้มีบรรทัดใหม่ก่อนหัวข้อและข้อย่อย (เรียกซ้ำได้ ผลเหมือนเดิม) */
export function formatSummary(raw: string | null | undefined): string {
  if (!raw) return '';
  let text = raw.replace(/\r\n?/g, '\n').replace(/\\n/g, '\n');
  // ถ้า AI ส่งมาเป็นบรรทัดเดียว (ขึ้นบรรทัดใหม่น้อยมาก) ต้องแยกข้อย่อยด้วย
  const collapsed = (text.match(/\n/g)?.length ?? 0) < 3;

  // หัวข้อ markdown (### / ##) และหัวข้อ emoji ขึ้นบรรทัดใหม่ เว้น 1 บรรทัด
  text = text.replace(/[ \t]*#{2,4}[ \t]*/g, '\n\n');
  text = text.replace(new RegExp(`[ \\t]*(\\*\\*)?[ \\t]*(${EMOJI_ALT})`, 'gu'), (_m, bold: string | undefined, emoji: string) => `\n\n${emoji}${bold ? ' **' : ''}`);
  text = text.replace(new RegExp(`(${EMOJI_ALT})[ \\t]*`, 'gu'), '$1 ');

  if (collapsed) {
    // ข้อย่อย " - xxx" และข้อลำดับ " 1. xxx" ขึ้นบรรทัดใหม่ (ไม่แตะ 0.60-1.00 หรือ 3.38 เพราะไม่มีช่องว่างคั่น)
    text = text.replace(/[ \t]+-[ \t]+(?=\S)/g, '\n- ');
    text = text.replace(/[ \t]+(\d{1,2})\.[ \t]+(?=\S)/g, '\n$1. ');
  }

  // หัวข้อ emoji: ถ้าข้อความหัวข้อกับข้อย่อยติดกันในบรรทัดเดียว แยกข้อย่อยลงบรรทัดถัดไป
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export type SummaryLine =
  | { kind: 'heading'; text: string }
  | { kind: 'bullet'; text: string }
  | { kind: 'numbered'; num: string; text: string }
  | { kind: 'text'; text: string }
  | { kind: 'blank' };

const strip = (s: string) => s.replace(/\*\*/g, '').trim();

/** แยกบทสรุปที่จัดรูปแบบแล้วเป็นบรรทัด สำหรับแสดงผล */
export function summaryLines(raw: string | null | undefined): SummaryLine[] {
  const emojiStart = new RegExp(`^(${EMOJI_ALT})`, 'u');
  return formatSummary(raw).split('\n').map((line): SummaryLine => {
    const t = line.trim();
    if (!t) return { kind: 'blank' };
    if (emojiStart.test(t)) return { kind: 'heading', text: strip(t) };
    const bullet = /^[-•*]\s+(.*)$/.exec(t);
    if (bullet) return { kind: 'bullet', text: bullet[1] };
    const num = /^(\d{1,2})\.\s+(.*)$/.exec(t);
    if (num) return { kind: 'numbered', num: num[1], text: num[2] };
    return { kind: 'text', text: t };
  });
}

/** แยกข้อความตาม **ตัวหนา** → [{text, bold}] */
export function boldSegments(text: string): { text: string; bold: boolean }[] {
  return text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((part) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4
      ? { text: part.slice(2, -2), bold: true }
      : { text: part.replace(/\*\*/g, ''), bold: false },
  );
}
