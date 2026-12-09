// app/api/admin/extract-pdf/route.ts
// สกัดข้อมูลบรรณานุกรมจากข้อความ 10 หน้าแรกของเล่ม
import { NextResponse } from 'next/server';
import { assertAdmin } from '../../../lib/admin-auth';
import { handleRouteError, readJson } from '../../../lib/errors';
import { completeJson } from '../../../lib/openai';
import { extractPdfRequestSchema } from '../../../lib/validation';
import { toLibraryTitleCase } from '../../../lib/title-case';

export const dynamic = 'force-dynamic';

const SYSTEM_PROMPT = `คุณเป็นระบบ AI ผู้เชี่ยวชาญด้านการวิเคราะห์เอกสารวิทยานิพนธ์/สารนิพนธ์ของมหาวิทยาลัยนอร์ทกรุงเทพ (North Bangkok University)
หน้าที่ของคุณคือ สกัดข้อมูลบรรณานุกรมจากเนื้อหา 10 หน้าแรกของเล่มวิทยานิพนธ์ที่ส่งให้ 

ข้อกำหนดสำคัญ:
1. "advisors": ให้สกัดเฉพาะ ชื่อ-นามสกุล ของอาจารย์ที่ปรึกษาทุกคน โดย **ตัดคำนำหน้าและตำแหน่งทางวิชาการออกทั้งหมดอย่างเด็ดขาด** (เช่น ตัด ผู้ช่วยศาสตราจารย์, รองศาสตราจารย์, ศาสตราจารย์, ผศ., รศ., ดร., อาจารย์ ออก ให้เหลือแค่ 'พงษ์ศักดิ์ เพชรสถิตย์')
2. "author": ชื่อ-นามสกุล ผู้จัดทำหลัก (ไม่ต้องใส่ นาย/นาง/นางสาว)
3. หากหาข้อมูลส่วนไหนไม่พบ ให้ใส่เป็นค่าว่าง "" (ห้ามใส่คำว่า N/A หรือ null)
4. "publish_year": ต้องเป็นปี พ.ศ. ถ้าในเล่มเป็น ค.ศ. ให้บวก 543
5. ระเบียบวิธีวิจัย (research_type, sample_size, instruments, statistics) ให้ดูจากบทคัดย่อเป็นหลัก ถ้าไม่ได้ระบุไว้ให้ใส่ ""
6. ข้อความภาษาไทยที่สกัดจาก PDF มักมีสระ/วรรณยุกต์หายหรือมีช่องว่างแทรกกลางคำ (เช่น "จา นวน" → "จำนวน", "สงกด" → "สังกัด", "สานกงาน" → "สำนักงาน", "ดา เนินการ" → "ดำเนินการ")
   ให้แก้การสะกดภาษาไทยใน title_th, major, keywords, abstract_th และทุกช่องให้ถูกต้องตามบริบท (โดยเฉพาะสระอำ ไม้หันอากาศ สระบน และวรรณยุกต์)
   ห้ามเปลี่ยนถ้อยคำ ความหมาย หรือเรียบเรียงใหม่ — แก้เฉพาะตัวสะกดที่เพี้ยนจากการสกัดเท่านั้น
7. "title_en": เขียนแบบ sentence case ตามหลักบรรณารักษ์ แม้ในเล่มจะพิมพ์ตัวใหญ่ทั้งหมด
   - ตัวอักษรแรกของคำแรกเป็นตัวใหญ่
   - ถ้าคำแรกเป็น A, An หรือ The ให้ตัวอักษรแรกของคำถัดไปเป็นตัวใหญ่ด้วย
   - ชื่อเฉพาะ (ชื่อคน สถานที่ ประเทศ หน่วยงาน องค์กร ยี่ห้อ) ขึ้นต้นตัวใหญ่ทุกคำ และคงตัวย่อเป็นตัวใหญ่ (เช่น COVID-19, SMEs)
   - คำอื่นทั้งหมดเป็นตัวเล็ก
   ตัวอย่าง: "QUALITY OF LIFE OF SOLDIERS IN THE 1ST BATTALION, ROYAL THAI AIR FORCE" → "Quality of life of soldiers in the 1st battalion, Royal Thai Air Force"
   ตัวอย่าง: "THE EFFECT OF SOCIAL MEDIA MARKETING IN BANGKOK" → "The Effect of social media marketing in Bangkok"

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
  "abstract_en": "เนื้อหาบทคัดย่อภาษาอังกฤษทั้งหมด",
  "research_type": "เลือก 1 ข้อความจากนี้เท่านั้น: 'การวิจัยเชิงปริมาณ', 'การวิจัยเชิงคุณภาพ', 'การวิจัยแบบผสมผสาน', 'การวิจัยและพัฒนา (R&D)' หรือ \"\" ถ้าไม่ทราบ",
  "sample_size": "ประชากร/กลุ่มตัวอย่าง พร้อมจำนวน เช่น ผู้บริโภคในเขตกรุงเทพมหานคร จำนวน 384 คน",
  "instruments": "ชื่อเครื่องมือวิจัย คั่นด้วยจุลภาค ไม่มีวงเล็บ เช่น แบบสอบถาม, แบบสัมภาษณ์เชิงลึก",
  "statistics": "ชื่อสถิติที่ใช้ คั่นด้วยจุลภาค ไม่มีวงเล็บ ไม่ย่อคำ เช่น ร้อยละ, ค่าเฉลี่ย, ส่วนเบี่ยงเบนมาตรฐาน, t-test"
}`;

export async function POST(req: Request) {
  try {
    assertAdmin(req);
    const { text } = extractPdfRequestSchema.parse(await readJson(req));
    const { data } = await completeJson(
      [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `นี่คือข้อความที่สกัดได้จาก 10 หน้าแรกของเล่ม:\n\n${text}` },
      ],
      0.1,
    );
    // ด่านสุดท้าย: ถ้า AI ยังคืนเป็นตัวใหญ่ทั้งหมด/Title Case ทุกคำ ให้แปลงตามหลักบรรณารักษ์
    if (data && typeof data === 'object' && typeof (data as { title_en?: unknown }).title_en === 'string') {
      const d = data as { title_en: string };
      d.title_en = toLibraryTitleCase(d.title_en);
    }
    return NextResponse.json(data);
  } catch (err) {
    return handleRouteError(err, 'admin/extract-pdf');
  }
}
