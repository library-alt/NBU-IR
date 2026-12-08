// app/auth/callback/route.ts
// Google → Supabase → กลับมาที่นี่พร้อม ?code=... แลกเป็น session (เก็บใน cookie httpOnly) แล้วกลับไปหน้าเดิม
import { NextResponse } from 'next/server';
import { getMemberSupabase, safeNextPath } from '../../lib/member';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const next = safeNextPath(url.searchParams.get('next'));
  const target = (error?: string) =>
    new URL(error ? `${next}${next.includes('?') ? '&' : '?'}login_error=${error}` : next, url.origin);

  const code = url.searchParams.get('code');
  if (!code) {
    // ผู้ใช้กดยกเลิกที่หน้า Google หรือผู้ให้บริการแจ้งข้อผิดพลาด
    const reason = url.searchParams.get('error_description') || url.searchParams.get('error');
    if (reason) console.warn('[auth/callback]', reason.slice(0, 200));
    return NextResponse.redirect(target('cancelled'));
  }
  try {
    const supabase = await getMemberSupabase();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      console.warn('[auth/callback]', error.message);
      return NextResponse.redirect(target('failed'));
    }
    return NextResponse.redirect(target());
  } catch (err) {
    console.error('[auth/callback]', err);
    return NextResponse.redirect(target('failed'));
  }
}
