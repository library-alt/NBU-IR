// app/lib/thesis-repo.ts
// ดึงข้อมูลวิทยานิพนธ์ 1 รายการสำหรับหน้าแสดงผล (cache ภายในคำขอเดียว: generateMetadata + page ใช้ query เดียวกัน)
import 'server-only';
import { cache } from 'react';
import type { Thesis } from '../types/thesis';
import { getPublicSupabase } from './supabase';
import { PUBLIC_THESIS_SELECT, THESIS_DETAIL_SELECT } from './thesis';

/** 42703 = undefined column: ยังไม่ได้รัน migration PID จึงถอยไปใช้คอลัมน์ชุดเดิม */
export const getThesis = cache(async (id: string): Promise<Thesis | null> => {
  const supabase = getPublicSupabase();
  let res = await supabase.from('theses').select(THESIS_DETAIL_SELECT).eq('id', id).maybeSingle();
  if (res.error?.code === '42703') {
    res = await supabase.from('theses').select(PUBLIC_THESIS_SELECT).eq('id', id).maybeSingle();
  }
  if (res.error) {
    if (res.error.code !== '22P02') console.error('[thesis] fetch error', res.error);
    return null;
  }
  return (res.data as unknown as Thesis) ?? null;
});

/** หา id จาก PID (คืน null ถ้าไม่พบ) */
export async function findThesisIdByPid(pid: string): Promise<string | null> {
  const { data, error } = await getPublicSupabase().from('theses').select('id').eq('pid', pid).maybeSingle();
  if (error || !data) return null;
  return String((data as { id: string | number }).id);
}

export async function findDeletedByPid(pid: string): Promise<{ title_th: string | null; deleted_at: string } | null> {
  const { data, error } = await getPublicSupabase()
    .from('deleted_theses')
    .select('title_th, deleted_at')
    .eq('pid', pid)
    .maybeSingle();
  if (error || !data) return null;
  return data as { title_th: string | null; deleted_at: string };
}
