// ทดสอบ OAI-PMH ทั้งกระบวนการ (แบ่งหน้า, รายการที่ถูกลบ, error) โดยจำลองชั้นฐานข้อมูล
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ResumptionState } from '../app/lib/oai/token';

interface Row {
  id: number;
  title_th: string;
  resource_type: string;
  education_level: string;
  updated_at: string;
}
interface Deleted {
  thesis_id: string;
  pid: string;
  deleted_at: string;
}

const THESES: Row[] = Array.from({ length: 250 }, (_, i) => ({
  id: i + 1,
  title_th: `เรื่องที่ ${i + 1} & <ทดสอบ>`,
  resource_type: i % 2 === 0 ? 'วิทยานิพนธ์' : 'สารนิพนธ์',
  education_level: 'ระดับปริญญาโท',
  updated_at: new Date(Date.UTC(2024, 0, 1 + (i % 60))).toISOString(),
}));
const DELETED: Deleted[] = Array.from({ length: 30 }, (_, i) => ({
  thesis_id: String(1000 + i),
  pid: `NBU-IR-00${1000 + i}`,
  deleted_at: '2024-03-15T00:00:00.000Z',
}));

const inRange = (date: string, s: Pick<ResumptionState, 'f' | 'u'>) => (!s.f || date >= s.f) && (!s.u || date < s.u);
const matchesSet = (t: Row, set?: string) =>
  !set || (set === 'thesis' && t.resource_type === 'วิทยานิพนธ์') || (set === 'independent-study' && t.resource_type === 'สารนิพนธ์');

vi.mock('../app/lib/oai/repository', () => ({
  countRecords: async (s: ResumptionState) => {
    const total = THESES.filter((t) => inRange(t.updated_at, s) && matchesSet(t, s.s)).length;
    const deleted = s.s ? 0 : DELETED.filter((d) => inRange(d.deleted_at, s)).length;
    return { total: total + deleted, deleted };
  },
  fetchThesisPage: async (s: ResumptionState, limit: number) =>
    THESES.filter((t) => inRange(t.updated_at, s) && matchesSet(t, s.s) && (!s.k || t.id > Number(s.k))).slice(0, limit),
  fetchDeletedPage: async (s: ResumptionState, limit: number) =>
    DELETED.filter((d) => inRange(d.deleted_at, s) && (!s.k || d.thesis_id > s.k)).slice(0, limit),
  getThesisById: async (id: string) => THESES.find((t) => String(t.id) === id) ?? null,
  getDeletedById: async (id: string) => DELETED.find((d) => d.thesis_id === id) ?? null,
  getEarliestDatestamp: async () => '2024-01-01T00:00:00.000Z',
}));

process.env.NEXT_PUBLIC_SITE_URL = 'https://ir.example.ac.th';
const BASE = 'https://ir.example.ac.th/oai';

let handle: (q: string) => Promise<string>;
beforeAll(async () => {
  const { handleOaiRequest } = await import('../app/lib/oai/handler');
  handle = async (q) => (await handleOaiRequest(new URLSearchParams(q), BASE)).text();
});

const count = (xml: string, tag: string) => (xml.match(new RegExp(`<${tag}[ >]`, 'g')) || []).length;
const token = (xml: string) => xml.match(/<resumptionToken[^>]*>([^<]*)<\/resumptionToken>/)?.[1] ?? null;
const tokenAttrs = (xml: string) => xml.match(/<resumptionToken ([^>]*?)\/?>/)?.[1] ?? '';

