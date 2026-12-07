// app/lib/sru/handler.ts
// SRU 1.1/1.2 (Search/Retrieve via URL — Z39.50 รุ่นที่ทำงานผ่าน HTTP) ให้ระบบห้องสมุด (MATRIX/Koha)
// ค้นและดึงระเบียน MARCXML ไปลงรายการ: Cataloging → New from Z39.50/SRU
// operation: explain, searchRetrieve — การค้นจริงฉีดเข้ามาทาง deps (ทดสอบได้โดยไม่ต้องมีฐานข้อมูล)

import { thesisToMarc, toMarcXmlRecord, type MarcSource } from '../marc';
import { escapeXml } from '../oai/xml';
import { CqlSyntaxError, parseCql } from './cql';
import { SRU_INDEXES, UnsupportedIndexError, cqlToFilter } from './filter';

export const SRU_DEFAULT_RECORDS = 10;
export const SRU_MAX_RECORDS = 50;
const NS = 'http://www.loc.gov/zing/srw/';
const DIAG_NS = 'http://www.loc.gov/zing/srw/diagnostic/';

/** schema ที่ส่งได้ (ส่ง MARCXML เสมอ) — schema อื่นตอบ diagnostic 66 */
const MARC_SCHEMAS = new Set([
  '', 'marcxml', 'marc21', 'marc', 'usmarc', 'marc21-xml', 'marcxml-v1.1', 'info:srw/schema/1/marcxml-v1.1', 'info:srw/schema/1/marcxml-1.1',
  'http://www.loc.gov/marc21/slim', 'f', 'b', 'xml',
]);

export interface SruSearchResult { total: number; rows: MarcSource[] }
export interface SruDeps {
  /** ค้นด้วยตัวกรอง PostgREST: offset เริ่มที่ 0 */
  search: (filter: string, offset: number, limit: number) => Promise<SruSearchResult>;
  siteUrl: string;
  host: string;
}

function diagnostic(code: number, message: string, details?: string): string {
  return `<diagnostics><diagnostic xmlns="${DIAG_NS}"><uri>info:srw/diagnostic/1/${code}</uri>${details ? `<details>${escapeXml(details)}</details>` : ''}<message>${escapeXml(message)}</message></diagnostic></diagnostics>`;
}

const doc = (body: string) => `<?xml version="1.0" encoding="UTF-8"?>\n${body}`;

function searchResponse(version: string, inner: string): string {
  return doc(`<searchRetrieveResponse xmlns="${NS}"><version>${version}</version>${inner}</searchRetrieveResponse>`);
}

function explain(version: string, host: string): string {
  const indexes = SRU_INDEXES.map((i) => `<index><title>${i}</title><map><name set="local">${i}</name></map></index>`).join('');
  return doc(
    `<explainResponse xmlns="${NS}"><version>${version}</version><record>` +
      '<recordSchema>http://explain.z3950.org/dtd/2.0/</recordSchema><recordPacking>xml</recordPacking><recordData>' +
      '<explain xmlns="http://explain.z3950.org/dtd/2.0/">' +
      `<serverInfo protocol="SRU" version="${version}"><host>${escapeXml(host)}</host><port>443</port><database>sru</database></serverInfo>` +
      '<databaseInfo><title lang="th" primary="true">คลังปัญญามหาวิทยาลัยนอร์ทกรุงเทพ (NBU Institutional Repository)</title></databaseInfo>' +
      `<indexInfo><set identifier="info:srw/cql-context-set/2/local" name="local"/>${indexes}</indexInfo>` +
      '<schemaInfo><schema identifier="info:srw/schema/1/marcxml-v1.1" name="marcxml" sort="false" retrieve="true"><title>MARCXML</title></schema></schemaInfo>' +
      `<configInfo><default type="numberOfRecords">${SRU_DEFAULT_RECORDS}</default><setting type="maximumRecords">${SRU_MAX_RECORDS}</setting></configInfo>` +
      '</explain></recordData></record></explainResponse>',
  );
}

function intParam(v: string | null, fallback: number): number | null {
  if (v === null || v === '') return fallback;
  return /^\d+$/.test(v) ? Number(v) : null;
}

/** คืน XML ของคำตอบ SRU */
export async function handleSru(params: URLSearchParams, deps: SruDeps): Promise<string> {
  const version = params.get('version') === '1.1' ? '1.1' : '1.2';
  const operation = (params.get('operation') || (params.get('query') ? 'searchRetrieve' : 'explain')).trim();

  if (operation === 'explain') return explain(version, deps.host);
  if (operation !== 'searchRetrieve') {
    return searchResponse(version, `<numberOfRecords>0</numberOfRecords>${diagnostic(4, 'Unsupported operation', operation)}`);
  }

  const fail = (code: number, message: string, details?: string) =>
    searchResponse(version, `<numberOfRecords>0</numberOfRecords>${diagnostic(code, message, details)}`);

  const query = params.get('query')?.trim();
  if (!query) return fail(7, 'Mandatory parameter not supplied', 'query');
  const start = intParam(params.get('startRecord'), 1);
  if (start === null || start < 1) return fail(6, 'Unsupported parameter value', 'startRecord');
  const max = intParam(params.get('maximumRecords'), SRU_DEFAULT_RECORDS);
  if (max === null) return fail(6, 'Unsupported parameter value', 'maximumRecords');
  const schema = (params.get('recordSchema') || '').toLowerCase();
  if (!MARC_SCHEMAS.has(schema)) return fail(66, 'Unknown schema for retrieval', params.get('recordSchema') ?? '');
  const packing = (params.get('recordPacking') || 'xml').toLowerCase();
  if (packing !== 'xml' && packing !== 'string') return fail(71, 'Unsupported record packing', packing);

  let filter: string;
  try {
    filter = cqlToFilter(parseCql(query));
  } catch (err) {
    if (err instanceof UnsupportedIndexError) return fail(16, 'Unsupported index', err.index);
    if (err instanceof CqlSyntaxError) return fail(10, 'Query syntax error', err.message);
    throw err;
  }

  const limit = Math.min(SRU_MAX_RECORDS, max);
  const { total, rows } = await deps.search(filter, start - 1, limit);
  const records = limit === 0 ? [] : rows.slice(0, limit);
  const recordsXml = records.map((row, i) => {
    const xml = toMarcXmlRecord(thesisToMarc(row, { siteUrl: deps.siteUrl }));
    const data = packing === 'string' ? escapeXml(xml) : xml;
    return `<record><recordSchema>info:srw/schema/1/marcxml-v1.1</recordSchema><recordPacking>${packing}</recordPacking><recordData>${data}</recordData><recordPosition>${start + i}</recordPosition></record>`;
  }).join('');
  const next = start + records.length <= total && records.length > 0 ? `<nextRecordPosition>${start + records.length}</nextRecordPosition>` : '';

  return searchResponse(
    version,
    `<numberOfRecords>${total}</numberOfRecords>${records.length ? `<records>${recordsXml}</records>` : ''}${next}`,
  );
}
