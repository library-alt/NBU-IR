// app/lib/oai/response.ts
import { formatDatestamp } from './dates';
import { el, escapeXml } from './xml';
import type { OaiErrorCode } from './protocol';

export function envelope(baseUrl: string, requestAttrs: Record<string, string> | null, body: string): string {
  const attrs = requestAttrs
    ? Object.entries(requestAttrs).map(([k, v]) => ` ${k}="${escapeXml(v)}"`).join('')
    : '';
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<OAI-PMH xmlns="http://www.openarchives.org/OAI/2.0/" ' +
    'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
    'xsi:schemaLocation="http://www.openarchives.org/OAI/2.0/ http://www.openarchives.org/OAI/2.0/OAI-PMH.xsd">' +
    el('responseDate', formatDatestamp(new Date())) +
    `<request${attrs}>${escapeXml(baseUrl)}</request>` +
    body +
    '</OAI-PMH>'
  );
}

export function errorBody(code: OaiErrorCode, message: string): string {
  return el('error', message, { code });
}

export function xmlResponse(xml: string, status = 200): Response {
  return new Response(xml, {
    status,
    headers: { 'Content-Type': 'text/xml; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
