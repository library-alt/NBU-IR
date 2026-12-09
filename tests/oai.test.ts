import { describe, expect, it } from 'vitest';
import { formatDatestamp, parseOaiDate, untilExclusive } from '../app/lib/oai/dates';
import { euRepoType, toOaiDc } from '../app/lib/oai/dc';
import { OaiError, oaiIdentifier, oaiPageSize, parseOaiIdentifier, parseOaiRequest } from '../app/lib/oai/protocol';
import { setSpecsFor } from '../app/lib/oai/sets';
import { decodeToken, encodeToken } from '../app/lib/oai/token';
import { el, escapeXml } from '../app/lib/oai/xml';
import type { Thesis } from '../app/types/thesis';

const params = (query: string) => new URLSearchParams(query);

function expectOaiError(query: string, code: string) {
  try {
    parseOaiRequest(params(query));
  } catch (err) {
    expect(err).toBeInstanceOf(OaiError);
    expect((err as OaiError).code).toBe(code);
    return;
  }
  throw new Error(`expected ${code} for ${query}`);
}

describe('OAI dates', () => {
  it('รองรับ 2 ระดับความละเอียด และปฏิเสธวันที่ผิด', () => {
    expect(parseOaiDate('2024-02-29')).toEqual({ iso: '2024-02-29T00:00:00.000Z', granularity: 'day' });
    expect(parseOaiDate('2024-01-01T10:20:30Z')?.granularity).toBe('second');
    expect(parseOaiDate('2023-02-29')).toBeNull();
    expect(parseOaiDate('2024-01-01T25:00:00Z')).toBeNull();
    expect(parseOaiDate('2024-1-1')).toBeNull();
  });

  it('until รวมทั้งวัน/ทั้งวินาที', () => {
    expect(untilExclusive(parseOaiDate('2024-01-01')!)).toBe('2024-01-02T00:00:00.000Z');
    expect(untilExclusive(parseOaiDate('2024-01-01T10:20:30Z')!)).toBe('2024-01-01T10:20:31.000Z');
    // TDC ส่งวันที่ที่ผู้ใช้เลือกเป็นเที่ยงคืน: ต้องรวมทั้งวัน
    expect(untilExclusive(parseOaiDate('2026-12-09T00:00:00Z')!)).toBe('2026-12-10T00:00:00.000Z');
  });

  it('formatDatestamp ตัดมิลลิวินาที', () => {
    expect(formatDatestamp('2024-05-06T07:08:09.123456+00:00')).toBe('2024-05-06T07:08:09Z');
  });
});

describe('resumptionToken', () => {
  it('encode/decode กลับไปกลับมาได้ และปฏิเสธ token ปลอม', () => {
    const state = { m: 'oai_dc', f: '2024-01-01T00:00:00.000Z', s: 'thesis', p: 't' as const, k: '120', c: 100, n: 350, nd: 0 };
    expect(decodeToken(encodeToken(state))).toEqual({ ...state, u: undefined });
    expect(decodeToken('not-a-token')).toBeNull();
    expect(decodeToken(Buffer.from('{"v":2}').toString('base64url'))).toBeNull();
    expect(decodeToken('ab$cd')).toBeNull();
  });

  it('token เป็นตัวเลขล้วน: ThaiLIS/TDC ตัดตัวอักษร E/F ทิ้งแล้วก็ยังใช้ได้', () => {
    const state = { m: 'oai_dc', f: '2026-08-31T17:00:00.000Z', u: '2026-12-06T17:00:01.000Z', p: 't' as const, c: 100, n: 5065, nd: 0, k: '6748' };
    const token = encodeToken(state);
    expect(token).toMatch(/^t\d+$/);
    // token ตัวเลขล้วนจาก deploy ก่อนหน้า (ไม่มี "t") ยังใช้ได้
    expect(decodeToken(token.slice(1))).toEqual({ ...state, s: undefined });
    expect(decodeToken(token.replace(/[EF]/g, ''))).toEqual({ ...state, s: undefined });
    // token เพี้ยน/ไม่ครบ ถูกปฏิเสธ
    expect(decodeToken(token.slice(0, -1))).toBeNull();
    expect(decodeToken('999')).toBeNull();
  });

  it('รับ token ที่ harvester ส่งกลับมาเพี้ยนได้ (ช่องว่าง, base64 มาตรฐาน, URL-encode ซ้ำ)', () => {
    const state = { m: 'oai_dc', f: '2026-09-01T00:00:00.000Z', p: 't' as const, k: '14533', c: 100, n: 5065, nd: 12 };
    const token = Buffer.from(JSON.stringify({ v: 1, ...state }), 'utf8').toString('base64url'); // รุ่นเดิม
    const standard = Buffer.from(JSON.stringify({ v: 1, ...state }), 'utf8').toString('base64');
    for (const t of [` ${token}\n`, standard, encodeURIComponent(standard), standard.replace(/\+/g, ' ')]) {
      expect(decodeToken(t)).toMatchObject(state);
    }
  });
});

