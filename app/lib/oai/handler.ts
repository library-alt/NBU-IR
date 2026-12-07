// app/lib/oai/handler.ts
// ประมวลผลคำขอ OAI-PMH แล้วคืน XML
import 'server-only';
import { getSiteUrl, optionalEnv } from '../env';
import { formatDatestamp } from './dates';
import { toOaiDc } from './dc';
import {
  METADATA_PREFIXES, OaiError, oaiIdentifier, oaiPageSize, parseOaiIdentifier, parseOaiRequest, requestAttributes,
} from './protocol';
import {
  countRecords, fetchDeletedPage, fetchThesisPage, getDeletedById, getEarliestDatestamp, getThesisById,
  type DeletedRecord, type OaiThesis,
} from './repository';
import { envelope, errorBody, xmlResponse } from './response';
import { OAI_SETS, setSpecsFor } from './sets';
import { encodeToken, type ResumptionState } from './token';
import { el, wrap } from './xml';

export const REPOSITORY_NAME = 'คลังปัญญามหาวิทยาลัยนอร์ทกรุงเทพ (NBU Institutional Repository)';

export function getRepositoryId(): string {
  return optionalEnv('OAI_REPOSITORY_IDENTIFIER') || new URL(getSiteUrl()).hostname;
}

function getAdminEmail(): string {
  return optionalEnv('OAI_ADMIN_EMAIL') || `webmaster@${new URL(getSiteUrl()).hostname}`;
}

function header(repoId: string, t: OaiThesis): string {
  return wrap(
    'header',
    el('identifier', oaiIdentifier(repoId, t.id)) +
      el('datestamp', formatDatestamp(t.updated_at || t.created_at)) +
      setSpecsFor(t).map((s) => el('setSpec', s)).join(''),
  );
}

function deletedHeader(repoId: string, d: DeletedRecord): string {
  return wrap(
    'header',
    el('identifier', oaiIdentifier(repoId, d.thesis_id)) + el('datestamp', formatDatestamp(d.deleted_at)),
    { status: 'deleted' },
  );
}

function record(repoId: string, siteUrl: string, t: OaiThesis): string {
  return wrap('record', header(repoId, t) + wrap('metadata', toOaiDc(t, siteUrl)));
}

async function identify(repoId: string, baseUrl: string): Promise<string> {
  const earliest = await getEarliestDatestamp();
  const description = wrap(
    'description',
    wrap(
      'oai-identifier',
      el('scheme', 'oai') +
        el('repositoryIdentifier', repoId) +
        el('delimiter', ':') +
        el('sampleIdentifier', oaiIdentifier(repoId, 1)),
      {
        xmlns: 'http://www.openarchives.org/OAI/2.0/oai-identifier',
        'xsi:schemaLocation': 'http://www.openarchives.org/OAI/2.0/oai-identifier http://www.openarchives.org/OAI/2.0/oai-identifier.xsd',
      },
    ),
  );
  return wrap(
    'Identify',
    el('repositoryName', REPOSITORY_NAME) +
      el('baseURL', baseUrl) +
      el('protocolVersion', '2.0') +
      el('adminEmail', getAdminEmail()) +
      el('earliestDatestamp', formatDatestamp(earliest || '2000-01-01T00:00:00Z')) +
      el('deletedRecord', 'transient') +
      el('granularity', 'YYYY-MM-DDThh:mm:ssZ') +
      description,
  );
}

function metadataFormats(): string {
  return wrap(
    'ListMetadataFormats',
    METADATA_PREFIXES.map((prefix) =>
      wrap(
        'metadataFormat',
        el('metadataPrefix', prefix) +
          el('schema', 'http://www.openarchives.org/OAI/2.0/oai_dc.xsd') +
          el('metadataNamespace', 'http://www.openarchives.org/OAI/2.0/oai_dc/'),
      ),
    ).join(''),
  );
}

