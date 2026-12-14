import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { pageFromTextItems } from '../app/utils/pdfChunker';
import { cleanAndRepairThaiText } from '../app/utils/thaiText';
import {
  chapterAtPageStart, chunkSection, isTocPage, stripRunningLines, structureThesis, type PageText,
} from '../app/utils/thesisStructure';

const page = (n: number, ...lines: string[]): PageText => ({ fileNumber: n, printedNumber: n, lines });
const filler = (topic: string) => `${topic} การศึกษาครั้งนี้มีวัตถุประสงค์เพื่อศึกษาปัจจัยที่ส่งผลต่อความพึงพอใจของผู้ใช้บริการ.`;

describe('cleanAndRepairThaiText', () => {
  it('maps Thai PUA glyph variants instead of deleting them', () => {
    expect(cleanAndRepairThaiText('วัตถุประสงค')).toBe('วัตถุประสงค์');
    expect(cleanAndRepairThaiText('ทม')).toBe('ทิ่ม');
    expect(cleanAndRepairThaiText('าน')).toBe('ฐาน');
  });

  it('repairs broken sara am without damaging common words', () => {
    expect(cleanAndRepairThaiText('จานวน ทาให้ นํ้า')).toBe('จำนวน ทำให้ น้ำ');
    expect(cleanAndRepairThaiText('หน้าที่ อย่างไร ต่างๆ ซ้าย')).toBe('หน้าที่ อย่างไร ต่างๆ ซ้าย');
  });
});

describe('pageFromTextItems', () => {
  const item = (str: string, x: number, y: number, width: number) => ({ str, transform: [12, 0, 0, 12, x, y], width, height: 12 });

  it('joins split Thai glyph runs without inserting spaces, keeps real gaps', () => {
    const p = pageFromTextItems([
      item('มหา', 100, 800, 20), item('วิทยา', 120, 800, 30), item('ลัย', 150, 800, 15), item('๑๒', 500, 800, 10),
      item('บท', 100, 700, 12), item('นำ', 112, 700, 12), item('ข้อความ', 140, 700, 40),
    ], 3);
    expect(p.lines).toEqual(['มหาวิทยาลัย ๑๒', 'บทนำ ข้อความ']);
    expect(p.printedNumber).toBe(12);
  });

  it('does not read the chapter number under "บทที่" as the page number', () => {
    const p = pageFromTextItems([item('บทที่', 280, 780, 40), item('2', 295, 760, 8), item('ทบทวนวรรณกรรม', 250, 740, 100), item('ข้อความ', 72, 700, 60)], 30);
    expect(p.printedNumber).toBe(30);
    const q = pageFromTextItems([item('บทที่ 3', 280, 780, 50), item('ระเบียบวิธีวิจัย', 250, 740, 100), item('ข้อความ', 72, 700, 60)], 41);
    expect(q.printedNumber).toBe(41);
  });

  it('puts floating upper marks back on their letters (อาจจำนงค์, ข้อมูล)', () => {
    const mark = (str: string, x: number, y: number, width = 0) => ({ str, transform: [12, 0, 0, 12, x, y], width, height: 4 });
    const p = pageFromTextItems([
      // "อาจจานงค์" 9 อักษร (มี ์ 1 ตัว = 8 ตัวที่กินที่) กว้าง 80 → ตัวละ 10; นิคหิตลอยอยู่สูงกว่าบรรทัด ที่ขอบขวาของ "จ" ตัวที่สอง
      item('ฐาปนี', 100, 800, 50), item('อาจจานงค์', 160, 800, 80), mark('\u0E4D', 200, 806),
      // "ขอมูล" + ไม้โทลอยเหนือ "ข" (ชิ้นมีความกว้าง)
      item('ขอมูล', 100, 700, 40), mark('\u0E49', 104, 707, 3),
    ], 1);
    expect(p.lines).toEqual(['ฐาปนี อาจจำนงค์', 'ข้อมูล']);
  });

  it('keeps a stray mark on its own line when nothing is under it', () => {
    const p = pageFromTextItems([item('ข้อความ', 100, 800, 40), { str: '\u0E48', transform: [12, 0, 0, 12, 400, 600], width: 0, height: 4 }], 1);
    expect(p.lines).toEqual(['ข้อความ', '\u0E48']);
  });
});

