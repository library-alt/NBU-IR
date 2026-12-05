// app/lib/duplicate-pairs.ts
// จัดการคู่รายการที่อาจซ้ำ (ฟังก์ชันล้วน)

export interface DuplicatePair {
  a: string;
  b: string;
  similarity: number;
}

/** ทำให้คู่ (a,b) กับ (b,a) เป็นคีย์เดียวกัน */
export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** รวมคู่ที่ซ้ำทิศทางกัน และเก็บค่าความคล้ายสูงสุด */
export function dedupePairs(rows: { id_a: string; id_b: string; similarity: number }[]): DuplicatePair[] {
  const map = new Map<string, DuplicatePair>();
  for (const r of rows) {
    const a = String(r.id_a);
    const b = String(r.id_b);
    if (a === b) continue;
    const key = pairKey(a, b);
    const [x, y] = key.split('|');
    const sim = Number(r.similarity);
    const existing = map.get(key);
    if (!existing || existing.similarity < sim) map.set(key, { a: x, b: y, similarity: sim });
  }
  return Array.from(map.values()).sort((p, q) => q.similarity - p.similarity);
}
