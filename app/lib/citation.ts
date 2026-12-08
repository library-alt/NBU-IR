// app/lib/citation.ts
// ส่งออกรายการอ้างอิง (BibTeX / RIS) ให้โปรแกรมจัดการบรรณานุกรม: Zotero, Mendeley, EndNote, JabRef, LaTeX
// ฟังก์ชันล้วน ใช้ได้ทั้งฝั่งเซิร์ฟเวอร์ (/cite/[id]) และเบราว์เซอร์ (ส่งออกรายการที่ถูกใจ)
import type { Thesis } from '../types/thesis';
import { doiUrl, getPid, persistentUrl } from './pid';
import { splitKeywords, splitPeople, toGregorianYear } from './thesis';

export type CitationFormat = 'bibtex' | 'ris';

export const CITATION_FORMATS: Record<CitationFormat, { label: string; ext: string; mime: string }> = {
  bibtex: { label: 'BibTeX', ext: 'bib', mime: 'application/x-bibtex' },
  ris: { label: 'RIS (EndNote / Zotero / Mendeley)', ext: 'ris', mime: 'application/x-research-info-systems' },
};

export const CITE_INSTITUTION = { th: 'มหาวิทยาลัยนอร์ทกรุงเทพ', en: 'North Bangkok University', city: 'Bangkok' };

export type CitationSource = Pick<Thesis, 'id' | 'title_th' | 'author'> &
  Partial<Pick<Thesis, 'pid' | 'doi' | 'title_en' | 'publish_year' | 'education_level' | 'major' | 'resource_type' | 'abstract_th' | 'abstract_en' | 'keywords' | 'advisor_1' | 'advisor_2' | 'advisor_3'>>;

type Kind = 'phd' | 'masters' | 'thesis' | 'report';

const THESIS_TYPES = /วิทยานิพนธ์|สารนิพนธ์|การค้นคว้าอิสระ|ปริญญานิพนธ์|thesis|dissertation/i;

function kindOf(t: CitationSource): Kind {
  if (t.resource_type && !THESIS_TYPES.test(t.resource_type)) return 'report';
  const level = `${t.education_level ?? ''} ${t.resource_type ?? ''}`;
  if (/เอก|doctor|ph\.?\s?d|ดุษฎี/i.test(level)) return 'phd';
  if (/โท|master|มหาบัณฑิต/i.test(level)) return 'masters';
  return 'thesis';
}

const ENGLISH_TYPE: Record<Kind, string> = {
  phd: 'Doctoral dissertation',
  masters: "Master's thesis",
  thesis: 'Thesis',
  report: 'Research report',
};

const clean = (v: string | null | undefined) => (v ?? '').replace(/\s+/g, ' ').trim();
const advisorsOf = (t: CitationSource) => [t.advisor_1, t.advisor_2, t.advisor_3].map(clean).filter(Boolean);

/** ชื่อเรื่องหลัก: ภาษาไทยก่อน ถ้าไม่มีใช้ภาษาอังกฤษ */
const mainTitle = (t: CitationSource) => clean(t.title_th) || clean(t.title_en);

// ---------------------------------------------------------------- BibTeX

/** escape อักขระพิเศษของ LaTeX (ภาษาไทยคงไว้ — BibLaTeX/biber อ่าน UTF-8 ได้) */
const BIB_SPECIAL: Record<string, string> = {
  '\\': '\\textbackslash{}',
  '~': '\\textasciitilde{}',
  '^': '\\textasciicircum{}',
};

