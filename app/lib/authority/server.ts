// app/lib/authority/server.ts
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthorityField } from '../../types/thesis';
import { AppError } from '../errors';
import { getAdminSupabase } from '../supabase';
import { buildAuthorityLookup, resolveAuthority, type AuthorityLookup, type AuthorityRule } from './normalize';
import type { ValueCount } from './cluster';

function permissionHint(error: { code?: string; message?: string }): never {
  if (error.code === '42501') {
    throw new AppError(500, 'ฐานข้อมูลไม่อนุญาตให้ใช้งานส่วนนี้ กรุณาตั้งค่า SUPABASE_SERVICE_ROLE_KEY');
  }
  if (error.code === '42P01' || error.code === 'PGRST202' || error.code === 'PGRST205') {
    throw new AppError(500, 'ยังไม่ได้ติดตั้งตาราง/ฟังก์ชันของระบบ Authority Control (รัน supabase/migrations ก่อน)');
  }
  throw error;
}

export async function listAuthorityRules(field?: AuthorityField, client: SupabaseClient = getAdminSupabase()): Promise<AuthorityRule[]> {
  let q = client.from('authority_variants').select('field, variant, preferred').order('preferred');
  if (field) q = q.eq('field', field);
  const { data, error } = await q;
  if (error) permissionHint(error);
  return (data || []) as AuthorityRule[];
}

export async function getAuthorityValueCounts(field: AuthorityField): Promise<ValueCount[]> {
  const { data, error } = await getAdminSupabase().rpc('authority_value_counts', { p_field: field });
  if (error) permissionHint(error);
  return ((data || []) as { value: string; n: number }[]).map((r) => ({ value: r.value, count: Number(r.n) }));
}

export async function mergeAuthority(field: AuthorityField, variants: string[], preferred: string): Promise<number> {
  const { data, error } = await getAdminSupabase().rpc('authority_merge', {
    p_field: field,
    p_variants: Array.from(new Set(variants)),
    p_preferred: preferred,
  });
  if (error) permissionHint(error);
  return Number(data || 0);
}

export async function deleteAuthorityRule(field: AuthorityField, variant: string): Promise<void> {
  const { error } = await getAdminSupabase().from('authority_variants').delete().eq('field', field).eq('variant', variant);
  if (error) permissionHint(error);
}

/**
 * ตัวช่วยสำหรับปรับค่าให้เป็นรูปแบบมาตรฐานตอนบันทึกข้อมูล
 * ถ้าโหลดกฎไม่ได้ (เช่นยังไม่ได้รัน migration) จะไม่ขัดขวางการบันทึก แค่ล้างช่องว่าง/คำนำหน้าให้
 */
export async function loadAuthorityResolver(): Promise<(field: AuthorityField, value: string | null | undefined) => string | null> {
  let lookup = new Map<AuthorityField, AuthorityLookup>();
  try {
    lookup = buildAuthorityLookup(await listAuthorityRules());
  } catch (err) {
    console.warn('[authority] โหลดกฎไม่สำเร็จ ใช้ค่าตามที่กรอก:', err instanceof Error ? err.message : err);
  }
  return (field, value) => resolveAuthority(lookup, field, value);
}
