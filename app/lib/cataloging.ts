// app/lib/cataloging.ts
// สถิติการลงรายการ (วันที่เพิ่มหรือแก้ไขรายการในระบบ) — ฟังก์ชันล้วน ทดสอบได้
// วันที่ทั้งหมดคิดตามเวลาประเทศไทย (UTC+7)

export const CATALOGING_BASES = ['created', 'updated'] as const;
export type CatalogingBasis = (typeof CATALOGING_BASES)[number];

export const CATALOGING_BASIS_LABELS: Record<CatalogingBasis, string> = {
  created: 'ลงรายการใหม่',
  updated: 'แก้ไขล่าสุด',
};

/** จำนวนวันสูงสุดต่อการเรียกดู 1 ครั้ง */
export const MAX_RANGE_DAYS = 1100;

export interface CatalogingRow {
  id: string | number;
  title_th: string | null;
  title_en: string | null;
  author: string | null;
  resource_type: string | null;
  education_level: string | null;
  major: string | null;
  faculty?: string | null;
  call_number?: string | null;
  created_at: string | null;
  updated_at?: string | null;
}

export interface NameCount {
  name: string;
  count: number;
}

export interface CatalogingSummary {
  total: number;
  /** จำนวนวันในช่วงที่เลือก */
  days: number;
  /** วันที่มีการลงรายการ */
  activeDays: number;
  perDay: NameCount[];
  perMonth: NameCount[];
  byResourceType: NameCount[];
  byLevel: NameCount[];
  byFaculty: NameCount[];
  byMajor: NameCount[];
}

const UNSPECIFIED = 'ไม่ได้ระบุ';
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;
const BKK_OFFSET_MS = 7 * 3_600_000;

/** "YYYY-MM-DD" ที่ถูกต้องตามปฏิทินหรือไม่ */
export function isIsoDay(value: string): boolean {
  if (!ISO_DAY.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** วันตามเวลาไทยของ timestamp → "YYYY-MM-DD" */
export function bangkokDay(iso: string): string {
  return new Date(new Date(iso).getTime() + BKK_OFFSET_MS).toISOString().slice(0, 10);
}

/** วันนี้ตามเวลาไทย */
export function todayBangkok(now = new Date()): string {
  return bangkokDay(now.toISOString());
}

/** ช่วงวันที่ (เวลาไทย รวมทั้งวันแรกและวันสุดท้าย) → ช่วง timestamp แบบ UTC สำหรับกรอง [start, end) */
export function bangkokRange(from: string, to: string): { start: string; end: string; days: number } {
  if (!isIsoDay(from) || !isIsoDay(to)) throw new RangeError('รูปแบบวันที่ต้องเป็น YYYY-MM-DD');
  const startMs = Date.parse(`${from}T00:00:00Z`) - BKK_OFFSET_MS;
  const endMs = Date.parse(`${to}T00:00:00Z`) - BKK_OFFSET_MS + DAY_MS;
  if (endMs <= startMs) throw new RangeError('วันที่เริ่มต้นต้องไม่เกินวันที่สิ้นสุด');
  const days = Math.round((endMs - startMs) / DAY_MS);
  if (days > MAX_RANGE_DAYS) throw new RangeError(`เลือกช่วงได้ไม่เกิน ${MAX_RANGE_DAYS} วันต่อครั้ง`);
  return { start: new Date(startMs).toISOString(), end: new Date(endMs).toISOString(), days };
}

function tally(values: (string | null | undefined)[]): NameCount[] {
  const counts = new Map<string, number>();
  for (const v of values) {
    const name = v?.replace(/\s+/g, ' ').trim() || UNSPECIFIED;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'th'));
}

/** timestamp ที่ใช้นับตามเกณฑ์ (แก้ไขล่าสุด: ถ้าไม่มี updated_at ใช้วันที่สร้าง) */
export function basisTimestamp(row: CatalogingRow, basis: CatalogingBasis): string | null {
  return basis === 'updated' ? row.updated_at || row.created_at : row.created_at;
}

/** สรุปจำนวนตามวัน เดือน ประเภท ระดับ คณะ และสาขา (เรียงวัน/เดือนจากเก่าไปใหม่) */
export function summarizeCataloging(rows: CatalogingRow[], basis: CatalogingBasis, days: number): CatalogingSummary {
  const dayKeys = rows.map((r) => {
    const ts = basisTimestamp(r, basis);
    return ts ? bangkokDay(ts) : null;
  });
  const byDate = (a: NameCount, b: NameCount) => a.name.localeCompare(b.name);
  const perDay = tally(dayKeys.filter((d): d is string => Boolean(d))).sort(byDate);
  const perMonth = tally(dayKeys.filter((d): d is string => Boolean(d)).map((d) => d.slice(0, 7))).sort(byDate);
  return {
    total: rows.length,
    days,
    activeDays: perDay.length,
    perDay,
    perMonth,
    byResourceType: tally(rows.map((r) => r.resource_type)),
    byLevel: tally(rows.map((r) => r.education_level)),
    byFaculty: tally(rows.map((r) => r.faculty)),
    byMajor: tally(rows.map((r) => r.major)),
  };
}

const THAI_MONTHS_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

/** "2026-12-13" → "13 ธ.ค. 2569" */
export function thaiDayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return `${d} ${THAI_MONTHS_SHORT[m - 1]} ${y + 543}`;
}

/** "2026-12" → "ธ.ค. 2569" */
export function thaiMonthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${THAI_MONTHS_SHORT[m - 1]} ${y + 543}`;
}

/** timestamp → "13 ธ.ค. 2569 14:05" (เวลาไทย) */
export function thaiDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const local = new Date(new Date(iso).getTime() + BKK_OFFSET_MS).toISOString();
  return `${thaiDayLabel(local.slice(0, 10))} ${local.slice(11, 16)}`;
}

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  // กันสูตรใน Excel (CSV injection) และใส่เครื่องหมายคำพูดเมื่อจำเป็น
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** CSV ของรายการ (มี BOM ให้ Excel อ่านภาษาไทยถูกต้อง) */
export function catalogingCsv(rows: CatalogingRow[], basis: CatalogingBasis, siteUrl: string): string {
  const header = ['ลำดับ', CATALOGING_BASIS_LABELS[basis], 'ชื่อเรื่อง', 'ชื่อเรื่อง (EN)', 'ผู้แต่ง', 'ประเภททรัพยากร', 'ระดับการศึกษา', 'คณะ', 'หลักสูตร/สาขาวิชา', 'เลขเรียก', 'ลิงก์'];
  const lines = rows.map((r, i) => [
    i + 1, thaiDateTime(basisTimestamp(r, basis)), r.title_th, r.title_en, r.author, r.resource_type, r.education_level,
    r.faculty, r.major, r.call_number, `${siteUrl.replace(/\/$/, '')}/thesis/${r.id}`,
  ].map(csvCell).join(','));
  return '﻿' + [header.map(csvCell).join(','), ...lines].join('\r\n');
}
