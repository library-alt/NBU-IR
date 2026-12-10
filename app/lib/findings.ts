// app/lib/findings.ts
// "ข้อค้นพบสำคัญ" ของงานวิจัยแต่ละเล่ม — ฟังก์ชันล้วน (ไม่มี I/O) ทดสอบได้
// เป็นฐานข้อมูลของ (1) ถาม-ตอบจากงานวิจัยหลายเรื่องแบบ Consensus และ (2) ผู้ช่วยค้นหางานวิจัย
//
// หลักการ: สกัดเฉพาะสิ่งที่ "เขียนไว้จริง" ในบทคัดย่อ/บทสรุป ห้ามเดา ห้ามเติมตัวเลข
// เปลี่ยนรูปแบบข้อมูล/คำสั่งเมื่อไร ให้เพิ่ม FINDINGS_VERSION → หน้าแอดมินจะนับเล่มเดิมเป็น "ต้องสกัดใหม่"

// v2: เพิ่ม evidence_type และเข้มงวดเรื่อง direction/statistic (ตัดสินจากสิ่งที่งานนั้นศึกษาเองเท่านั้น)
// v3: ค่าเฉลี่ยระดับความคิดเห็น/การรับรู้ (ไม่มีสถิติทดสอบ) เป็น descriptive เสมอ
export const FINDINGS_VERSION = 3;

/** ประเภทหลักฐาน: ใช้ถ่วงน้ำหนักตอนสรุปจากหลายงาน (งานทดลอง/สำรวจ ≠ บทความแนวคิด) */
export const EVIDENCE_TYPES = ['experimental', 'quantitative', 'qualitative', 'mixed_methods', 'development', 'review', 'other'] as const;
export type EvidenceType = (typeof EVIDENCE_TYPES)[number];

export const EVIDENCE_TYPE_LABELS: Record<EvidenceType, string> = {
  experimental: 'ทดลอง/กึ่งทดลอง',
  quantitative: 'เชิงปริมาณ',
  qualitative: 'เชิงคุณภาพ',
  mixed_methods: 'ผสานวิธี',
  development: 'วิจัยและพัฒนา',
  review: 'บทความวิชาการ/ทบทวนวรรณกรรม',
  other: 'อื่น ๆ',
};

/** ทิศทางของผลการวิจัย (ใช้ทำมาตรวัดความเห็นแบบ Consensus) */
export const FINDING_DIRECTIONS = ['positive', 'negative', 'no_effect', 'mixed', 'descriptive'] as const;
export type FindingDirection = (typeof FINDING_DIRECTIONS)[number];

export const FINDING_DIRECTION_LABELS: Record<FindingDirection, string> = {
  positive: 'สัมพันธ์/ส่งผลเชิงบวก',
  negative: 'สัมพันธ์/ส่งผลเชิงลบ',
  no_effect: 'ไม่พบความสัมพันธ์/ไม่แตกต่าง',
  mixed: 'ผลผสม',
  descriptive: 'ผลเชิงพรรณนา',
};

export interface KeyFinding {
  /** ข้อค้นพบ 1 ประโยค เขียนให้เข้าใจได้โดยไม่ต้องอ่านเล่ม */
  statement: string;
  direction: FindingDirection;
  /** ตัวเลขสถิติที่รายงานไว้ เช่น "r = .72, p < .01" หรือ "x̄ = 4.21" */
  statistic: string | null;
  /** ตัวแปรที่ข้อค้นพบนี้พูดถึง */
  variables: string[];
}

