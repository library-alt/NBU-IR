// app/lib/scholar.ts
// meta tag สำหรับ Google Scholar (Highwire Press), Dublin Core และ JSON-LD (Schema.org)
// ฟังก์ชันล้วน ทดสอบได้ — หน้า /thesis/[id] เป็นผู้เรียกใช้
//
// ข้อกำหนดของ Google Scholar ที่สำคัญ:
//  - citation_publication_date ต้องเป็นปี ค.ศ. (ปี พ.ศ. 2565 จะถูกตีความเป็นปี ค.ศ. 2565)
//  - citation_author 1 tag ต่อผู้แต่ง 1 คน
//  - หน้ารายละเอียดต้องแสดงชื่อเรื่อง/ผู้แต่ง/บทคัดย่อใน HTML (หน้านี้ render ฝั่งเซิร์ฟเวอร์แล้ว)
import type { Thesis } from '../types/thesis';
import { toDriveDirectDownload } from '../utils/drive';
import { doiUrl, getPid, persistentUrl } from './pid';
import { splitKeywords, splitPeople, toGregorianYear } from './thesis';

export const INSTITUTION_TH = 'มหาวิทยาลัยนอร์ทกรุงเทพ';
export const INSTITUTION_EN = 'North Bangkok University';

/** ประเภทที่ถือเป็นวิทยานิพนธ์/สารนิพนธ์ (Google Scholar: citation_dissertation_institution) */
const THESIS_TYPES = /วิทยานิพนธ์|สารนิพนธ์|การค้นคว้าอิสระ|thesis|dissertation/i;

export function isThesisType(resourceType: string | null | undefined): boolean {
  return !resourceType || THESIS_TYPES.test(resourceType);
}

function degreeOf(t: Thesis): string | undefined {
  const level = t.education_level || '';
  if (/เอก|doctor|ph\.?d/i.test(level)) return 'ปริญญาเอก (Doctoral)';
  if (/โท|master/i.test(level)) return 'ปริญญาโท (Master)';
  if (/ตรี|bachelor/i.test(level)) return 'ปริญญาตรี (Bachelor)';
  return level || undefined;
}

export function buildScholarMeta(t: Thesis, siteUrl: string): Record<string, string | string[]> {
  const title = t.title_th || t.title_en || '';
  const authors = splitPeople(t.author);
  const year = toGregorianYear(t.publish_year);
  const pageUrl = `${siteUrl}/thesis/${t.id}`;
  const pidUrl = persistentUrl(siteUrl, t);
  const doi = doiUrl(t.doi);
  const pdf = toDriveDirectDownload(t.drive_url);
  const keywords = splitKeywords(t.keywords);

  const meta: Record<string, string | string[]> = {
    citation_title: title,
    citation_author: authors.length > 0 ? authors : t.author || '',
    citation_language: 'th',
    citation_abstract_html_url: pageUrl,
    citation_public_url: pidUrl,
  };
  if (year) {
    meta.citation_publication_date = String(year);
    meta.citation_date = String(year);
  }
  if (isThesisType(t.resource_type)) {
    meta.citation_dissertation_institution = `${INSTITUTION_TH} (${INSTITUTION_EN})`;
  } else {
    meta.citation_publisher = `${INSTITUTION_TH} (${INSTITUTION_EN})`;
    meta.citation_technical_report_institution = `${INSTITUTION_TH} (${INSTITUTION_EN})`;
  }
  const abstract = t.abstract_th || t.abstract_en;
  if (abstract) meta.citation_abstract = abstract;
  if (keywords.length > 0) meta.citation_keywords = keywords.join('; ');
  if (doi) meta.citation_doi = doi.replace('https://doi.org/', '');
  if (pdf) meta.citation_pdf_url = pdf;

  // Dublin Core
  meta['dc.title'] = title;
  if (t.title_en && t.title_en !== title) meta['dcterms.alternative'] = t.title_en;
  meta['dc.creator'] = authors.length > 0 ? authors : t.author || '';
  if (year) meta['dc.date'] = String(year);
  meta['dc.publisher'] = INSTITUTION_TH;
  meta['dc.type'] = t.resource_type || 'วิทยานิพนธ์';
  meta['dc.language'] = 'th';
  if (keywords.length > 0) meta['dc.subject'] = keywords;
  meta['dc.identifier'] = [pidUrl, getPid(t), ...(doi ? [doi] : [])];
  return meta;
}

/** JSON-LD (Schema.org): Thesis สำหรับวิทยานิพนธ์/สารนิพนธ์ ไม่งั้น ScholarlyArticle */
export function buildJsonLd(t: Thesis, siteUrl: string): Record<string, unknown> {
  const year = toGregorianYear(t.publish_year);
  const doi = doiUrl(t.doi);
  const advisors = [t.advisor_1, t.advisor_2, t.advisor_3].filter((a): a is string => Boolean(a && a.trim()));
  const university = { '@type': 'CollegeOrUniversity', name: INSTITUTION_TH, alternateName: INSTITUTION_EN };
  const thesis = isThesisType(t.resource_type);

  const data: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': thesis ? 'Thesis' : 'ScholarlyArticle',
    '@id': `${siteUrl}/thesis/${t.id}`,
    url: `${siteUrl}/thesis/${t.id}`,
    name: t.title_th || t.title_en,
    headline: (t.title_th || t.title_en || '').slice(0, 110),
    inLanguage: 'th',
    author: splitPeople(t.author).map((name) => ({ '@type': 'Person', name })),
    publisher: university,
    sourceOrganization: university,
    identifier: [getPid(t), persistentUrl(siteUrl, t), ...(doi ? [doi] : [])],
    isAccessibleForFree: true,
  };
  if (t.title_en && t.title_en !== data.name) data.alternativeHeadline = t.title_en;
  if (year) data.datePublished = String(year);
  if (t.abstract_th || t.abstract_en) data.abstract = t.abstract_th || t.abstract_en;
  const keywords = splitKeywords(t.keywords);
  if (keywords.length > 0) data.keywords = keywords.join(', ');
  if (t.major) data.about = t.major;
  if (advisors.length > 0) data.contributor = advisors.map((name) => ({ '@type': 'Person', name, roleName: 'advisor' }));
  if (thesis) {
    data.inSupportOf = degreeOf(t);
  }
  if (t.drive_url) {
    data.encoding = { '@type': 'MediaObject', encodingFormat: 'application/pdf', contentUrl: toDriveDirectDownload(t.drive_url) };
  }
  if (doi) data.sameAs = doi;
  return data;
}

/** แปลงเป็นข้อความสำหรับ <script type="application/ld+json"> (กัน </script> ในข้อมูล) */
export function jsonLdString(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}
