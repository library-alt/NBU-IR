// app/api/admin/programs/route.ts
// จัดการหลักสูตร / สาขาวิชา / คณะ + เติมคณะให้รายการเดิมตามหลักสูตร
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { assertAdmin } from '../../../lib/admin-auth';
import { getAuthorityValueCounts } from '../../../lib/authority/server';
import { AppError, handleRouteError, readJson } from '../../../lib/errors';
import { facultyForMajor } from '../../../lib/programs';
import { isMissingTable, loadPrograms, missingTableError } from '../../../lib/programs-server';
import { getAdminSupabase } from '../../../lib/supabase';

export const dynamic = 'force-dynamic';

const text = (label: string) => z.string().trim().min(1, `กรุณากรอก${label}`).max(200).transform((s) => s.replace(/\s+/g, ' '));
// ชื่อปริญญา/สาขาไม่ต้องมีคำว่า "หลักสูตร"/"สาขาวิชา" นำหน้า (ระบบเติมให้เอง)
const degree = text('ชื่อปริญญา').transform((s) => s.replace(/^หลักสูตร\s*/, ''));
const discipline = z.string().trim().max(200).transform((s) => s.replace(/\s+/g, ' ').replace(/^(?:สาขาวิชา|สาขา)\s*/, ''));

const programSchema = z.object({
  degree,
  discipline,
  faculty: text('คณะ'),
  education_level: z.string().trim().max(100).nullable().optional().transform((s) => s || null),
  active: z.boolean().optional().default(true),
});
const updateSchema = programSchema.partial().extend({ id: z.number().int().positive() });
const deleteSchema = z.object({ id: z.number().int().positive() });
const backfillSchema = z.object({ action: z.literal('backfill'), overwrite: z.boolean().optional().default(false) });

function dbError(error: { code?: string; message?: string }): never {
  if (isMissingTable(error)) throw missingTableError();
  if (error.code === '23505') throw new AppError(409, 'มีหลักสูตรนี้ (ชื่อปริญญา + สาขาวิชา) อยู่แล้ว');
  throw error;
}

export async function GET(req: Request) {
  try {
    assertAdmin(req);
    return NextResponse.json(await loadPrograms());
  } catch (err) {
    return handleRouteError(err, 'admin/programs:get');
  }
}

/** เพิ่มหลักสูตร หรือ { action: 'backfill' } เติมคณะให้รายการเดิมจากช่องหลักสูตร */
export async function POST(req: Request) {
  try {
    assertAdmin(req);
    const body = await readJson(req);
    const backfill = backfillSchema.safeParse(body);
    if (backfill.success) return NextResponse.json(await backfillFaculty(backfill.data.overwrite));

    const program = programSchema.parse(body);
    const { data, error } = await getAdminSupabase().from('academic_programs').insert(program).select('id').single();
    if (error) dbError(error);
    return NextResponse.json({ success: true, id: data?.id });
  } catch (err) {
    return handleRouteError(err, 'admin/programs:post');
  }
}

export async function PUT(req: Request) {
  try {
    assertAdmin(req);
    const { id, ...fields } = updateSchema.parse(await readJson(req));
    const { error } = await getAdminSupabase().from('academic_programs').update(fields).eq('id', id);
    if (error) dbError(error);
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleRouteError(err, 'admin/programs:put');
  }
}

export async function DELETE(req: Request) {
  try {
    assertAdmin(req);
    const { id } = deleteSchema.parse(await readJson(req));
    const { error } = await getAdminSupabase().from('academic_programs').delete().eq('id', id);
    if (error) dbError(error);
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleRouteError(err, 'admin/programs:delete');
  }
}

/** เติมคณะตามหลักสูตร: ทีละค่าของช่องหลักสูตรที่มีในฐานข้อมูล (ค่าเริ่มต้น: เฉพาะรายการที่คณะยังว่าง) */
async function backfillFaculty(overwrite: boolean) {
  const { programs } = await loadPrograms();
  const majors = await getAuthorityValueCounts('major');
  const supabase = getAdminSupabase();
  let updated = 0;
  const unmatched: { major: string; count: number }[] = [];
  for (const { value, count } of majors) {
    const faculty = facultyForMajor(value, programs);
    if (!faculty) {
      unmatched.push({ major: value, count });
      continue;
    }
    let q = supabase.from('theses').update({ faculty }, { count: 'exact' }).eq('major', value);
    q = q.or(overwrite ? `faculty.is.null,faculty.neq."${faculty.replace(/"/g, '')}"` : 'faculty.is.null,faculty.eq.');
    const { count: n, error } = await q;
    if (error) {
      if (error.code === '42703' || error.code === 'PGRST204') {
        throw new AppError(400, 'ยังไม่มีคอลัมน์คณะ — กรุณารัน migration 20261209000010_thesis_faculty.sql ก่อน');
      }
      throw error;
    }
    updated += n ?? 0;
  }
  return { success: true, updated, unmatched };
}
