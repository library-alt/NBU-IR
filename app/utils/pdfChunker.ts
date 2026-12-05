// app/utils/pdfChunker.ts
// อ่านข้อความจาก PDF ฝั่งเบราว์เซอร์ (pdf.js โหลดแบบ dynamic เมื่อใช้งานจริงเท่านั้น)
import { cleanAndRepairThaiText } from './thaiText';

export { cleanAndRepairThaiText };

export interface ChunkWithMeta {
  pageNumber: number; // เลขหน้าที่พิมพ์อยู่บนกระดาษ (ถ้าหาไม่เจอใช้เลขหน้าของไฟล์)
  content: string;
}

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
    text += cleanAndRepairThaiText(itemStrings(content.items).join(' ') + '\n');
  }
  return text;
}

export async function extractAndChunkPDF(file: File): Promise<ChunkWithMeta[]> {
  const pdf = await openPdf(file);
  const chunks: ChunkWithMeta[] = [];

  for (let filePageNum = 1; filePageNum <= pdf.numPages; filePageNum++) {
    const page = await pdf.getPage(filePageNum);
    const textContent = await page.getTextContent();
    
    // ⭐️ พระเอกอยู่ตรงนี้! พยายามดึง "เลขหน้าที่พิมพ์อยู่บนกระดาษ" ออกมา
    // ปกติเลขหน้ามักจะเป็น item แรกๆ (มุมซ้าย/ขวาบน) หรือ item ท้ายๆ (ตรงกลาง/มุมล่าง)
    // และจะเป็นตัวเลขโดดๆ (ไม่มีตัวอักษรปน)
    let printedPageNum = filePageNum; // ถ้าหาไม่เจอ ให้ใช้เลขหน้าของ PDF ไปก่อน
    
    const strings = itemStrings(textContent.items);
    const possiblePageNumbers = strings
      .map((str) => str.trim())
      .filter((str: string) => /^\d+$/.test(str)); // หาเฉพาะตัวเลขล้วนๆ
      
    // ถ้าเจอตัวเลขล้วนๆ ให้สันนิษฐานว่าตัวที่ 1 (หัวกระดาษ) หรือตัวสุดท้าย (ท้ายกระดาษ) คือเลขหน้า
    if (possiblePageNumbers.length > 0) {
       const firstNum = parseInt(possiblePageNumbers[0], 10);
       const lastNum = parseInt(possiblePageNumbers[possiblePageNumbers.length - 1], 10);
       
       // ใช้เงื่อนไข: ถ้ามันดูเป็นตัวเลขหน้าที่สมเหตุสมผล ให้ใช้ตัวนั้น
       if (firstNum > 0 && firstNum < 1000) printedPageNum = firstNum;
       else if (lastNum > 0 && lastNum < 1000) printedPageNum = lastNum;
    }

    const rawPageText = strings
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!rawPageText || rawPageText.length < 30) continue;

    const pageText = cleanAndRepairThaiText(rawPageText);
    const paragraphs = pageText.split(/(?<=[.!?ฯ])\s+|\n+/);
    let currentChunk = "";

    for (const para of paragraphs) {
      if ((currentChunk + " " + para).length > 800) {
        if (currentChunk.trim()) {
          // ⭐️ ใช้เลขหน้าบนกระดาษ บันทึกลงฐานข้อมูล
          chunks.push({ pageNumber: printedPageNum, content: currentChunk.trim() });
        }
        currentChunk = para;
      } else {
        currentChunk += (currentChunk ? " " : "") + para;
      }
    }
    if (currentChunk.trim()) {
      // ⭐️ ใช้เลขหน้าบนกระดาษ
      chunks.push({ pageNumber: printedPageNum, content: currentChunk.trim() });
    }
  }
  return chunks;
}