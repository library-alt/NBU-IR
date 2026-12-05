// app/lib/admin-auth.ts
// ตรวจสถานะล็อกอินแอดมินจาก cookie ที่มีลายเซ็น (ดู session.ts)
// ทุก route ใต้ /api/admin ต้องเรียก assertAdmin เอง แม้ proxy.ts จะตรวจให้อีกชั้นแล้วก็ตาม
import { AppError } from './errors';
import { ADMIN_COOKIE, readCookie, verifySessionToken } from './session';

export { ADMIN_COOKIE };

export function isAdminRequest(req: Request): boolean {
  return verifySessionToken(readCookie(req.headers.get('cookie'), ADMIN_COOKIE));
}

export function assertAdmin(req: Request): void {
  if (!isAdminRequest(req)) throw new AppError(401, 'กรุณาเข้าสู่ระบบผู้ดูแล');
}
