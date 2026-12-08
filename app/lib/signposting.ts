// app/lib/signposting.ts
// FAIR Signposting (https://signposting.org/FAIR/) ระดับ 1: ลิงก์แบบมีชนิด (typed links) บอกเครื่องมืออัตโนมัติ
// (เช่น เครื่องตรวจ FAIR, ตัวเก็บข้อมูลของ OpenAIRE / Zotero) ว่าหน้ารายการนี้:
//   cite-as     → อ้างอิงด้วย URL ถาวรใด (DOI ถ้ามี ไม่งั้น PID)
//   type        → เป็นสิ่งพิมพ์ชนิดใด (schema.org)
//   item        → ไฟล์ฉบับเต็มอยู่ที่ใด
//   describedby → ข้อมูลบรรณานุกรมแบบเครื่องอ่านได้อยู่ที่ใด (RIS, BibTeX, Dublin Core ผ่าน OAI-PMH)
// ใช้ทั้งเป็น <link> ใน HTML ของหน้ารายการ และ HTTP header "Link" ของไฟล์ข้อมูล (rel="describes" ชี้กลับ)
import type { Thesis } from '../types/thesis';
import { toDriveDirectDownload } from '../utils/drive';
import { CITATION_FORMATS } from './citation';
import { doiUrl, persistentUrl } from './pid';

export interface TypedLink {
  href: string;
  rel: 'cite-as' | 'type' | 'item' | 'describedby' | 'describes' | 'license' | 'author';
  type?: string;
}

const THESIS_TYPES = /วิทยานิพนธ์|สารนิพนธ์|การค้นคว้าอิสระ|thesis|dissertation/i;

export function landingPageUrl(siteUrl: string, id: string | number): string {
  return `${siteUrl.replace(/\/+$/, '')}/thesis/${encodeURIComponent(String(id))}`;
}

export function citeUrl(siteUrl: string, id: string | number, format: 'ris' | 'bibtex'): string {
  return `${siteUrl.replace(/\/+$/, '')}/cite/${encodeURIComponent(String(id))}?format=${format}`;
}

/** ลิงก์ทั้งหมดของหน้ารายการ (landing page) */
export function landingPageLinks(
  t: Pick<Thesis, 'id' | 'pid' | 'doi' | 'resource_type' | 'drive_url'>,
  siteUrl: string,
  oaiRepositoryId: string,
): TypedLink[] {
  const base = siteUrl.replace(/\/+$/, '');
  const links: TypedLink[] = [
    { rel: 'cite-as', href: doiUrl(t.doi) ?? persistentUrl(base, t) },
    { rel: 'type', href: 'https://schema.org/AboutPage' },
    { rel: 'type', href: !t.resource_type || THESIS_TYPES.test(t.resource_type) ? 'https://schema.org/Thesis' : 'https://schema.org/ScholarlyArticle' },
  ];
  const pdf = t.drive_url ? toDriveDirectDownload(t.drive_url) : '';
  if (pdf) links.push({ rel: 'item', href: pdf, type: 'application/pdf' });
  links.push(
    { rel: 'describedby', href: citeUrl(base, t.id, 'ris'), type: CITATION_FORMATS.ris.mime },
    { rel: 'describedby', href: citeUrl(base, t.id, 'bibtex'), type: CITATION_FORMATS.bibtex.mime },
    {
      rel: 'describedby',
      href: `${base}/oai?verb=GetRecord&metadataPrefix=oai_dc&identifier=${encodeURIComponent(`oai:${oaiRepositoryId}:${t.id}`)}`,
      type: 'application/xml',
    },
  );
  return links;
}

/** รูปแบบ HTTP header Link (RFC 8288) */
export function linkHeader(links: TypedLink[]): string {
  return links
    .map((l) => `<${encodeURI(decodeURI(l.href))}>; rel="${l.rel}"${l.type ? `; type="${l.type}"` : ''}`)
    .join(', ');
}
