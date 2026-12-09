// app/lib/programs-server.ts
// อ่าน/แก้ตารางหลักสูตร (academic_programs) — ถ้ายังไม่ได้รัน migration ใช้รายการเริ่มต้นในโค้ด
import { AppError } from './errors';
import { DEFAULT_PROGRAMS, type AcademicProgram } from './programs';
import { getAdminSupabase } from './supabase';

const COLUMNS = 'id, degree, discipline, faculty, education_level, active';

/** 42P01/PGRST205 = ไม่มีตาราง (ยังไม่ได้รัน migration 20261209000013) */
export const isMissingTable = (error: { code?: string } | null | undefined) =>
  error?.code === '42P01' || error?.code === 'PGRST205';

export async function loadPrograms(): Promise<{ programs: AcademicProgram[]; source: 'database' | 'default' }> {
  const { data, error } = await getAdminSupabase()
    .from('academic_programs')
    .select(COLUMNS)
    .order('education_level', { ascending: false })
    .order('degree')
    .order('discipline');
  if (error) {
    if (isMissingTable(error)) return { programs: DEFAULT_PROGRAMS, source: 'default' };
    throw error;
  }
  return { programs: (data || []) as AcademicProgram[], source: 'database' };
}

export function missingTableError(): AppError {
  return new AppError(400, 'ยังไม่มีตารางหลักสูตรในฐานข้อมูล — กรุณารัน migration 20261209000013_academic_programs.sql ใน Supabase SQL Editor ก่อน');
}