export interface ThesisFindings {
  version: number;
  /** ข้อความต้นทางไม่พอจะสกัด (เช่น ไม่มีบทคัดย่อ) */
  insufficient: boolean;
  /** ประเภทหลักฐาน (v2+; ข้อมูล v1 ไม่มี) */
  evidence_type?: EvidenceType;
  /** สรุปงานวิจัย 1-2 ประโยค */
  summary: string;
  objectives: string[];
  independent_variables: string[];
  dependent_variables: string[];
  /** ประชากร/กลุ่มตัวอย่าง (ข้อความ) */
  population: string | null;
  /** จำนวนกลุ่มตัวอย่าง (ตัวเลข ถ้าระบุไว้) */
  sample_size: number | null;
  /** พื้นที่/บริบทของการศึกษา เช่น "โรงเรียนในสังกัด สพป. นนทบุรี" */
  setting: string | null;
  key_findings: KeyFinding[];
  recommendations: string[];
  /** ส่วนที่ใช้สกัด */
  sources: ('abstract_th' | 'abstract_en' | 'ai_summary')[];
}

export interface FindingsSource {
  title_th?: string | null;
  title_en?: string | null;
  abstract_th?: string | null;
  abstract_en?: string | null;
  ai_summary?: string | null;
  research_type?: string | null;
  sample_size?: string | null;
  instruments?: string | null;
  statistics?: string | null;
}

/** ฟิลด์ที่ใช้สกัด: แก้ฟิลด์เหล่านี้ต้องสกัดใหม่ (ตรงกับ trigger ใน migration 8) */
export const FINDINGS_SOURCE_FIELDS = ['title_th', 'abstract_th', 'abstract_en', 'ai_summary'] as const;

const LIMITS = { abstract: 6000, summary: 8000 };
/** ข้อความต้นทางสั้นกว่านี้ถือว่าไม่พอ */
const MIN_SOURCE_CHARS = 120;

const clean = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

export function findingsSources(t: FindingsSource): ThesisFindings['sources'] {
  return (['abstract_th', 'abstract_en', 'ai_summary'] as const).filter((k) => clean(t[k]).length > 0);
}

/** มีข้อความพอให้สกัดไหม */
export function hasFindingsSource(t: FindingsSource): boolean {
  return clean(t.abstract_th).length + clean(t.abstract_en).length + clean(t.ai_summary).length >= MIN_SOURCE_CHARS;
}

