// app/utils/thesisStructure.ts
// แยกโครงสร้างเล่มวิทยานิพนธ์จากข้อความรายหน้า (ไม่มีการเรียก pdf.js — ทดสอบได้)
//  - ตัดหัวกระดาษ/ท้ายกระดาษที่ซ้ำเกือบทุกหน้า
//  - หาจุดเริ่ม "บทที่ N" / "CHAPTER N" และจุดเริ่มส่วนท้ายเล่ม (บรรณานุกรม, ภาคผนวก, ประวัติผู้วิจัย)
//  - แบ่งเนื้อหาเป็นชิ้นสำหรับ Chat AI พร้อมระบุบท

export interface PageText {
  /** เลขหน้าของไฟล์ PDF (เริ่มที่ 1) */
  fileNumber: number;
  /** เลขหน้าที่พิมพ์บนกระดาษ (ถ้าหาไม่เจอใช้เลขหน้าของไฟล์) */
  printedNumber: number;
  /** ข้อความทีละบรรทัดตามลำดับบนหน้า */
  lines: string[];
}

/** front = ก่อนบทที่ 1 (ปก, บทคัดย่อ, สารบัญ) | back = บรรณานุกรม/ภาคผนวกเป็นต้นไป | ตัวเลข = บทที่ */
export type SectionKey = 'front' | 'back' | number;

export interface Section {
  key: SectionKey;
  label: string;
  /** เลขหน้าที่พิมพ์ของหน้าแรก/หน้าสุดท้าย */
  startPage: number;
  endPage: number;
  pages: PageText[];
  chars: number;
}

export interface StructuredThesis {
  sections: Section[];
  /** true = หาบทไม่เจอเลย (จะถือทั้งเล่มเป็นเนื้อหาเดียว) */
  unstructured: boolean;
  removedRunningLines: number;
}

export interface ChunkWithMeta {
  pageNumber: number;
  content: string;
  /** บทที่ (null = ไม่ทราบ) */
  chapter: number | null;
}

const THAI_DIGITS = '๐๑๒๓๔๕๖๗๘๙';
const ROMAN: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 };

export function toArabicDigits(text: string): string {
  return text.replace(/[๐-๙]/g, (d) => String(THAI_DIGITS.indexOf(d)));
}

/** ทำให้หัวข้อเทียบกันได้: เลขไทย→อารบิก, แก้ลำดับสระ/วรรณยุกต์ที่ PDF มักสลับ, ตัดช่องว่างทั้งหมด */
function compact(text: string): string {
  return toArabicDigits(text)
    .replace(/([\u0E48-\u0E4C])([\u0E31\u0E34-\u0E37])/g, '$2$1')
    .replace(/\s+/g, '');
}

const CHAPTER_TH_RE = /^(?:\d{1,3})?บทที่(\d{1,2})/;
const CHAPTER_EN_RE = /^(?:\d{1,3}\s+)?CHAPTER\s*(\d{1,2}|[IVX]{1,4})\b/i;
const BACK_RE = /^(?:\d{1,3})?(?:บรรณานุกรม|เอกสารอ้างอิง|รายการอ้างอิง|ภาคผนวก|ประวัติผู้|ประวัติย่อผู้|BIBLIOGRAPHY|REFERENCES|APPENDI|BIOGRAPHY|VITAE?)/i;
const TOC_RE = /สารบัญ|TABLEOFCONTENTS|^(?:\d{1,3})?CONTENTS/i;
const ANY_CHAPTER_RE = /บทที่(\d{1,2})/g;

/** ส่วนต้นของหน้า (ไม่มีช่องว่าง) ใช้ตรวจหัวข้อ */
function pageHead(page: PageText, chars = 60): string {
  return compact(page.lines.slice(0, 4).join(' ')).slice(0, chars);
}

export function chapterAtPageStart(page: PageText): number | null {
  const thai = pageHead(page).match(CHAPTER_TH_RE);
  if (thai) return Number(thai[1]);
  const spaced = toArabicDigits(page.lines.slice(0, 4).join(' ')).replace(/\s+/g, ' ').trim();
  const en = spaced.match(CHAPTER_EN_RE);
  if (!en) return null;
  const v = en[1].toUpperCase();
  return /^\d+$/.test(v) ? Number(v) : ROMAN[v] ?? null;
}

export function isBackMatterStart(page: PageText): boolean {
  return BACK_RE.test(pageHead(page));
}

/** หน้าสารบัญ: มีคำว่าสารบัญ หรือมี "บทที่" หลายบทในหน้าเดียว */
export function isTocPage(page: PageText): boolean {
  const all = compact(page.lines.join(' '));
  if (TOC_RE.test(pageHead(page, 40))) return true;
  const chapters = new Set([...all.matchAll(ANY_CHAPTER_RE)].map((m) => m[1]));
  return chapters.size >= 2;
}

