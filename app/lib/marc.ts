// app/lib/marc.ts
// แปลงข้อมูลงานวิจัยเป็นระเบียน MARC 21 (บรรณานุกรม) สำหรับนำเข้าระบบห้องสมุดอัตโนมัติ (MATRIX / Koha)
// ฟังก์ชันล้วน ไม่มี I/O ใช้ได้ทั้งฝั่งเซิร์ฟเวอร์และเบราว์เซอร์ (สร้างไฟล์ในเบราว์เซอร์ จึงไม่ติดขีดจำกัดขนาดคำตอบ)
//
// รูปแบบอิงระเบียนวิทยานิพนธ์ที่ห้องสมุดลงรายการไว้ใน MATRIX: UTF-8, เลขเรียกใน 090, 942 $c RE
// เพิ่มสิ่งที่ระเบียนเดิมไม่มี: ชื่อภาษาอังกฤษ (246), หมายเหตุวิทยานิพนธ์ (502), บทคัดย่อ (520),
// คำสำคัญ (653), อาจารย์ที่ปรึกษา (700), ลิงก์คลังปัญญา (856) และรหัสถาวร (035) ไว้จับคู่ตอนนำเข้าซ้ำ
// ไม่สร้างระเบียนตัวเล่ม (952) — ห้องสมุดจัดการตัวเล่ม/บาร์โค้ดเองใน MATRIX

import { escapeXml } from './oai/xml';
import { doiUrl, getPid, persistentUrl } from './pid';
import { thesisLanguage } from './title';
import { splitKeywords, splitPeople, splitSubjectHeadings, toGregorianYear } from './thesis';
import { parseDegree } from './degree';

export { parseDegree };

export interface MarcSubfield { code: string; value: string }
export interface MarcControlField { tag: string; value: string }
export interface MarcDataField { tag: string; ind1: string; ind2: string; subfields: MarcSubfield[] }
export type MarcField = MarcControlField | MarcDataField;
export interface MarcRecord { leader: string; fields: MarcField[] }

export interface MarcSource {
  id: string | number;
  pid?: string | null;
  doi?: string | null;
  created_at?: string | null;
  title_th?: string | null;
  title_en?: string | null;
  author?: string | null;
  publish_year?: string | null;
  education_level?: string | null;
  major?: string | null;
  resource_type?: string | null;
  abstract_th?: string | null;
  abstract_en?: string | null;
  advisor_1?: string | null;
  advisor_2?: string | null;
  advisor_3?: string | null;
  keywords?: string | null;
  subject_headings?: string | null;
  call_number?: string | null;
}

export interface MarcOptions {
  /** URL หลักของเว็บ (ใช้สร้างลิงก์ถาวรใน 856) */
  siteUrl: string;
  /** รหัสหน่วยงานผู้ลงรายการ (040) */
  agency?: string;
  /** ประเภทรายการของ Koha (942 $c) */
  itemType?: string;
  /** แหล่งการจัดหมวด (942 $2) */
  classSource?: string;
  /** วันที่สร้างระเบียน (008/00-05) ค่าเริ่มต้น = วันนี้ */
  now?: Date;
}

export const MARC_DEFAULTS = { agency: 'NBU', itemType: 'RE', classSource: 'lcc' } as const;
export const UNIVERSITY = 'มหาวิทยาลัยนอร์ทกรุงเทพ';
const PLACE = 'กรุงเทพฯ';
/** ป้ายกำกับใน 035 สำหรับให้ Koha จับคู่ระเบียนเดิม */
export const MARC_ID_PREFIX = '(NBU-IR)';

// ISO 2709: ความยาวฟิลด์สูงสุด 9,999 ไบต์ — เผื่อที่ให้ตัวบ่งชี้และรหัสฟิลด์ย่อย
const MAX_FIELD_BYTES = 9000;

const encoder = new TextEncoder();
const byteLength = (s: string) => encoder.encode(s).length;

