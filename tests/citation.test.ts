import { describe, expect, it } from 'vitest';
import { bibEscape, citationKey, toBibtex, toCitations, toRis } from '../app/lib/citation';
import { landingPageLinks, linkHeader } from '../app/lib/signposting';

const SITE = 'https://nbu-ir.vercel.app';
const thesis = {
  id: 4793,
  pid: 'NBU-IR-004793',
  doi: '10.1234/nbu.4793',
  title_th: 'การพัฒนาศักยภาพ 100% & {ทดสอบ}',
  title_en: 'Potential Development',
  author: 'Liang Jialin, สมชาย ใจดี',
  publish_year: '2568',
  education_level: 'ปริญญาโท',
  resource_type: 'วิทยานิพนธ์',
  major: 'บริหารธุรกิจ',
  abstract_th: 'บทคัดย่อ\nบรรทัดสอง',
  keywords: 'การตลาด, ความภักดี',
  advisor_1: 'ผศ.ดร.ที่ปรึกษา',
  drive_url: 'https://drive.google.com/file/d/abc123/view',
};

describe('BibTeX', () => {
  it('builds a mastersthesis entry with escaped values', () => {
    const bib = toBibtex(thesis, SITE);
    expect(bib.startsWith('@mastersthesis{jialin2025_NBUIR004793,')).toBe(true);
    expect(bib).toContain('title      = {การพัฒนาศักยภาพ 100\\% \\& \\{ทดสอบ\\}}');
    expect(bib).toContain('author     = {Liang Jialin and สมชาย ใจดี}');
    expect(bib).toContain('year       = {2025}');
    expect(bib).toContain('school     = {มหาวิทยาลัยนอร์ทกรุงเทพ (North Bangkok University)}');
    expect(bib).toContain('doi        = {10.1234/nbu.4793}');
    expect(bib).toContain('url        = {https://nbu-ir.vercel.app/pid/NBU-IR-004793}');
    expect(bib).toContain('อาจารย์ที่ปรึกษา: ผศ.ดร.ที่ปรึกษา');
  });
  it('picks entry type from level/resource type', () => {
    expect(toBibtex({ ...thesis, education_level: 'ปริญญาเอก' }, SITE)).toMatch(/^@phdthesis\{/);
    expect(toBibtex({ ...thesis, resource_type: 'รายงานการวิจัย' }, SITE)).toMatch(/^@techreport\{/);
    expect(citationKey({ id: 7, title_th: 'x', author: 'สมชาย ใจดี' })).toBe('nbuirnd_NBUIR000007');
  });
  it('escapes LaTeX specials', () => {
    expect(bibEscape('a_b#c$d~e^f\\g')).toBe('a\\_b\\#c\\$d\\textasciitilde{}e\\textasciicircum{}f\\textbackslash{}g');
  });
});

describe('RIS', () => {
  it('builds a THES record with one tag per author/keyword', () => {
    const ris = toRis(thesis, SITE);
    const lines = ris.split('\r\n');
    expect(lines[0]).toBe('TY  - THES');
    expect(lines).toContain('AU  - Liang Jialin');
    expect(lines).toContain('AU  - สมชาย ใจดี');
    expect(lines).toContain('A3  - ผศ.ดร.ที่ปรึกษา');
    expect(lines).toContain('PY  - 2025');
    expect(lines).toContain('KW  - การตลาด');
    expect(lines).toContain('AB  - บทคัดย่อ บรรทัดสอง');
    expect(lines).toContain('DO  - 10.1234/nbu.4793');
    expect(lines).toContain('UR  - https://nbu-ir.vercel.app/pid/NBU-IR-004793');
    expect(ris.endsWith('ER  - \r\n')).toBe(true);
  });
  it('joins several records', () => {
    const many = toCitations([thesis, { ...thesis, id: 5, pid: null }], 'ris', SITE);
    expect(many.match(/^TY {2}- /gm)).toHaveLength(2);
    expect(toCitations([thesis, thesis], 'bibtex', SITE).match(/^@/gm)).toHaveLength(2);
  });
});

describe('FAIR Signposting', () => {
  it('lists typed links for the landing page', () => {
    const links = landingPageLinks(thesis, SITE, 'nbu-ir.vercel.app');
    expect(links[0]).toEqual({ rel: 'cite-as', href: 'https://doi.org/10.1234/nbu.4793' });
    expect(links.filter((l) => l.rel === 'type').map((l) => l.href)).toEqual(['https://schema.org/AboutPage', 'https://schema.org/Thesis']);
    expect(links).toContainEqual({ rel: 'item', href: 'https://drive.google.com/uc?export=download&id=abc123', type: 'application/pdf' });
    expect(links).toContainEqual({ rel: 'describedby', href: `${SITE}/cite/4793?format=ris`, type: 'application/x-research-info-systems' });
    expect(links).toContainEqual({
      rel: 'describedby',
      href: `${SITE}/oai?verb=GetRecord&metadataPrefix=oai_dc&identifier=oai%3Anbu-ir.vercel.app%3A4793`,
      type: 'application/xml',
    });
    // ไม่มี DOI → ใช้ PID URL, ไม่มีไฟล์ → ไม่มี item
    const noDoi = landingPageLinks({ ...thesis, doi: null, drive_url: undefined }, SITE, 'x');
    expect(noDoi[0].href).toBe(`${SITE}/pid/NBU-IR-004793`);
    expect(noDoi.some((l) => l.rel === 'item')).toBe(false);
  });
  it('formats an RFC 8288 Link header', () => {
    expect(linkHeader([{ rel: 'describes', href: `${SITE}/thesis/1`, type: 'text/html' }, { rel: 'cite-as', href: `${SITE}/pid/ก` }]))
      .toBe(`<${SITE}/thesis/1>; rel="describes"; type="text/html", <${SITE}/pid/%E0%B8%81>; rel="cite-as"`);
  });
});
