// app/api/admin/import/route.ts
// นำเข้า 1 รายการ (จาก CSV หรือหน้า TDC): ปรับค่าตาม Authority Control → ตรวจซ้ำ → สร้าง embedding → บันทึก
import { NextResponse, after } from 'next/server';
import { assertAdmin } from '../../../lib/admin-auth';
import { z } from 'zod';
import { loadAuthorityResolver } from '../../../lib/authority/server';
import { findSimilarByEmbedding } from '../../../lib/duplicates';
import { getDuplicateThreshold } from '../../../lib/env';
import { extractFindingsQuietly } from '../../../lib/findings-server';
import { AppError, handleRouteError, readJson } from '../../../lib/errors';
import { embedText } from '../../../lib/openai';
import { getAdminSupabase } from '../../../lib/supabase';
import { DEFAULT_PROGRAMS, facultyForMajor } from '../../../lib/programs';
import { loadPrograms } from '../../../lib/programs-server';
import { buildThesisEmbeddingText, cleanText, normalizePublishYear, splitSubjectHeadings } from '../../../lib/thesis';

type Row = Record<string, unknown>;

/** รองรับทั้งรูปแบบใหม่ { row, force } และแบบเดิมที่ส่งแถวมาตรงๆ */
const importSchema = z.union([
  z.object({ row: z.record(z.string(), z.unknown()), force: z.boolean().optional() }),
  z.record(z.string(), z.unknown()).transform((row) => ({ row, force: false })),
]);

const KEYWORD_COLUMNS = ['คำสืบค้น', ...Array.from({ length: 10 }, (_, i) => `คำสืบค้น ${i + 1}`)];

function pick(row: Row, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = cleanText(row[key]);
    if (value) return value;
  }
  return null;
}

/** 42703/PGRST204 = ไม่มีคอลัมน์ (ยังไม่ได้รัน migration) */
function isMissingColumn(error: { code?: string }): boolean {
  return error.code === '42703' || error.code === 'PGRST204';
}

function toBoolean(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  return ['true', '1', 'yes', 'y', 'ใช่'].includes(String(value ?? '').trim().toLowerCase());
}

