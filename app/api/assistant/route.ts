// app/api/assistant/route.ts
// ผู้ช่วย AI: ช่วยค้นหา (mode: search) / ตอบเรื่องการใช้ระบบ (mode: help) — ดู app/lib/assistant-server.ts
import { NextResponse } from 'next/server';
import { assistantHelp, assistantSearch } from '../../lib/assistant-server';
import { handleRouteError, readJson } from '../../lib/errors';
import { RATE_LIMITS, enforceRateLimit } from '../../lib/rate-limit';
import { assistantRequestSchema } from '../../lib/validation';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(req: Request) {
  try {
    const { mode, question } = assistantRequestSchema.parse(await readJson(req));
    await enforceRateLimit(req, RATE_LIMITS.assistant);
    return NextResponse.json(mode === 'search' ? await assistantSearch(question) : await assistantHelp(question));
  } catch (err) {
    return handleRouteError(err, 'assistant');
  }
}
