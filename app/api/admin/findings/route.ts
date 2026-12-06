// app/api/admin/findings/route.ts
// ข้อค้นพบสำคัญของงานวิจัย (AI สกัดจากบทคัดย่อ/บทสรุป)
//  GET  → สถานะทั้งคลัง + ตัวอย่างผลล่าสุด | GET ?id= → ข้อค้นพบของเล่มเดียว
//  POST { action: 'batch', limit, skipIds } → สกัดเล่มที่รอสกัดทีละชุด
//  POST { action: 'one', id }               → สกัด (ใหม่) เฉพาะเล่ม
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { assertAdmin } from '../../../lib/admin-auth';
import { handleRouteError, readJson } from '../../../lib/errors';
import { extractAndSaveFindings, extractPendingBatch, getFindingsStatus, getThesisFindings, recentFindings } from '../../../lib/findings-server';
import { idSchema } from '../../../lib/validation';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const postSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('batch'),
    limit: z.number().int().min(1).max(10).optional().default(6),
    skipIds: z.array(idSchema).max(500).optional().default([]),
  }),
  z.object({ action: z.literal('one'), id: idSchema }),
]);

export async function GET(req: Request) {
  try {
    assertAdmin(req);
    const id = new URL(req.url).searchParams.get('id');
    if (id) return NextResponse.json(await getThesisFindings(idSchema.parse(id)));
    const [status, recent] = await Promise.all([getFindingsStatus(), recentFindings(10)]);
    return NextResponse.json({ status, recent });
  } catch (err) {
    return handleRouteError(err, 'admin/findings:get');
  }
}

export async function POST(req: Request) {
  try {
    assertAdmin(req);
    const body = postSchema.parse(await readJson(req));
    if (body.action === 'one') {
      return NextResponse.json({ findings: await extractAndSaveFindings(body.id) });
    }
    const results = await extractPendingBatch(body.limit, body.skipIds);
    return NextResponse.json({ results, status: await getFindingsStatus() });
  } catch (err) {
    return handleRouteError(err, 'admin/findings:post');
  }
}
