// app/lib/validation.ts
// Schema สำหรับตรวจข้อมูลที่ส่งเข้ามาทาง API
import { z } from 'zod';
import { EDITABLE_THESIS_FIELDS } from './thesis';
import { SEARCH_FIELDS } from './search-query';

export const idSchema = z.union([z.string().trim().min(1).max(64), z.number().int().nonnegative()]).transform(String);

const searchFieldSchema = z.string().max(40).optional().transform((v) => ((SEARCH_FIELDS as readonly string[]).includes(v ?? '') ? v! : 'all'));

export const extraQuerySchema = z.object({
  text: z.string().max(500).default(''),
  field: searchFieldSchema,
  operator: z.enum(['AND', 'OR', 'NOT']).catch('AND'),
});

export const searchRequestSchema = z.object({
  query: z.string().max(1000).optional().default(''),
  searchField: searchFieldSchema,
  mode: z.string().max(20).optional(),
  extraQueries: z.array(extraQuerySchema).max(20).optional().default([]),
  isExactMatch: z.boolean().optional().default(false),
  fetchAll: z.boolean().optional().default(false),
});

export const trackStatSchema = z.object({
  trackStat: z.literal(true),
  id: idSchema,
  type: z.enum(['view', 'download']),
});

export const statsRequestSchema = z.object({
  getStats: z.literal(true),
  timeframe: z.string().max(20).optional(),
  startDate: z.string().max(40).optional(),
  endDate: z.string().max(40).optional(),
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
export const extractPdfRequestSchema = z.object({ text: z.string().trim().min(1, 'ไม่พบข้อความในไฟล์ PDF') });

export const indexChunksRequestSchema = z.object({
  thesisId: idSchema,
  startIndex: z.number().int().nonnegative().optional().default(0),
  chunks: z
    .array(z.object({ pageNumber: z.number().int(), content: z.string().min(1).max(20000) }))
    .min(1, 'ข้อมูลไม่ครบถ้วน')
    .max(100),
});

export const statsRangeSchema = z.object({
  startYear: z.coerce.number().int().optional(),
  endYear: z.coerce.number().int().optional(),
  startMonth: z.coerce.number().int().min(1).max(12).optional(),
  endMonth: z.coerce.number().int().min(1).max(12).optional(),
});

export const authorityFieldSchema = z.enum(['major', 'advisor', 'resource_type', 'education_level']);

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