export const FINDINGS_SYSTEM_PROMPT = `คุณเป็นผู้เชี่ยวชาญการทบทวนวรรณกรรม หน้าที่คือสกัด "ข้อค้นพบสำคัญ" จากบทคัดย่อและบทสรุปของงานวิจัย 1 เรื่อง
เพื่อใช้ตอบคำถามวิจัยและเปรียบเทียบกับงานวิจัยอื่น

กฎสำคัญ:
1. ใช้เฉพาะข้อมูลที่เขียนไว้ในข้อความที่ให้มาเท่านั้น ห้ามเดา ห้ามเติมตัวเลขหรือผลที่ไม่มีในข้อความ
2. ถ้าข้อมูลส่วนไหนไม่มี ให้ใส่ [] หรือ null
3. เขียนเป็นภาษาไทย (คงศัพท์เทคนิค/ชื่อสถิติภาษาอังกฤษไว้ได้)
4. "key_findings" แต่ละข้อต้องอ่านเข้าใจได้โดยไม่ต้องอ่านงานวิจัย ระบุตัวแปรและกลุ่มที่ศึกษาให้ชัด
   เช่น "ภาวะผู้นำการเปลี่ยนแปลงของผู้บริหารมีความสัมพันธ์ทางบวกกับประสิทธิผลของสถานศึกษา"
5. "evidence_type" ของงานนี้ (ดูจากวิธีวิจัยที่เขียนไว้ และ "ประเภทการวิจัย" ถ้ามี):
   - experimental = ทดลอง/กึ่งทดลอง เปรียบเทียบก่อน-หลัง หรือกลุ่มทดลองกับกลุ่มควบคุม
   - quantitative = เก็บข้อมูลเชิงปริมาณเอง เช่น แบบสอบถาม สำรวจ สหสัมพันธ์ ถดถอย
   - qualitative = เก็บข้อมูลเชิงคุณภาพเอง เช่น สัมภาษณ์ สนทนากลุ่ม สังเกต กรณีศึกษา
   - mixed_methods = ทั้งเชิงปริมาณและเชิงคุณภาพ
   - development = วิจัยและพัฒนา สร้าง/พัฒนาระบบ สื่อ รูปแบบ หรือหลักสูตร แล้วประเมินผล
   - review = บทความวิชาการ ทบทวนวรรณกรรม หรือนำเสนอแนวคิด โดยไม่ได้เก็บข้อมูลเอง
   - other = ไม่เข้าพวกใดหรือไม่ชัดเจน
6. "direction" ตัดสินจาก "สิ่งที่งานนี้เก็บข้อมูลและวิเคราะห์เอง" เท่านั้น:
   - positive / negative = งานนี้ทดสอบหรือเปรียบเทียบเองแล้วพบความสัมพันธ์/อิทธิพล/ผลของวิธีการในทิศทางนั้น
     (เช่น สหสัมพันธ์ ถดถอย ก่อน-หลังทดลอง หรือข้อค้นพบเชิงคุณภาพจากข้อมูลที่เก็บเองซึ่งระบุชัดว่า X ส่งผลต่อ Y)
   - no_effect = งานนี้ทดสอบแล้วไม่พบความสัมพันธ์ ไม่แตกต่าง หรือไม่มีนัยสำคัญ
   - mixed = ในข้อค้นพบเดียวกัน บางด้าน/บางกลุ่มพบผล บางด้านไม่พบ เช่น "แตกต่างกันด้าน A แต่ไม่แตกต่างด้าน B"
     (ข้อจำกัด ความท้าทาย หรืออุปสรรค "ไม่ใช่" mixed)
   - descriptive = ระดับหรือสภาพ ("อยู่ในระดับมาก"), รายการปัจจัย/องค์ประกอบ/แนวทาง, ข้อจำกัด/ความท้าทาย,
     ข้อเสนอเชิงแนวคิด และทุกข้อของงานประเภท review
   - ผลจากแบบสอบถามที่รายงานแค่ค่าเฉลี่ย/ร้อยละของระดับความคิดเห็นหรือการรับรู้ (เช่น "ผู้ตอบเห็นว่า AI มีบทบาทสำคัญ, x̄ = 4.80")
     เป็น descriptive แม้ข้อความจะใช้คำว่า "มีบทบาท" "ส่งผล" "ช่วยเพิ่ม" เพราะงานไม่ได้ทดสอบความสัมพันธ์จริง
   - ถ้าไม่แน่ใจ ให้ใช้ descriptive
7. "statistic" ใส่เฉพาะตัวเลขที่งานนี้วัดหรือวิเคราะห์เอง เช่น "r = .72, p < .01", "R² = .54", "x̄ = 4.21", "E1/E2 = 82.5/80.3"
   ห้ามใส่ตัวเลขที่อ้างจากงานหรือรายงานอื่น ไม่มีให้เป็น null
8. "key_findings" 3-6 ข้อ เรียงจากสำคัญที่สุด
9. ถ้าข้อความไม่พอจะสรุปผลการวิจัยได้เลย ให้ "insufficient": true

ตอบเป็น JSON เท่านั้น:
{
  "insufficient": false,
  "evidence_type": "quantitative",
  "summary": "สรุปงานวิจัย 1-2 ประโยค: ศึกษาอะไร กับใคร พบอะไร",
  "objectives": ["วัตถุประสงค์ข้อ 1", "..."],
  "independent_variables": ["ตัวแปรต้น"],
  "dependent_variables": ["ตัวแปรตาม"],
  "population": "ประชากร/กลุ่มตัวอย่าง เช่น ครูในสังกัด สพป. นนทบุรี เขต 1",
  "sample_size": 320,
  "setting": "พื้นที่/บริบทของการศึกษา",
  "key_findings": [
    { "statement": "...", "direction": "positive", "statistic": "r = .72, p < .01", "variables": ["ภาวะผู้นำการเปลี่ยนแปลง", "ประสิทธิผลของสถานศึกษา"] }
  ],
  "recommendations": ["ข้อเสนอแนะสำคัญ"]
}`;

