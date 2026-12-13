// app/lib/thesis.ts
// ค่าคงที่และฟังก์ชันกลางเกี่ยวกับข้อมูลวิทยานิพนธ์ (ไม่มี dependency ฝั่งเซิร์ฟเวอร์ จึงทดสอบได้ง่าย)

/** คอลัมน์ที่เปิดเผยต่อสาธารณะ (ไม่รวม embedding ซึ่งมีขนาดใหญ่) */
export const PUBLIC_THESIS_COLUMNS = [
  'id', 'title_th', 'title_en', 'author', 'publish_year', 'education_level', 'major', 'resource_type',
  'abstract_th', 'abstract_en', 'advisor_1', 'advisor_2', 'advisor_3', 'tdc_url', 'drive_url', 'keywords',
  'call_number', 'view_count', 'download_count', 'ai_summary', 'has_chat', 'research_type', 'sample_size',
  'instruments', 'statistics', 'subject_headings',
] as const;

/** คอลัมน์ที่เพิ่มโดย migration 20261205000001 (PID) */
export const PID_COLUMNS = ['pid', 'doi', 'created_at', 'updated_at'] as const;

/** คอลัมน์ที่เพิ่มโดย migration 20261209000010 (คณะ) — ใช้ในหน้าแอดมินและการส่งออก MARC */
export const FACULTY_COLUMNS = ['faculty', 'subject_headings'] as const;

/** ช่องว่างระหว่างอักษรไทยสองตัว = รอยต่อระหว่างหัวเรื่อง (หัวเรื่องไทยไม่เว้นวรรคในคำ; " -- " ไม่เข้าเงื่อนไข) */
const THAI_HEADING_GAP = /(?<=[\u0E00-\u0E7F)])\s+(?=[\u0E00-\u0E7F])/;

/** หัวเรื่องย่อย: ตัดช่องว่างเกินและจัด " -- " ให้เป็นรูปแบบเดียวกัน */
export function normalizeSubjectHeading(heading: string): string {
  return heading
    .split(/\s*-{2,}\s*/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' -- ');
}

/**
 * หัวเรื่อง: บรรทัดละ 1 หัวเรื่อง (รับ ; ด้วย) — ตัดช่องว่างและค่าซ้ำ
 * ข้อมูลเก่าบางเล่มเก็บหลายหัวเรื่องติดกันในบรรทัดเดียวคั่นด้วยช่องว่าง เช่น
 * "สวนสาธารณะ -- วิจัย สวนสาธารณะในเมือง -- วิจัย" — แยกที่ช่องว่างระหว่างอักษรไทยเมื่อบรรทัดนั้นมี " -- "
 */
export function splitSubjectHeadings(value: string | null | undefined): string[] {
  const seen = new Set<string>();
  return (value ?? '')
    .split(/[\r\n;]+/)
    .flatMap((line) => (/-{2,}/.test(line) ? line.trim().split(THAI_HEADING_GAP) : [line]))
    .map(normalizeSubjectHeading)
    .filter((h) => h && !seen.has(h) && seen.add(h));
}

export const PUBLIC_THESIS_SELECT = PUBLIC_THESIS_COLUMNS.join(', ');
export const THESIS_DETAIL_SELECT = [...PUBLIC_THESIS_COLUMNS, ...PID_COLUMNS].join(', ');

/** คอลัมน์ที่แอดมินแก้ไขได้ผ่านหน้าจัดการข้อมูล */
export const EDITABLE_THESIS_FIELDS = [
  'title_th', 'title_en', 'author', 'publish_year', 'education_level', 'major', 'resource_type',
  'abstract_th', 'abstract_en', 'advisor_1', 'advisor_2', 'advisor_3', 'tdc_url', 'drive_url', 'keywords',
  'call_number', 'ai_summary', 'has_chat', 'research_type', 'sample_size', 'instruments', 'statistics', 'doi',
  'faculty', 'subject_headings',
] as const;
export type EditableThesisField = (typeof EDITABLE_THESIS_FIELDS)[number];