export async function POST(req: Request) {
  try {
    assertAdmin(req);
    const { row, force } = importSchema.parse(await readJson(req));
    const resolve = await loadAuthorityResolver();

    // งานภาษาอังกฤษไม่มีชื่อภาษาไทย: ใช้ชื่ออังกฤษเป็นชื่อหลักแทน (title_th เว้นว่าง)
    const titleTh = pick(row, 'ชื่อวิทยานิพนธ์');
    const titleEn = pick(row, 'ชื่อวิทยานิพนธ์ ภาษาอังกฤษ', 'ชื่อเรื่องภาษาอังกฤษ');
    const title = titleTh || titleEn;
    if (!title) throw new AppError(400, 'ข้าม: ไม่มีชื่อวิทยานิพนธ์ (ทั้งภาษาไทยและภาษาอังกฤษ)');

    const resourceType = resolve('resource_type', pick(row, 'ประเภททรัพยากร', 'ประเภท')) || 'วิทยานิพนธ์';
    const supabase = getAdminSupabase();

    // 1) ซ้ำแบบตรงตัว: ชื่อเรื่อง + ประเภทเดียวกัน
    const { data: existingRows, error: existingError } = await supabase
      .from('theses')
      .select('id')
      .eq(titleTh ? 'title_th' : 'title_en', title)
      .eq('resource_type', resourceType)
      .limit(1);
    if (existingError) throw existingError;
    const existing = existingRows?.[0];
    if (existing) return NextResponse.json({ success: true, status: 'duplicate', id: existing.id, title });

    const keywords = KEYWORD_COLUMNS.map((k) => cleanText(row[k])).filter((k): k is string => Boolean(k)).join(', ');
    const author = pick(row, 'ชื่อผู้จัดทำ')?.replace(/\s+และ\s+/g, ', ').replace(/\s+and\s+/gi, ', ').replace(/,,/g, ',') ?? null;
    const major = resolve('major', pick(row, 'สาขาวิชา'));
    const abstractTh = pick(row, 'บทคัดย่อไทย', 'บทคัดย่อ (TH)', 'สารสังเขป');

    const embedding = await embedText(
      buildThesisEmbeddingText({ title_th: titleTh, title_en: titleEn, major, resource_type: resourceType, author, keywords, abstract_th: abstractTh }),
    );

    // 2) ซ้ำเชิงความหมาย: embedding ใกล้เคียงรายการที่มีอยู่
    if (!force) {
      const matches = await findSimilarByEmbedding(embedding, getDuplicateThreshold());
      if (matches && matches.length > 0) {
        return NextResponse.json(
          { success: false, status: 'possible_duplicate', title, matches, error: 'อาจซ้ำกับข้อมูลที่มีอยู่แล้ว' },
          { status: 409 },
        );
      }
    }

    const record: Record<string, unknown> = {
        title_th: titleTh,
        title_en: titleEn,
        author,
        publish_year: normalizePublishYear(pick(row, 'ปีที่พิมพ์', 'ปี')),
        education_level: resolve('education_level', pick(row, 'ระดับการศึกษา')),
        major,
        resource_type: resourceType,
        abstract_th: abstractTh,
        abstract_en: pick(row, 'บทคัดย่อภาษาอังกฤษ', 'บทคัดย่อ (EN)', 'abstract'),
        advisor_1: resolve('advisor', pick(row, 'อาจารย์ที่ปรึกษา 1')),
        advisor_2: resolve('advisor', pick(row, 'อาจารย์ที่ปรึกษา 2')),
        advisor_3: resolve('advisor', pick(row, 'อาจารย์ที่ปรึกษา 3')),
        tdc_url: pick(row, 'TDC'),
        drive_url: pick(row, 'Google Drive'),
        keywords,
        call_number: pick(row, 'เลขเรียกหนังสือ', 'call_number'),
        embedding,
        ai_summary: pick(row, 'ai_summary'),
        research_type: resolve('research_type', pick(row, 'research_type', 'ประเภทการวิจัย')),
        sample_size: pick(row, 'sample_size', 'กลุ่มตัวอย่าง'),
        instruments: pick(row, 'instruments', 'เครื่องมือวิจัย'),
        statistics: pick(row, 'statistics', 'สถิติที่ใช้'),
        has_chat: toBoolean(row['has_chat']),
        doi: pick(row, 'DOI', 'doi'),
    };
    // คอลัมน์จาก migration 20261209000010/11 — ใส่เฉพาะเมื่อมีค่า (ถ้ายังไม่ได้รัน migration ก็ยังนำเข้าได้)
    // ไม่ได้กรอกคณะ: หาจากหลักสูตร (ตารางหลักสูตรและคณะ)
    const faculty = pick(row, 'คณะ', 'faculty') || facultyForMajor(major, (await loadPrograms().catch(() => ({ programs: DEFAULT_PROGRAMS }))).programs);
    const subjectHeadings = splitSubjectHeadings(pick(row, 'หัวเรื่อง', 'subject_headings')).join('\n');
    if (faculty) record.faculty = faculty;
    if (subjectHeadings) record.subject_headings = subjectHeadings;

    const { data: inserted, error } = await supabase.from('theses').insert(record).select('id, pid').single();

    if (error) {
      if (error.code === '23505') throw new AppError(409, 'ชื่อเรื่องนี้ซ้ำอยู่ในระบบ (ติด Database Unique Constraint)');
      if (error.code === '23502' && !titleTh) {
        throw new AppError(400, 'ฐานข้อมูลยังบังคับให้มีชื่อภาษาไทย — กรุณารัน migration 20261209000012_english_only_titles.sql ใน Supabase SQL Editor ก่อน');
      }
      if (isMissingColumn(error)) {
        throw new AppError(400, 'ยังไม่มีคอลัมน์คณะ/หัวเรื่องในฐานข้อมูล — กรุณารัน migration 20261209000010 และ 20261209000011 ใน Supabase SQL Editor ก่อน');
      }
      throw error;
    }

    // สกัดข้อค้นพบเบื้องหลัง (หลังตอบกลับแล้ว) — ถ้าล้มเหลว หน้า "ข้อค้นพบ (AI)" จะนับเป็นรอสกัด
    if (inserted?.id !== undefined) after(() => extractFindingsQuietly(inserted.id));
    return NextResponse.json({ success: true, status: 'success', id: inserted?.id, pid: inserted?.pid ?? null, title });
  } catch (err) {
    return handleRouteError(err, 'admin/import');
  }
}