/** ข้อความที่ส่งให้ AI สกัด */
export function buildFindingsPrompt(t: FindingsSource): string {
  const parts = [
    `ชื่อเรื่อง: ${clean(t.title_th) || clean(t.title_en) || '-'}`,
    t.title_en && t.title_th ? `ชื่อเรื่อง (EN): ${clean(t.title_en)}` : '',
    `ประเภทการวิจัย: ${clean(t.research_type) || '-'}`,
    `กลุ่มตัวอย่าง: ${clean(t.sample_size) || '-'}`,
    `เครื่องมือ: ${clean(t.instruments) || '-'}`,
    `สถิติที่ใช้: ${clean(t.statistics) || '-'}`,
    clean(t.abstract_th) ? `\n[บทคัดย่อภาษาไทย]\n${clean(t.abstract_th).slice(0, LIMITS.abstract)}` : '',
    clean(t.abstract_en) ? `\n[บทคัดย่อภาษาอังกฤษ]\n${clean(t.abstract_en).slice(0, LIMITS.abstract)}` : '',
    clean(t.ai_summary) ? `\n[บทสรุปงานวิจัย (จากเนื้อหาทั้งเล่ม)]\n${clean(t.ai_summary).slice(0, LIMITS.summary)}` : '',
  ];
  return parts.filter(Boolean).join('\n');
}

// ---- ตรวจ/ทำความสะอาดผลจาก AI (ไม่เชื่อรูปแบบที่ AI ส่งมา 100%) ----

const MAX_ITEMS = 8;
const MAX_TEXT = 400;

function text(v: unknown, max = MAX_TEXT): string | null {
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  const s = clean(v);
  if (!s || /^(n\/?a|null|none|-|ไม่ระบุ|ไม่มี|ไม่พบ(ข้อมูล)?)$/i.test(s)) return null;
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function list(v: unknown, max = MAX_ITEMS): string[] {
  const raw = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/\s*[,;\n]\s*/) : [];
  const out: string[] = [];
  for (const item of raw) {
    const s = text(item);
    if (s && !out.includes(s)) out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

function sampleSize(v: unknown): number | null {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[,\s]/g, '').match(/\d+/)?.[0]);
  return Number.isInteger(n) && n > 0 && n < 10_000_000 ? n : null;
}

function evidenceType(v: unknown): EvidenceType {
  const s = clean(v).toLowerCase().replace(/[\s-]+/g, '_');
  return (EVIDENCE_TYPES as readonly string[]).includes(s) ? (s as EvidenceType) : 'other';
}

function direction(v: unknown): FindingDirection {
  const s = clean(v).toLowerCase().replace(/[\s-]+/g, '_');
  return (FINDING_DIRECTIONS as readonly string[]).includes(s) ? (s as FindingDirection) : 'descriptive';
}

