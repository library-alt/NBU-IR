import { describe, expect, it } from 'vitest';
import { CqlSyntaxError, parseCql } from '../app/lib/sru/cql';
import { UnsupportedIndexError, cqlToFilter } from '../app/lib/sru/filter';
import { handleSru, type SruDeps } from '../app/lib/sru/handler';

const filterOf = (q: string) => cqlToFilter(parseCql(q));

describe('CQL parser', () => {
  it('parses Koha-style queries and bare terms', () => {
    expect(parseCql('title="การพัฒนา ธุรกิจ" and author="เหลียง"')).toEqual({
      type: 'bool', op: 'and',
      left: { type: 'clause', index: 'title', relation: 'all', term: 'การพัฒนา ธุรกิจ' },
      right: { type: 'clause', index: 'author', relation: 'all', term: 'เหลียง' },
    });
    expect(parseCql('การตลาด')).toEqual({ type: 'clause', index: 'cql.serverchoice', relation: 'all', term: 'การตลาด' });
    expect(parseCql('dc.title any "a b"')).toMatchObject({ index: 'dc.title', relation: 'any' });
    expect(parseCql('title == "x"')).toMatchObject({ relation: 'exact' });
    expect(parseCql('(title=a or title=b) not author=c')).toMatchObject({ op: 'not', left: { op: 'or' } });
    expect(parseCql('a b')).toMatchObject({ op: 'and' });
  });

  it('rejects malformed queries', () => {
    expect(() => parseCql('title="abc')).toThrow(CqlSyntaxError);
    expect(() => parseCql('(title=a')).toThrow(CqlSyntaxError);
    expect(() => parseCql('title < 5')).toThrow(CqlSyntaxError);
  });
});

describe('CQL → PostgREST filter', () => {
  it('maps indexes to columns with quoted ilike patterns', () => {
    expect(filterOf('title="การพัฒนา"')).toBe('or(title_th.ilike."*การพัฒนา*",title_en.ilike."*การพัฒนา*")');
    expect(filterOf('dc.creator=เหลียง and title=ชา')).toBe(
      'and(or(author.ilike."*เหลียง*"),or(title_th.ilike."*ชา*",title_en.ilike."*ชา*"))',
    );
    // หลายคำ: ทุกคำต้องพบ (all) / คำใดคำหนึ่ง (any) / ทั้งวลี (exact)
    expect(filterOf('author="Fu Yingxue"')).toBe('and(or(author.ilike."*Fu*"),or(author.ilike."*Yingxue*"))');
    expect(filterOf('author any "Fu Yingxue"')).toBe('or(or(author.ilike."*Fu*"),or(author.ilike."*Yingxue*"))');
    expect(filterOf('author exact "Fu Yingxue"')).toBe('or(author.ilike."*Fu Yingxue*")');
    // ค่าที่มี , ( ) " ปลอดภัย
    expect(filterOf('title="a,(b)\\"c"')).toBe('or(title_th.ilike."*a,(b)\\"c*",title_en.ilike."*a,(b)\\"c*")');
  });

  it('handles pid, year, not and unknown indexes', () => {
    expect(filterOf('controlnumber=nbu-ir-000012')).toBe('or(pid.eq."NBU-IR-000012")');
    expect(filterOf('dc.date=2022')).toBe('or(publish_year.eq.2565,publish_year.eq.2022)');
    expect(filterOf('title=a not author=b')).toBe('and(or(title_th.ilike."*a*",title_en.ilike."*a*"),not.or(author.ilike."*b*"))');
    expect(() => filterOf('isbn=123')).toThrow(UnsupportedIndexError);
  });
});

describe('SRU handler', () => {
  const rows = [
    { id: 4793, pid: 'NBU-IR-004793', title_th: 'การพัฒนาศักยภาพ', author: 'เหลียง เจียหลิน', publish_year: '2568', call_number: 'ดน ปร.ด.พธท ห735ก 2568' },
    { id: 12, pid: 'NBU-IR-000012', title_th: 'R&D <test>', author: 'Fu Yingxue', publish_year: '2565' },
  ];
  const calls: [string, number, number][] = [];
  const deps: SruDeps = {
    siteUrl: 'https://nbu-ir.vercel.app',
    host: 'nbu-ir.vercel.app',
    search: async (filter, offset, limit) => {
      calls.push([filter, offset, limit]);
      return { total: 12, rows: rows.slice(0, limit) };
    },
  };
  const run = (qs: string) => handleSru(new URLSearchParams(qs), deps);

  it('answers explain by default', async () => {
    const xml = await run('');
    expect(xml).toContain('<explainResponse xmlns="http://www.loc.gov/zing/srw/"><version>1.2</version>');
    expect(xml).toContain('<database>sru</database>');
  });

  it('returns MARCXML records with positions and next record', async () => {
    const xml = await run('operation=searchRetrieve&version=1.1&query=title%3D%22%E0%B8%81%E0%B8%B2%E0%B8%A3%22&startRecord=3&maximumRecords=2');
    expect(calls.at(-1)).toEqual(['or(title_th.ilike."*การ*",title_en.ilike."*การ*")', 2, 2]);
    expect(xml).toContain('<searchRetrieveResponse xmlns="http://www.loc.gov/zing/srw/"><version>1.1</version><numberOfRecords>12</numberOfRecords>');
    expect(xml).toMatch(/<recordData><record xmlns="http:\/\/www\.loc\.gov\/MARC21\/slim">\s*<leader>/);
    expect(xml).toContain('<datafield tag="090" ind1=" " ind2=" "><subfield code="a">ดน ปร.ด.พธท</subfield><subfield code="b">ห735ก 2568</subfield></datafield>');
    expect(xml).toContain('<subfield code="a">R&amp;D &lt;test&gt; /</subfield>');
    expect(xml).toContain('<recordPosition>3</recordPosition>');
    expect(xml).toContain('<recordPosition>4</recordPosition>');
    expect(xml).toContain('<nextRecordPosition>5</nextRecordPosition>');
    // ไม่มีการเข้ารหัส E/F แบบ OAI (SRU ไม่ผ่าน TDC)
    expect(xml).toContain('Fu Yingxue');
  });

  it('caps maximumRecords, supports string packing and count-only queries', async () => {
    await run('operation=searchRetrieve&query=a&maximumRecords=500');
    expect(calls.at(-1)?.[2]).toBe(50);
    const packed = await run('operation=searchRetrieve&query=a&recordPacking=string');
    expect(packed).toContain('<recordData>&lt;record xmlns=');
    const count = await run('operation=searchRetrieve&query=a&maximumRecords=0');
    expect(count).toContain('<numberOfRecords>12</numberOfRecords>');
    expect(count).not.toContain('<records>');
  });

  it('reports SRU diagnostics', async () => {
    expect(await run('operation=searchRetrieve')).toContain('info:srw/diagnostic/1/7');
    expect(await run('operation=searchRetrieve&query=title%3D%22x')).toContain('info:srw/diagnostic/1/10');
    expect(await run('operation=searchRetrieve&query=isbn%3D1')).toContain('info:srw/diagnostic/1/16');
    expect(await run('operation=searchRetrieve&query=a&recordSchema=dc')).toContain('info:srw/diagnostic/1/66');
    expect(await run('operation=searchRetrieve&query=a&startRecord=0')).toContain('info:srw/diagnostic/1/6');
    expect(await run('operation=scan&scanClause=a')).toContain('info:srw/diagnostic/1/4');
  });
});
