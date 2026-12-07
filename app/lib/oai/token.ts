// app/lib/oai/token.ts
// resumptionToken: เก็บสถานะการแบ่งหน้าไว้ในตัว token (stateless)
// เข้ารหัสเป็น "ตัวเลขล้วน" (ไบต์ละ 3 หลัก) เพราะ harvester บางระบบแก้ token ระหว่างทาง —
// ThaiLIS/TDC ตัดตัวอักษร "E" และ "F" ทิ้ง ทำให้ token แบบ base64 เสีย ตัวเลขล้วนไม่โดนผลกระทบ
// ขึ้นต้นด้วย "t" เพื่อไม่ให้ตัวอ่าน XML ของ harvester แปลงเป็นตัวเลข (ตัวเลข ~400 หลักจะกลายเป็น Infinity/1.2e+389)
// ยังถอดรหัส token แบบ base64url รุ่นเดิมได้ (harvester ที่ค้างอยู่กลางทางไม่ล้ม)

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
  const bytes = Buffer.from(JSON.stringify({ v: 1, ...state }), 'utf8');
  return `t${Array.from(bytes, (b) => String(b).padStart(3, '0')).join('')}`;
}

/** token ตัวเลขล้วน (3 หลักต่อไบต์) → JSON; คืน null ถ้าไม่ใช่รูปแบบนี้ */
function decodeDigits(raw: string): string | null {
  const token = raw.replace(/^t/i, '');
  if (!/^\d+$/.test(token) || token.length % 3 !== 0 || token.length > 6000) return null;
  const bytes: number[] = [];
  for (let i = 0; i < token.length; i += 3) {
    const b = Number(token.slice(i, i + 3));
    if (b > 255) return null;
    bytes.push(b);
  }
  return Buffer.from(bytes).toString('utf8');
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
  const digits = decodeDigits(raw.trim());
  const token = digits === null ? normalizeToken(raw) : '';
  if (digits === null && !/^[A-Za-z0-9_-]{1,2000}$/.test(token)) return null;
  try {
    const obj = JSON.parse(digits ?? Buffer.from(token, 'base64url').toString('utf8'));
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
