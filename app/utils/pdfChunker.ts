// app/utils/pdfChunker.ts
// อ่านข้อความจาก PDF ฝั่งเบราว์เซอร์ (pdf.js โหลดแบบ dynamic เมื่อใช้งานจริงเท่านั้น)
import { cleanAndRepairThaiText } from './thaiText';
import { toArabicDigits, type PageText } from './thesisStructure';

export { cleanAndRepairThaiText };

export type { ChunkWithMeta, PageText } from './thesisStructure';

type PdfJs = typeof import('pdfjs-dist');
type PdfDocument = Awaited<ReturnType<PdfJs['getDocument']>['promise']>;

let pdfjsPromise: Promise<PdfJs> | null = null;

async function loadPdfJs(): Promise<PdfJs> {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist').then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjs.version}/pdf.worker.min.mjs`;
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

async function openPdf(file: File): Promise<PdfDocument> {
  const pdfjs = await loadPdfJs();
  return pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
}

/** ดึงเฉพาะข้อความจาก text items (ข้าม marked content ที่ไม่มีข้อความ) */
function itemStrings(items: readonly unknown[]): string[] {
  return items.flatMap((item) =>
    item && typeof item === 'object' && 'str' in item && typeof (item as { str: unknown }).str === 'string'
      ? [(item as { str: string }).str]
      : [],
  );
}

/** อ่านข้อความทั้งเล่ม (หรือ maxPages หน้าแรก) พร้อมซ่อมภาษาไทย */
export async function extractPdfText(file: File, maxPages?: number): Promise<string> {
  const pdf = await openPdf(file);
  const last = maxPages ? Math.min(maxPages, pdf.numPages) : pdf.numPages;
  let text = '';
  for (let i = 1; i <= last; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    // ต่อชิ้นข้อความตามตำแหน่งบนหน้า (ไม่ใส่ช่องว่างทุกชิ้น) — กัน "จา นวน" / "สง กด" จากสระที่ pdf.js แยกชิ้น
    const lines = toLines(positionedItems(content.items));
    const pageText = lines.length > 0 ? lines.join('\n') : itemStrings(content.items).join(' ');
    text += cleanAndRepairThaiText(pageText + '\n');
  }
  return text;
}

interface PositionedItem {
  str: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
}

function positionedItems(items: readonly unknown[]): PositionedItem[] {
  return items.flatMap((item) => {
    if (!item || typeof item !== 'object' || !('str' in item)) return [];
    const it = item as { str: unknown; transform?: number[]; width?: number; height?: number };
    if (typeof it.str !== 'string' || !it.str) return [];
    const t = it.transform ?? [];
    return [{
      str: it.str,
      x: t[4] ?? 0,
      y: t[5] ?? 0,
      width: it.width ?? 0,
      fontSize: Math.abs(it.height || t[3] || t[0] || 10),
    }];
  });
}

/**
 * ต่อชิ้นข้อความในบรรทัดเดียวกัน: ใส่ช่องว่างเฉพาะเมื่อมีระยะห่างจริงบนหน้ากระดาษ
 * (pdf.js มักแบ่งคำไทยเป็นหลายชิ้น ถ้าต่อด้วยช่องว่างทุกครั้งจะได้ "มหา วิ ทยา ลัย")
 */
function joinRow(parts: PositionedItem[]): string {
  let out = '';
  let prev: PositionedItem | null = null;
  for (const part of parts) {
    if (prev) {
      const gap = part.x - (prev.x + prev.width);
      const needsSpace = gap > Math.max(1, prev.fontSize * 0.18) && !/\s$/.test(out) && !/^\s/.test(part.str);
      if (needsSpace) out += ' ';
    }
    out += part.str;
    prev = part;
  }
  return out.replace(/\s+/g, ' ').trim();
}

/** สระบน/ล่าง วรรณยุกต์ นิคหิต (รวมรูป PUA ที่เลื่อนตำแหน่ง ยกเว้น ฐ/ญ ไม่มีเชิง U+F700/U+F70F) */
const THAI_MARK = /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\uF701-\uF70E\uF710-\uF71A]/;
const MARK_ONLY = /^[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E\uF701-\uF70E\uF710-\uF71A\s]+$/;

function isMarkOnly(str: string): boolean {
  return str.trim().length > 0 && MARK_ONLY.test(str);
}

/**
 * แทรกสระ/วรรณยุกต์ที่ pdf.js แยกเป็นชิ้นต่างหาก (มักอยู่สูงกว่าบรรทัด) กลับเข้าไปหลังตัวอักษรที่อยู่ใต้มัน
 * ประมาณตำแหน่งตัวอักษรจากความกว้างของชิ้น (อักษรไทยที่กินที่กว้างใกล้เคียงกัน)
 * - ชิ้นที่กว้าง 0 (glyph ซ้อน): จุดเริ่มอยู่ที่ขอบขวาของตัวอักษรฐาน
 */
export function insertMark(base: { str: string; x: number; width: number }, mark: { str: string; x: number; width: number }): string {
  const chars = Array.from(base.str);
  const spacing = chars.map((c, i) => (THAI_MARK.test(c) ? -1 : i)).filter((i) => i >= 0);
  if (spacing.length === 0 || base.width <= 0) return base.str + mark.str;
  const charWidth = base.width / spacing.length;
  const pos = mark.width > 0
    ? (mark.x + mark.width / 2 - base.x) / charWidth
    : (mark.x - base.x) / charWidth - 0.5;
  const k = Math.min(spacing.length - 1, Math.max(0, Math.floor(pos)));
  // แทรกหลังตัวอักษรฐานตัวที่ k และสระ/วรรณยุกต์ที่ติดอยู่แล้ว
  let at = spacing[k] + 1;
  while (at < chars.length && THAI_MARK.test(chars[at])) at++;
  return [...chars.slice(0, at), ...Array.from(mark.str.trim()), ...chars.slice(at)].join('');
}

