// app/auth/logout/route.ts
// ออกจากระบบสมาชิก (POST เท่านั้น — กันเว็บอื่นสั่งออกจากระบบด้วยลิงก์/รูปภาพ)
import { NextResponse } from 'next/server';
import { assertSameOrigin, getMemberSupabase } from '../../lib/member';
import { handleRouteError } from '../../lib/errors';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const supabase = await getMemberSupabase();
    // scope local: ออกเฉพาะอุปกรณ์นี้ (ไม่เตะเครื่องอื่นของผู้ใช้)
    await supabase.auth.signOut({ scope: 'local' });
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleRouteError(err, 'auth/logout');
  }
}
