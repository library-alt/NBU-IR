// app/lib/sru/filter.ts
// แปลงคำค้น CQL เป็นตัวกรองแบบต้นไม้ของ PostgREST (ใช้กับ supabase-js .or(...))
// เช่น title="การพัฒนา" and author="เหลียง"
//  → and(or(title_th.ilike."*การพัฒนา*",title_en.ilike."*การพัฒนา*"),or(author.ilike."*เหลียง*"))

import type { CqlClause, CqlNode } from './cql';

export class UnsupportedIndexError extends Error {
  constructor(public readonly index: string) {
    super(`ไม่รองรับ index "${index}"`);
  }
}

/** index ที่รองรับ → คอลัมน์ที่ค้น (ชื่อแบบ Dublin Core / Bath / ชื่อที่ตั้งใน Koha ใช้ได้ทั้งหมด) */
const TEXT_INDEXES: Record<string, string[]> = {
  any: ['title_th', 'title_en', 'author', 'keywords', 'major', 'abstract_th', 'abstract_en', 'advisor_1', 'advisor_2', 'advisor_3', 'call_number'],
  title: ['title_th', 'title_en'],
  author: ['author'],
  advisor: ['advisor_1', 'advisor_2', 'advisor_3'],
  subject: ['keywords', 'major'],
  abstract: ['abstract_th', 'abstract_en'],
  callnumber: ['call_number'],
};

const ALIASES: Record<string, string> = {
  'cql.serverchoice': 'any', 'cql.anywhere': 'any', 'cql.keywords': 'any', anywhere: 'any', srchany: 'any', keyword: 'any', kw: 'any', text: 'any', 'bath.any': 'any',
  'dc.title': 'title', 'bath.title': 'title', ti: 'title',
  'dc.creator': 'author', 'dc.author': 'author', creator: 'author', 'bath.author': 'author', 'bath.name': 'author', name: 'author', au: 'author',
  'dc.contributor': 'advisor', contributor: 'advisor',
  'dc.subject': 'subject', 'bath.subject': 'subject', keywords: 'subject', su: 'subject',
  'dc.description': 'abstract', description: 'abstract',
  lccall: 'callnumber', 'bath.lccall': 'callnumber', 'local.callnumber': 'callnumber', 'call-number': 'callnumber', 'dc.callnumber': 'callnumber',
  controlnumber: 'pid', 'rec.id': 'pid', 'local.pid': 'pid', 'dc.identifier': 'pid', identifier: 'pid', 'bath.localcontrolnumber': 'pid',
  'dc.date': 'year', date: 'year', 'bath.date': 'year', yr: 'year',
};

export const SRU_INDEXES = ['any', 'title', 'author', 'advisor', 'subject', 'abstract', 'callnumber', 'pid', 'year'] as const;

export function canonicalIndex(index: string): string {
  const i = index.toLowerCase();
  const name = ALIASES[i] ?? i;
  if (TEXT_INDEXES[name] || name === 'pid' || name === 'year') return name;
  throw new UnsupportedIndexError(index);
}

/** ค่าในตัวกรอง PostgREST: ครอบด้วย "..." เพื่อให้มี , ( ) ได้ */
function quote(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/** คำค้น → รูปแบบ ilike (* = wildcard ของ CQL, ? = 1 ตัวอักษร) */
function likePattern(term: string): string {
  const core = term.replace(/[%_]/g, ' ').replace(/\?/g, '_').trim();
  return `*${core.replace(/^\*+|\*+$/g, '')}*`;
}

const MAX_WORDS = 8;

function clauseFilter(c: CqlClause): string {
  const index = canonicalIndex(c.index);
  const term = c.term.replace(/\s+/g, ' ').trim();
  if (!term) return 'id.gt.0'; // ว่าง = ทุกรายการ (Koha ส่ง term ว่างไม่ได้อยู่แล้ว)

  if (index === 'pid') {
    const pid = term.toUpperCase();
    const numeric = /^\d+$/.test(pid) ? `,id.eq.${pid}` : '';
    return `or(pid.eq.${quote(pid)}${numeric})`;
  }
  if (index === 'year') {
    const y = Number(term.match(/\d{4}/)?.[0]);
    if (!y) return 'id.lt.0';
    const be = y < 2400 ? y + 543 : y;
    return `or(publish_year.eq.${be},publish_year.eq.${be - 543})`;
  }

  const cols = TEXT_INDEXES[index];
  const anyCol = (t: string) => `or(${cols.map((col) => `${col}.ilike.${quote(likePattern(t))}`).join(',')})`;
  if (c.relation === 'exact') return anyCol(term);
  const words = term.split(' ').slice(0, MAX_WORDS);
  if (words.length === 1) return anyCol(words[0]);
  return `${c.relation === 'any' ? 'or' : 'and'}(${words.map(anyCol).join(',')})`;
}

/** ต้นไม้ CQL → ตัวกรอง PostgREST (หนึ่งโหนด) */
export function cqlToFilter(node: CqlNode): string {
  if (node.type === 'clause') return clauseFilter(node);
  const left = cqlToFilter(node.left);
  const right = cqlToFilter(node.right);
  if (node.op === 'not') return `and(${left},not.${negatable(right)})`;
  return `${node.op}(${left},${right})`;
}

/** ตัวกรองที่ใส่ not. นำหน้าได้ต้องเป็นกลุ่ม and(...) / or(...) */
function negatable(filter: string): string {
  return /^(and|or)\(/.test(filter) ? filter : `and(${filter})`;
}
