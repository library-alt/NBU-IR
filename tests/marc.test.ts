import { describe, expect, it } from 'vitest';
import {
  MARC_ID_PREFIX, parseDegree, splitCallNumber, thesisToMarc, toIso2709File, toMarcText, toMarcXml, type MarcDataField, type MarcRecord,
} from '../app/lib/marc';

const thesis = {
  id: 4793,
  pid: 'NBU-IR-004793',
  title_th: 'การพัฒนาศักยภาพในการแข่งขันทางการตลาดของธุรกิจชาลิ่วเป่า',
  title_en: 'Developing the Marketing Competitiveness of Liubao Tea Businesses',
  author: 'เหลียง เจียหลิน',
  publish_year: '2568',
  education_level: 'ปริญญาเอก',
  major: 'หลักสูตรปรัชญาดุษฎีบัณฑิต สาขาวิชาการพัฒนาธุรกิจและทุนมนุษย์',
  resource_type: 'ดุษฎีนิพนธ์',
  abstract_th: 'บทคัดย่อภาษาไทย\u0007 มีอักขระควบคุม',
  abstract_en: 'English abstract.',
  advisor_1: 'ผศ.ดร.สมชาย ใจดี',
  advisor_2: '',
  keywords: 'การตลาด, ชาลิ่วเป่า; การแข่งขัน',
  call_number: 'ดน ปร.ด.พธท ห735ก 2568',
};
const options = { siteUrl: 'https://nbu-ir.vercel.app', now: new Date(2026, 11, 7) };

const field = (r: MarcRecord, tag: string) => r.fields.filter((f) => f.tag === tag) as MarcDataField[];
const subs = (f: MarcDataField) => Object.fromEntries(f.subfields.map((s) => [s.code, s.value]));

/** อ่านไฟล์ ISO 2709 กลับ (ใช้ตรวจว่าความยาว/ตำแหน่งเป็นไบต์ถูกต้อง) */
function parseIso2709(bytes: Uint8Array) {
  const records: { leader: string; fields: Record<string, string[]> }[] = [];
  const dec = new TextDecoder();
  let at = 0;
  while (at < bytes.length) {
    const len = Number(dec.decode(bytes.slice(at, at + 5)));
    const rec = bytes.slice(at, at + len);
    expect(rec[len - 1]).toBe(0x1d);
    const leader = dec.decode(rec.slice(0, 24));
    const base = Number(leader.slice(12, 17));
    const dir = dec.decode(rec.slice(24, base - 1));
    const fields: Record<string, string[]> = {};
    for (let i = 0; i < dir.length; i += 12) {
      const tag = dir.slice(i, i + 3);
      const flen = Number(dir.slice(i + 3, i + 7));
      const start = Number(dir.slice(i + 7, i + 12));
      const data = rec.slice(base + start, base + start + flen);
      expect(data[data.length - 1]).toBe(0x1e);
      (fields[tag] ||= []).push(dec.decode(data.slice(0, -1)));
    }
    records.push({ leader, fields });
    at += len;
  }
  return records;
}

