// app/api/admin/authority/route.ts
// Authority Control: ดูค่าทั้งหมด + กลุ่มที่น่าจะเป็นรายการเดียวกัน, รวมค่า, จัดการกฎ
import { NextResponse } from 'next/server';
import { assertAdmin } from '../../../lib/admin-auth';
import { clusterAuthorityValues } from '../../../lib/authority/cluster';
import {
  deleteAuthorityRule, getAuthorityValueCounts, listAuthorityRules, mergeAuthority,
} from '../../../lib/authority/server';
import { handleRouteError, readJson } from '../../../lib/errors';
import { authorityFieldSchema, authorityMergeSchema, authorityRuleDeleteSchema } from '../../../lib/validation';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    assertAdmin(req);
    const { searchParams } = new URL(req.url);
    const field = authorityFieldSchema.parse(searchParams.get('field') || 'major');
    const threshold = Math.min(1, Math.max(0.5, Number(searchParams.get('threshold')) || 0.82));

    const [values, rules] = await Promise.all([getAuthorityValueCounts(field), listAuthorityRules(field)]);
    return NextResponse.json({
      field,
      values,
      clusters: clusterAuthorityValues(field, values, threshold),
      rules,
    });
  } catch (err) {
    return handleRouteError(err, 'admin/authority:get');
  }
}

/** รวมค่าหลายรูปแบบเป็นรูปแบบมาตรฐาน (แก้ข้อมูลเดิมทั้งหมด + บันทึกกฎสำหรับข้อมูลใหม่) */
export async function POST(req: Request) {
  try {
    assertAdmin(req);
    const { field, variants, preferred } = authorityMergeSchema.parse(await readJson(req));
    const updated = await mergeAuthority(field, variants, preferred);
    return NextResponse.json({ success: true, updated });
  } catch (err) {
    return handleRouteError(err, 'admin/authority:merge');
  }
}

/** ลบกฎ (ไม่แก้ข้อมูลที่ถูกรวมไปแล้ว) */
export async function DELETE(req: Request) {
  try {
    assertAdmin(req);
    const { field, variant } = authorityRuleDeleteSchema.parse(await readJson(req));
    await deleteAuthorityRule(field, variant);
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleRouteError(err, 'admin/authority:delete');
  }
}
