// app/lib/oai/token.ts
// resumptionToken: เก็บสถานะการแบ่งหน้าไว้ในตัว token (stateless) เข้ารหัสแบบ base64url

export interface ResumptionState {
  /** metadataPrefix */
  m: string;
  /** from (ISO) */
  f?: string;
  /** until exclusive (ISO) */
  u?: string;
  /** setSpec */
  s?: string;
  /** ช่วงที่กำลังส่ง: t = รายการปกติ, d = รายการที่ถูกลบ */
  p: 't' | 'd';
  /** คีย์สุดท้ายที่ส่งไปแล้ว */
  k?: string;
  /** cursor: จำนวนรายการที่ส่งไปแล้ว */
  c: number;
  /** completeListSize */
  n: number;
  /** จำนวนรายการที่ถูกลบทั้งหมดในช่วงนี้ */
  nd: number;
}

export function encodeToken(state: ResumptionState): string {
  return Buffer.from(JSON.stringify({ v: 1, ...state }), 'utf8').toString('base64url');
}

/**
 * ทำให้ token ที่ harvester ส่งกลับมา "เพี้ยน" ใช้ได้: ช่องว่างหัวท้าย, ถูก URL-encode ซ้ำ,
 * แปลงเป็น base64 แบบมาตรฐาน (+ / =) หรือ "+" กลายเป็นช่องว่างระหว่างทาง
 */
function normalizeToken(raw: string): string {
  let t = raw.trim();
  if (/%[0-9A-Fa-f]{2}/.test(t)) {
    try { t = decodeURIComponent(t); } catch { /* ใช้ค่าเดิม */ }
  }
  return t.replace(/[+ ]/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeToken(raw: string): ResumptionState | null {
  const token = normalizeToken(raw);
  if (!/^[A-Za-z0-9_-]{1,2000}$/.test(token)) return null;
  try {
    const obj = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
    if (
      !obj || obj.v !== 1 || typeof obj.m !== 'string' || (obj.p !== 't' && obj.p !== 'd') ||
      typeof obj.c !== 'number' || typeof obj.n !== 'number' || typeof obj.nd !== 'number' ||
      (obj.k !== undefined && typeof obj.k !== 'string') ||
      (obj.f !== undefined && typeof obj.f !== 'string') ||
      (obj.u !== undefined && typeof obj.u !== 'string') ||
      (obj.s !== undefined && typeof obj.s !== 'string')
    ) {
      return null;
    }
    const { m, f, u, s, p, k, c, n, nd } = obj;
    return { m, f, u, s, p, k, c, n, nd };
  } catch {
    return null;
  }
}
