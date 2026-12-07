// app/lib/oai/protocol.ts
// ตรวจคำขอ OAI-PMH 2.0 ตามข้อกำหนด (http://www.openarchives.org/OAI/openarchivesprotocol.html)
import { parseOaiDate, untilExclusive } from './dates';
import { findSet } from './sets';
import { decodeToken, type ResumptionState } from './token';

export const METADATA_PREFIXES = ['oai_dc'] as const;
export const PAGE_SIZE = 100;
/** ขนาดสูงสุดที่ยอมให้ตั้ง (หน้าละ ~5 KB ต่อรายการ — 500 รายการยังต่ำกว่าขีดจำกัดขนาดคำตอบของ Vercel 4.5 MB) */
export const MAX_PAGE_SIZE = 500;

/**
 * จำนวนรายการต่อหน้า: ตั้งด้วย env OAI_PAGE_SIZE (ค่าเริ่มต้น 100, ช่วง 10–500)
 * harvester บางระบบ (เช่น ThaiLIS/TDC) หยุดหลังดึงไม่กี่หน้า หน้าใหญ่ขึ้น = ดึงครบด้วยคำขอน้อยลง
 */
export function oaiPageSize(): number {
  const n = Number(process.env.OAI_PAGE_SIZE);
  return Number.isInteger(n) ? Math.min(MAX_PAGE_SIZE, Math.max(10, n)) : PAGE_SIZE;
}

export type OaiErrorCode =
  | 'badArgument' | 'badResumptionToken' | 'badVerb' | 'cannotDisseminateFormat'
  | 'idDoesNotExist' | 'noRecordsMatch' | 'noMetadataFormats' | 'noSetHierarchy';

export class OaiError extends Error {
  constructor(public readonly code: OaiErrorCode, message: string) {
    super(message);
    this.name = 'OaiError';
  }
}

export type OaiRequest =
  | { verb: 'Identify' }
  | { verb: 'ListMetadataFormats'; identifier?: string }
  | { verb: 'ListSets' }
  | { verb: 'GetRecord'; identifier: string; metadataPrefix: string }
  | { verb: 'ListIdentifiers' | 'ListRecords'; state: ResumptionState; fromToken: boolean };

const VERB_ARGS: Record<string, { required: string[]; optional: string[]; exclusive?: string }> = {
  Identify: { required: [], optional: [] },
  ListMetadataFormats: { required: [], optional: ['identifier'] },
  ListSets: { required: [], optional: [], exclusive: 'resumptionToken' },
  GetRecord: { required: ['identifier', 'metadataPrefix'], optional: [] },
  ListIdentifiers: { required: ['metadataPrefix'], optional: ['from', 'until', 'set'], exclusive: 'resumptionToken' },
  ListRecords: { required: ['metadataPrefix'], optional: ['from', 'until', 'set'], exclusive: 'resumptionToken' },
};

/** อาร์กิวเมนต์ที่ใช้ใส่ใน <request> (ใส่เฉพาะเมื่อคำขอถูกต้องตามไวยากรณ์) */
export function requestAttributes(params: URLSearchParams): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const [k, v] of params) attrs[k] = v;
  return attrs;
}

function assertPrefix(prefix: string) {
  if (!(METADATA_PREFIXES as readonly string[]).includes(prefix)) {
    throw new OaiError('cannotDisseminateFormat', `ไม่รองรับ metadataPrefix "${prefix}" (รองรับ: ${METADATA_PREFIXES.join(', ')})`);
  }
}

