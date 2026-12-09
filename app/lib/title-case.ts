// app/lib/title-case.ts
// ชื่อเรื่องภาษาอังกฤษตามแบบบรรณารักษ์ (sentence case):
// - ตัวแรกของคำแรกเป็นตัวใหญ่; ถ้าคำแรกเป็น A / An / The คำถัดไปก็ขึ้นต้นตัวใหญ่ด้วย
// - ชื่อเฉพาะขึ้นต้นตัวใหญ่ ที่เหลือเป็นตัวเล็กทั้งหมด
// ชื่อเฉพาะแยกด้วยกฎตายตัวไม่ได้ทั้งหมด: ให้ AI จัดให้ (ดู prompt ใน /api/admin/extract-pdf)
// ฟังก์ชันนี้คือด่านสุดท้าย — แก้ชื่อที่เป็นตัวใหญ่ทั้งหมด/Title Case ทุกคำ และบังคับกฎคำแรก
// ใช้ได้ทั้งเซิร์ฟเวอร์และเบราว์เซอร์

const ARTICLES = new Set(['a', 'an', 'the']);

/** คำบุพบท/สันธานที่ไม่ควรขึ้นต้นตัวใหญ่ — ถ้าเจอเป็นตัวใหญ่ แปลว่าทั้งชื่อเป็น Title Case */
const MINOR_WORDS = new Set(['of', 'in', 'and', 'for', 'to', 'on', 'at', 'with', 'among', 'by', 'from', 'as', 'or', 'under', 'toward', 'towards', 'through']);

/**
 * ชื่อเฉพาะที่พบบ่อยในงานวิจัยของมหาวิทยาลัย (ใช้เมื่อชื่อมาเป็นตัวใหญ่ทั้งหมด)
 * ไม่ใส่คำที่เป็นคำสามัญได้ด้วย (เช่น Air, Force, Royal, Line) — ชื่อหน่วยงานแบบนี้ต้องแก้เอง
 */
const PROPER_NOUNS: Record<string, string> = Object.fromEntries(
  [
    'Thailand', 'Thai', 'Bangkok', 'China', 'Chinese', 'ASEAN', 'COVID-19', 'English', 'Japan', 'Japanese',
    'Myanmar', 'Laos', 'Lao', 'Vietnam', 'Vietnamese', 'Cambodia', 'Malaysia', 'Singapore', 'Indonesia', 'Philippines',
    'Korea', 'Korean', 'India', 'Buddhist', 'Buddhism', 'Sichuan', 'Guangxi', 'Yunnan', 'Guizhou', 'Guangdong', 'Liuzhou',
    'Chengdu', 'Nanning', 'Kunming', 'Nonthaburi', 'Pathum', 'Thani', 'Samut', 'Prakan', 'Sakhon', 'Chonburi', 'Ayutthaya',
    'Chiang', 'Mai', 'Rai', 'Phuket', 'Khon', 'Kaen', 'Ratchasima', 'Nakhon',
    'BMA', 'SMEs', 'SME', 'OTOP', 'ICT', 'AI', 'TikTok', 'Facebook', 'YouTube', 'Shopee', 'Lazada',
  ].map((w) => [w.toLowerCase(), w]),
);

const ROMAN = /^(?=[ivxlcdm]+$)m{0,3}(cm|cd|d?c{0,3})(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/i;

/** ตัวอักษรตัวแรก (ข้ามเครื่องหมายคำพูด/วงเล็บ) เป็นตัวใหญ่ */
function capitalizeFirst(word: string): string {
  return word.replace(/[A-Za-z]/, (ch) => ch.toUpperCase());
}

const core = (word: string) => word.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9-]+$/g, '');

/** คำที่ถือว่าตัวใหญ่ "ผิด": ชื่อเป็นตัวใหญ่ทั้งหมด หรือขึ้นต้นตัวใหญ่ทุกคำรวมทั้งคำบุพบท */
function needsLowercasing(words: string[]): boolean {
  const letters = words.join(' ');
  if (!/[a-z]/.test(letters) && (letters.match(/[A-Z]/g) ?? []).length >= 4) return true;
  const alpha = words.map(core).filter((w) => /^[A-Za-z]/.test(w));
  const allCapitalized = alpha.length > 2 && alpha.every((w) => /^[A-Z]/.test(w));
  return allCapitalized && alpha.slice(1).some((w) => MINOR_WORDS.has(w.toLowerCase()));
}

export function toLibraryTitleCase(input: string | null | undefined): string {
  const title = (input ?? '').replace(/\s+/g, ' ').trim();
  if (!title || !/[A-Za-z]/.test(title)) return title;
  let words = title.split(' ');

  if (needsLowercasing(words)) {
    words = words.map((word) => {
      const c = core(word);
      const proper = PROPER_NOUNS[c.toLowerCase()];
      if (proper) return word.replace(c, proper);
      if (ROMAN.test(c) && c.length > 1) return word.replace(c, c.toUpperCase());
      return word.toLowerCase();
    });
  }

  // กฎคำแรก (+ คำถัดไปถ้าคำแรกเป็น A / An / The)
  const first = words.findIndex((w) => /[A-Za-z]/.test(w));
  if (first >= 0) {
    words[first] = capitalizeFirst(words[first]);
    if (ARTICLES.has(core(words[first]).toLowerCase())) {
      const next = words.findIndex((w, i) => i > first && /[A-Za-z]/.test(w));
      if (next >= 0) words[next] = capitalizeFirst(words[next]);
    }
  }
  return words.join(' ');
}