export function bibEscape(value: string): string {
  // แทนที่ครั้งเดียว (ไม่ escape วงเล็บใน \textbackslash{} ซ้ำ)
  return value.replace(/[\\~^{}&%$#_]/g, (ch) => BIB_SPECIAL[ch] ?? `\\${ch}`);
}

/** citation key: ปี + ชื่อผู้แต่งคนแรก (อักษรอังกฤษ/ตัวเลข) + PID — ไม่ซ้ำกันเพราะมี PID */
export function citationKey(t: CitationSource): string {
  const year = toGregorianYear(t.publish_year) ?? 'nd';
  const firstAuthor = (splitPeople(t.author)[0] ?? '').split(/\s+/).pop() ?? '';
  const ascii = firstAuthor.normalize('NFKD').replace(/[^A-Za-z]/g, '').toLowerCase().slice(0, 20);
  return `${ascii || 'nbuir'}${year}_${getPid(t).replace(/[^A-Za-z0-9]/g, '')}`;
}

export function toBibtex(t: CitationSource, siteUrl: string): string {
  const kind = kindOf(t);
  const type = kind === 'phd' ? 'phdthesis' : kind === 'report' ? 'techreport' : 'mastersthesis';
  const year = toGregorianYear(t.publish_year);
  const doi = doiUrl(t.doi);
  const keywords = splitKeywords(t.keywords);
  const advisors = advisorsOf(t);

  const fields: [string, string | null][] = [
    ['title', mainTitle(t)],
    ['author', splitPeople(t.author).join(' and ') || clean(t.author)],
    [kind === 'report' ? 'institution' : 'school', `${CITE_INSTITUTION.th} (${CITE_INSTITUTION.en})`],
    ['address', CITE_INSTITUTION.city],
    ['year', year ? String(year) : null],
    ['type', clean(t.resource_type) || (kind === 'thesis' ? ENGLISH_TYPE.thesis : null)],
    ['titleaddon', clean(t.title_en) && clean(t.title_en) !== mainTitle(t) ? clean(t.title_en) : null],
    ['note', [clean(t.major) && `สาขาวิชา${clean(t.major).replace(/^สาขาวิชา/, '')}`, advisors.length ? `อาจารย์ที่ปรึกษา: ${advisors.join(', ')}` : ''].filter(Boolean).join('. ') || null],
    ['keywords', keywords.length ? keywords.join(', ') : null],
    ['abstract', clean(t.abstract_th) || clean(t.abstract_en) || null],
    ['language', 'thai'],
    ['doi', doi ? doi.replace('https://doi.org/', '') : null],
    ['url', persistentUrl(siteUrl, t)],
  ];
  const body = fields
    .filter((f): f is [string, string] => Boolean(f[1]))
    // url/doi ห้าม escape (\_ จะทำให้ลิงก์เสีย)
    .map(([k, v]) => `  ${k.padEnd(10)} = {${k === 'url' || k === 'doi' ? v : bibEscape(v)}}`)
    .join(',\n');
  return `@${type}{${citationKey(t)},\n${body}\n}\n`;
}

// ---------------------------------------------------------------- RIS

/** ค่าในบรรทัดเดียว (RIS ขึ้นบรรทัดใหม่ = จบค่า) */
const risValue = (v: string) => v.replace(/[\r\n]+/g, ' ').trim();

export function toRis(t: CitationSource, siteUrl: string): string {
  const kind = kindOf(t);
  const year = toGregorianYear(t.publish_year);
  const doi = doiUrl(t.doi);
  const lines: [string, string][] = [['TY', kind === 'report' ? 'RPRT' : 'THES']];
  const add = (tag: string, v: string | null | undefined) => { const s = clean(v); if (s) lines.push([tag, risValue(s)]); };

  add('TI', mainTitle(t));
  if (clean(t.title_en) && clean(t.title_en) !== mainTitle(t)) add('TT', t.title_en);
  const authors = splitPeople(t.author);
  (authors.length ? authors : [clean(t.author)]).forEach((a) => add('AU', a));
  advisorsOf(t).forEach((a) => add('A3', a)); // EndNote: Advisor
  if (year) { add('PY', String(year)); add('DA', `${year}///`); }
  add('PB', `${CITE_INSTITUTION.th} (${CITE_INSTITUTION.en})`);
  add('CY', CITE_INSTITUTION.city);
  add('M3', clean(t.resource_type) || ENGLISH_TYPE[kind]);
  add('DB', 'NBU Institutional Repository');
  add('LA', 'th');
  add('AB', clean(t.abstract_th) || clean(t.abstract_en));
  splitKeywords(t.keywords).forEach((k) => add('KW', k));
  if (clean(t.major)) add('N1', `สาขาวิชา: ${clean(t.major)}`);
  add('ID', getPid(t));
  if (doi) add('DO', doi.replace('https://doi.org/', ''));
  add('UR', persistentUrl(siteUrl, t));

  return `${lines.map(([tag, v]) => `${tag}  - ${v}`).join('\r\n')}\r\nER  - \r\n`;
}

/** หลายรายการในไฟล์เดียว */
export function toCitations(items: CitationSource[], format: CitationFormat, siteUrl: string): string {
  const one = format === 'bibtex' ? toBibtex : toRis;
  return items.map((t) => one(t, siteUrl)).join(format === 'bibtex' ? '\n' : '\r\n');
}

export function isCitationFormat(value: string | null | undefined): value is CitationFormat {
  return value === 'bibtex' || value === 'ris';
}
