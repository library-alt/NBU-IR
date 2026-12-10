// app/api/ask/route.ts
// ถามจากงานวิจัยหลายเรื่อง (แบบ Consensus) — ดู app/lib/ask-server.ts
import { NextResponse } from 'next/server';
import { askResearch } from '../../lib/ask-server';
import { handleRouteError, readJson } from '../../lib/errors';
import { RATE_LIMITS, enforceRateLimit } from '../../lib/rate-limit';
import { askRequestSchema } from '../../lib/validation';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const { question } = askRequestSchema.parse(await readJson(req));
    await enforceRateLimit(req, RATE_LIMITS.ask);
    return NextResponse.json(await askResearch(question));
  } catch (err) {
    return handleRouteError(err, 'ask');
  }
}
