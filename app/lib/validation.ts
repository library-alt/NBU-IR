// app/lib/validation.ts
// Schema สำหรับตรวจข้อมูลที่ส่งเข้ามาทาง API
import { z } from 'zod';
import { EDITABLE_THESIS_FIELDS } from './thesis';
import { SEARCH_FIELDS } from './search-query';
import { EMPTY_FILTERS, SORT_OPTIONS } from './search-facets';

export const idSchema = z.union([z.string().trim().min(1).max(64), z.number().int().nonnegative()]).transform(String);

const searchFieldSchema = z.string().max(40).optional().transform((v) => ((SEARCH_FIELDS as readonly string[]).includes(v ?? '') ? v! : 'all'));

export const extraQuerySchema = z.object({
  text: z.string().max(500).default(''),
  field: searchFieldSchema,
  operator: z.enum(['AND', 'OR', 'NOT']).catch('AND'),
});

const facetList = z.array(z.string().max(300)).max(200).optional().default([]);
const yearBound = z.union([z.number(), z.string(), z.null()]).optional()
  .transform((v) => (v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v)));

export const filtersSchema = z.object({
  resources: facetList,
  years: facetList,
  advisors: facetList,
  majors: facetList,
  researchTypes: facetList,
  sampleRanges: facetList,
  instruments: facetList,
  statistics: facetList,
  yearMin: yearBound,
  yearMax: yearBound,
});

export const searchRequestSchema = z.object({
  query: z.string().max(1000).optional().default(''),
  searchField: searchFieldSchema,
  mode: z.string().max(20).optional(),
  extraQueries: z.array(extraQuerySchema).max(20).optional().default([]),
  isExactMatch: z.boolean().optional().default(false),
  fetchAll: z.boolean().optional().default(false),
  /** ตัวกรองด้านข้าง (facet) */
  filters: filtersSchema.optional().default({ ...EMPTY_FILTERS, yearMin: null, yearMax: null }),
  /** "ค้นหาในผลลัพธ์" */
  refine: z.array(extraQuerySchema).max(20).optional().default([]),
  sortBy: z.enum(SORT_OPTIONS).catch('relevance').optional().default('relevance'),
  page: z.coerce.number().int().min(1).max(100000).catch(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).catch(10).optional().default(10),
  /** รหัสการค้นหา 1 ครั้ง (ใช้บันทึกประวัติคำค้นครั้งเดียว แม้เปลี่ยนตัวกรอง/หน้า) */
  searchId: z.string().uuid().optional().catch(undefined),
});

export const trackStatSchema = z.object({
  trackStat: z.literal(true),
  id: idSchema,
  type: z.enum(['view', 'download']),
});

export const statsRequestSchema = z.object({
  getStats: z.literal(true),
  timeframe: z.string().max(20).optional(),
  // หน้า "รวมทั้งหมด" ส่ง null มา (ไม่จำกัดช่วงวันที่)
  startDate: z.string().max(40).nullish(),
  endDate: z.string().max(40).nullish(),
});

/** ผู้ช่วย AI (/api/assistant): ช่วยค้นหา หรือ ตอบเรื่องการใช้ระบบ */
export const assistantRequestSchema = z.object({
  mode: z.enum(['search', 'help']),
  question: z.string().trim().min(2, 'กรุณาพิมพ์คำถาม').max(300, 'คำถามยาวเกินไป (ไม่เกิน 300 ตัวอักษร)'),
});

/** ถามจากงานวิจัยหลายเรื่อง (/api/ask) */
export const askRequestSchema = z.object({
  question: z.string().trim().min(5, 'กรุณาพิมพ์คำถามอย่างน้อย 5 ตัวอักษร').max(300, 'คำถามยาวเกินไป (ไม่เกิน 300 ตัวอักษร)'),
});

export const chatRequestSchema = z.object({
  thesisId: idSchema,
  question: z.string().trim().min(1, 'กรุณาพิมพ์คำถาม').max(2000),
});

const nullableText = z.union([z.string(), z.null()]).optional();

/** body ของ PUT /api/admin: รับเฉพาะฟิลด์ที่อนุญาตให้แก้ไข (ฟิลด์อื่นถูกตัดทิ้ง) */
export const thesisUpdateSchema = z
  .object({
    id: idSchema,
    ...Object.fromEntries(
      EDITABLE_THESIS_FIELDS.map((f) => [f, f === 'has_chat' ? z.boolean().optional() : nullableText]),
    ),
  })
  .strip();

export const summarizeRequestSchema = z.object({ text: z.string().trim().min(1, 'ไม่พบข้อความที่ส่งมาสรุป') });
export const extractPdfRequestSchema = z.object({
  text: z.string().trim().min(1, 'ไม่พบข้อความในไฟล์ PDF'),
  /** ภาพหน้าปก/หน้าแรก ๆ (data URL) ให้ AI ใช้ตรวจตัวสะกดชื่อเรื่องและชื่อคน */
  images: z
    .array(z.string().max(1_500_000).regex(/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/, 'รูปภาพไม่ถูกต้อง'))
    .max(2)
    .optional(),
});

export const indexChunksRequestSchema = z.object({
  thesisId: idSchema,
  startIndex: z.number().int().nonnegative().optional().default(0),
  chunks: z
    .array(
      z.object({
        pageNumber: z.number().int(),
        content: z.string().min(1).max(20000),
        chapter: z.number().int().min(0).max(50).nullable().optional(),
        isSummary: z.boolean().optional(),
      }),
    )
    .min(1, 'ข้อมูลไม่ครบถ้วน')
    .max(100),
});

export const statsRangeSchema = z.object({
  startYear: z.coerce.number().int().optional(),
  endYear: z.coerce.number().int().optional(),
  startMonth: z.coerce.number().int().min(1).max(12).optional(),
  endMonth: z.coerce.number().int().min(1).max(12).optional(),
});

export const authorityFieldSchema = z.enum(['major', 'advisor', 'resource_type', 'education_level', 'research_type']);

export const authorityMergeSchema = z.object({
  field: authorityFieldSchema,
  preferred: z.string().trim().min(1, 'กรุณาระบุรูปแบบที่ถูกต้อง').max(300),
  variants: z.array(z.string().max(300)).min(1, 'กรุณาเลือกอย่างน้อย 1 รายการ').max(200),
});

export const authorityRuleDeleteSchema = z.object({
  field: authorityFieldSchema,
  variant: z.string().max(300),
});

export const duplicateScanSchema = z.object({
  threshold: z.coerce.number().min(0.5).max(1).default(0.93),
  offset: z.coerce.number().int().nonnegative().default(0),
  batchSize: z.coerce.number().int().min(10).max(500).default(200),
});

export const duplicateDismissSchema = z.object({ idA: idSchema, idB: idSchema, note: z.string().max(500).optional() });

/** ให้ AI สรุปเนื้อหา 1 บท (เช่น บทที่ 2) เพื่อเก็บเป็นข้อมูลแชทแบบประหยัดพื้นที่ */
export const summarizeChapterSchema = z.object({
  /** ชื่อส่วน เช่น "บทที่ 2" */
  label: z.string().trim().min(1).max(100),
  /** ข้อความหัวบท (บรรทัดแรกๆ ของบท) */
  title: z.string().max(500).optional(),
  text: z.string().trim().min(200, 'เนื้อหาบทนี้สั้นเกินไป').max(2_000_000),
});
