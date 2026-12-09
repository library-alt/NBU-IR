// app/lib/oai/dates.ts
// วันที่ตามมาตรฐาน OAI-PMH (UTC, granularity: YYYY-MM-DDThh:mm:ssZ)

export type Granularity = 'day' | 'second';

export interface OaiDate {
  /** ISO string สำหรับ query */
  iso: string;
  granularity: Granularity;
}

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const SECOND_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})Z$/;

/** แปลงค่า from/until (คืน null ถ้ารูปแบบไม่ถูกต้อง) */
export function parseOaiDate(value: string): OaiDate | null {
  let m = value.match(DAY_RE);
  if (m) {
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
    return { iso: d.toISOString(), granularity: 'day' };
  }
  m = value.match(SECOND_RE);
  if (m) {
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
    if (Number.isNaN(d.getTime()) || d.getUTCDate() !== +m[3] || d.getUTCHours() !== +m[4] || d.getUTCMinutes() !== +m[5] || d.getUTCSeconds() !== +m[6]) return null;
    return { iso: d.toISOString(), granularity: 'second' };
  }
  return null;
}

/**
 * ขอบบน (exclusive) ของ until: ถ้าเป็นระดับวัน ให้รวมทั้งวันนั้น,
 * ถ้าเป็นระดับวินาที ให้รวมทั้งวินาทีนั้น (เพราะ timestamp ในฐานข้อมูลละเอียดกว่าวินาที)
 */
export function untilExclusive(until: OaiDate): string {
  // harvester บางระบบ (เช่น ThaiLIS/TDC) แปลงวันที่ที่ผู้ใช้เลือกเป็น "YYYY-MM-DDT00:00:00Z"
  // ถ้าตีความตรงตัว รายการที่แก้ไขหลังเที่ยงคืนของวันนั้นจะหายไปทั้งวัน → เวลาเที่ยงคืนพอดีให้นับรวมทั้งวัน
  // (ส่งเกินมาไม่เป็นปัญหา: harvester อัปเดตรายการซ้ำตาม identifier)
  const atMidnight = until.iso.endsWith('T00:00:00.000Z');
  const wholeDay = until.granularity === 'day' || atMidnight;
  const ms = new Date(until.iso).getTime() + (wholeDay ? 86_400_000 : 1000);
  return new Date(ms).toISOString();
}

/** แสดงผล datestamp แบบละเอียดระดับวินาที */
export function formatDatestamp(value: string | Date | null | undefined): string {
  const d = value ? new Date(value) : new Date(0);
  return (Number.isNaN(d.getTime()) ? new Date(0) : d).toISOString().replace(/\.\d{3}Z$/, 'Z');
}
