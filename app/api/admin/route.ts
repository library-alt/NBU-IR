// app/api/admin/route.ts
// GET: ตารางข้อมูล (ค้นหา/กรอง/แบ่งหน้า) | POST: สถิติการนำเข้า | PUT: แก้ไข | DELETE: ลบ
import { NextResponse, after } from 'next/server';
import { assertAdmin } from '../../lib/admin-auth';
import { loadAuthorityResolver } from '../../lib/authority/server';
import { isMissingFunction } from '../../lib/db-errors';
import { AppError, handleRouteError, readJson } from '../../lib/errors';
import { FINDINGS_SOURCE_FIELDS } from '../../lib/findings';
import { extractFindingsIfNeeded } from '../../lib/findings-server';
import { embedText } from '../../lib/openai';
import { toIlikePattern } from '../../lib/search-query';
import { getAdminSupabase } from '../../lib/supabase';
import { EMBEDDING_SOURCE_FIELDS, FACULTY_COLUMNS, PUBLIC_THESIS_COLUMNS, splitSubjectHeadings, buildThesisEmbeddingText, normalizePublishYear } from '../../lib/thesis';
import { idSchema, statsRangeSchema, thesisUpdateSchema } from '../../lib/validation';

const PAGE_SIZE = 20;
const UNSPECIFIED = 'ไม่ได้ระบุ';
const ADMIN_LIST_BASE = [...PUBLIC_THESIS_COLUMNS, 'pid', 'doi', 'created_at'];
const ADMIN_LIST_SELECT = [...new Set([...ADMIN_LIST_BASE, ...FACULTY_COLUMNS])].join(', ');

export async function GET(req: Request) {
  try {
    assertAdmin(req);
    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search') || '';
    const resourceType = searchParams.get('resource_type') || '';
    const major = searchParams.get('major') || '';
    const publishYear = (searchParams.get('publish_year') || '').trim();
    /** 'yes' = มีลิงก์ TDC, 'no' = ไม่ได้เผยแพร่บน TDC (ลิงก์ว่าง) */
    const tdc = searchParams.get('tdc') || '';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const offset = (page - 1) * PAGE_SIZE;

    const build = (select: string, searchPid: boolean) => {
      let query = getAdminSupabase().from('theses').select(select, { count: 'exact' });
      const pattern = toIlikePattern(search);
      if (pattern) {
        const cols = ['title_th', 'title_en', 'author', ...(searchPid ? ['pid'] : [])];
        query = query.or(cols.map((c) => `${c}.ilike.${pattern}`).join(','));
      }
      if (resourceType) {
        query = resourceType === UNSPECIFIED
          ? query.or(`resource_type.is.null,resource_type.eq.,resource_type.eq.${UNSPECIFIED}`)
          : query.eq('resource_type', resourceType);
      }
      if (major) {
        query = major === UNSPECIFIED ? query.or(`major.is.null,major.eq.,major.eq.${UNSPECIFIED}`) : query.eq('major', major);
      }
      if (tdc === 'yes') query = query.not('tdc_url', 'is', null).neq('tdc_url', '');
      if (tdc === 'no') query = query.or('tdc_url.is.null,tdc_url.eq.');
      const yearPattern = toIlikePattern(publishYear);
      if (yearPattern) query = query.ilike('publish_year', yearPattern);
      return query.order('id', { ascending: false }).range(offset, offset + PAGE_SIZE - 1);
    };

    let res = await build(ADMIN_LIST_SELECT, true);
    // ยังไม่ได้รัน migration คณะ / PID (ไม่มีคอลัมน์): ถอยไปใช้คอลัมน์ชุดเดิมทีละขั้น
    if (res.error?.code === '42703') res = await build(ADMIN_LIST_BASE.join(', '), true);
    if (res.error?.code === '42703') res = await build(PUBLIC_THESIS_COLUMNS.join(', '), false);
    if (res.error) throw res.error;
    return NextResponse.json({ data: res.data || [], total: res.count || 0 });
  } catch (err) {
    return handleRouteError(err, 'admin/list');
  }
}

type Tally = { name: string; count: number }[];

/** ช่วงเวลา (ปี พ.ศ./ค.ศ. และเดือน) → ISO timestamp; ไม่ระบุปี = ทั้งหมด */
function statsRange(startYear?: number, endYear?: number, startMonth?: number, endMonth?: number) {
  if (!startYear || !endYear) return { start: null, end: null };
  const toCE = (y: number) => (y > 2400 ? y - 543 : y);
  return {
    start: new Date(Date.UTC(toCE(startYear), (startMonth || 1) - 1, 1)).toISOString(),
    end: new Date(Date.UTC(toCE(endYear), endMonth || 12, 0, 23, 59, 59, 999)).toISOString(),
  };
}

/** นับด้วย GROUP BY ในฐานข้อมูล (RPC thesis_import_stats) */
async function statsViaRpc(start: string | null, end: string | null) {
  const { data, error } = await getAdminSupabase().rpc('thesis_import_stats', { p_start: start, p_end: end });
  if (error) return { error };
  const rows = (data || []) as { dimension: string; name: string; n: number | string }[];
  const pick = (dim: string): Tally =>
    rows.filter((r) => r.dimension === dim).map((r) => ({ name: r.name, count: Number(r.n) })).sort((a, b) => b.count - a.count);
  const total = Number(rows.find((r) => r.dimension === 'total')?.n ?? 0);
  return { result: { total, resources: pick('resource_type'), majors: pick('major') } };
}