/** ล้างอักขระควบคุม (รวมตัวคั่นของ MARC) และช่องว่างซ้อน */
function clean(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F\u200B\uFEFF]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** ตัดข้อความให้ไม่เกินจำนวนไบต์ (UTF-8) โดยไม่ตัดกลางตัวอักษร */
function truncateBytes(value: string, max: number): string {
  if (byteLength(value) <= max) return value;
  const chars = Array.from(value);
  let out = '';
  let size = byteLength('…');
  for (const ch of chars) {
    const n = byteLength(ch);
    if (size + n > max) break;
    out += ch;
    size += n;
  }
  return `${out.trimEnd()}…`;
}

/** ปีตามที่พิมพ์ในเล่ม (พ.ศ. สำหรับเล่มไทย, ค.ศ. ถ้าเล่มพิมพ์ปี ค.ศ.) — ใช้ใน 260 $c และ 502 $d */
function printedYear(year: string | null | undefined): string | null {
  return (year || '').match(/\d{4}/)?.[0] ?? null;
}

/** แยกเลขเรียก "ดน ปร.ด.พธท ห735ก 2568" → $a "ดน ปร.ด.พธท" $b "ห735ก 2568" (เลขผู้แต่ง + ปี) */
export function splitCallNumber(value: string | null | undefined): MarcSubfield[] {
  const text = clean(value);
  if (!text) return [];
  const parts = text.split(' ');
  const yearAt = /^\d{4}$/.test(parts[parts.length - 1]) ? parts.length - 1 : -1;
  // ส่วน $b = เลขผู้แต่ง (cutter) [+ ปี]: คำก่อนปี (หรือคำสุดท้าย) ที่มีทั้งตัวอักษรและตัวเลข
  const cutterAt = yearAt > 0 ? yearAt - 1 : parts.length - 1;
  if (parts.length < 2 || cutterAt < 1 || !/\d/.test(parts[cutterAt]) || !/\p{L}/u.test(parts[cutterAt])) {
    return [{ code: 'a', value: text }];
  }
  return [
    { code: 'a', value: parts.slice(0, cutterAt).join(' ') },
    { code: 'b', value: parts.slice(cutterAt).join(' ') },
  ];
}

function dataField(tag: string, ind1: string, ind2: string, subfields: (MarcSubfield | null | false)[]): MarcDataField | null {
  const subs = subfields.filter((s): s is MarcSubfield => Boolean(s && s.value));
  if (subs.length === 0) return null;
  return { tag, ind1, ind2, subfields: subs };
}

const sub = (code: string, value: string | null | undefined): MarcSubfield | null => {
  const v = clean(value);
  return v ? { code, value: v } : null;
};

