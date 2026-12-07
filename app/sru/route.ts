// app/sru/route.ts
// SRU endpoint: https://<site>/sru?operation=searchRetrieve&version=1.1&query=title="..."
// ให้ MATRIX/Koha ค้นและดึงระเบียน MARCXML ไปลงรายการ (Cataloging → New from Z39.50/SRU)
// ข้อมูลเป็นข้อมูลสาธารณะชุดเดียวกับหน้าเว็บ/OAI-PMH (ใช้ anon key)
import { getSiteUrl } from '../lib/env';
import { getPublicSupabase } from '../lib/supabase';
import { RATE_LIMITS, enforceRateLimit } from '../lib/rate-limit';
import { AppError } from '../lib/errors';
import { handleSru, type SruSearchResult } from '../lib/sru/handler';
import type { MarcSource } from '../lib/marc';

export const dynamic = 'force-dynamic';

const SRU_COLUMNS = [
  'id', 'pid', 'doi', 'title_th', 'title_en', 'author', 'publish_year', 'education_level', 'major', 'resource_type',
  'abstract_th', 'abstract_en', 'advisor_1', 'advisor_2', 'advisor_3', 'keywords', 'call_number',
].join(', ');

async function search(filter: string, offset: number, limit: number): Promise<SruSearchResult> {
  let q = getPublicSupabase()
    .from('theses')
    .select(limit > 0 ? SRU_COLUMNS : 'id', { count: 'exact', head: limit === 0 })
    .or(filter);
  if (limit > 0) q = q.order('publish_year', { ascending: false, nullsFirst: false }).order('id', { ascending: false }).range(offset, offset + limit - 1);
  const { data, count, error } = await q;
  if (error) throw error;
  return { total: count ?? 0, rows: (limit > 0 ? data ?? [] : []) as unknown as MarcSource[] };
}

const xml = (body: string, status = 200) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/xml; charset=utf-8', 'Cache-Control': 'no-store' } });

async function handle(req: Request, params: URLSearchParams) {
  try {
    await enforceRateLimit(req, RATE_LIMITS.search);
    const siteUrl = getSiteUrl();
    const body = await handleSru(params, { search, siteUrl, host: new URL(siteUrl).host });
    // บันทึกทุกคำขอ (ดูใน Vercel Logs ค้น "[sru]") — ช่วยตรวจว่า MATRIX/Koha ส่งอะไรมา และได้ผลกี่รายการ
    const hits = body.match(/<numberOfRecords>(\d+)</)?.[1] ?? '-';
    const diag = body.match(/diagnostic\/1\/(\d+)/)?.[1];
    console.info(`[sru] ${params.toString()} hits=${hits}${diag ? ` diagnostic=${diag}` : ''} ua=${req.headers.get('user-agent') ?? '-'}`);
    return xml(body);
  } catch (err) {
    if (err instanceof AppError && err.status === 429) {
      console.warn(`[sru] rate limited: ${params.toString()}`);
      return xml('<?xml version="1.0"?><error>Too many requests</error>', 429);
    }
    console.error('[sru]', err);
    return xml('<?xml version="1.0"?><error>SRU internal error</error>', 500);
  }
}

export async function GET(req: Request) {
  return handle(req, new URL(req.url).searchParams);
}

export async function POST(req: Request) {
  const type = req.headers.get('content-type') || '';
  const params = type.includes('application/x-www-form-urlencoded') ? new URLSearchParams(await req.text()) : new URL(req.url).searchParams;
  return handle(req, params);
}
