// app/lib/ask.ts
// "ถามจากงานวิจัย" แบบ Consensus: ตอบคำถามจากข้อค้นพบที่สกัดไว้ของหลายเล่ม พร้อมมาตรวัดความเห็นรวม
// ไฟล์นี้เป็นฟังก์ชันล้วน (ไม่มี DB/AI) — ส่วนค้นและเรียก AI อยู่ใน ask-server.ts
import type { EvidenceType, FindingDirection, ThesisFindings } from './findings';
import { findingsToContext } from './findings';

/** จุดยืนของงานแต่ละเรื่องต่อคำถาม */
export const STANCES = ['yes', 'no', 'mixed', 'possibly'] as const;
export type Stance = (typeof STANCES)[number];

export const STANCE_LABELS: Record<Stance, string> = {
  yes: 'ใช่',
  no: 'ไม่ใช่ / ไม่พบผล',
  mixed: 'ผลผสม',
  possibly: 'อาจจะ (ไม่ได้ทดสอบโดยตรง)',
};

/** ทิศทางข้อค้นพบที่ "ทดสอบจริง" (นับในมาตรวัดเป็น ใช่/ไม่ใช่/ผสม ได้) */
const TESTED: ReadonlySet<FindingDirection> = new Set(['positive', 'negative', 'no_effect', 'mixed']);

export interface AskCandidate {
  id: string;
  title: string;
  author: string | null;
  year: string | null;
  findings: ThesisFindings;
}

export interface AskStudy {
  id: string;
  /** ลำดับอ้างอิงในคำตอบ เช่น 1 → [1] */
  ref: number;
  title: string;
  author: string | null;
  year: string | null;
  stance: Stance | null;
  evidenceType: EvidenceType | null;
  /** ข้อค้นพบที่ใช้ตอบคำถาม */
  finding: string | null;
  statistic: string | null;
  /** ข้อค้นพบนี้ทดสอบความสัมพันธ์/ความแตกต่างจริงหรือไม่ */
  tested: boolean;
  population: string | null;
  sampleSize: number | null;
}

export interface AskMeter {
  yes: number;
  no: number;
  mixed: number;
  possibly: number;
  /** งานที่ทดสอบจริง (ใช่ + ไม่ใช่ + ผสม) */
  tested: number;
  total: number;
}

export interface AskResult {
  question: string;
  /** คำถามแบบ ใช่/ไม่ใช่ (แสดงมาตรวัด) หรือคำถามปลายเปิด */
  yesNo: boolean;
  /** คำตอบสรุป มีเลขอ้างอิง [1] [2] ตรงกับ studies[].ref */
  answer: string;
  meter: AskMeter | null;
  studies: AskStudy[];
  /** จำนวนเล่มที่ค้นเจอและมีข้อค้นพบ (ก่อน AI คัดเรื่องที่เกี่ยวข้อง) */
  considered: number;
}

export const ASK_SYSTEM_PROMPT = `คุณเป็นผู้เชี่ยวชาญการทบทวนวรรณกรรม ตอบคำถามวิจัยโดยใช้ "ข้อค้นพบที่สกัดไว้" ของวิทยานิพนธ์/งานวิจัยของมหาวิทยาลัยนอร์ทกรุงเทพเท่านั้น
ห้ามใช้ความรู้ทั่วไปของคุณ ห้ามแต่งผลการวิจัยหรือตัวเลขที่ไม่มีในข้อมูล

ขั้นตอน:
1. ตัดสินว่าคำถามเป็นแบบ ใช่/ไม่ใช่ (เช่น "X ส่งผลต่อ Y หรือไม่", "X ช่วยเพิ่ม Y ได้ไหม") → "question_type": "yes_no"
   หรือคำถามปลายเปิด (เช่น "ปัจจัยใดบ้างที่...", "แนวทาง...มีอะไรบ้าง") → "question_type": "open"
2. พิจารณางานแต่ละเรื่อง [S1], [S2], ... ว่าเกี่ยวข้องกับคำถาม "โดยตรง" หรือไม่ (ศึกษาตัวแปร/ประเด็นเดียวกับคำถาม)
   งานที่แค่อยู่หัวข้อกว้างๆ เดียวกันแต่ไม่ได้ตอบคำถาม ให้ "relevant": false
3. สำหรับงานที่เกี่ยวข้อง เลือกข้อค้นพบ 1 ข้อที่ตอบคำถามได้ดีที่สุด ("finding_index" เริ่มที่ 1 ตามลำดับ "ข้อค้นพบ N")
   และ "stance" เทียบกับคำถาม (ไม่ใช่เทียบกับทิศทางบวก/ลบ เช่น ถามว่า "ความเครียดลดผลการเรียนไหม" ข้อค้นพบ [negative] = yes):
   - yes = ข้อค้นพบที่ "ทดสอบจริง" ([positive]/[negative]/[no_effect]/[mixed]) สนับสนุนคำถาม
   - no = ทดสอบจริงแล้วไม่พบผล หรือพบผลตรงข้ามกับคำถาม
   - mixed = บางด้าน/บางกลุ่มพบ บางด้านไม่พบ
   - possibly = ข้อค้นพบเป็น [descriptive] (ระดับความคิดเห็น ค่าเฉลี่ย แนวทาง) หรือเป็นบทความแนวคิด — สอดคล้องแต่ไม่ได้ทดสอบโดยตรง
   คำถามปลายเปิดให้ "stance": null
4. เขียน "answer" ภาษาไทย 1-2 ย่อหน้า สรุปว่างานวิจัยเหล่านี้ตอบคำถามว่าอย่างไร
   - ทุกประโยคที่อ้างผลต้องมีเลขอ้างอิงท้ายประโยค เช่น [S1] หรือ [S2][S5] และอ้างได้เฉพาะงานที่ relevant
   - ระบุว่าหลักฐานส่วนใหญ่ทดสอบจริงหรือเป็นระดับความคิดเห็น และระบุบริบท/กลุ่มตัวอย่างเมื่อสำคัญ
   - ถ้าไม่มีงานที่เกี่ยวข้องเลย ให้ตอบว่าไม่พบงานวิจัยในคลังที่ตอบคำถามนี้โดยตรง

ตอบเป็น JSON เท่านั้น:
{
  "question_type": "yes_no",
  "answer": "...",
  "studies": [
    { "ref": "S1", "relevant": true, "finding_index": 2, "stance": "yes" },
    { "ref": "S2", "relevant": false }
  ]
}`;

