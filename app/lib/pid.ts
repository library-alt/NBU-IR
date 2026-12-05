// app/lib/pid.ts
// Persistent Identifier (PID) ของแต่ละรายการ เช่น NBU-IR-000123
// ค่า PID จริงถูกกำหนดและล็อกไว้ในฐานข้อมูลโดย trigger (ดู supabase/migrations) ไฟล์นี้ใช้แสดงผล/แปลงกลับ

export const PID_PREFIX = 'NBU-IR';
const PID_PATTERN = new RegExp(`^${PID_PREFIX}-(\\d+)$`, 'i');

/** สร้าง PID จาก id (ต้องตรงกับฟังก์ชัน public.thesis_default_pid ในฐานข้อมูล) */
export function formatPid(id: string | number): string {
  const s = String(id);
  return `${PID_PREFIX}-${s.length < 6 ? s.padStart(6, '0') : s}`;
}

/** ดึง id จาก PID รูปแบบมาตรฐาน (คืน null ถ้าไม่ใช่รูปแบบนี้) */
export function parsePid(pid: string): string | null {
  const match = decodeURIComponent(pid).trim().match(PID_PATTERN);
  return match ? String(Number(match[1])) : null;
}

export function getPid(thesis: { id: string | number; pid?: string | null }): string {
  return thesis.pid || formatPid(thesis.id);
}

/** URL ถาวรสำหรับอ้างอิง (ใช้ในบรรณานุกรม, OAI-PMH, QR code) */
export function persistentUrl(siteUrl: string, thesis: { id: string | number; pid?: string | null }): string {
  return `${siteUrl.replace(/\/+$/, '')}/pid/${encodeURIComponent(getPid(thesis))}`;
}

/** แปลง DOI ให้อยู่ในรูป URL (https://doi.org/...) */
export function doiUrl(doi: string | null | undefined): string | null {
  if (!doi) return null;
  const bare = doi.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '');
  return /^10\.\d{4,9}\/\S+$/.test(bare) ? `https://doi.org/${bare}` : null;
}
