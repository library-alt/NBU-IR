// app/lib/env.ts
// อ่านค่า Environment Variables จากจุดเดียว และแจ้ง error ที่อ่านเข้าใจได้เมื่อขาดค่าที่จำเป็น

export class MissingEnvError extends Error {
  constructor(name: string) {
    super(`ไม่พบค่า Environment Variable: ${name}`);
    this.name = 'MissingEnvError';
  }
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || !value.trim()) throw new MissingEnvError(name);
  return value.trim();
}

export function optionalEnv(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim() ? value.trim() : undefined;
}

/** URL หลักของเว็บไซต์ (ไม่มี / ปิดท้าย) */
export function getSiteUrl(): string {
  return (optionalEnv('NEXT_PUBLIC_SITE_URL') || 'https://nbu-ir.vercel.app').replace(/\/+$/, '');
}

/** ค่า threshold (0-1) ของความคล้ายด้วย embedding ที่ถือว่า "อาจซ้ำ" ตอนนำเข้าข้อมูล */
export function getDuplicateThreshold(): number {
  const raw = Number(optionalEnv('DUPLICATE_SIMILARITY_THRESHOLD'));
  return Number.isFinite(raw) && raw > 0 && raw <= 1 ? raw : 0.95;
}

function numberFromEnv(name: string, fallback: number, min: number, max: number): number {
  const value = Number(optionalEnv(name));
  return Number.isFinite(value) && value >= min && value <= max ? value : fallback;
}

/** ค้นแบบ Semantic: ค่า cosine similarity ขั้นต่ำ (0-1) และจำนวนผลลัพธ์สูงสุด */
export function getSemanticSearchConfig() {
  return {
    minSimilarity: numberFromEnv('SEMANTIC_MIN_SIMILARITY', 0.25, 0, 1),
    maxResults: Math.round(numberFromEnv('SEMANTIC_MAX_RESULTS', 200, 1, 5000)),
  };
}

/** ค้นแบบผสม (Hybrid): ผลจากความหมายที่นำมารวมกับผลคำค้น — จำนวนสูงสุดและ similarity ขั้นต่ำ */
export function getHybridSearchConfig() {
  return {
    minSimilarity: numberFromEnv('HYBRID_MIN_SIMILARITY', 0.3, 0, 1),
    maxSemantic: Math.round(numberFromEnv('HYBRID_SEMANTIC_LIMIT', 50, 1, 1000)),
  };
}

/** URL ของ Koha OPAC (ค้นเลขเรียกหนังสือ) — ข้อมูลสาธารณะ ไม่ต้องล็อกอิน */
export function getKohaOpacUrl(): string {
  return (optionalEnv('KOHA_OPAC_URL') || 'https://lib.northbkk.ac.th').replace(/\/+$/, '');
}

/**
 * รหัสที่แนบท้ายคำค้นไป Koha (`&nbuir_key=…`) ให้ผู้ดูแล Koha ตั้ง fail2ban ignoreregex ยกเว้นคำค้นจากเว็บนี้
 * (IP ของ Vercel เปลี่ยนตลอด จึงใช้ ignoreip ไม่ได้) — ไม่บังคับ; ใช้ได้เฉพาะตัวอักษร/ตัวเลข
 */
export function getKohaAccessKey(): string | null {
  const key = optionalEnv('KOHA_ACCESS_KEY')?.trim();
  return key && /^[A-Za-z0-9_-]{16,128}$/.test(key) ? key : null;
}

/** URL ของระบบค้นหัวเรื่อง Smart Subject Finder (ปุ่ม "ค้นหัวเรื่อง") */
export function getSubjectHeadingApiUrl(): string {
  return (optionalEnv('SUBJECT_HEADING_API_URL') || 'https://subjectheading.vercel.app').replace(/\/+$/, '');
}

/** ไม่บังคับ: API key ของระบบหัวเรื่อง (ส่งใน header X-API-Key เพื่อได้โควตาแยก) */
export function getSubjectHeadingApiKey(): string | null {
  return optionalEnv('SUBJECT_HEADING_API_KEY')?.trim() || null;
}
