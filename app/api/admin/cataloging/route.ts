// app/api/admin/cataloging/route.ts
// สถิติการลงรายการ: รายการที่เพิ่ม (หรือแก้ไข) ในช่วงวันที่ที่เลือก พร้อมสรุปจำนวน และส่งออก CSV
import { NextResponse } from 'next/server';
import { assertAdmin } from '../../../lib/admin-auth';
import {
  CATALOGING_BASES, type CatalogingBasis, type CatalogingRow, bangkokRange, catalogingCsv, summarizeCataloging,
} from '../../../lib/cataloging';
import { getSiteUrl } from '../../../lib/env';
import { AppError, handleRouteError } from '../../../lib/errors';
import { getAdminSupabase } from '../../../lib/supabase';

export const dynamic = 'force-dynamic';

const BASE_COLUMNS = 'id, title_th, title_en, author, resource_type, education_level, major, call_number, created_at, updated_at';
const PAGE = 1000;
/** กันเรียกข้อมูลมากเกินในครั้งเดียว */
const MAX_ROWS = 20_000;

async function loadRows(basis: CatalogingBasis, start: string, end: string): Promise<CatalogingRow[]> {
  const column = basis === 'updated' ? 'updated_at' : 'created_at';
  let select = `${BASE_COLUMNS}, faculty`;
  const rows: CatalogingRow[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const res = await getAdminSupabase()
      .from('theses')
      .select(select)
      .gte(column, start)
      .lt(column, end)
      .order(column, { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1);
    if (res.error?.code === '42703' && select.includes('faculty')) {
      // ยังไม่ได้รัน migration คณะ: ดึงโดยไม่มีคอลัมน์คณะ
      select = BASE_COLUMNS;
      from -= PAGE;
      continue;
    }
    if (res.error) throw res.error;
    const data = (res.data ?? []) as unknown as CatalogingRow[];
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return rows;
}

export async function GET(req: Request) {
  try {
    assertAdmin(req);
    const params = new URL(req.url).searchParams;
    const basis = (CATALOGING_BASES as readonly string[]).includes(params.get('basis') ?? '') ? (params.get('basis') as CatalogingBasis) : 'created';
    let range;
    try {
      range = bangkokRange(params.get('from') ?? '', params.get('to') ?? '');
    } catch (err) {
      throw new AppError(400, err instanceof Error ? err.message : 'ช่วงวันที่ไม่ถูกต้อง');
    }
    const rows = await loadRows(basis, range.start, range.end);

    if (params.get('format') === 'csv') {
      const name = `cataloging-${basis}-${params.get('from')}-to-${params.get('to')}.csv`;
      return new NextResponse(catalogingCsv(rows, basis, getSiteUrl()), {
        headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"` },
      });
    }
    return NextResponse.json({
      basis,
      summary: summarizeCataloging(rows, basis, range.days),
      rows,
      truncated: rows.length >= MAX_ROWS,
    });
  } catch (err) {
    return handleRouteError(err, 'admin/cataloging');
  }
}
