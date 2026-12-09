// app/lib/oai/dc.ts
// แปลงข้อมูลวิทยานิพนธ์เป็น Dublin Core (oai_dc)
import type { Thesis } from '../../types/thesis';
import { doiUrl, persistentUrl } from '../pid';
import { splitKeywords, splitPeople, splitSubjectHeadings, toGregorianYear } from '../thesis';
import { el, wrap } from './xml';
import { thesisLanguage } from '../title';

export const PUBLISHER = 'มหาวิทยาลัยนอร์ทกรุงเทพ (North Bangkok University)';

/** ประเภทตามคำศัพท์ info:eu-repo (OpenAIRE) ที่ harvester หลายรายใช้จัดหมวด */
export function euRepoType(t: Pick<Thesis, 'resource_type' | 'education_level'>): string | null {
  const type = t.resource_type || '';
  const level = t.education_level || '';
  if (type.startsWith('บทความวิจัย')) return 'info:eu-repo/semantics/conferenceObject';
  if (type === 'รายงานวิจัย') return 'info:eu-repo/semantics/report';
  if (level.includes('เอก')) return 'info:eu-repo/semantics/doctoralThesis';
  if (level.includes('โท')) return 'info:eu-repo/semantics/masterThesis';
  if (level.includes('ตรี')) return 'info:eu-repo/semantics/bachelorThesis';
  if (type === 'วิทยานิพนธ์' || type === 'สารนิพนธ์') return 'info:eu-repo/semantics/masterThesis';
  return null;
}

export function toOaiDc(thesis: Thesis, siteUrl: string): string {
  const parts: string[] = [];
  if (thesis.title_th) parts.push(el('dc:title', thesis.title_th, { 'xml:lang': 'th' }));
  if (thesis.title_en) parts.push(el('dc:title', thesis.title_en, { 'xml:lang': 'en' }));
  for (const author of splitPeople(thesis.author)) parts.push(el('dc:creator', author));
  for (const advisor of [thesis.advisor_1, thesis.advisor_2, thesis.advisor_3]) {
    if (advisor && advisor.trim()) parts.push(el('dc:contributor', advisor.trim()));
  }
  // หัวเรื่องภาษาไทย (หัวเรื่องควบคุม) ก่อนคำสำคัญ
  for (const h of splitSubjectHeadings(thesis.subject_headings)) parts.push(el('dc:subject', h, { 'xml:lang': thesisLanguage(thesis) === 'eng' ? 'en' : 'th' }));
  for (const kw of splitKeywords(thesis.keywords)) parts.push(el('dc:subject', kw));
  if (thesis.major) parts.push(el('dc:subject', thesis.major));
  if (thesis.abstract_th) parts.push(el('dc:description', thesis.abstract_th, { 'xml:lang': 'th' }));
  if (thesis.abstract_en) parts.push(el('dc:description', thesis.abstract_en, { 'xml:lang': 'en' }));
  parts.push(el('dc:publisher', PUBLISHER));
  const year = toGregorianYear(thesis.publish_year);
  if (year) parts.push(el('dc:date', String(year)));
  parts.push(el('dc:type', 'Text'));
  if (thesis.resource_type) parts.push(el('dc:type', thesis.resource_type, { 'xml:lang': 'th' }));
  const eu = euRepoType(thesis);
  if (eu) parts.push(el('dc:type', eu));
  if (thesis.drive_url) parts.push(el('dc:format', 'application/pdf'));
  // ใส่เฉพาะ identifier ที่เป็น URL: ThaiLIS/TDC นำ dc:identifier ทุกตัวไปเป็น Object URL
  // (PID อยู่ในลิงก์ถาวรและใน OAI header อยู่แล้ว)
  parts.push(el('dc:identifier', persistentUrl(siteUrl, thesis)));
  const doi = doiUrl(thesis.doi);
  if (doi) parts.push(el('dc:identifier', doi));
  parts.push(el('dc:language', thesisLanguage(thesis)));
  if (thesis.tdc_url) parts.push(el('dc:relation', thesis.tdc_url));

  return wrap('oai_dc:dc', parts.join(''), {
    'xmlns:oai_dc': 'http://www.openarchives.org/OAI/2.0/oai_dc/',
    'xmlns:dc': 'http://purl.org/dc/elements/1.1/',
    'xmlns:xsi': 'http://www.w3.org/2001/XMLSchema-instance',
    'xsi:schemaLocation': 'http://www.openarchives.org/OAI/2.0/oai_dc/ http://www.openarchives.org/OAI/2.0/oai_dc.xsd',
  });
}
