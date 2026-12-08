// app/cite/[id]/route.ts
// ดาวน์โหลดรายการอ้างอิงของวิทยานิพนธ์ 1 รายการ: /cite/123?format=ris | bibtex
// - RIS: นำเข้า EndNote, Zotero, Mendeley · BibTeX: LaTeX, JabRef, Zotero
// - ส่ง header Link rel="describes" ชี้กลับหน้ารายการ (FAIR Signposting)
import { getSiteUrl } from '../../lib/env';
import { CITATION_FORMATS, isCitationFormat, toCitations } from '../../lib/citation';
import { getPid } from '../../lib/pid';
import { RATE_LIMITS, enforceRateLimit } from '../../lib/rate-limit';
import { AppError } from '../../lib/errors';
import { landingPageUrl, linkHeader } from '../../lib/signposting';
import { getThesis } from '../../lib/thesis-repo';

export const dynamic = 'force-dynamic';

const text = (body: string, status: number) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    await enforceRateLimit(req, RATE_LIMITS.search);
    const { id } = await ctx.params;
    const format = new URL(req.url).searchParams.get('format') ?? 'ris';
    if (!isCitationFormat(format)) return text('format ต้องเป็น ris หรือ bibtex', 400);
    if (!/^[0-9A-Za-z-]{1,64}$/.test(id)) return text('ไม่พบรายการ', 404);

    const thesis = await getThesis(id);
    if (!thesis) return text('ไม่พบรายการ', 404);

    const siteUrl = getSiteUrl();
    const { mime, ext } = CITATION_FORMATS[format];
    // ?inline=1 = แสดงในเบราว์เซอร์ (ไม่บังคับดาวน์โหลด)
    const inline = new URL(req.url).searchParams.get('inline') === '1';
    return new Response(toCitations([thesis], format, siteUrl), {
      headers: {
        'Content-Type': inline ? 'text/plain; charset=utf-8' : `${mime}; charset=utf-8`,
        'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${getPid(thesis)}.${ext}"`,
        'Cache-Control': 'public, max-age=3600',
        'Access-Control-Allow-Origin': '*',
        Link: linkHeader([{ rel: 'describes', href: landingPageUrl(siteUrl, thesis.id), type: 'text/html' }]),
      },
    });
  } catch (err) {
    if (err instanceof AppError && err.status === 429) return text(err.message, 429);
    console.error('[cite]', err);
    return text('เกิดข้อผิดพลาดภายในระบบ', 500);
  }
}
