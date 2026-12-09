// app/api/admin/marc/route.ts
// ข้อมูลสำหรับส่งออก MARC 21 (ไปนำเข้า MATRIX / Koha) — ส่งเป็น JSON ทีละหน้า แล้วเบราว์เซอร์สร้างไฟล์เอง
// (ไฟล์ทั้งคลังใหญ่เกินขีดจำกัดขนาดคำตอบของ Vercel)
import { NextResponse } from 'next/server';
import { assertAdmin } from '../../../lib/admin-auth';
import { getSiteUrl } from '../../../lib/env';
import { AppError, handleRouteError } from '../../../lib/errors';
import { getAdminSupabase } from '../../../lib/supabase';

export const dynamic = 'force-dynamic';

const MARC_BASE_COLUMNS = [
  'id', 'pid', 'doi', 'created_at', 'updated_at', 'title_th', 'title_en', 'author', 'publish_year', 'education_level',
  'major', 'resource_type', 'abstract_th', 'abstract_en', 'advisor_1', 'advisor_2', 'advisor_3', 'keywords', 'call_number',
].join(', ');
/** รวมหัวเรื่อง (migration 20261209000011) — ถ้ายังไม่ได้รัน ถอยไปใช้ชุดเดิม */
const MARC_COLUMNS = `${MARC_BASE_COLUMNS}, subject_headings`;

const MAX_LIMIT = 500;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** วันที่ (เวลาไทย) → ISO สำหรับกรองช่วงวันที่ */
function bangkokDayStart(day: string, addDays = 0): string {
  const d = new Date(`${day}T00:00:00+07:00`);
  if (Number.isNaN(d.getTime())) throw new AppError(400, `วันที่ไม่ถูกต้อง: ${day}`);
  d.setUTCDate(d.getUTCDate() + addDays);
  return d.toISOString();
}

/** ค้นชื่อเรื่อง/ผู้แต่ง/PID/เลขเรียก — ครอบค่าด้วย "..." ให้มี , ( ) ได้ */
function textFilter(text: string): string {
  const v = `"*${text.replace(/[%_*]/g, ' ').replace(/\\/g, '\\\\').replace(/"/g, '\\"')}*"`;
  return ['title_th', 'title_en', 'author', 'pid', 'call_number'].map((c) => `${c}.ilike.${v}`).join(',');
}

export async function GET(req: Request) {
  try {
    assertAdmin(req);
    const p = new URL(req.url).searchParams;
    const dateField = p.get('dateField') === 'updated_at' ? 'updated_at' : 'created_at';
    const from = p.get('from') || '';
    const until = p.get('until') || '';
    if ((from && !DATE.test(from)) || (until && !DATE.test(until))) throw new AppError(400, 'รูปแบบวันที่ต้องเป็น YYYY-MM-DD');
    const offset = Math.max(0, Number(p.get('offset')) || 0);
    const limit = Math.min(MAX_LIMIT, Math.max(0, Number(p.get('limit') ?? 200) || 0));
    const onlyWithoutCallNumber = p.get('noCallNumber') === '1';
    const text = (p.get('q') || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    const ids = (p.get('ids') || '').split(',').filter((v) => /^\d+$/.test(v)).map(Number);
    if (ids.length > MAX_LIMIT) throw new AppError(400, `เลือกได้ครั้งละไม่เกิน ${MAX_LIMIT} รายการต่อคำขอ`);

    const build = (columns: string) => {
      let q = getAdminSupabase().from('theses').select(limit > 0 ? columns : 'id', { count: 'exact', head: limit === 0 });
      if (from) q = q.gte(dateField, bangkokDayStart(from));
      if (until) q = q.lt(dateField, bangkokDayStart(until, 1));
      if (onlyWithoutCallNumber) q = q.or('call_number.is.null,call_number.eq.');
      if (text) q = q.or(textFilter(text));
      if (ids.length) q = q.in('id', ids);
      if (limit > 0) q = q.order('id', { ascending: true }).range(offset, offset + limit - 1);
      return q;
    };

    let res = await build(MARC_COLUMNS);
    if (res.error?.code === '42703') res = await build(MARC_BASE_COLUMNS);
    const { data, count, error } = res;
    if (error) throw error;
    return NextResponse.json({ total: count ?? 0, siteUrl: getSiteUrl(), rows: limit > 0 ? data ?? [] : [] });
  } catch (err) {
    return handleRouteError(err, 'admin/marc');
  }
}
