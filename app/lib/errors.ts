// app/lib/errors.ts
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { MissingEnvError } from './env';

/** error ที่ข้อความแสดงให้ผู้ใช้เห็นได้อย่างปลอดภัย */
export class AppError extends Error {
  constructor(public readonly status: number, message: string, public readonly extra?: Record<string, unknown>) {
    super(message);
    this.name = 'AppError';
  }
}

export function jsonError(status: number, message: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

/**
 * แปลง error ใดๆ เป็น response:
 * - AppError / ZodError → ส่งข้อความให้ผู้ใช้
 * - อื่นๆ → log รายละเอียดฝั่งเซิร์ฟเวอร์ และส่งข้อความกลางๆ (ไม่เปิดเผยโครงสร้างฐานข้อมูล)
 */
export function handleRouteError(err: unknown, context: string) {
  if (err instanceof AppError) return jsonError(err.status, err.message, err.extra);
  if (err instanceof ZodError) {
    const detail = err.issues.map((i) => `${i.path.join('.') || '(body)'}: ${i.message}`).join('; ');
    return jsonError(400, `ข้อมูลที่ส่งมาไม่ถูกต้อง (${detail})`);
  }
  console.error(`[${context}]`, err);
  if (err instanceof MissingEnvError) return jsonError(500, 'ระบบยังตั้งค่าไม่ครบ กรุณาติดต่อผู้ดูแลระบบ');
  return jsonError(500, 'เกิดข้อผิดพลาดภายในระบบ กรุณาลองใหม่อีกครั้ง');
}

/** อ่าน JSON body อย่างปลอดภัย */
export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new AppError(400, 'รูปแบบข้อมูล (JSON) ไม่ถูกต้อง');
  }
}