/** วิธีสำรองก่อนรัน migration 20261205000004: ดึงทีละ 1,000 แถวแล้วนับในเซิร์ฟเวอร์ (ไม่จำกัดจำนวนแถว) */
async function statsViaScan(start: string | null, end: string | null) {
  const rows: { resource_type: string | null; major: string | null }[] = [];
  const pageSize = 1000;
  for (let page = 0; ; page++) {
    let query = getAdminSupabase()
      .from('theses')
      .select('resource_type, major')
      .order('id', { ascending: true })
      .range(page * pageSize, (page + 1) * pageSize - 1);
    if (start && end) query = query.gte('created_at', start).lte('created_at', end);
    const { data, error } = await query;
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
  }
  const tally = (key: 'resource_type' | 'major'): Tally => {
    const counts = new Map<string, number>();
    for (const row of rows) {
      const name = row[key]?.trim() || UNSPECIFIED;
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    return Array.from(counts, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  };
  return { total: rows.length, resources: tally('resource_type'), majors: tally('major') };
}

/** สถิติการนำเข้าตามช่วงเวลา */
export async function POST(req: Request) {
  try {
    assertAdmin(req);
    const { startYear, endYear, startMonth, endMonth } = statsRangeSchema.parse(await readJson(req));
    const { start, end } = statsRange(startYear, endYear, startMonth, endMonth);
    const viaRpc = await statsViaRpc(start, end);
    if (viaRpc.result) return NextResponse.json(viaRpc.result);
    if (!isMissingFunction(viaRpc.error)) throw viaRpc.error;
    console.warn('[admin/stats] ไม่พบ RPC thesis_import_stats — กรุณารัน migration 20261205000004');
    return NextResponse.json(await statsViaScan(start, end));
  } catch (err) {
    return handleRouteError(err, 'admin/stats');
  }
}

/** แก้ไขข้อมูล: รับเฉพาะฟิลด์ที่อนุญาต ปรับค่าตาม Authority Control และสร้าง embedding ใหม่เมื่อเนื้อหาเปลี่ยน */
export async function PUT(req: Request) {
  try {
    assertAdmin(req);
    const { id, ...fields } = thesisUpdateSchema.parse(await readJson(req));
    const update: Record<string, unknown> = Object.fromEntries(
      Object.entries(fields).filter(([, v]) => v !== undefined),
    );
    if (Object.keys(update).length === 0) throw new AppError(400, 'ไม่มีข้อมูลที่ต้องแก้ไข');

    const resolve = await loadAuthorityResolver();
    for (const key of ['major', 'resource_type', 'education_level', 'research_type'] as const) {
      if (key in update) update[key] = resolve(key, update[key] as string | null);
    }
    for (const key of ['advisor_1', 'advisor_2', 'advisor_3'] as const) {
      if (key in update) update[key] = resolve('advisor', update[key] as string | null);
    }
    if ('publish_year' in update) update.publish_year = normalizePublishYear(update.publish_year);
    if ('doi' in update) update.doi = (update.doi as string | null)?.trim() || null;
    if ('subject_headings' in update) update.subject_headings = splitSubjectHeadings(update.subject_headings as string | null).join('\n') || null;
    if ('faculty' in update) update.faculty = (update.faculty as string | null)?.replace(/\s+/g, ' ').trim() || null;

    const supabase = getAdminSupabase();
    const touchesEmbedding = EMBEDDING_SOURCE_FIELDS.some((f) => f in update);
    if (touchesEmbedding) {
      const { data: current, error } = await supabase
        .from('theses')
        .select(EMBEDDING_SOURCE_FIELDS.join(', '))
        .eq('id', id)
        .maybeSingle();
      if (error) throw error;
      if (!current) throw new AppError(404, 'ไม่พบรายการที่ต้องการแก้ไข');
      const before = current as unknown as Record<string, string | null>;
      const after = { ...before, ...update } as Record<string, string | null>;
      if (buildThesisEmbeddingText(before) !== buildThesisEmbeddingText(after)) {
        try {
          update.embedding = await embedText(buildThesisEmbeddingText(after));
        } catch (embedError) {
          // ไม่ให้การแก้ไขข้อมูลล้มเหลวเพราะสร้าง embedding ไม่ได้
          console.warn('[admin/update] สร้าง embedding ใหม่ไม่สำเร็จ:', embedError);
        }
      }
    }

    const { error } = await supabase.from('theses').update(update).eq('id', id);
    if (error) {
      if (error.code === '23505') throw new AppError(409, 'ข้อมูลซ้ำกับรายการอื่น (เช่น DOI หรือชื่อเรื่อง)');
      if ((error.code === '42703' || error.code === 'PGRST204') && ('faculty' in update || 'subject_headings' in update)) {
        throw new AppError(400, 'ยังไม่มีช่อง "คณะ" หรือ "หัวเรื่อง" ในฐานข้อมูล — กรุณารัน migration 20261209000010_thesis_faculty.sql และ 20261209000011_thesis_subject_headings.sql ใน Supabase');
      }
      throw error;
    }
    // แก้บทคัดย่อ/บทสรุป → สกัดข้อค้นพบใหม่เบื้องหลัง
    if (FINDINGS_SOURCE_FIELDS.some((f) => f in update)) after(() => extractFindingsIfNeeded(id));
    return NextResponse.json({ success: true, reembedded: 'embedding' in update });
  } catch (err) {
    return handleRouteError(err, 'admin/update');
  }
}

export async function DELETE(req: Request) {
  try {
    assertAdmin(req);
    const id = idSchema.parse(new URL(req.url).searchParams.get('id'));
    const { error } = await getAdminSupabase().from('theses').delete().eq('id', id);
    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleRouteError(err, 'admin/delete');
  }
}