describe('MARC 21', () => {
  it('maps a thesis to the library conventions (090, 942 RE) plus IR extras', () => {
    const r = thesisToMarc(thesis, options);
    expect(r.fields.find((f) => f.tag === '008')).toMatchObject({ value: '261207s2025    th       m    000 0 tha d' });
    expect((r.fields.find((f) => f.tag === '008') as { value: string }).value).toHaveLength(40);
    expect(subs(field(r, '035')[0])).toEqual({ a: `${MARC_ID_PREFIX}NBU-IR-004793` });
    expect(subs(field(r, '090')[0])).toEqual({ a: 'ดน ปร.ด.พธท', b: 'ห735ก 2568' });
    expect(subs(field(r, '100')[0])).toEqual({ a: 'เหลียง เจียหลิน' });
    expect(subs(field(r, '245')[0])).toEqual({ a: `${thesis.title_th} /`, c: 'เหลียง เจียหลิน.' });
    expect(subs(field(r, '246')[0])).toEqual({ a: thesis.title_en });
    expect(subs(field(r, '260')[0])).toEqual({ a: 'กรุงเทพฯ :', b: `${thesis.major} มหาวิทยาลัยนอร์ทกรุงเทพ,`, c: '2568.' });
    expect(subs(field(r, '502')[0])).toEqual({ b: 'ปรัชญาดุษฎีบัณฑิต', c: 'มหาวิทยาลัยนอร์ทกรุงเทพ', d: '2568', g: 'การพัฒนาธุรกิจและทุนมนุษย์' });
    expect(field(r, '520').map((f) => subs(f).a)).toEqual(['บทคัดย่อภาษาไทย มีอักขระควบคุม', 'English abstract.']);
    expect(field(r, '653').map((f) => subs(f).a)).toEqual(['การตลาด', 'ชาลิ่วเป่า', 'การแข่งขัน']);
    expect(field(r, '700').map(subs)).toEqual([{ a: 'ผศ.ดร.สมชาย ใจดี', e: 'อาจารย์ที่ปรึกษา' }]);
    expect(subs(field(r, '856')[0]).u).toBe('https://nbu-ir.vercel.app/pid/NBU-IR-004793');
    expect(subs(field(r, '942')[0])).toEqual({ 2: 'lcc', c: 'RE' });
    expect(r.fields.some((f) => f.tag === '952')).toBe(false);
  });

  it('parses degree and discipline for 502 $b/$g (ThaiLIS/TDC)', () => {
    expect(parseDegree('หลักสูตรรัฐประศาสนศาสตรมหาบัณฑิต สาขาวิชาการจัดการภาครัฐและเอกชน')).toEqual({ degree: 'รัฐประศาสนศาสตรมหาบัณฑิต', discipline: 'การจัดการภาครัฐและเอกชน' });
    expect(parseDegree('บริหารธุรกิจมหาบัณฑิต')).toEqual({ degree: 'บริหารธุรกิจมหาบัณฑิต', discipline: null });
    expect(parseDegree('สาขาวิชาการจัดการ')).toEqual({ degree: null, discipline: 'การจัดการ' });
    expect(parseDegree('')).toEqual({ degree: null, discipline: null });
    const r = thesisToMarc({ ...thesis, major: 'การจัดการ' }, options);
    expect(subs(field(r, '502')[0]).a).toBe('ดุษฎีนิพนธ์ (การจัดการ)--มหาวิทยาลัยนอร์ทกรุงเทพ, 2568');
  });

  it('exports Thai subject headings as 650 _7 $a (ThaiLIS/TDC)', () => {
    const r = thesisToMarc({ ...thesis, subject_headings: 'มวย -- การบริหาร -- วิจัย\n\n การจัดการ  -- วิจัย ;มวย -- การบริหาร -- วิจัย' }, options);
    expect(field(r, '650').map((f) => [f.ind1, f.ind2, subs(f).a])).toEqual([
      [' ', '7', 'มวย -- การบริหาร -- วิจัย'],
      [' ', '7', 'การจัดการ -- วิจัย'],
    ]);
    expect(field(thesisToMarc(thesis, options), '650')).toEqual([]);
  });

  it('splits call numbers into class ($a) and cutter + year ($b)', () => {
    expect(splitCallNumber('ดน ปร.ด.พธท ห735ก 2568')).toEqual([{ code: 'a', value: 'ดน ปร.ด.พธท' }, { code: 'b', value: 'ห735ก 2568' }]);
    expect(splitCallNumber('HF5415 ก123')).toEqual([{ code: 'a', value: 'HF5415' }, { code: 'b', value: 'ก123' }]);
    expect(splitCallNumber('วพ 658.8')).toEqual([{ code: 'a', value: 'วพ 658.8' }]);
    expect(splitCallNumber('  ')).toEqual([]);
  });

  it('writes valid ISO 2709 with byte-based lengths for Thai text', () => {
    const records = [thesisToMarc(thesis, options), thesisToMarc({ id: 5, title_th: 'ชื่อเรื่องอย่างเดียว', author: '' }, options)];
    const parsed = parseIso2709(toIso2709File(records));
    expect(parsed).toHaveLength(2);
    expect(parsed[0].leader).toMatch(/^\d{5}nam a22\d{5}7i 4500$/);
    expect(parsed[0].fields['245'][0]).toBe(`10\u001fa${thesis.title_th} /\u001fcเหลียง เจียหลิน.`);
    expect(parsed[0].fields['520']).toHaveLength(2);
    // ไม่มีผู้แต่ง: ไม่มี 100 และ 245 ind1 = 0
    expect(parsed[1].fields['100']).toBeUndefined();
    expect(parsed[1].fields['245'][0].slice(0, 2)).toBe('00');
  });

  it('keeps long abstracts within the 9,999-byte field limit', () => {
    const r = thesisToMarc({ ...thesis, abstract_th: 'ก'.repeat(5000) }, options);
    const a = subs(field(r, '520')[0]).a;
    expect(new TextEncoder().encode(a).length).toBeLessThanOrEqual(9000);
    expect(a.endsWith('…')).toBe(true);
    expect(() => parseIso2709(toIso2709File([r]))).not.toThrow();
  });

  it('renders MARCXML and a readable mnemonic view', () => {
    const r = thesisToMarc({ ...thesis, title_en: 'R&D <Study>' }, options);
    const xml = toMarcXml([r]);
    expect(xml).toContain('<collection xmlns="http://www.loc.gov/MARC21/slim">');
    expect(xml).toContain('<datafield tag="246" ind1="3" ind2="1"><subfield code="a">R&amp;D &lt;Study&gt;</subfield></datafield>');
    expect(xml).toMatch(/<leader>\d{5}nam a22\d{5}7i 4500<\/leader>/);
    const text = toMarcText(r);
    expect(text).toContain('=090  \\\\$aดน ปร.ด.พธท$bห735ก 2568');
    expect(text).toContain('=245  10$a');
  });
});
