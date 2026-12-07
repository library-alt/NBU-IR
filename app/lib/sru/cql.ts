// app/lib/sru/cql.ts
// ตัวอ่านภาษาค้นหา CQL (Contextual Query Language) แบบย่อ สำหรับ SRU
// รองรับ: index relation "term", คำค้นเปล่า, and / or / not (ซ้ายไปขวา ลำดับเท่ากันตามข้อกำหนด CQL), วงเล็บ
// เช่นที่ Koha ส่งมา: title="การพัฒนา" and author="เหลียง"

export type CqlRelation = 'all' | 'any' | 'exact';

export interface CqlClause { type: 'clause'; index: string; relation: CqlRelation; term: string }
export interface CqlBoolean { type: 'bool'; op: 'and' | 'or' | 'not'; left: CqlNode; right: CqlNode }
export type CqlNode = CqlClause | CqlBoolean;

export class CqlSyntaxError extends Error {}

type Token = { kind: 'word' | 'string' | 'lparen' | 'rparen' | 'rel'; value: string };

const SERVER_CHOICE = 'cql.serverchoice';

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '(') { tokens.push({ kind: 'lparen', value: ch }); i++; continue; }
    if (ch === ')') { tokens.push({ kind: 'rparen', value: ch }); i++; continue; }
    if (ch === '"') {
      let value = '';
      i++;
      while (i < input.length && input[i] !== '"') {
        if (input[i] === '\\' && i + 1 < input.length) { value += input[i + 1]; i += 2; continue; }
        value += input[i++];
      }
      if (i >= input.length) throw new CqlSyntaxError('เครื่องหมายคำพูดไม่ครบคู่');
      i++;
      tokens.push({ kind: 'string', value });
      continue;
    }
    const rel = input.slice(i).match(/^(==|<>|<=|>=|=|<|>)/);
    if (rel) { tokens.push({ kind: 'rel', value: rel[1] }); i += rel[1].length; continue; }
    let value = '';
    while (i < input.length && !/[\s()"=<>]/.test(input[i])) value += input[i++];
    tokens.push({ kind: 'word', value });
  }
  return tokens;
}

const WORD_RELATIONS = new Set(['all', 'any', 'exact', 'adj', 'within', 'encloses']);
const BOOLEANS = new Set(['and', 'or', 'not', 'prox']);

function toRelation(raw: string): CqlRelation {
  const r = raw.toLowerCase().split('/')[0];
  if (r === 'any') return 'any';
  if (r === '==' || r === 'exact' || r === 'adj') return 'exact';
  if (r === '=' || r === 'all') return 'all';
  throw new CqlSyntaxError(`ไม่รองรับ relation "${raw}"`);
}

export function parseCql(input: string): CqlNode {
  const tokens = tokenize(input);
  let pos = 0;
  const peek = (o = 0) => tokens[pos + o];

  const isTerm = (t: Token | undefined) => Boolean(t && (t.kind === 'word' || t.kind === 'string'));
  const isRelation = (t: Token | undefined) =>
    Boolean(t && (t.kind === 'rel' || (t.kind === 'word' && WORD_RELATIONS.has(t.value.toLowerCase().split('/')[0]))));

  function parseTerm(): CqlNode {
    const t = peek();
    if (!t) throw new CqlSyntaxError('คำค้นว่าง');
    if (t.kind === 'lparen') {
      pos++;
      const node = parseQuery();
      if (peek()?.kind !== 'rparen') throw new CqlSyntaxError('วงเล็บไม่ครบคู่');
      pos++;
      return node;
    }
    if (!isTerm(t)) throw new CqlSyntaxError(`ไม่คาดว่าจะพบ "${t.value}"`);
    // index relation term
    if (t.kind === 'word' && isRelation(peek(1)) && isTerm(peek(2))) {
      pos += 3;
      return { type: 'clause', index: t.value.toLowerCase(), relation: toRelation(tokens[pos - 2].value), term: tokens[pos - 1].value };
    }
    pos++;
    return { type: 'clause', index: SERVER_CHOICE, relation: 'all', term: t.value };
  }

  function parseQuery(): CqlNode {
    let left = parseTerm();
    while (peek() && peek().kind === 'word' && BOOLEANS.has(peek().value.toLowerCase().split('/')[0])) {
      const raw = peek().value.toLowerCase().split('/')[0];
      pos++;
      const right = parseTerm();
      left = { type: 'bool', op: raw === 'prox' ? 'and' : (raw as 'and' | 'or' | 'not'), left, right };
    }
    // ผ่อนปรน: คำค้นติดกันโดยไม่มีตัวเชื่อม (เช่น การพัฒนา ธุรกิจ) ถือเป็น and
    if (peek() && (isTerm(peek()) || peek().kind === 'lparen')) {
      return { type: 'bool', op: 'and', left, right: parseQuery() };
    }
    return left;
  }

  const node = parseQuery();
  if (pos < tokens.length) throw new CqlSyntaxError(`ไม่คาดว่าจะพบ "${peek().value}"`);
  return node;
}
