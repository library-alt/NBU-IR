// app/api/admin/summarize/route.ts
// ให้ AI สรุปงานวิจัยฉบับเต็ม และสกัดระเบียบวิธีวิจัย
import { NextResponse } from 'next/server';
import { assertAdmin } from '../../../lib/admin-auth';
import { handleRouteError, readJson } from '../../../lib/errors';
import { completeJson } from '../../../lib/openai';
import { formatSummary } from '../../../lib/summary-format';
import { summarizeRequestSchema } from '../../../lib/validation';

const MAX_CHARS = 100_000;

const SYSTEM_PROMPT = `คุณคือผู้เชี่ยวชาญการประเมินงานวิจัยและอาจารย์ที่ปรึกษาวิทยานิพนธ์ระดับสูง
หน้าที่ของคุณคือวิเคราะห์เนื้อหาของวิทยานิพนธ์/งานวิจัยฉบับเต็ม และจัดทำ "บทสรุปสำหรับผู้บริหารและนักวิจัย (Academic Executive Summary)" ที่ละเอียด ลึกซึ้ง ครบถ้วนตามมาตรฐานวิชาการสากล

คำแนะนำในการเขียน summary:
- เขียนแจกแจงเป็นข้อๆ อย่างเป็นระบบ มีการเน้นข้อความสำคัญ
- ต้องครอบคลุม 6 ส่วนสำคัญ:
  1. 📌 ที่มา ปัญหาการวิจัย และช่องว่างองค์ความรู้ (Research Gap)
  2. 🎯 วัตถุประสงค์การวิจัย (ระบุทุกข้อให้ครบตามเล่มจริง)
  3. 🧩 กรอบแนวคิด ทฤษฎี และตัวแปรที่ศึกษา (ตัวแปรต้น, ตัวแปรตาม หรือสมมติฐาน)
  4. 🛠️ ระเบียบวิธีวิจัยเชิงลึก (ประเภทการวิจัย, ขนาดและวิธีการสุ่มกลุ่มตัวอย่าง, เครื่องมือและการทดสอบคุณภาพเครื่องมือ เช่น IOC/ความเชื่อมั่น, ขั้นตอนการเก็บข้อมูล และสถิติที่ใช้)
  5. 📊 ผลการวิจัยและข้อค้นพบสำคัญ (สรุปคำตอบแยกตามวัตถุประสงค์ทุกข้อ พร้อมระบุนัยสำคัญทางสถิติหรือตัวเลขสำคัญหากมี)
  6. 💡 ข้อเสนอแนะเชิงประยุกต์และทิศทางวิจัยในอนาคต (แยกข้อเสนอแนะเชิงนโยบาย/การปฏิบัติ และข้อเสนอแนะสำหรับการทำวิจัยครั้งต่อไป)

รูปแบบการจัดบรรทัด (สำคัญ ต้องใช้ \n ขึ้นบรรทัดใหม่จริงใน JSON):
- หัวข้อแต่ละส่วนอยู่บรรทัดของตัวเอง ขึ้นต้นด้วย Emoji แล้วตามด้วยชื่อหัวข้อตัวหนา เช่น 📌 **ที่มา ปัญหาการวิจัย และช่องว่างองค์ความรู้**
- เว้น 1 บรรทัดว่างระหว่างแต่ละส่วน
- ข้อย่อยแต่ละข้อขึ้นบรรทัดใหม่ ขึ้นต้นด้วย "- " ส่วนวัตถุประสงค์ใช้ "1. " "2. " บรรทัดละข้อ
- ห้ามใช้ ### หรือ ## และห้ามเขียนทุกอย่างต่อกันเป็นบรรทัดเดียว`;

const userPrompt = (text: string) => `จงวิเคราะห์และจัดทำบทสรุปงานวิจัยอย่างละเอียด โดยส่งกลับเป็น JSON ในรูปแบบนี้เท่านั้น:
{
  "summary": "เนื้อหาบทสรุปเชิงลึกทั้ง 6 ส่วน (จัดรูปแบบให้อ่านง่าย มีหัวข้อ Emoji ชัดเจน มี bullet points ละเอียดและมีตัวเลขสถิติครบถ้วน)",
  
  "research_type": "เลือกตอบได้เพียง 1 ข้อความจาก 4 ตัวเลือกนี้เท่านั้น ห้ามพิมพ์คำอื่นเด็ดขาด: 'การวิจัยเชิงปริมาณ', 'การวิจัยเชิงคุณภาพ', 'การวิจัยแบบผสมผสาน', หรือ 'การวิจัยและพัฒนา (R&D)'",
  
  "sample_size": "ระบุประชากรและกลุ่มตัวอย่าง พร้อมตัวเลขเต็มรูปแบบ เช่น กลุ่มผู้บริโภคในเขตกรุงเทพมหานคร จำนวน 384 คน",
  "instruments": "ระบุเครื่องมือและค่าสถิติเครื่องมือแบบเต็ม เช่น แบบสอบถามแบบมาตราส่วนประมาณค่า 5 ระดับ (ค่า IOC อยู่ระหว่าง 0.60-1.00)",
  "statistics": "ระบุสถิติทั้งหมดที่ใช้แบบเต็ม เช่น สถิติพรรณนา (ร้อยละ, ค่าเฉลี่ย), สถิติอ้างอิง (t-test, ANOVA)",
  
  "filter_instruments": "ดึงชื่อเครื่องมือวิจัยออกมาเป็นคำๆ คั่นด้วยลูกน้ำ (ห้ามมีย่อหน้า ห้ามมีวงเล็บ) เช่น แบบสอบถาม, แบบสัมภาษณ์เชิงลึก, แบบสังเกต",
  "filter_statistics": "ดึงชื่อสถิติที่ใช้ทั้งหมดออกมาตรงๆ คั่นด้วยลูกน้ำ (ห้ามมีย่อหน้า ห้ามมีวงเล็บ ห้ามย่อคำเด็ดขาด) เช่น ร้อยละ, ค่าเฉลี่ย, t-test, ANOVA, Pearson correlation, Multiple regression analysis"
}

เนื้อหางานวิจัยฉบับเต็ม:
${text}`;

/** ทำให้รายการเครื่องมือ/สถิติเป็นคำคั่นด้วยลูกน้ำ (ไม่มีวงเล็บ ไม่มี "และ") */
function cleanFilters(value: unknown): string {
  if (typeof value !== 'string' || !value) return '';
  return value.replace(/\s+และ\s+/g, ', ').replace(/\s+and\s+/gi, ', ').replace(/\([^)]*\)/g, '').replace(/,,/g, ',').trim();
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');

export async function POST(req: Request) {
  try {
    assertAdmin(req);
    const { text } = summarizeRequestSchema.parse(await readJson(req));
    const { data } = await completeJson(
      [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt(text.slice(0, MAX_CHARS)) },
      ],
      0.1,
    );

    return NextResponse.json({
      success: true,
      summary: formatSummary(str(data.summary)),
      methodology: {
        research_type: str(data.research_type),
        sample_size: str(data.sample_size),
        instruments: cleanFilters(data.filter_instruments || data.instruments),
        statistics: cleanFilters(data.filter_statistics || data.statistics),
      },
    });
  } catch (err) {
    return handleRouteError(err, 'admin/summarize');
  }
}