/** รวม text items เป็นบรรทัดตามตำแหน่งแนวตั้ง (บนลงล่าง) */
function toLines(items: PositionedItem[]): string[] {
  const rows: { y: number; fontSize: number; parts: PositionedItem[] }[] = [];
  const marks: PositionedItem[] = [];
  for (const item of items) {
    if (isMarkOnly(item.str)) {
      marks.push(item);
      continue;
    }
    const row = rows.find((r) => Math.abs(r.y - item.y) < Math.max(2, item.fontSize * 0.3));
    if (row) {
      row.parts.push(item);
      row.fontSize = Math.max(row.fontSize, item.fontSize);
    } else rows.push({ y: item.y, fontSize: item.fontSize, parts: [item] });
  }

  // สระ/วรรณยุกต์ที่แยกชิ้น: หาชิ้นข้อความที่อยู่ใต้/เหนือมันในระยะไม่เกิน ~1 บรรทัด แล้วแทรกกลับ
  for (const mark of marks) {
    const cx = mark.x + Math.max(0, mark.width) / 2;
    let best: { part: PositionedItem; dy: number } | null = null;
    for (const row of rows) {
      const dy = Math.abs(row.y - mark.y);
      if (dy > row.fontSize * 0.9) continue;
      const slack = row.fontSize * 0.35;
      for (const part of row.parts) {
        if (cx < part.x - slack || cx > part.x + part.width + slack) continue;
        if (!best || dy < best.dy) best = { part, dy };
      }
    }
    if (best) best.part.str = insertMark(best.part, mark);
    else rows.push({ y: mark.y, fontSize: mark.fontSize, parts: [mark] });
  }

  return rows
    .sort((a, b) => b.y - a.y)
    .map((r) => joinRow(r.parts.sort((a, b) => a.x - b.x)))
    .filter(Boolean);
}

/**
 * เลขหน้าที่พิมพ์บนกระดาษ: บรรทัดที่เป็นตัวเลขล้วน (ไทย/อารบิก) ใน 2 บรรทัดแรกหรือ 2 บรรทัดสุดท้าย
 * ถ้าไม่มี ใช้ตัวเลขท้ายบรรทัดแรก (เลขหน้าที่อยู่แถวเดียวกับหัวกระดาษ)
 */
function printedPageNumber(lines: string[], fallback: number): number {
  const valid = (n: number) => n > 0 && n < 1000;
  const digits = lines.map((l) => toArabicDigits(l).trim());
  const n = digits.length;
  const edgeIdx = [...new Set([0, 1, n - 2, n - 1].filter((i) => i >= 0 && i < n))];
  // เลขบทที่แยกอยู่คนละบรรทัดกับคำว่า "บทที่"/"CHAPTER" ไม่ใช่เลขหน้า
  const isChapterNo = (i: number) => i > 0 && /(?:บทที่|chapter)\s*$/i.test(digits[i - 1].replace(/\s+/g, ''));
  for (const i of edgeIdx) {
    if (/^\d{1,3}$/.test(digits[i]) && valid(Number(digits[i])) && !isChapterNo(i)) return Number(digits[i]);
  }
  const trailing = /^(?:บทที่|chapter)\s*\d{1,3}$/i.test(digits[0] ?? '') ? null : (digits[0] ?? '').match(/\s(\d{1,3})$/);
  if (trailing && valid(Number(trailing[1]))) return Number(trailing[1]);
  return fallback;
}

/** แปลง text items ของ pdf.js 1 หน้าเป็นบรรทัด (ซ่อมภาษาไทยแล้ว) + เลขหน้าที่พิมพ์ */
export function pageFromTextItems(items: readonly unknown[], fileNumber: number): PageText {
  const lines = toLines(positionedItems(items)).map(cleanAndRepairThaiText);
  return { fileNumber, printedNumber: printedPageNumber(lines, fileNumber), lines };
}

/** อ่าน PDF ทีละหน้าเป็นบรรทัด (ซ่อมภาษาไทยแล้ว) */
/**
 * เรนเดอร์หน้าแรก ๆ ของ PDF เป็นภาพ JPEG (data URL) ให้ AI อ่านตัวสะกดจากภาพจริง
 * (ข้อความที่สกัดจาก PDF ภาษาไทยมักทำสระบน/วรรณยุกต์หลุด) — ล้มเหลวคืน [] ไม่ขัดการสแกน
 */
export async function renderPdfPageImages(file: File, count = 2, width = 1000, quality = 0.7): Promise<string[]> {
  try {
    const pdf = await openPdf(file);
    const out: string[] = [];
    for (let n = 1; n <= Math.min(count, pdf.numPages); n++) {
      const page = await pdf.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: width / base.width });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, canvas, viewport }).promise;
      out.push(canvas.toDataURL('image/jpeg', quality));
    }
    return out;
  } catch {
    return [];
  }
}

export async function extractPdfPages(file: File, onProgress?: (done: number, total: number) => void): Promise<PageText[]> {
  const pdf = await openPdf(file);
  const pages: PageText[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const content = await page.getTextContent();
    pages.push(pageFromTextItems(content.items, n));
    onProgress?.(n, pdf.numPages);
  }
  return pages;
}