/** แปลง/ตรวจพารามิเตอร์ของคำขอ: โยน OaiError ถ้าไม่ถูกต้อง */
export function parseOaiRequest(params: URLSearchParams): OaiRequest {
  const verbs = params.getAll('verb');
  if (verbs.length !== 1) throw new OaiError('badVerb', verbs.length ? 'ระบุ verb ซ้ำ' : 'ไม่ได้ระบุ verb');
  const verb = verbs[0];
  const spec = VERB_ARGS[verb];
  if (!spec) throw new OaiError('badVerb', `ไม่รู้จัก verb "${verb}"`);

  const seen = new Set<string>();
  for (const key of params.keys()) {
    if (key === 'verb') continue;
    if (seen.has(key)) throw new OaiError('badArgument', `ระบุอาร์กิวเมนต์ "${key}" ซ้ำ`);
    seen.add(key);
    if (![...spec.required, ...spec.optional, spec.exclusive].includes(key)) {
      throw new OaiError('badArgument', `อาร์กิวเมนต์ "${key}" ใช้กับ ${verb} ไม่ได้`);
    }
  }

  if (spec.exclusive && seen.has(spec.exclusive)) {
    // ตามมาตรฐาน resumptionToken ต้องมาเดี่ยว ๆ แต่ harvester บางระบบ (เช่น ThaiLIS/TDC) ส่ง metadataPrefix/from/set
    // แนบมาด้วย — ค่าเหล่านั้นอยู่ใน token อยู่แล้ว จึงยอมรับและไม่สนใจ แทนที่จะปฏิเสธทั้งคำขอ
    const token = params.get(spec.exclusive)!;
    if (verb === 'ListSets') throw new OaiError('badResumptionToken', 'รายการ set ไม่มีการแบ่งหน้า');
    const state = decodeToken(token);
    if (!state) throw new OaiError('badResumptionToken', 'resumptionToken ไม่ถูกต้องหรือหมดอายุ');
    return { verb: verb as 'ListIdentifiers' | 'ListRecords', state, fromToken: true };
  }

  for (const key of spec.required) {
    if (!params.get(key)) throw new OaiError('badArgument', `ต้องระบุอาร์กิวเมนต์ "${key}"`);
  }

  switch (verb) {
    case 'Identify':
    case 'ListSets':
      return { verb };
    case 'ListMetadataFormats': {
      const identifier = params.get('identifier') ?? undefined;
      return { verb, identifier };
    }
    case 'GetRecord': {
      const metadataPrefix = params.get('metadataPrefix')!;
      assertPrefix(metadataPrefix);
      return { verb, identifier: params.get('identifier')!, metadataPrefix };
    }
    default: {
      const metadataPrefix = params.get('metadataPrefix')!;
      assertPrefix(metadataPrefix);
      const fromRaw = params.get('from');
      const untilRaw = params.get('until');
      const from = fromRaw ? parseOaiDate(fromRaw) : null;
      const until = untilRaw ? parseOaiDate(untilRaw) : null;
      if (fromRaw && !from) throw new OaiError('badArgument', `รูปแบบวันที่ from ไม่ถูกต้อง: ${fromRaw}`);
      if (untilRaw && !until) throw new OaiError('badArgument', `รูปแบบวันที่ until ไม่ถูกต้อง: ${untilRaw}`);
      if (from && until) {
        if (from.granularity !== until.granularity) throw new OaiError('badArgument', 'from และ until ต้องมีความละเอียดเท่ากัน');
        if (from.iso > until.iso) throw new OaiError('badArgument', 'from ต้องไม่มากกว่า until');
      }
      const set = params.get('set') ?? undefined;
      if (set && !findSet(set)) throw new OaiError('badArgument', `ไม่รู้จัก set "${set}"`);
      return {
        verb: verb as 'ListIdentifiers' | 'ListRecords',
        fromToken: false,
        state: {
          m: metadataPrefix,
          f: from?.iso,
          u: until ? untilExclusive(until) : undefined,
          s: set,
          p: 't',
          c: 0,
          n: -1,
          nd: -1,
        },
      };
    }
  }
}

/** แปลง OAI identifier ("oai:<repo>:<id>") เป็น id ภายใน (คืน null ถ้าไม่ใช่ของ repository นี้) */
export function parseOaiIdentifier(identifier: string, repositoryId: string): string | null {
  const prefix = `oai:${repositoryId}:`;
  if (!identifier.startsWith(prefix)) return null;
  const local = identifier.slice(prefix.length);
  return /^[A-Za-z0-9-]{1,64}$/.test(local) ? local : null;
}

export function oaiIdentifier(repositoryId: string, id: string | number): string {
  return `oai:${repositoryId}:${id}`;
}
