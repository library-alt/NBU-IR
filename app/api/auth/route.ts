// app/api/auth/route.ts
// เข้าสู่ระบบ/ออกจากระบบแอดมิน: cookie มีลายเซ็นและวันหมดอายุ (ดู lib/session.ts) + จำกัดการเดารหัสผ่าน
import { NextResponse } from 'next/server';
import { AppError, handleRouteError, readJson } from '../../lib/errors';
import { RATE_LIMITS, enforceRateLimit } from '../../lib/rate-limit';
import { ADMIN_COOKIE, SESSION_TTL_SECONDS, createSessionToken, passwordMatches, sessionSecret } from '../../lib/session';

export const dynamic = 'force-dynamic';

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/',
};

export async function POST(req: Request) {
  try {
    await enforceRateLimit(req, RATE_LIMITS.login);
    if (!sessionSecret()) throw new AppError(500, 'ระบบยังไม่ได้ตั้งค่ารหัสผ่านผู้ดูแล (ADMIN_PASSWORD)');
    const body = (await readJson(req)) as { password?: unknown } | null;
    if (!passwordMatches(body?.password)) throw new AppError(401, 'รหัสผ่านไม่ถูกต้อง');

    const response = NextResponse.json({ success: true });
    response.cookies.set(ADMIN_COOKIE, createSessionToken(), { ...cookieOptions, maxAge: SESSION_TTL_SECONDS });
    return response;
  } catch (err) {
    return handleRouteError(err, 'auth');
  }
}

/** ออกจากระบบ */
export async function DELETE() {
  const response = NextResponse.json({ success: true });
  response.cookies.set(ADMIN_COOKIE, '', { ...cookieOptions, maxAge: 0 });
  return response;
}
