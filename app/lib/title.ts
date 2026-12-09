// app/lib/title.ts
// ชื่อเรื่องที่ใช้แสดงผล: งานภาษาอังกฤษไม่มีชื่อภาษาไทย จึงใช้ชื่ออังกฤษเป็นชื่อหลักแทน

type Titled = { title_th?: string | null; title_en?: string | null };

const trim = (v: string | null | undefined) => (v ?? '').replace(/\s+/g, ' ').trim();

/** งานที่มีแต่ชื่อภาษาอังกฤษ (ไม่มีชื่อภาษาไทย) */
export function isEnglishOnly(t: Titled): boolean {
  return !trim(t.title_th) && Boolean(trim(t.title_en));
}

/** ชื่อเรื่องหลัก: ชื่อไทย ถ้าไม่มีใช้ชื่ออังกฤษ */
export function displayTitle(t: Titled): string {
  return trim(t.title_th) || trim(t.title_en);
}

/** ชื่อเรื่องรอง (ชื่ออังกฤษ) — แสดงเฉพาะเมื่อมีชื่อไทยเป็นชื่อหลักอยู่แล้ว */
export function secondaryTitle(t: Titled): string | null {
  const th = trim(t.title_th);
  const en = trim(t.title_en);
  return th && en ? en : null;
}

/** ภาษาของตัวเล่ม (รหัส ISO 639-2) สำหรับ MARC 008/041 และ OAI dc:language */
export function thesisLanguage(t: Titled): 'tha' | 'eng' {
  return isEnglishOnly(t) ? 'eng' : 'tha';
}

/** attribute lang ของชื่อเรื่องหลัก */
export function displayTitleLang(t: Titled): 'th' | 'en' {
  return isEnglishOnly(t) ? 'en' : 'th';
}
