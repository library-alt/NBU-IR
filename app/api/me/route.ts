// app/api/me/route.ts
// ข้อมูลสมาชิกที่ล็อกอินอยู่ (หรือ null) — เรียกจากหน้าเว็บเพื่อแสดงปุ่มเข้าสู่ระบบ/เมนูผู้ใช้
import { NextResponse } from 'next/server';
import { getMember, toProfile } from '../../lib/member';
import { optionalEnv } from '../../lib/env';

export const dynamic = 'force-dynamic';

export async function GET() {
  // ยังไม่ได้ตั้งค่า Supabase: ถือว่าไม่ได้ล็อกอิน
  if (!optionalEnv('NEXT_PUBLIC_SUPABASE_URL') || !optionalEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY')) {
    return NextResponse.json({ user: null });
  }
  try {
    const { user } = await getMember();
    return NextResponse.json({ user: user ? toProfile(user) : null }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.warn('[me]', err instanceof Error ? err.message : err);
    return NextResponse.json({ user: null }, { headers: { 'Cache-Control': 'no-store' } });
  }
}
