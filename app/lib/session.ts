// app/lib/session.ts
// session ของแอดมินแบบ cookie ที่มีลายเซ็น (HMAC-SHA256) — ปลอม/แก้ค่าไม่ได้ และหมดอายุเอง
// ใช้ได้ทั้งใน proxy.ts และ route handler (Next.js 16: proxy รันบน Node.js runtime)
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const ADMIN_COOKIE = 'admin_session';
/** อายุ session (วินาที) */
export const SESSION_TTL_SECONDS = 60 * 60 * 8;

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : undefined;
}

/**
 * กุญแจเซ็น session: ใช้ ADMIN_SESSION_SECRET ถ้าตั้งไว้ (แนะนำ)
 * ไม่งั้นสร้างจาก ADMIN_PASSWORD — เปลี่ยนรหัสผ่านแล้ว session เดิมทั้งหมดจะใช้ไม่ได้ทันที
 */
export function sessionSecret(): Buffer | null {
  const secret = env('ADMIN_SESSION_SECRET');
  if (secret) return createHash('sha256').update(`nbu-ir:session-secret:${secret}`).digest();
  const password = env('ADMIN_PASSWORD');
  if (password) return createHash('sha256').update(`nbu-ir:session-password:${password}`).digest();
  return null;
}

function sign(payload: string, secret: Buffer): string {
  return createHmac('sha256', secret).update(`admin.${payload}`).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** สร้างค่า cookie: <หมดอายุ (unix วินาที)>.<nonce>.<ลายเซ็น> */
export function createSessionToken(nowMs = Date.now(), secret = sessionSecret()): string {
  if (!secret) throw new Error('ยังไม่ได้ตั้งค่า ADMIN_PASSWORD');
  const payload = `${Math.floor(nowMs / 1000) + SESSION_TTL_SECONDS}.${randomBytes(12).toString('base64url')}`;
  return `${payload}.${sign(payload, secret)}`;
}

export function verifySessionToken(token: string | undefined | null, nowMs = Date.now(), secret = sessionSecret()): boolean {
  if (!token || !secret) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [exp, nonce, signature] = parts;
  if (!/^\d+$/.test(exp) || !nonce) return false;
  if (Number(exp) * 1000 <= nowMs) return false;
  return safeEqual(signature, sign(`${exp}.${nonce}`, secret));
}

/** เทียบรหัสผ่านแบบเวลาคงที่ (กันการเดารหัสจากเวลาตอบกลับ) */
export function passwordMatches(input: unknown): boolean {
  const expected = env('ADMIN_PASSWORD');
  if (!expected || typeof input !== 'string' || !input) return false;
  const a = createHash('sha256').update(input).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

/** อ่านค่า cookie จาก header (สำหรับ Request ทั่วไปที่ไม่ใช่ NextRequest) */
export function readCookie(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return undefined;
}
