// app/auth/login/route.ts
// เริ่มเข้าสู่ระบบสมาชิกด้วย Google: /auth/login?next=/favorites
// Supabase สร้างลิงก์ไปหน้า Google (แบบ PKCE: เก็บ code verifier ไว้ใน cookie) แล้วส่งผู้ใช้ไปที่นั่น
import { NextResponse } from 'next/server';
import { getMemberSupabase, isGoogleProviderEnabled, safeNextPath } from '../../lib/member';
import { RATE_LIMITS, enforceRateLimit } from '../../lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const next = safeNextPath(url.searchParams.get('next'));
  const back = (reason: string) => NextResponse.redirect(new URL(`${next}${next.includes('?') ? '&' : '?'}login_error=${reason}`, url.origin));
  try {
    await enforceRateLimit(req, RATE_LIMITS.memberAuth);
    // ยังไม่ได้เปิด Google ใน Supabase: แจ้งผู้ใช้ในหน้าเว็บ แทนการพาไปหน้า JSON error ของ Supabase
    if ((await isGoogleProviderEnabled()) === false) {
      console.warn('[auth/login] ยังไม่ได้เปิดผู้ให้บริการ Google ใน Supabase (Authentication → Sign In / Providers → Google)');
      return back('unavailable');
    }
    const supabase = await getMemberSupabase();
    const callback = new URL('/auth/callback', url.origin);
    callback.searchParams.set('next', next);
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: callback.toString(), skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
    });
    if (error || !data.url) {
      console.error('[auth/login]', error?.message ?? 'no url');
      return back('unavailable');
    }
    return NextResponse.redirect(data.url);
  } catch (err) {
    console.error('[auth/login]', err);
    return back(err instanceof Error && 'status' in err && err.status === 429 ? 'too_many' : 'unavailable');
  }
}
