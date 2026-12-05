// app/oai/route.ts
// OAI-PMH 2.0 endpoint: https://<site>/oai?verb=Identify
// ให้ระบบภายนอก (ThaiLIS, BASE, Google Scholar, OpenAIRE ฯลฯ) เก็บเกี่ยว metadata แบบ Dublin Core
import { getSiteUrl } from '../lib/env';
import { handleOaiRequest } from '../lib/oai/handler';

export const dynamic = 'force-dynamic';

function baseUrl(): string {
  return `${getSiteUrl()}/oai`;
}

export async function GET(req: Request) {
  return handleOaiRequest(new URL(req.url).searchParams, baseUrl());
}

export async function POST(req: Request) {
  const contentType = req.headers.get('content-type') || '';
  const params = contentType.includes('application/x-www-form-urlencoded')
    ? new URLSearchParams(await req.text())
    : new URLSearchParams();
  return handleOaiRequest(params, baseUrl());
}
