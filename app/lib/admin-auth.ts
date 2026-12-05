// app/lib/admin-auth.ts
// ตรวจสถานะล็อกอินแอดมินจาก cookie เดียวกับที่ proxy.ts ใช้
// หมายเหตุ: กลไก session ปัจจุบันยังเป็นแบบเดิม (cookie ไม่มีลายเซ็น) ควรอัปเกรดในรอบงานด้านความปลอดภัย
import { AppError } from './errors';

export const ADMIN_COOKIE = 'admin_session';

export function isAdminRequest(req: Request): boolean {
  const cookie = req.headers.get('cookie') || '';
  return cookie.split(';').some((part) => {
    const [name, ...rest] = part.trim().split('=');
    return name === ADMIN_COOKIE && rest.join('=') === 'true';
  });
}

export function assertAdmin(req: Request): void {
  if (!isAdminRequest(req)) throw new AppError(401, 'กรุณาเข้าสู่ระบบผู้ดูแล');
}