/** 008 สำหรับหนังสือ/วิทยานิพนธ์ (40 ตัวอักษร) */
function field008(now: Date, yearCe: number | null, lang: 'tha' | 'eng' = 'tha'): string {
  const yymmdd = `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const value =
    yymmdd + // 00-05 วันที่สร้างระเบียน
    (yearCe ? 's' : 'n') + // 06 ประเภทวันที่
    (yearCe ? String(yearCe) : 'uuuu') + '    ' + // 07-14 ปี
    'th ' + // 15-17 สถานที่พิมพ์
    '    ' + // 18-21 ภาพประกอบ
    ' ' + // 22 กลุ่มผู้ใช้
    ' ' + // 23 รูปแบบ
    'm   ' + // 24-27 ลักษณะเนื้อหา: m = วิทยานิพนธ์
    ' ' + '0' + '0' + '0' + ' ' + '0' + ' ' + // 28-34
    lang + // 35-37 ภาษา
    ' ' + 'd'; // 38-39
  return value;
}

/** แปลงงานวิจัย 1 เล่มเป็นระเบียน MARC 21 */
function thesisNote(t: MarcSource, yearBe: string | null): MarcField | null {
  const type = clean(t.resource_type);
  const major = clean(t.major);
  const { degree, discipline } = parseDegree(major);
  if (degree) {
    return dataField('502', ' ', ' ', [
      sub('b', degree),
      sub('c', UNIVERSITY),
      yearBe ? sub('d', yearBe) : null,
      discipline ? sub('g', discipline) : null,
    ]);
  }
  if (!type && !major) return null;
  return dataField('502', ' ', ' ', [
    sub('a', `${type || 'วิทยานิพนธ์'}${major ? ` (${major})` : ''}--${UNIVERSITY}${yearBe ? `, ${yearBe}` : ''}`),
  ]);
}

export function thesisToMarc(t: MarcSource, options: MarcOptions): MarcRecord {
  const agency = options.agency || MARC_DEFAULTS.agency;
  const itemType = options.itemType || MARC_DEFAULTS.itemType;
  const classSource = options.classSource || MARC_DEFAULTS.classSource;
  const yearCe = toGregorianYear(t.publish_year);
  const yearBe = printedYear(t.publish_year);
  const authors = splitPeople(t.author).map(clean).filter(Boolean);
  const titleTh = clean(t.title_th);
  const titleEn = clean(t.title_en);
  const major = clean(t.major);
  const pid = getPid(t);
  const doi = doiUrl(t.doi);
  const lang = thesisLanguage(t);
  // งานภาษาอังกฤษ: ข้ามคำนำหน้านาม A/An/The ตอนเรียง (245 ตัวบ่งชี้ที่ 2)
  const mainTitle = titleTh || titleEn;
  const nonFiling = !titleTh && titleEn ? (/^(the|an|a)\s/i.exec(titleEn)?.[0].length ?? 0) : 0;

  const fields: (MarcField | null)[] = [
    { tag: '008', value: field008(options.now ?? new Date(), yearCe, lang) },
    doi ? dataField('024', '7', ' ', [sub('a', clean(t.doi)), sub('2', 'doi')]) : null,
    dataField('035', ' ', ' ', [sub('a', `${MARC_ID_PREFIX}${pid}`)]),
    dataField('040', ' ', ' ', [sub('a', agency), sub('b', 'tha'), sub('c', agency)]),
    dataField('041', '0', ' ', [sub('a', lang), lang === 'tha' && clean(t.abstract_en) ? sub('b', 'eng') : null, lang === 'eng' && clean(t.abstract_th) ? sub('b', 'tha') : null]),
    dataField('090', ' ', ' ', splitCallNumber(t.call_number)),
    authors[0] ? dataField('100', '0', ' ', [sub('a', authors[0])]) : null,
    dataField('245', authors.length > 0 ? '1' : '0', String(nonFiling), [
      sub('a', mainTitle ? `${mainTitle}${authors.length > 0 ? ' /' : '.'}` : null),
      authors.length > 0 ? sub('c', `${authors.join(', ')}.`) : null,
    ]),
    titleTh && titleEn ? dataField('246', '3', '1', [sub('a', titleEn)]) : null,
    dataField('260', ' ', ' ', [
      sub('a', `${PLACE} :`),
      sub('b', `${major ? `${major} ` : ''}${UNIVERSITY}${yearBe ? ',' : '.'}`),
      yearBe ? sub('c', `${yearBe}.`) : null,
    ]),
    // หมายเหตุวิทยานิพนธ์ (502) แบบแยกช่องย่อย ตรงกับที่ ThaiLIS/TDC ใช้:
    // $b ชื่อปริญญา, $c สถาบัน, $d ปี, $g สาขาวิชา — ถ้าแยกจากชื่อหลักสูตรไม่ได้ ใช้ $a ข้อความเดียว
    thesisNote(t, yearBe),
    dataField('520', '3', ' ', [sub('a', truncateBytes(clean(t.abstract_th), MAX_FIELD_BYTES))]),
    dataField('520', '3', ' ', [sub('a', truncateBytes(clean(t.abstract_en), MAX_FIELD_BYTES))]),
    // หัวเรื่อง: 650 _7 $a แบบเดียวกับ ThaiLIS/TDC (แมปเป็น DC.Subject.ThaSH)
    ...splitSubjectHeadings(t.subject_headings).map((h) => dataField('650', ' ', '7', [sub('a', h)])),
    ...splitKeywords(t.keywords).map((kw) => dataField('653', ' ', ' ', [sub('a', kw)])),
    ...authors.slice(1).map((name) => dataField('700', '0', ' ', [sub('a', name)])),
    ...[t.advisor_1, t.advisor_2, t.advisor_3].map((name) => dataField('700', '0', ' ', [sub('a', name), sub('e', 'อาจารย์ที่ปรึกษา')])),
    dataField('856', '4', '0', [
      sub('u', persistentUrl(options.siteUrl, t)),
      sub('y', 'ดูรายละเอียดและฉบับเต็มที่คลังปัญญา NBU-IR'),
    ]),
    dataField('942', ' ', ' ', [sub('2', classSource), sub('c', itemType)]),
  ];

  // 700 ของอาจารย์ที่ปรึกษาที่ไม่มีชื่อจะเหลือแค่ $e → ตัดทิ้ง
  const kept = fields.filter((f): f is MarcField => {
    if (!f) return false;
    if ('subfields' in f && f.tag === '700') return f.subfields.some((s) => s.code === 'a');
    return true;
  });
  return { leader: leaderFor(0, 0), fields: kept };
}

// ---- ISO 2709 (.mrc) ----

const FT = '\u001E'; // field terminator
const RT = '\u001D'; // record terminator
const SD = '\u001F'; // subfield delimiter

function leaderFor(recordLength: number, baseAddress: number): string {
  // 05 n = ใหม่, 06 a = สิ่งพิมพ์, 07 m = monograph, 09 a = UCS/Unicode, 17 7 = ระดับย่อ, 18 i = ISBD
  return `${String(recordLength).padStart(5, '0')}nam a22${String(baseAddress).padStart(5, '0')}7i 4500`;
}

function fieldData(f: MarcField): string {
  if ('value' in f) return f.value + FT;
  return f.ind1 + f.ind2 + f.subfields.map((s) => SD + s.code + s.value).join('') + FT;
}

/** ระเบียนเดียวเป็น ISO 2709 (ความยาว/ตำแหน่งคิดเป็นไบต์ UTF-8) */
export function toIso2709(record: MarcRecord): Uint8Array {
  const datas = record.fields.map(fieldData);
  let offset = 0;
  const directory = record.fields.map((f, i) => {
    const len = byteLength(datas[i]);
    const entry = f.tag + String(len).padStart(4, '0') + String(offset).padStart(5, '0');
    offset += len;
    return entry;
  }).join('') + FT;
  const baseAddress = 24 + byteLength(directory);
  const recordLength = baseAddress + offset + 1;
  return encoder.encode(leaderFor(recordLength, baseAddress) + directory + datas.join('') + RT);
}

/** หลายระเบียนต่อกันเป็นไฟล์ .mrc เดียว */
export function toIso2709File(records: MarcRecord[]): Uint8Array {
  const parts = records.map(toIso2709);
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

// ---- MARCXML ----

function recordXml(record: MarcRecord): string {
  const iso = toIso2709(record);
  const leader = new TextDecoder().decode(iso.slice(0, 24));
  const body = record.fields.map((f) => {
    if ('value' in f) return `<controlfield tag="${f.tag}">${escapeXml(f.value)}</controlfield>`;
    const subs = f.subfields.map((s) => `<subfield code="${s.code}">${escapeXml(s.value)}</subfield>`).join('');
    return `<datafield tag="${f.tag}" ind1="${f.ind1}" ind2="${f.ind2}">${subs}</datafield>`;
  }).join('\n    ');
  return `  <record>\n    <leader>${leader}</leader>\n    ${body}\n  </record>`;
}

/** ระเบียนเดียวเป็น MARCXML (มี namespace ของตัวเอง) — ใช้ใน recordData ของ SRU */
export function toMarcXmlRecord(record: MarcRecord): string {
  return recordXml(record).trim().replace(/^<record>/, '<record xmlns="http://www.loc.gov/MARC21/slim">');
}

export function toMarcXml(records: MarcRecord[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<collection xmlns="http://www.loc.gov/MARC21/slim">\n${records.map(recordXml).join('\n')}\n</collection>\n`;
}

// ---- แสดงผลแบบ MARC mnemonic (ให้บรรณารักษ์ตรวจ) ----

export function toMarcText(record: MarcRecord): string {
  const leader = new TextDecoder().decode(toIso2709(record).slice(0, 24));
  const lines = [`=LDR  ${leader}`];
  for (const f of record.fields) {
    if ('value' in f) lines.push(`=${f.tag}  ${f.value}`);
    else {
      const ind = (c: string) => (c === ' ' ? '\\' : c);
      lines.push(`=${f.tag}  ${ind(f.ind1)}${ind(f.ind2)}${f.subfields.map((s) => `$${s.code}${s.value}`).join('')}`);
    }
  }
  return lines.join('\n');
}