describe('oaiPageSize', () => {
  it('อ่านจาก OAI_PAGE_SIZE และจำกัดช่วง 10-500', () => {
    const old = process.env.OAI_PAGE_SIZE;
    try {
      delete process.env.OAI_PAGE_SIZE;
      expect(oaiPageSize()).toBe(100);
      process.env.OAI_PAGE_SIZE = '400';
      expect(oaiPageSize()).toBe(400);
      process.env.OAI_PAGE_SIZE = '5000';
      expect(oaiPageSize()).toBe(500);
      process.env.OAI_PAGE_SIZE = '1';
      expect(oaiPageSize()).toBe(10);
      process.env.OAI_PAGE_SIZE = 'abc';
      expect(oaiPageSize()).toBe(100);
    } finally {
      if (old === undefined) delete process.env.OAI_PAGE_SIZE; else process.env.OAI_PAGE_SIZE = old;
    }
  });
});

describe('parseOaiRequest', () => {
  it('ตรวจ verb', () => {
    expectOaiError('', 'badVerb');
    expectOaiError('verb=Foo', 'badVerb');
    expectOaiError('verb=Identify&verb=Identify', 'badVerb');
    expect(parseOaiRequest(params('verb=Identify'))).toEqual({ verb: 'Identify' });
  });

  it('ตรวจอาร์กิวเมนต์ (เกิน/ซ้ำ/ขาด)', () => {
    expectOaiError('verb=Identify&foo=1', 'badArgument');
    expectOaiError('verb=GetRecord&identifier=x', 'badArgument');
    expectOaiError('verb=ListRecords', 'badArgument');
    expectOaiError('verb=ListRecords&metadataPrefix=oai_dc&metadataPrefix=oai_dc', 'badArgument');
    expectOaiError('verb=ListRecords&metadataPrefix=oai_dc&from=2024-01-01&until=2024-01-01T00:00:00Z', 'badArgument');
    expectOaiError('verb=ListRecords&metadataPrefix=oai_dc&from=2024-02-01&until=2024-01-01', 'badArgument');
    expectOaiError('verb=ListRecords&metadataPrefix=oai_dc&from=yesterday', 'badArgument');
    expectOaiError('verb=ListRecords&metadataPrefix=oai_dc&set=nope', 'badArgument');
  });

  it('metadataPrefix ที่ไม่รองรับ', () => {
    expectOaiError('verb=ListRecords&metadataPrefix=marc21', 'cannotDisseminateFormat');
    expectOaiError('verb=GetRecord&identifier=x&metadataPrefix=marc21', 'cannotDisseminateFormat');
  });

  it('resumptionToken ต้องใช้อย่างเดียว และต้องถูกต้อง', () => {
    expectOaiError('verb=ListRecords&resumptionToken=abc&metadataPrefix=oai_dc', 'badResumptionToken');
    expectOaiError('verb=ListRecords&resumptionToken=abc', 'badResumptionToken');
    expectOaiError('verb=ListSets&resumptionToken=abc', 'badResumptionToken');
    // ThaiLIS/TDC แนบ metadataPrefix/from มากับ token: ยอมรับ และใช้สถานะจาก token
    const tdc = encodeToken({ m: 'oai_dc', p: 't', k: '50', c: 100, n: 300, nd: 0 });
    expect(parseOaiRequest(params(`verb=ListRecords&resumptionToken=${tdc}&metadataPrefix=oai_dc&from=2026-09-01`)))
      .toMatchObject({ verb: 'ListRecords', fromToken: true, state: { k: '50', c: 100 } });
    const token = encodeToken({ m: 'oai_dc', p: 'd', k: '9', c: 100, n: 120, nd: 30 });
    const req = parseOaiRequest(params(`verb=ListIdentifiers&resumptionToken=${token}`));
    expect(req).toMatchObject({ verb: 'ListIdentifiers', fromToken: true, state: { p: 'd', k: '9', c: 100 } });
  });

  it('สร้างสถานะเริ่มต้นของ ListRecords', () => {
    const req = parseOaiRequest(params('verb=ListRecords&metadataPrefix=oai_dc&from=2024-01-01&until=2024-01-31&set=thesis'));
    expect(req).toEqual({
      verb: 'ListRecords',
      fromToken: false,
      state: { m: 'oai_dc', f: '2024-01-01T00:00:00.000Z', u: '2024-02-01T00:00:00.000Z', s: 'thesis', p: 't', c: 0, n: -1, nd: -1 },
    });
  });
});

describe('OAI identifiers', () => {
  it('แปลงกลับไปกลับมา และปฏิเสธ repository อื่น', () => {
    expect(oaiIdentifier('ir.example.ac.th', 42)).toBe('oai:ir.example.ac.th:42');
    expect(parseOaiIdentifier('oai:ir.example.ac.th:42', 'ir.example.ac.th')).toBe('42');
    expect(parseOaiIdentifier('oai:other.org:42', 'ir.example.ac.th')).toBeNull();
    expect(parseOaiIdentifier('oai:ir.example.ac.th:42;drop', 'ir.example.ac.th')).toBeNull();
  });
});