/** สถิติที่ทดสอบความสัมพันธ์/ความแตกต่างจริง (r, β, t, F, p, R², χ², Z, U, E1/E2 ฯลฯ) */
const TEST_STAT = /(?:^|[^a-zA-Zก-๙])(?:r|rs|β|beta|b|t|f|p|z|u|h|χ²|chi|r²|r2|sig|e1|e2|ρ|η²)\s*(?:[=<>≤≥(/]|\.\d)|นัยสำคัญ|สหสัมพันธ์|ถดถอย|ก่อน.?หลัง/i;
/** มีแค่ค่าเฉลี่ย/ส่วนเบี่ยงเบน/ร้อยละ (เช่น "x̄ = 4.80, S.D. = 0.40") */
const LEVEL_STAT = /x̄|mean|ค่าเฉลี่ย|s\.?d\.?|ร้อยละ|%|ระดับ/i;

/**
 * ข้อค้นพบที่มีแค่ค่าเฉลี่ยระดับความคิดเห็น (ไม่มีสถิติทดสอบ) ห้ามนับเป็นความสัมพันธ์บวก/ลบ
 * กันการตอบคำถามข้ามเล่มว่า "X ส่งผลต่อ Y" จากงานที่แค่ถามความเห็น
 */
export function downgradeLevelOnly(dir: FindingDirection, statement: string, statistic: string | null): FindingDirection {
  if (dir !== 'positive' && dir !== 'negative') return dir;
  const stat = statistic ?? '';
  if (TEST_STAT.test(stat) || TEST_STAT.test(statement)) return dir;
  const levelText = /อยู่ในระดับ|ค่าเฉลี่ย|x̄/.test(statement);
  return (stat && LEVEL_STAT.test(stat)) || levelText ? 'descriptive' : dir;
}

export function normalizeFindings(raw: Record<string, unknown>, sources: ThesisFindings['sources']): ThesisFindings {
  const evidence = evidenceType(raw.evidence_type);
  // งานแนวคิด/ทบทวนวรรณกรรมไม่ได้ทดสอบเอง: ทุกข้อเป็นเชิงพรรณนา และตัวเลขที่ปรากฏเป็นของงานอื่น
  const isReview = evidence === 'review';
  const keyFindings: KeyFinding[] = [];
  for (const item of Array.isArray(raw.key_findings) ? raw.key_findings : []) {
    const obj = (typeof item === 'string' ? { statement: item } : item) as Record<string, unknown> | null;
    const statement = text(obj?.statement, 500);
    if (!statement) continue;
    const statistic = isReview ? null : text(obj?.statistic, 120);
    keyFindings.push({
      statement,
      direction: isReview ? 'descriptive' : downgradeLevelOnly(direction(obj?.direction), statement, statistic),
      statistic,
      variables: list(obj?.variables, 6),
    });
    if (keyFindings.length >= MAX_ITEMS) break;
  }
  const summary = text(raw.summary, 600) ?? '';
  return {
    version: FINDINGS_VERSION,
    insufficient: raw.insufficient === true || (keyFindings.length === 0 && !summary),
    evidence_type: evidence,
    summary,
    objectives: list(raw.objectives),
    independent_variables: list(raw.independent_variables),
    dependent_variables: list(raw.dependent_variables),
    population: text(raw.population),
    sample_size: sampleSize(raw.sample_size),
    setting: text(raw.setting),
    key_findings: keyFindings,
    recommendations: list(raw.recommendations, 5),
    sources,
  };
}

/** ผลสำหรับเล่มที่ไม่มีข้อความพอ (บันทึกไว้เพื่อไม่ต้องเรียก AI ซ้ำ) */
export function insufficientFindings(sources: ThesisFindings['sources']): ThesisFindings {
  return normalizeFindings({ insufficient: true }, sources);
}

/** ข้อความสั้นสำหรับใส่ในบริบทของ AI ตอนตอบคำถาม (ใช้ในขั้นถัดไป) */
export function findingsToContext(f: ThesisFindings): string {
  if (f.insufficient) return '';
  const lines = [
    f.summary && `สรุป: ${f.summary}`,
    f.evidence_type && `ประเภทหลักฐาน: ${f.evidence_type}`,
    f.population && `กลุ่มตัวอย่าง: ${f.population}${f.sample_size ? ` (n = ${f.sample_size})` : ''}`,
    f.independent_variables.length > 0 && `ตัวแปรต้น: ${f.independent_variables.join(', ')}`,
    f.dependent_variables.length > 0 && `ตัวแปรตาม: ${f.dependent_variables.join(', ')}`,
    ...f.key_findings.map((k, i) => `ข้อค้นพบ ${i + 1} [${k.direction}]: ${k.statement}${k.statistic ? ` (${k.statistic})` : ''}`),
  ];
  return lines.filter(Boolean).join('\n');
}
