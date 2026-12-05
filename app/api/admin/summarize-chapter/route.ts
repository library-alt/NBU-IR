// app/api/admin/summarize-chapter/route.ts
// สรุปเนื้อหา 1 บท (เช่น บทที่ 2 เอกสารและงานวิจัยที่เกี่ยวข้อง) เป็นหัวข้อย่อยสั้นๆ
// ใช้เก็บเป็นข้อมูล Chat AI แทนเนื้อหาเต็มบท เพื่อประหยัดพื้นที่ในฐานข้อมูล
import { NextResponse } from 'next/server';
import { assertAdmin } from '../../../lib/admin-auth';
import { AppError, handleRouteError, readJson } from '../../../lib/errors';
import { completeJson } from '../../../lib/openai';
import { summarizeChapterSchema } from '../../../lib/validation';

/** จำกัดข้อความที่ส่งให้โมเดล (ราว 60-80k token สำหรับภาษาไทย) */
// สรุปเนื้อหายาวอาจใช้เวลานาน (ค่าสูงสุดจริงขึ้นกับแพ็กเกจของ Vercel)
export const maxDuration = 60;

const MAX_CHARS = 150_000;
const MAX_SECTIONS = 10;
const MAX_SECTION_CHARS = 900;

const SYSTEM_PROMPT = `คุณคือผู้ช่วยวิจัยที่สรุปเนื้อหาวิทยานิพนธ์ทีละบทอย่างแม่นยำ
สรุปเฉพาะสิ่งที่อยู่ในเนื้อหาที่ให้มาเท่านั้น ห้ามแต่งเติมข้อมูล ชื่อผู้แต่ง ปี หรือตัวเลขที่ไม่มีในเนื้อหา
เขียนเป็นภาษาไทยที่กระชับ อ่านเข้าใจได้โดยไม่ต้องเห็นต้นฉบับ`;

const userPrompt = (label: string, title: string | undefined, text: string) => `สรุป "${label}"${title ? ` (หัวบท: ${title})` : ''} เป็นหัวข้อย่อย 4-${MAX_SECTIONS} หัวข้อ
แต่ละหัวข้อยาวไม่เกิน ${MAX_SECTION_CHARS - 100} ตัวอักษร และต้องครอบคลุม (ถ้ามีในเนื้อหา):
- แนวคิดและทฤษฎีหลัก พร้อมชื่อนักวิชาการ/ปีที่อ้างถึง
- นิยามและองค์ประกอบของตัวแปรที่ศึกษา
- งานวิจัยที่เกี่ยวข้องที่สำคัญและข้อค้นพบ
- กรอบแนวคิดการวิจัยและสมมติฐาน
ระบุเลขหน้าที่มาของแต่ละหัวข้อจากเครื่องหมาย [หน้า N] ในเนื้อหา

ตอบเป็น JSON เท่านั้น:
{ "sections": [ { "title": "หัวข้อ", "content": "สรุป", "page": 12 } ] }

เนื้อหา:
${text}`;

export async function POST(req: Request) {
  try {
    assertAdmin(req);
    const { label, title, text } = summarizeChapterSchema.parse(await readJson(req));
    const { data } = await completeJson(
      [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt(label, title, text.slice(0, MAX_CHARS)) },
      ],
      0.1,
    );

    const raw = Array.isArray(data.sections) ? data.sections : [];
    const sections = raw
      .flatMap((s: unknown) => {
        if (!s || typeof s !== 'object') return [];
        const { title: t, content, page } = s as Record<string, unknown>;
        if (typeof content !== 'string' || !content.trim()) return [];
        return [{
          title: typeof t === 'string' ? t.trim().slice(0, 200) : '',
          content: content.trim().slice(0, MAX_SECTION_CHARS),
          page: typeof page === 'number' && Number.isFinite(page) ? Math.round(page) : null,
        }];
      })
      .slice(0, MAX_SECTIONS);

    if (sections.length === 0) throw new AppError(502, 'AI ไม่ได้ส่งบทสรุปกลับมา กรุณาลองใหม่');
    return NextResponse.json({ sections, truncated: text.length > MAX_CHARS });
  } catch (err) {
    return handleRouteError(err, 'admin/summarize-chapter');
  }
}
