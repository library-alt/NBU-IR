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