describe('OAI-PMH handler', () => {
  it('Identify', async () => {
    const xml = await handle('verb=Identify');
    expect(xml).toContain('<request verb="Identify">https://ir.example.ac.th/oai</request>');
    expect(xml).toContain('<protocolVersion>2.0</protocolVersion>');
    expect(xml).toContain('<deletedRecord>transient</deletedRecord>');
    expect(xml).toContain('<repositoryIdentifier>ir.example.ac.th</repositoryIdentifier>');
    expect(xml).toContain('<earliestDatestamp>2024-01-01T00:00:00Z</earliestDatestamp>');
  });

  it('ListIdentifiers: แบ่งหน้าครบทุกรายการ รวมรายการที่ถูกลบ และ token สุดท้ายว่าง', async () => {
    const seen = new Set<string>();
    let deleted = 0;
    let xml = await handle('verb=ListIdentifiers&metadataPrefix=oai_dc');
    let pages = 1;
    for (;;) {
      for (const m of xml.matchAll(/<identifier>([^<]+)<\/identifier>/g)) seen.add(m[1]);
      deleted += (xml.match(/status="deleted"/g) || []).length;
      const next = token(xml);
      if (!next) {
        expect(tokenAttrs(xml)).toContain('completeListSize="280"');
        break;
      }
      xml = await handle(`verb=ListIdentifiers&resumptionToken=${next}`);
      pages++;
      expect(pages).toBeLessThan(10);
    }
    expect(seen.size).toBe(280);
    expect(deleted).toBe(30);
    expect(pages).toBe(3);
  });

  it('ListRecords ตาม set: ไม่รวมรายการที่ถูกลบ', async () => {
    const xml = await handle('verb=ListRecords&metadataPrefix=oai_dc&set=thesis');
    expect(count(xml, 'record')).toBe(100);
    expect(tokenAttrs(xml)).toContain('completeListSize="125"');
    const next = await handle(`verb=ListRecords&resumptionToken=${token(xml)}`);
    expect(count(next, 'record')).toBe(25);
    expect(next).not.toContain('status="deleted"');
    expect(next).toMatch(/<resumptionToken completeListSize="125" cursor="100"\/>/);
  });

  it('กรองตามวันที่ (until รวมทั้งวัน)', async () => {
    const xml = await handle('verb=ListIdentifiers&metadataPrefix=oai_dc&from=2024-01-01&until=2024-01-01');
    // updated_at วันที่ 1 ม.ค. มีทุก 60 รายการ: id 1, 61, 121, 181, 241
    expect(count(xml, 'header')).toBe(5);
    expect(token(xml)).toBeNull();
  });

  it('noRecordsMatch', async () => {
    const xml = await handle('verb=ListRecords&metadataPrefix=oai_dc&from=2030-01-01');
    expect(xml).toContain('<error code="noRecordsMatch">');
  });

  it('GetRecord: ปกติ / ถูกลบ / ไม่พบ', async () => {
    const ok = await handle('verb=GetRecord&metadataPrefix=oai_dc&identifier=oai:ir.example.ac.th:5');
    expect(ok).toContain('<oai_dc:dc');
    expect(ok).toContain('เรื่องที่ 5 &amp; &lt;ทดสอบ&gt;');
    expect(ok).toContain('<setSpec>thesis</setSpec>');
    const gone = await handle('verb=GetRecord&metadataPrefix=oai_dc&identifier=oai:ir.example.ac.th:1003');
    expect(gone).toContain('<header status="deleted">');
    expect(gone).not.toContain('<metadata>');
    const missing = await handle('verb=GetRecord&metadataPrefix=oai_dc&identifier=oai:ir.example.ac.th:99999');
    expect(missing).toContain('<error code="idDoesNotExist">');
  });

  it('badVerb / badArgument: <request> ไม่มี attribute', async () => {
    const xml = await handle('verb=Nope&x=1');
    expect(xml).toContain(`<request>${BASE}</request>`);
    expect(xml).toContain('<error code="badVerb">');
  });

  it('ListMetadataFormats กับ identifier ที่ไม่มีอยู่', async () => {
    expect(await handle('verb=ListMetadataFormats')).toContain('<metadataPrefix>oai_dc</metadataPrefix>');
    expect(await handle('verb=ListMetadataFormats&identifier=oai:ir.example.ac.th:99999')).toContain('idDoesNotExist');
  });

  it('ListSets', async () => {
    const xml = await handle('verb=ListSets');
    expect(count(xml, 'set')).toBe(7);
  });
});
