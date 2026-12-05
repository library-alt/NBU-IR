// proxy.ts (Next.js 16: เดิมชื่อ middleware.ts)
// ด่านแรกของส่วนแอดมิน: หน้า /admin/* และ API /api/admin/* ต้องมี session ที่ลายเซ็นถูกต้อง
// (route ใต้ /api/admin ยังตรวจซ้ำเองด้วย assertAdmin)
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { ADMIN_COOKIE, verifySessionToken } from './app/lib/session';

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path === '/admin/login') return NextResponse.next();

  if (verifySessionToken(request.cookies.get(ADMIN_COOKIE)?.value)) return NextResponse.next();

  if (path.startsWith('/api/')) {
    return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบผู้ดูแล' }, { status: 401 });
  }
  const login = new URL('/admin/login', request.url);
  const response = NextResponse.redirect(login);
  // cookie เก่า/หมดอายุ/ถูกปลอม: ลบทิ้ง
  if (request.cookies.has(ADMIN_COOKIE)) response.cookies.delete(ADMIN_COOKIE);
  return response;
}

export const config = {
  matcher: ['/admin/:path*', '/api/admin/:path*'],
};