describe('structureThesis', () => {
  it('detects chapter headings in Thai/Arabic numerals and English', () => {
    expect(chapterAtPageStart(page(1, 'บทที่ ๓', 'วิธีดำเนินการวิจัย'))).toBe(3);
    expect(chapterAtPageStart(page(1, '12', 'บท ท่ี 4'))).toBe(4);
    expect(chapterAtPageStart(page(1, 'CHAPTER IV', 'RESULTS'))).toBe(4);
    expect(chapterAtPageStart(page(1, 'ตามที่กล่าวไว้ในบทที่ 2 ว่า'))).toBeNull();
    expect(isTocPage(page(1, 'สารบัญ', 'บทที่ 1 บทนำ 1'))).toBe(true);
    expect(isTocPage(page(1, 'หน้า', 'บทที่ 1 บทนำ 1', 'บทที่ 2 เอกสาร 9'))).toBe(true);
  });

  it('removes running headers repeated on most pages', () => {
    const topics = ['บทนำ', 'ทฤษฎี', 'กรอบแนวคิด', 'ประชากร', 'เครื่องมือ', 'สถิติ', 'ผลการวิจัย', 'อภิปราย'];
    const pages = topics.map((topic, i) => page(i + 1, `มหาวิทยาลัยนอร์ทกรุงเทพ ${i + 1}`, filler(topic)));
    const { pages: out, removed } = stripRunningLines(pages);
    expect(removed).toBe(8);
    expect(out.every((p) => p.lines.length === 1)).toBe(true);
  });

  it('splits front matter, chapters (even with gaps) and back matter', () => {
    const pages = [
      page(1, 'ชื่อเรื่อง'), page(2, 'บทคัดย่อ', filler('ย่อ')),
      page(3, 'สารบัญ', 'บทที่ 1 บทนำ 1', 'บทที่ 3 วิธีวิจัย 5', 'บรรณานุกรม 9'),
      page(4, 'บทที่ 1', 'บทนำ', filler('บทนำ')), page(5, filler('บทนำ ต่อ')),
      page(6, 'บทที่ 3', 'วิธีดำเนินการวิจัย', filler('วิธีวิจัย')),
      page(7, 'บทที่ 5', 'สรุปผล', filler('สรุป')), page(8, filler('อ้างถึงบรรณานุกรม')),
      page(9, 'บรรณานุกรม', 'สมชาย. (2560).'), page(10, 'ภาคผนวก ก', 'แบบสอบถาม'),
    ];
    const s = structureThesis(pages);
    expect(s.unstructured).toBe(false);
    expect(s.sections.map((x) => [x.key, x.startPage, x.endPage])).toEqual([
      ['front', 1, 3], [1, 4, 5], [3, 6, 6], [5, 7, 8], ['back', 9, 10],
    ]);
    const chunks = chunkSection(s.sections[1]);
    expect(chunks.map((c) => [c.pageNumber, c.chapter])).toEqual([[4, 1], [5, 1]]);
  });

  it('falls back to the whole document when no chapter heading exists', () => {
    const s = structureThesis([page(1, filler('ก')), page(2, filler('ข'))]);
    expect(s.unstructured).toBe(true);
    expect(s.sections).toHaveLength(1);
    expect(chunkSection(s.sections[0])).toHaveLength(2);
  });

  it('keeps chunks under the size limit and on their own page', () => {
    const long = Array.from({ length: 30 }, (_, i) => `ประโยคที่ ${i} ${filler('ยาว')}`).join(' ');
    const chunks = chunkSection({ key: 2, label: 'บทที่ 2', startPage: 7, endPage: 7, chars: long.length, pages: [page(7, long)] });
    expect(chunks.length).toBeGreaterThan(3);
    expect(chunks.every((c) => c.content.length <= 800 && c.pageNumber === 7 && c.chapter === 2)).toBe(true);
  });
});

// ทดสอบกับ PDF จริงที่สร้างด้วย Chromium (ข้ามถ้าเครื่องไม่มี Playwright เช่นใน CI)
const require = createRequire(import.meta.url);
let playwright: { chromium: { launch: () => Promise<{ newPage: () => Promise<{ setContent: (h: string) => Promise<void>; pdf: (o: object) => Promise<Buffer> }>; close: () => Promise<void> }> } } | null = null;
try { playwright = require('playwright'); } catch { playwright = null; }

describe.skipIf(!playwright)('real PDF (pdf.js + Thai font)', () => {
  it('extracts clean Thai text and the thesis structure', async () => {
    const TH = '๐๑๒๓๔๕๖๗๘๙';
    const th = (n: number) => String(n).replace(/\d/g, (d) => TH[+d]);
    const html: string[] = [];
    const add = (inner: string) => html.push(`<section><div class="h"><span>มหาวิทยาลัยนอร์ทกรุงเทพ</span><span>${th(html.length + 1)}</span></div>${inner}</section>`);
    add('<h1>ชื่อเรื่อง</h1>');
    add('<h2>สารบัญ</h2><p>บทที่ 1 บทนำ 1</p><p>บทที่ 2 เอกสาร 3</p>');
    ['บทนำ', 'เอกสารและงานวิจัยที่เกี่ยวข้อง', 'วิธีดำเนินการวิจัย', 'ผลการวิเคราะห์ข้อมูล', 'สรุปผล'].forEach((name, i) => {
      add(`<h1>บทที่ ${th(i + 1)}</h1><h1>${name}</h1><p>${filler(name)} หน้าที่และวัตถุประสงค์อย่างไร</p>`);
      add(`<p>${filler(name + ' ต่อ')}</p>`);
    });
    add('<h1>บรรณานุกรม</h1><p>สมชาย ใจดี. (2560).</p>');
    const doc = `<html><head><style>body{font-family:Loma,Garuda,sans-serif;font-size:15px}section{page-break-after:always;height:250mm}.h{display:flex;justify-content:space-between}</style></head><body>${html.join('')}</body></html>`;

    const browser = await playwright!.chromium.launch();
    const p = await browser.newPage();
    await p.setContent(doc);
    const pdf = await p.pdf({ format: 'A4' });
    await browser.close();

    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loaded = await pdfjs.getDocument({ data: new Uint8Array(pdf) }).promise;
    const pages: PageText[] = [];
    for (let n = 1; n <= loaded.numPages; n++) pages.push(pageFromTextItems((await (await loaded.getPage(n)).getTextContent()).items, n));

    expect(pages[2].printedNumber).toBe(3);
    const s = structureThesis(pages);
    expect(s.sections.map((x) => x.key)).toEqual(['front', 1, 2, 3, 4, 5, 'back']);
    const text = chunkSection(s.sections[1]).map((c) => c.content).join(' ');
    expect(text).toContain('วัตถุประสงค์เพื่อศึกษาปัจจัย');
    expect(text).toContain('หน้าที่และวัตถุประสงค์อย่างไร');
    expect(text).not.toContain('มหาวิทยาลัยนอร์ทกรุงเทพ');
  }, 60_000);
});