/**
 * ตัดบรรทัดบน/ล่างของหน้าที่ซ้ำกันเกือบทุกหน้า (เช่น ชื่อมหาวิทยาลัย ชื่อเรื่องย่อ)
 * เทียบโดยไม่สนตัวเลข (เลขหน้าเปลี่ยนทุกหน้า)
 */
export function stripRunningLines(pages: PageText[], minShare = 0.4): { pages: PageText[]; removed: number } {
  if (pages.length < 5) return { pages, removed: 0 };
  const key = (line: string) => compact(line).replace(/\d+/g, '#');
  const counts = new Map<string, number>();
  for (const p of pages) {
    const edge = new Set([...p.lines.slice(0, 2), ...p.lines.slice(-2)].map(key).filter((k) => k.length > 0));
    for (const k of edge) counts.set(k, (counts.get(k) || 0) + 1);
  }
  const running = new Set(
    [...counts].filter(([k, n]) => n >= Math.max(3, pages.length * minShare) && k.replace(/#/g, '').length >= 3).map(([k]) => k),
  );
  let removed = 0;
  const cleaned = pages.map((p) => {
    const lines = p.lines.filter((line, i) => {
      const atEdge = i < 2 || i >= p.lines.length - 2;
      const drop = atEdge && running.has(key(line));
      if (drop) removed++;
      return !drop;
    });
    return { ...p, lines };
  });
  return { pages: cleaned, removed };
}

const sectionLabel = (key: SectionKey) =>
  key === 'front' ? 'ส่วนหน้า (ปก, บทคัดย่อ, สารบัญ)' : key === 'back' ? 'ส่วนท้าย (บรรณานุกรม, ภาคผนวก)' : `บทที่ ${key}`;

export function structureThesis(rawPages: PageText[]): StructuredThesis {
  const { pages, removed } = stripRunningLines(rawPages);
  const keys: SectionKey[] = [];
  let current: SectionKey = 'front';
  let lastChapter = 0;

  for (const page of pages) {
    if (current !== 'back' && !isTocPage(page)) {
      const chapter = chapterAtPageStart(page);
      if (chapter !== null && chapter > lastChapter && chapter <= 20) {
        current = chapter;
        lastChapter = chapter;
      } else if (lastChapter > 0 && isBackMatterStart(page)) {
        current = 'back';
      }
    }
    keys.push(current);
  }

  if (lastChapter === 0) {
    const chars = pages.reduce((n, p) => n + p.lines.join(' ').length, 0);
    return {
      sections: pages.length
        ? [{ key: 1, label: 'ทั้งเล่ม (ตรวจไม่พบหัวข้อบท)', startPage: pages[0].printedNumber, endPage: pages[pages.length - 1].printedNumber, pages, chars }]
        : [],
      unstructured: true,
      removedRunningLines: removed,
    };
  }

  const sections: Section[] = [];
  pages.forEach((page, i) => {
    const key = keys[i];
    let section = sections[sections.length - 1];
    if (!section || section.key !== key) {
      section = { key, label: sectionLabel(key), startPage: page.printedNumber, endPage: page.printedNumber, pages: [], chars: 0 };
      sections.push(section);
    }
    section.pages.push(page);
    section.endPage = page.printedNumber;
    section.chars += page.lines.join(' ').length;
  });
  return { sections, unstructured: false, removedRunningLines: removed };
}

export const CHUNK_MAX_CHARS = 800;
const MIN_PAGE_CHARS = 30;

/** แบ่งข้อความของบทเป็นชิ้น ≤ 800 ตัวอักษร (ไม่ข้ามหน้า เพื่อให้อ้างอิงเลขหน้าได้) */
export function chunkSection(section: Section): ChunkWithMeta[] {
  const chapter = typeof section.key === 'number' ? section.key : null;
  const chunks: ChunkWithMeta[] = [];
  for (const page of section.pages) {
    const raw = page.lines.join(' ').replace(/\s+/g, ' ').trim();
    if (raw.length < MIN_PAGE_CHARS) continue;
    const paragraphs = raw.split(/(?<=[.!?ฯ])\s+|\n+/);
    let current = '';
    for (const para of paragraphs) {
      if ((current + ' ' + para).length > CHUNK_MAX_CHARS) {
        if (current.trim()) chunks.push({ pageNumber: page.printedNumber, content: current.trim(), chapter });
        current = para;
      } else {
        current += (current ? ' ' : '') + para;
      }
    }
    if (current.trim()) chunks.push({ pageNumber: page.printedNumber, content: current.trim(), chapter });
  }
  return chunks;
}

export function sectionText(section: Section): string {
  return section.pages.map((p) => `[หน้า ${p.printedNumber}]\n${p.lines.join('\n')}`).join('\n\n');
}
