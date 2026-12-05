// app/utils/thaiText.ts
// ซ่อมข้อความภาษาไทยที่เพี้ยนจากการสกัดจาก PDF (สระอำ/วรรณยุกต์ลอย/ฟอนต์ PUA)

const THAI_WORD_REPAIR: Record<string, string> = {
  'ลาดับ': 'ลำดับ', 'จานวน': 'จำนวน', 'สาคัญ': 'สำคัญ', 'สาหรับ': 'สำหรับ',
  'ดาเนิน': 'ดำเนิน', 'กาหนด': 'กำหนด', 'สารอง': 'สำรอง', 'สารวจ': 'สำรวจ',
  'สาเร็จ': 'สำเร็จ', 'คานวณ': 'คำนวณ', 'ทาการ': 'ทำการ', 'นามา': 'นำมา',
  'นาไป': 'นำไป', 'ตาบล': 'ตำบล', 'อาเภอ': 'อำเภอ', 'จาแนก': 'จำแนก',
  'จาลอง': 'จำลอง', 'กาลัง': 'กำลัง', 'จาเป็น': 'จำเป็น', 'ทาให้': 'ทำให้',
  'ข้อจากัด': 'ข้อจำกัด', 'สม่าเสมอ': 'สม่ำเสมอ', 'ทานาย': 'ทำนาย',
  'คาถาม': 'คำถาม', 'คาตอบ': 'คำตอบ', 'คาชี้แจง': 'คำชี้แจง', 'คาแนะนา': 'คำแนะนำ',
  'คานึง': 'คำนึง', 'ตาแหน่ง': 'ตำแหน่ง', 'ลาพัง': 'ลำพัง', 'ลาบาก': 'ลำบาก',
  'น้า': 'น้ำ', 'ซ้า': 'ซ้ำ', 'ย้า': 'ย้ำ', 'ต่า': 'ต่ำ', 'ย่า': 'ย่ำ'
};

export function cleanAndRepairThaiText(text: string): string {
  if (!text) return "";
  let cleaned = text;
  cleaned = cleaned.replace(/\u0E4D\u0E32/g, 'ำ');
  cleaned = cleaned.replace(/\u0E4D([\u0E48-\u0E4B])\u0E32/g, '$1ำ'); 
  cleaned = cleaned.replace(/[\uF700-\uF704]/g, ''); 
  cleaned = cleaned.replace(/\uF705/g, '่').replace(/\uF706/g, '้').replace(/\uF70A/g, '่').replace(/\uF70B/g, '้');
  cleaned = cleaned.replace(/([\u0E48-\u0E4C])([\u0E31\u0E34-\u0E37])/g, '$2$1');
  cleaned = cleaned.replace(/([ก-ฮ])\s+([่-๋ิ-ืุ-ู็์])/g, '$1$2');
  for (const [broken, fixed] of Object.entries(THAI_WORD_REPAIR)) {
    cleaned = cleaned.replace(new RegExp(broken, 'g'), fixed);
  }
  return cleaned;
}
