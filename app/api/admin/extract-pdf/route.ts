// app/api/admin/extract-pdf/route.ts
// สกัดข้อมูลบรรณานุกรมจากข้อความ 10 หน้าแรกของเล่ม
import { NextResponse } from 'next/server';
import { handleRouteError, readJson } from '../../../lib/errors';
import { completeJson } from '../../../lib/openai';
import { extractPdfRequestSchema } from '../../../lib/validation';

export const dynamic = 'force-dynamic';

const SYSTEM_PROMPT = `คุณเป็นระบบ AI ผู้เชี่ยวชาญด้านการวิเคราะห์เอกสารวิทยานิพนธ์/สารนิพนธ์ของมหาวิทยาลัยนอร์ทกรุงเทพ (North Bangkok University)
หน้าที่ของคุณคือ สกัดข้อมูลบรรณานุกรมจากเนื้อหา 10 หน้าแรกของเล่มวิทยานิพนธ์ที่ส่งให้ 

ข้อกำหนดสำคัญ:
1. "advisors": ให้สกัดเฉพาะ ชื่อ-นามสกุล ของอาจารย์ที่ปรึกษาทุกคน โดย **ตัดคำนำหน้าและตำแหน่งทางวิชาการออกทั้งหมดอย่างเด็ดขาด** (เช่น ตัด ผู้ช่วยศาสตราจารย์, รองศาสตราจารย์, ศาสตราจารย์, ผศ., รศ., ดร., อาจารย์ ออก ให้เหลือแค่ 'พงษ์ศักดิ์ เพชรสถิตย์')
2. "author": ชื่อ-นามสกุล ผู้จัดทำหลัก (ไม่ต้องใส่ นาย/นาง/นางสาว)
3. หากหาข้อมูลส่วนไหนไม่พบ ให้ใส่เป็นค่าว่าง "" (ห้ามใส่คำว่า N/A หรือ null)

โปรดตอบกลับเป็น JSON ตามโครงสร้างนี้เท่านั้น:
{
  "title_th": "ชื่อเรื่องภาษาไทย (ตัดคำว่า สารนิพนธ์/วิทยานิพนธ์ ออก)",
  "title_en": "ชื่อเรื่องภาษาอังกฤษ",
  "author": "ชื่อ-นามสกุล ผู้จัดทำหลัก",
  "co_authors": ["ชื่อผู้แต่งร่วม ถ้ามี ถ้าไม่มีให้เป็น Array ว่าง []"],
  "advisors": ["ชื่อ-นามสกุล ที่ปรึกษา (ไม่มีคำนำหน้าและตำแหน่งวิชาการ)"],
  "publish_year": "ปี พ.ศ. ที่พิมพ์ เช่น 2568 (ตัวเลข 4 หลัก)",
  "education_level": "ระดับการศึกษา (ปริญญาตรี, ระดับปริญญาโท, หรือ ระดับปริญญาเอก)",
  "major": "ชื่อหลักสูตรและสาขาวิชาเต็ม เช่น หลักสูตรรัฐประศาสนศาสตรมหาบัณฑิต สาขาวิชาการจัดการภาครัฐและเอกชน",
  "resource_type": "ประเภททรัพยากร (สารนิพนธ์, วิทยานิพนธ์, รายงานวิจัย, หรือ บทความวิจัย)",
  "keywords": "คำสำคัญหรือคำสืบค้น คั่นด้วยเครื่องหมายจุลภาค (,)",
  "abstract_th": "เนื้อหาบทคัดย่อภาษาไทยทั้งหมด",
  "abstract_en": "เนื้อหาบทคัดย่อภาษาอังกฤษทั้งหมด"
}`;

export async function POST(req: Request) {
  try {
    const { text } = extractPdfRequestSchema.parse(await readJson(req));
    const { data } = await completeJson(
      [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `นี่คือข้อความที่สกัดได้จาก 10 หน้าแรกของเล่ม:\n\n${text}` },
      ],
      0.1,
    );
    return NextResponse.json(data);
  } catch (err) {
    return handleRouteError(err, 'admin/extract-pdf');
  }
}
