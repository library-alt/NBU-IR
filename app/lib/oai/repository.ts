// app/lib/oai/repository.ts
// ดึงข้อมูลสำหรับ OAI-PMH จาก Supabase (ใช้ anon key: เปิดเผยเฉพาะข้อมูลสาธารณะ)
import 'server-only';
import type { Thesis } from '../../types/thesis';
import { getPublicSupabase } from '../supabase';
import { findSet } from './sets';
import type { ResumptionState } from './token';

export interface DeletedRecord {
  thesis_id: string;
  pid: string | null;
  deleted_at: string;
}

export type OaiThesis = Thesis & { id: string | number; updated_at: string };

/**
 * เฉพาะคอลัมน์ที่ Dublin Core / header ใช้ — ไม่ดึง ai_summary, สถิติ ฯลฯ ที่ใหญ่และไม่ได้ส่งออก
 * (หน้าละหลายร้อยรายการ ดึงเกินจะช้าจน harvester หมดเวลา)
 */
const OAI_BASE_SELECT = [
  'id', 'pid', 'doi', 'created_at', 'updated_at', 'title_th', 'title_en', 'author', 'advisor_1', 'advisor_2', 'advisor_3',
  'keywords', 'major', 'abstract_th', 'abstract_en', 'publish_year', 'resource_type', 'education_level', 'drive_url', 'tdc_url',
].join(', ');
/** รวมหัวเรื่อง (migration 20261209000011) */
const OAI_SELECT = `${OAI_BASE_SELECT}, subject_headings`;

/** 42703 = ยังไม่มีคอลัมน์ (ยังไม่ได้รัน migration): ถอยไปใช้ชุดเดิม */
const isMissingColumn = (error: { code?: string } | null) => error?.code === '42703';

/** ข้อผิดพลาดจาก PostgREST เมื่อ id ไม่ใช่ชนิดที่ถูกต้อง (เช่นส่งตัวอักษรให้คอลัมน์ bigint) */
function isInvalidInput(error: { code?: string } | null): boolean {
  return error?.code === '22P02';
}

function thesisQuery(state: Pick<ResumptionState, 'f' | 'u' | 's'>, select: string, head = false) {
  let q = getPublicSupabase().from('theses').select(select, head ? { count: 'exact', head: true } : undefined);
  if (state.f) q = q.gte('updated_at', state.f);
  if (state.u) q = q.lt('updated_at', state.u);
  if (state.s) {
    const set = findSet(state.s);
    if (set) q = q.ilike(set.column, set.pattern);
  }
  return q;
}

function deletedQuery(state: Pick<ResumptionState, 'f' | 'u'>, select: string, head = false) {
  let q = getPublicSupabase().from('deleted_theses').select(select, head ? { count: 'exact', head: true } : undefined);
  if (state.f) q = q.gte('deleted_at', state.f);
  if (state.u) q = q.lt('deleted_at', state.u);
  return q;
}

export async function countRecords(state: ResumptionState): Promise<{ total: number; deleted: number }> {
  const { count, error } = await thesisQuery(state, 'id', true);
  if (error) throw error;
  let deleted = 0;
  // รายการที่ถูกลบไม่มีข้อมูล set จึงแสดงเฉพาะการเก็บเกี่ยวแบบไม่ระบุ set
  if (!state.s) {
    const res = await deletedQuery(state, 'thesis_id', true);
    if (!res.error) deleted = res.count || 0;
  }
  return { total: (count || 0) + deleted, deleted };
}

export async function fetchThesisPage(state: ResumptionState, limit: number): Promise<OaiThesis[]> {
  const build = (select: string) => {
    let q = thesisQuery(state, select).order('id', { ascending: true }).limit(limit);
    if (state.k) q = q.gt('id', state.k);
    return q;
  };
  let res = await build(OAI_SELECT);
  if (isMissingColumn(res.error)) res = await build(OAI_BASE_SELECT);
  const { data, error } = res;
  if (error) throw error;
  return (data || []) as unknown as OaiThesis[];
}

export async function fetchDeletedPage(state: ResumptionState, limit: number): Promise<DeletedRecord[]> {
  let q = deletedQuery(state, 'thesis_id, pid, deleted_at').order('thesis_id', { ascending: true }).limit(limit);
  if (state.k) q = q.gt('thesis_id', state.k);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []) as unknown as DeletedRecord[];
}

export async function getThesisById(id: string): Promise<OaiThesis | null> {
  const byId = (select: string) => getPublicSupabase().from('theses').select(select).eq('id', id).maybeSingle();
  let res = await byId(OAI_SELECT);
  if (isMissingColumn(res.error)) res = await byId(OAI_BASE_SELECT);
  const { data, error } = res;
  if (isInvalidInput(error)) return null;
  if (error) throw error;
  return data as unknown as OaiThesis | null;
}

export async function getDeletedById(id: string): Promise<DeletedRecord | null> {
  const { data, error } = await getPublicSupabase()
    .from('deleted_theses')
    .select('thesis_id, pid, deleted_at')
    .eq('thesis_id', id)
    .maybeSingle();
  if (error) return null;
  return data as DeletedRecord | null;
}

export async function getEarliestDatestamp(): Promise<string | null> {
  const supabase = getPublicSupabase();
  const [t, d] = await Promise.all([
    supabase.from('theses').select('updated_at').order('updated_at', { ascending: true }).limit(1),
    supabase.from('deleted_theses').select('deleted_at').order('deleted_at', { ascending: true }).limit(1),
  ]);
  if (t.error) throw t.error;
  const candidates = [
    (t.data?.[0] as { updated_at?: string } | undefined)?.updated_at,
    d.error ? undefined : (d.data?.[0] as { deleted_at?: string } | undefined)?.deleted_at,
  ].filter((v): v is string => Boolean(v));
  return candidates.sort()[0] ?? null;
}
