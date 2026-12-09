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

/** รวม text items เป็นบรรทัดตามตำแหน่งแนวตั้ง (บนลงล่าง) */
function toLines(items: PositionedItem[]): string[] {
  const rows: { y: number; parts: PositionedItem[] }[] = [];
  for (const item of items) {
    const row = rows.find((r) => Math.abs(r.y - item.y) < Math.max(2, item.fontSize * 0.3));
    if (row) row.parts.push(item);
    else rows.push({ y: item.y, parts: [item] });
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
  const edges = [...lines.slice(0, 2), ...lines.slice(-2)].map((l) => toArabicDigits(l).trim());
  for (const line of edges) {
    if (/^\d{1,3}$/.test(line) && valid(Number(line))) return Number(line);
  }
  const trailing = toArabicDigits(lines[0] ?? '').trim().match(/\s(\d{1,3})$/);
  if (trailing && valid(Number(trailing[1]))) return Number(trailing[1]);
  return fallback;
}

/** แปลง text items ของ pdf.js 1 หน้าเป็นบรรทัด (ซ่อมภาษาไทยแล้ว) + เลขหน้าที่พิมพ์ */
export function pageFromTextItems(items: readonly unknown[], fileNumber: number): PageText {
  const lines = toLines(positionedItems(items)).map(cleanAndRepairThaiText);
  return { fileNumber, printedNumber: printedPageNumber(lines, fileNumber), lines };
}

/** อ่าน PDF ทีละหน้าเป็นบรรทัด (ซ่อมภาษาไทยแล้ว) */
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
