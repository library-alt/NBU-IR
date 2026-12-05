// app/lib/authority/normalize.ts
// การทำให้ชื่อ/ค่าหัวเรื่องเป็นมาตรฐาน (Authority Control) — ฟังก์ชันล้วน ไม่มี I/O
import type { AuthorityField } from '../../types/thesis';

export const AUTHORITY_FIELDS: AuthorityField[] = ['major', 'advisor', 'resource_type', 'education_level', 'research_type'];

export const AUTHORITY_FIELD_LABELS: Record<AuthorityField, string> = {
  major: 'สาขาวิชา',
  advisor: 'อาจารย์ที่ปรึกษา',
  resource_type: 'ประเภททรัพยากร',
  education_level: 'ระดับการศึกษา',
  research_type: 'ประเภทการวิจัย',
};

/** คอลัมน์ในตาราง theses ที่แต่ละ field ครอบคลุม */
export const AUTHORITY_COLUMNS: Record<AuthorityField, string[]> = {
  major: ['major'],
  advisor: ['advisor_1', 'advisor_2', 'advisor_3'],
  resource_type: ['resource_type'],
  education_level: ['education_level'],
  research_type: ['research_type'],
};

const THAI_ACADEMIC_TITLES = [
  'ผู้ช่วยศาสตราจารย์', 'รองศาสตราจารย์', 'ศาสตราจารย์เกียรติคุณ', 'ศาสตราจารย์', 'อาจารย์',
  'ผศ.', 'รศ.', 'ศ.', 'อ.', 'ดร.', 'ว่าที่ร้อยตรี', 'ว่าที่ ร.ต.',
  'นางสาว', 'นาย', 'นาง', 'น.ส.',
];
const EN_ACADEMIC_TITLES = /^(assoc\.?\s*prof\.?|asst\.?\s*prof\.?|associate professor|assistant professor|professor|prof\.?|dr\.?|mr\.?|mrs\.?|ms\.?|miss)\s*/i;

function collapseWhitespace(value: string): string {
  return value.replace(/[\r\n\t\xA0\u200B-\u200D\uFEFF]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** ตัดคำนำหน้าชื่อและตำแหน่งทางวิชาการออก (ทำซ้ำจนไม่เหลือ เช่น "ผศ.ดร. สมชาย") */
export function stripPersonTitles(name: string): string {
  let result = collapseWhitespace(name);
  let changed = true;
  while (changed && result) {
    changed = false;
    for (const title of THAI_ACADEMIC_TITLES) {
      if (result.startsWith(title) && result.length > title.length) {
        result = result.slice(title.length).trim();
        changed = true;
        break;
      }
    }
    const en = result.replace(EN_ACADEMIC_TITLES, '');
    if (en !== result) {
      result = en.trim();
      changed = true;
    }
  }
  return result;
}

/** รูปแบบที่ใช้บันทึก: ล้างช่องว่าง และตัดคำนำหน้าชื่อสำหรับอาจารย์ที่ปรึกษา */
export function cleanAuthorityValue(field: AuthorityField, value: string | null | undefined): string {
  if (!value) return '';
  const cleaned = collapseWhitespace(value);
  return field === 'advisor' ? stripPersonTitles(cleaned) : cleaned;
}

/**
 * คีย์สำหรับจับคู่: ไม่สนช่องว่าง เครื่องหมายวรรคตอน ตัวพิมพ์เล็ก-ใหญ่ และสระอำที่พิมพ์แยก (ํา)
 * ค่าที่ได้คีย์เดียวกันถือว่าเป็นรายการเดียวกันแน่นอน
 */
export function authorityKey(field: AuthorityField, value: string | null | undefined): string {
  return cleanAuthorityValue(field, value)
    .normalize('NFC')
    .replace(/ํา/g, 'ำ')
    .toLowerCase()
    .replace(/[\s.,;:!?'"`’‘“”()[\]{}\-–—_/\\]+/g, '');
}

export interface AuthorityRule {
  field: AuthorityField;
  variant: string;
  preferred: string;
}

export type AuthorityLookup = Map<string, string>;

export function buildAuthorityLookup(rules: AuthorityRule[]): Map<AuthorityField, AuthorityLookup> {
  const byField = new Map<AuthorityField, AuthorityLookup>();
  for (const rule of rules) {
    if (!byField.has(rule.field)) byField.set(rule.field, new Map());
    byField.get(rule.field)!.set(authorityKey(rule.field, rule.variant), rule.preferred);
  }
  return byField;
}

/** คืนค่ารูปแบบมาตรฐานของ value ตามกฎที่มี ถ้าไม่มีกฎ คืนค่าที่ล้างแล้ว (หรือ null ถ้าว่าง) */
export function resolveAuthority(
  lookup: Map<AuthorityField, AuthorityLookup>,
  field: AuthorityField,
  value: string | null | undefined,
): string | null {
  const cleaned = cleanAuthorityValue(field, value);
  if (!cleaned) return null;
  return lookup.get(field)?.get(authorityKey(field, cleaned)) ?? cleaned;
}
