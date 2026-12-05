// app/api/suggest/route.ts
// คำแนะนำระหว่างพิมพ์ (Autocomplete): GET /api/suggest?q=ภาวะผู้
import { NextResponse } from 'next/server';
import { handleRouteError } from '../../lib/errors';
import { RATE_LIMITS, enforceRateLimit } from '../../lib/rate-limit';
import { getSuggestions } from '../../lib/search-log';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const q = (new URL(req.url).searchParams.get('q') || '').replace(/\s+/g, ' ').trim().slice(0, 100);
    if (q.length < 2) return NextResponse.json({ suggestions: [] });
    await enforceRateLimit(req, RATE_LIMITS.suggest);
    const suggestions = await getSuggestions(q, 8);
    return NextResponse.json(
      { suggestions },
      // แคชที่ CDN สั้นๆ: คนพิมพ์คำเดียวกันไม่ต้องถามฐานข้อมูลซ้ำ
      { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } },
    );
  } catch (err) {
    return handleRouteError(err, 'suggest');
  }
}
