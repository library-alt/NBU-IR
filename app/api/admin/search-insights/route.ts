// app/api/admin/search-insights/route.ts
// สรุปคำค้น: คำค้นยอดนิยม และคำค้นที่ไม่พบผลลัพธ์
import { NextResponse } from 'next/server';
import { assertAdmin } from '../../../lib/admin-auth';
import { handleRouteError } from '../../../lib/errors';
import { getSearchLogSummary } from '../../../lib/search-log';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    assertAdmin(req);
    const params = new URL(req.url).searchParams;
    const days = Math.min(3650, Math.max(1, Number(params.get('days')) || 30));
    const rows = await getSearchLogSummary(days, 500);
    if (rows === null) {
      return NextResponse.json({ error: 'ยังไม่ได้เปิดใช้การเก็บประวัติคำค้น กรุณารัน migration 20261205000007' }, { status: 503 });
    }
    return NextResponse.json({ days, rows });
  } catch (err) {
    return handleRouteError(err, 'admin/search-insights');
  }
}