describe('sets & types', () => {
  it('setSpecsFor', () => {
    expect(setSpecsFor({ resource_type: 'วิทยานิพนธ์', education_level: 'ระดับปริญญาเอก' })).toEqual(['thesis', 'doctoral']);
    expect(setSpecsFor({ resource_type: 'บทความวิจัยการประชุมวิชาการระดับชาติมหาวิทยาลัยนอร์ทกรุงเทพ' })).toEqual(['conference-paper']);
    expect(setSpecsFor({})).toEqual([]);
  });

  it('euRepoType', () => {
    expect(euRepoType({ resource_type: 'วิทยานิพนธ์', education_level: 'ระดับปริญญาโท' })).toBe('info:eu-repo/semantics/masterThesis');
    expect(euRepoType({ resource_type: 'รายงานวิจัย', education_level: '' })).toBe('info:eu-repo/semantics/report');
    expect(euRepoType({ resource_type: '', education_level: '' })).toBeNull();
  });
});

describe('XML', () => {
  it('escape และตัดอักขระต้องห้ามของ XML', () => {
    expect(escapeXml(`<a & "b" 'c'>\u0001\u0008ok`)).toBe('&lt;a &amp; &quot;b&quot; &apos;c&apos;&gt;ok');
  });

  it('เนื้อหา element เขียน E/F เป็น character reference (ThaiLIS/TDC ตัดตัวอักษรนี้ทิ้ง) แต่ attribute ไม่แปลง', () => {
    expect(el('dc:creator', 'Fu Yingxue')).toBe('<dc:creator>&#70;u Yingxue</dc:creator>');
    expect(el('error', 'English', { code: 'idDoesNotExist' })).toBe('<error code="idDoesNotExist">&#69;nglish</error>');
    // ถอดกลับแบบตัวอ่าน XML ได้ข้อความเดิม
    const xml = toOaiDc({ id: 1, title_en: 'English Reading for Fu', author: 'Fu Yingxue' } as Thesis, 'https://ir.example.ac.th');
    expect(xml).not.toMatch(/>[^<]*[EF][^<]*</);
    const decoded = xml.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
    expect(decoded).toContain('English Reading for Fu');
    expect(decoded).toContain('<dc:creator>Fu Yingxue</dc:creator>');
  });

  it('toOaiDc ครบช่องหลัก', () => {
    const thesis: Thesis = {
      id: 7,
      pid: 'NBU-IR-000007',
      title_th: 'การศึกษา <ทดสอบ>',
      title_en: 'A Study',
      author: 'สมชาย ใจดี และ สมหญิง รักเรียน',
      advisor_1: 'วิชัย ทองดี',
      keywords: 'ภาวะผู้นำ, ครู',
      major: 'สาขาวิชาการจัดการ',
      abstract_th: 'บทคัดย่อ',
      publish_year: '2567',
      resource_type: 'วิทยานิพนธ์',
      education_level: 'ระดับปริญญาโท',
      drive_url: 'https://drive.google.com/x',
      doi: '10.1234/abc',
    };
    const xml = toOaiDc(thesis, 'https://ir.example.ac.th');
    expect(xml).toContain('<dc:title xml:lang="th">การศึกษา &lt;ทดสอบ&gt;</dc:title>');
    expect(xml).toContain('<dc:creator>สมชาย ใจดี</dc:creator><dc:creator>สมหญิง รักเรียน</dc:creator>');
    expect(xml).toContain('<dc:contributor>วิชัย ทองดี</dc:contributor>');
    expect(xml).toContain('<dc:subject>ภาวะผู้นำ</dc:subject><dc:subject>ครู</dc:subject>');
    expect(xml).toContain('<dc:date>2024</dc:date>');
    expect(xml).toContain('<dc:type>info:eu-repo/semantics/masterThesis</dc:type>');
    expect(xml).toContain('<dc:identifier>https://ir.example.ac.th/pid/NBU-IR-000007</dc:identifier>');
    expect(xml).toContain('<dc:identifier>https://doi.org/10.1234/abc</dc:identifier>');
    // ไม่มี identifier ที่ไม่ใช่ URL (TDC ถือว่าทุกตัวเป็นลิงก์)
    expect(xml).not.toContain('<dc:identifier>NBU-IR-000007</dc:identifier>');
    // หัวเรื่องภาษาไทยมาก่อนคำสำคัญ
    const withHeadings = toOaiDc({ ...thesis, subject_headings: 'ภาวะผู้นำ -- วิจัย\nครู -- วิจัย' }, 'https://ir.example.ac.th');
    expect(withHeadings).toContain('<dc:subject xml:lang="th">ภาวะผู้นำ -- วิจัย</dc:subject><dc:subject xml:lang="th">ครู -- วิจัย</dc:subject><dc:subject>ภาวะผู้นำ</dc:subject>');
    expect(xml).toContain('<dc:format>application/pdf</dc:format>');
    expect(xml).not.toContain('drive.google.com');
  });
});
