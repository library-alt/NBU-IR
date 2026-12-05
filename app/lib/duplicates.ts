// app/lib/duplicates.ts
// ตรวจจับข้อมูลซ้ำด้วย embedding (cosine similarity ผ่าน pgvector)
import 'server-only';
import type { DuplicateCandidate } from '../types/thesis';
import { AppError } from './errors';
import { getAdminSupabase } from './supabase';
import { dedupePairs, pairKey, type DuplicatePair } from './duplicate-pairs';

export type { DuplicatePair };

/**
 * หารายการที่ embedding ใกล้เคียง (≥ threshold)
 * คืน null ถ้าตรวจไม่ได้ (เช่นยังไม่ได้ติดตั้ง RPC) เพื่อไม่ให้ขัดขวางการนำเข้า
 */
export async function findSimilarByEmbedding(
  embedding: number[],
  threshold: number,
  excludeId?: string,
  limit = 5,
): Promise<DuplicateCandidate[] | null> {
  const { data, error } = await getAdminSupabase().rpc('find_similar_theses', {
    p_embedding: embedding,
    p_threshold: threshold,
    p_limit: limit,
    p_exclude: excludeId ?? null,
  });
  if (error) {
    console.warn('[duplicates] ตรวจข้อมูลซ้ำไม่สำเร็จ:', error.message);
    return null;
  }
  return ((data || []) as DuplicateCandidate[]).map((d) => ({ ...d, id: String(d.id), similarity: Number(d.similarity) }));
}

function rpcError(error: { code?: string; message?: string }): never {
  if (error.code === '42501') throw new AppError(500, 'ฐานข้อมูลไม่อนุญาต กรุณาตั้งค่า SUPABASE_SERVICE_ROLE_KEY');
  if (error.code === 'PGRST202' || error.code === '42883' || error.code === '42P01' || error.code === 'PGRST205') {
    throw new AppError(500, 'ยังไม่ได้ติดตั้งฟังก์ชันตรวจข้อมูลซ้ำ (รัน supabase/migrations ก่อน)');
  }
  throw error;
}

export async function countEmbeddedTheses(): Promise<number> {
  const { count, error } = await getAdminSupabase()
    .from('theses')
    .select('id', { count: 'exact', head: true })
    .not('embedding', 'is', null);
  if (error) throw error;
  return count || 0;
}

export async function scanDuplicateBatch(threshold: number, offset: number, batchSize: number): Promise<DuplicatePair[]> {
  const { data, error } = await getAdminSupabase().rpc('find_duplicate_candidates', {
    p_threshold: threshold,
    p_offset: offset,
    p_batch: batchSize,
    p_per_item: 5,
  });
  if (error) rpcError(error);
  return dedupePairs((data || []) as { id_a: string; id_b: string; similarity: number }[]);
}

export async function dismissDuplicate(idA: string, idB: string, note?: string): Promise<void> {
  const key = pairKey(idA, idB);
  const [a, b] = key.split('|');
  const { error } = await getAdminSupabase()
    .from('duplicate_dismissals')
    .upsert({ pair_key: key, thesis_a: a, thesis_b: b, note: note ?? null });
  if (error) rpcError(error);
}
