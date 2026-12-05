// app/lib/authority/cluster.ts
// จัดกลุ่มค่าที่น่าจะเป็นรายการเดียวกัน (สะกดต่าง / เว้นวรรคต่าง / มีคำนำหน้า) เพื่อให้แอดมินตรวจและรวม
import type { AuthorityField } from '../../types/thesis';
import { authorityKey, cleanAuthorityValue } from './normalize';

export interface ValueCount {
  value: string;
  count: number;
}

export interface AuthorityCluster {
  key: string;
  members: ValueCount[];
  total: number;
  suggested: string;
  /** exact = ต่างกันแค่ช่องว่าง/วรรคตอน/คำนำหน้า, fuzzy = สะกดคล้ายกัน */
  kind: 'exact' | 'fuzzy';
}

function bigrams(s: string): Map<string, number> {
  const grams = new Map<string, number>();
  const chars = Array.from(s);
  for (let i = 0; i < chars.length - 1; i++) {
    const g = chars[i] + chars[i + 1];
    grams.set(g, (grams.get(g) || 0) + 1);
  }
  return grams;
}

/** Sørensen–Dice coefficient บน bigram (0..1) */
export function diceSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const ca = Array.from(a).length;
  const cb = Array.from(b).length;
  if (ca < 2 || cb < 2) return 0;
  const ga = bigrams(a);
  const gb = bigrams(b);
  let overlap = 0;
  for (const [g, n] of ga) overlap += Math.min(n, gb.get(g) || 0);
  return (2 * overlap) / (ca - 1 + (cb - 1));
}

/** ระยะ Levenshtein แบบมีเพดาน (คืน max+1 ถ้าเกิน) */
export function boundedLevenshtein(a: string, b: string, max: number): number {
  const x = Array.from(a);
  const y = Array.from(b);
  if (Math.abs(x.length - y.length) > max) return max + 1;
  let prev = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= y.length; j++) {
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
      cur.push(v);
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[y.length];
}

export function isSimilarKey(a: string, b: string, threshold: number): boolean {
  const la = Array.from(a).length;
  const lb = Array.from(b).length;
  // ขอบบนของ Dice: 2*min/(la+lb) — ถ้าต่ำกว่า threshold ไม่ต้องคำนวณ
  const upper = (2 * Math.min(la - 1, lb - 1)) / Math.max(1, la - 1 + lb - 1);
  if (upper >= threshold && diceSimilarity(a, b) >= threshold) return true;
  // พิมพ์ผิด 1 ตัวอักษรในชื่อที่ยาวพอ
  return Math.min(la, lb) >= 6 && boundedLevenshtein(a, b, 1) <= 1;
}

/** เลือกค่าที่น่าจะเป็นรูปแบบมาตรฐาน: ใช้บ่อยที่สุด → ไม่มีช่องว่าง/คำนำหน้าเกิน → ยาวกว่า */
export function suggestPreferred(field: AuthorityField, members: ValueCount[]): string {
  const sorted = [...members].sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    const aClean = cleanAuthorityValue(field, a.value) === a.value ? 1 : 0;
    const bClean = cleanAuthorityValue(field, b.value) === b.value ? 1 : 0;
    if (bClean !== aClean) return bClean - aClean;
    return b.value.length - a.value.length;
  });
  return cleanAuthorityValue(field, sorted[0]?.value ?? '');
}

/**
 * จัดกลุ่มค่า: (1) คีย์เดียวกัน (2) คีย์คล้ายกันตาม threshold (union-find)
 * คืนเฉพาะกลุ่มที่มีค่าต่างกันมากกว่า 1 รูปแบบ เรียงตามจำนวนรายการรวม
 */
export function clusterAuthorityValues(
  field: AuthorityField,
  values: ValueCount[],
  threshold = 0.82,
): AuthorityCluster[] {
  const byKey = new Map<string, ValueCount[]>();
  for (const v of values) {
    const key = authorityKey(field, v.value);
    if (!key) continue;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key)!.push(v);
  }

  const keys = Array.from(byKey.keys());
  const parent = keys.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));

  if (threshold < 1) {
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < keys.length; j++) {
        if (isSimilarKey(keys[i], keys[j], threshold)) {
          const ri = find(i);
          const rj = find(j);
          if (ri !== rj) parent[rj] = ri;
        }
      }
    }
  }

  const groups = new Map<number, number[]>();
  keys.forEach((_, i) => {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r)!.push(i);
  });

  const clusters: AuthorityCluster[] = [];
  for (const [root, idxs] of groups) {
    const members = idxs.flatMap((i) => byKey.get(keys[i])!).sort((a, b) => b.count - a.count);
    if (members.length < 2) continue;
    clusters.push({
      key: keys[root],
      members,
      total: members.reduce((s, m) => s + m.count, 0),
      suggested: suggestPreferred(field, members),
      kind: idxs.length > 1 ? 'fuzzy' : 'exact',
    });
  }
  return clusters.sort((a, b) => b.total - a.total);
}