/** ฟิลด์ที่ใช้สร้าง embedding ระดับเล่ม: ถ้าแก้ฟิลด์เหล่านี้ต้องสร้าง embedding ใหม่ */
export const EMBEDDING_SOURCE_FIELDS = ['title_th', 'title_en', 'major', 'resource_type', 'author', 'keywords', 'abstract_th', 'abstract_en'] as const;

/** ล้างช่องว่าง/อักขระพิเศษที่มักติดมาจาก Excel หรือ PDF */
export function cleanText(text: unknown): string | null {
  if (text === null || text === undefined) return null;
  const cleaned = String(text).replace(/[\r\n\t\xA0\u200B-\u200D\uFEFF]+/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned || null;
}

/** แยกรายชื่อผู้แต่งที่คั่นด้วย , / และ / and */
export function splitPeople(value: string | null | undefined): string[] {
  if (!value) return [];
  return value
    .split(/\s*,\s*|\s+และ\s+|\s+and\s+/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** แยกคำสืบค้นที่คั่นด้วย , หรือ ; */
export function splitKeywords(value: string | null | undefined): string[] {
  if (!value) return [];
  return Array.from(new Set(value.split(/[,;]/).map((s) => s.trim()).filter(Boolean)));
}

type EmbeddingSource = Partial<Record<(typeof EMBEDDING_SOURCE_FIELDS)[number], string | null>>;

/** ข้อความที่ใช้สร้าง embedding ระดับเล่ม (ต้องเหมือนกันทั้งตอนนำเข้าและตอนแก้ไข) */
export function buildThesisEmbeddingText(t: EmbeddingSource): string {
  // งานภาษาอังกฤษ (ไม่มีชื่อ/บทคัดย่อภาษาไทย) ใช้ภาษาอังกฤษแทน — งานภาษาไทยได้ข้อความเหมือนเดิมทุกตัวอักษร
  return `ชื่อเรื่อง: ${t.title_th || t.title_en || ''} \nสาขาวิชา/ประเภท: ${t.major ?? ''} ${t.resource_type ?? ''}\nผู้แต่ง: ${t.author ?? ''} \nคำสืบค้น: ${t.keywords ?? ''} \nบทคัดย่อ: ${t.abstract_th || t.abstract_en || ''}`;
}

const THAI_DIGITS = /[\u0E50-\u0E59]/g;

/**
 * ทำให้ปีที่พิมพ์เป็นเลข 4 หลักตามที่พิมพ์ในเล่ม: แปลงเลขไทย และตัด "พ.ศ."/"ค.ศ." ออก
 * ไม่แปลงปี ค.ศ. เป็น พ.ศ. (เล่มภาษาอังกฤษพิมพ์ปี ค.ศ. ให้เก็บตามนั้น)
 * ถ้าไม่พบปี 4 หลัก คืนค่าเดิม (ล้างช่องว่างแล้ว)
 */
export function normalizePublishYear(value: unknown): string | null {
  const text = cleanText(value);
  if (!text) return null;
  const arabic = text.replace(THAI_DIGITS, (d) => String(d.charCodeAt(0) - 0x0e50));
  const match = arabic.match(/(?:^|\D)(\d{4})(?:\D|$)/);
  if (!match) return text;
  return match[1];
}

/** ปีสำหรับเทียบ/เรียง: ปี ค.ศ. (ต่ำกว่า 2400) คิดเป็น พ.ศ. เพื่อให้ 2025 กับ 2568 อยู่ช่วงเดียวกัน */
export function comparableYear(value: string | number | null | undefined): number | null {
  const y = typeof value === 'number' ? value : Number((String(value ?? '').match(/\d{4}/) || [''])[0]);
  if (!y || isNaN(y)) return null;
  return y < 2400 ? y + 543 : y;
}

/** แปลงปี พ.ศ. → ค.ศ. (คืน null ถ้าไม่พบปี 4 หลัก) */
export function toGregorianYear(year: string | null | undefined): number | null {
  const match = (year || '').match(/\d{4}/);
  if (!match) return null;
  const y = Number(match[0]);
  return y > 2400 ? y - 543 : y;
}