async function listItems(verb: 'ListIdentifiers' | 'ListRecords', input: ResumptionState, fromToken: boolean, repoId: string, siteUrl: string) {
  const state = { ...input };
  if (state.n < 0) {
    const counts = await countRecords(state);
    state.n = counts.total;
    state.nd = counts.deleted;
  }

  const items: string[] = [];
  let next: ResumptionState | null = null;
  let deletedState: ResumptionState | null = state.p === 'd' ? state : null;

  const PAGE_SIZE = oaiPageSize();
  if (state.p === 't') {
    const rows = await fetchThesisPage(state, PAGE_SIZE + 1);
    const page = rows.slice(0, PAGE_SIZE);
    for (const t of page) items.push(verb === 'ListRecords' ? record(repoId, siteUrl, t) : header(repoId, t));
    if (rows.length > PAGE_SIZE) {
      next = { ...state, k: String(page[page.length - 1].id), c: state.c + page.length };
    } else if (!state.s && state.nd > 0) {
      // รายการปกติหมดแล้ว ต่อด้วยรายการที่ถูกลบในหน้าเดียวกัน (ถ้ายังมีที่ว่าง)
      deletedState = { ...state, p: 'd', k: undefined };
    }
  }

  if (deletedState && !next) {
    const room = PAGE_SIZE - items.length;
    if (room === 0) {
      next = { ...deletedState, c: state.c + items.length };
    } else {
      const rows = await fetchDeletedPage(deletedState, room + 1);
      const page = rows.slice(0, room);
      for (const d of page) {
        const h = deletedHeader(repoId, d);
        items.push(verb === 'ListRecords' ? wrap('record', h) : h);
      }
      if (rows.length > room) next = { ...deletedState, k: page[page.length - 1].thesis_id, c: state.c + items.length };
    }
  }

  if (items.length === 0 && !next) {
    if (!fromToken) throw new OaiError('noRecordsMatch', 'ไม่พบรายการตามเงื่อนไขที่ระบุ');
  }

  let tokenXml = '';
  if (next) {
    tokenXml = el('resumptionToken', encodeToken(next), { completeListSize: state.n, cursor: state.c });
  } else if (fromToken) {
    // หน้าสุดท้ายของรายการที่ถูกแบ่งหน้า: ต้องมี resumptionToken ว่าง
    tokenXml = el('resumptionToken', '', { completeListSize: state.n, cursor: state.c });
  }
  return wrap(verb, items.join('') + tokenXml);
}

async function getRecord(identifier: string, repoId: string, siteUrl: string): Promise<string> {
  const id = parseOaiIdentifier(identifier, repoId);
  if (!id) throw new OaiError('idDoesNotExist', `ไม่พบรายการ ${identifier}`);
  const thesis = await getThesisById(id);
  if (thesis) return wrap('GetRecord', record(repoId, siteUrl, thesis));
  const deleted = await getDeletedById(id);
  if (deleted) return wrap('GetRecord', wrap('record', deletedHeader(repoId, deleted)));
  throw new OaiError('idDoesNotExist', `ไม่พบรายการ ${identifier}`);
}

export async function handleOaiRequest(params: URLSearchParams, baseUrl: string): Promise<Response> {
  const repoId = getRepositoryId();
  const siteUrl = getSiteUrl();
  let req;
  try {
    req = parseOaiRequest(params);
  } catch (err) {
    if (err instanceof OaiError) {
      // บันทึกคำขอที่ถูกปฏิเสธ (ดูได้ใน Vercel Logs) เพื่อตรวจว่า harvester ส่งอะไรมา
      console.warn(`[oai] ${err.code}: ${params.toString().slice(0, 600)}`);
      // badVerb/badArgument: ห้ามใส่อาร์กิวเมนต์ใน <request>
      const attrs = err.code === 'badVerb' || err.code === 'badArgument' ? null : requestAttributes(params);
      return xmlResponse(envelope(baseUrl, attrs, errorBody(err.code, err.message)));
    }
    throw err;
  }

  const attrs = requestAttributes(params);
  try {
    let body: string;
    switch (req.verb) {
      case 'Identify':
        body = await identify(repoId, baseUrl);
        break;
      case 'ListMetadataFormats':
        if (req.identifier) {
          const id = parseOaiIdentifier(req.identifier, repoId);
          const exists = id && ((await getThesisById(id)) || (await getDeletedById(id)));
          if (!exists) throw new OaiError('idDoesNotExist', `ไม่พบรายการ ${req.identifier}`);
        }
        body = metadataFormats();
        break;
      case 'ListSets':
        body = wrap('ListSets', OAI_SETS.map((s) => wrap('set', el('setSpec', s.spec) + el('setName', s.name))).join(''));
        break;
      case 'GetRecord':
        body = await getRecord(req.identifier, repoId, siteUrl);
        break;
      default:
        body = await listItems(req.verb, req.state, req.fromToken, repoId, siteUrl);
        // บันทึกการเก็บเกี่ยวแต่ละหน้า (ดูใน Vercel Logs ว่า harvester ดึงถึงหน้าไหน)
        console.info(`[oai] ${req.verb} ok cursor=${req.state.c} records=${(body.match(/<header[ >]/g) || []).length} next=${/<resumptionToken[^>]*>[^<]+</.test(body) ? 'yes' : 'no'}`);
    }
    return xmlResponse(envelope(baseUrl, attrs, body));
  } catch (err) {
    if (err instanceof OaiError) {
      console.warn(`[oai] ${err.code}: ${params.toString().slice(0, 600)}`);
      return xmlResponse(envelope(baseUrl, attrs, errorBody(err.code, err.message)));
    }
    console.error('[oai]', err);
    return new Response('OAI-PMH: internal error', { status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