/** ข้อความบริบทของงานแต่ละเรื่อง [S1]..[Sn] */
export function buildAskPrompt(question: string, candidates: AskCandidate[]): string {
  const blocks = candidates.map((c, i) => {
    const head = `[S${i + 1}] ${c.title}${c.year ? ` (${c.year})` : ''}`;
    return `${head}\n${findingsToContext(c.findings)}`;
  });
  return `คำถาม: ${question}\n\nงานวิจัยที่ค้นเจอ ${candidates.length} เรื่อง:\n\n${blocks.join('\n\n')}`;
}

const asStance = (v: unknown): Stance | null =>
  typeof v === 'string' && (STANCES as readonly string[]).includes(v.trim().toLowerCase()) ? (v.trim().toLowerCase() as Stance) : null;

const refIndex = (v: unknown): number | null => {
  const m = /^\s*\[?S?(\d{1,3})\]?\s*$/i.exec(String(v ?? ''));
  return m ? Number(m[1]) - 1 : null;
};

/**
 * แปลงผลจาก AI เป็นรายการงานที่เกี่ยวข้อง พร้อมกันพลาด:
 *  - ข้อค้นพบเชิงพรรณนา หรืองานแนวคิด จะเป็น "ใช่/ไม่ใช่" ไม่ได้ → เปลี่ยนเป็น "อาจจะ"
 *  - คำถามปลายเปิดไม่มีจุดยืน
 *  - อ้างงานซ้ำ/อ้าง ref ที่ไม่มีจริง ตัดทิ้ง
 */
export function normalizeAskStudies(raw: unknown, candidates: AskCandidate[], yesNo: boolean): { studies: AskStudy[]; refMap: Map<number, number> } {
  const items = Array.isArray(raw) ? raw : [];
  const studies: AskStudy[] = [];
  const refMap = new Map<number, number>(); // index ของ candidate → เลขอ้างอิงที่แสดง
  for (const item of items) {
    const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const idx = refIndex(obj.ref);
    if (idx === null || idx < 0 || idx >= candidates.length || refMap.has(idx) || obj.relevant !== true) continue;
    const c = candidates[idx];
    const findings = c.findings.key_findings;
    const fi = Number(obj.finding_index);
    const finding = Number.isInteger(fi) && fi >= 1 && fi <= findings.length ? findings[fi - 1] : findings[0] ?? null;
    const review = c.findings.evidence_type === 'review';
    const tested = Boolean(finding && TESTED.has(finding.direction) && !review);
    let stance = yesNo ? asStance(obj.stance) ?? 'possibly' : null;
    if (stance && stance !== 'possibly' && !tested) stance = 'possibly';
    const ref = studies.length + 1;
    refMap.set(idx, ref);
    studies.push({
      id: c.id,
      ref,
      title: c.title,
      author: c.author,
      year: c.year,
      stance,
      evidenceType: c.findings.evidence_type ?? null,
      finding: finding?.statement ?? c.findings.summary ?? null,
      statistic: finding?.statistic ?? null,
      tested,
      population: c.findings.population,
      sampleSize: c.findings.sample_size,
    });
  }
  return { studies, refMap };
}

/** แทน [S3] ในคำตอบด้วยเลขอ้างอิงที่แสดง [1]; อ้างงานที่ไม่เกี่ยวข้อง/ไม่มีจริงให้ตัดออก */
export function renumberCitations(answer: string, refMap: Map<number, number>): string {
  return answer
    .replace(/\[S(\d{1,3})\]/gi, (_m, n: string) => {
      const ref = refMap.get(Number(n) - 1);
      return ref ? `[${ref}]` : '';
    })
    .replace(/[ \t]+([.,)])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function computeMeter(studies: AskStudy[]): AskMeter | null {
  const withStance = studies.filter((s) => s.stance);
  if (withStance.length === 0) return null;
  const count = (s: Stance) => withStance.filter((x) => x.stance === s).length;
  const yes = count('yes');
  const no = count('no');
  const mixed = count('mixed');
  return { yes, no, mixed, possibly: count('possibly'), tested: yes + no + mixed, total: withStance.length };
}

/** แยกคำตอบเป็นข้อความกับเลขอ้างอิง สำหรับแสดงผลเป็นลิงก์ */
export function citationSegments(answer: string): ({ text: string } | { ref: number })[] {
  return answer.split(/(\[\d{1,3}\])/g).filter(Boolean).map((part) => {
    const m = /^\[(\d{1,3})\]$/.exec(part);
    return m ? { ref: Number(m[1]) } : { text: part };
  });
}
