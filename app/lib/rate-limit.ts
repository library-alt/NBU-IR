// app/lib/rate-limit.ts
// จำกัดจำนวนคำขอต่อผู้ใช้ (แยกตาม IP ที่ถูก hash แล้ว ไม่เก็บ IP จริง)
// - shared: นับร่วมกันทุกเซิร์ฟเวอร์ผ่าน RPC rate_limit_hit (migration 20261205000007)
//   ถ้ายังไม่ได้รัน migration หรือฐานข้อมูลมีปัญหา จะถอยไปนับในหน่วยความจำของเซิร์ฟเวอร์นั้นแทน
// - ไม่ shared: นับในหน่วยความจำอย่างเดียว (เร็ว ใช้กับคำขอที่ถี่และไม่มีค่าใช้จ่าย)
import 'server-only';
import { createHash } from 'node:crypto';
import { isMissingFunction } from './db-errors';
import { AppError } from './errors';
import { getPublicSupabase } from './supabase';

export interface RateLimitRule {
  /** ชื่อกลุ่ม เช่น 'chat' */
  name: string;
  limit: number;
  windowSeconds: number;
  shared?: boolean;
}

export const RATE_LIMITS = {
  login: { name: 'login', limit: 5, windowSeconds: 15 * 60, shared: true },
  chat: { name: 'chat', limit: 20, windowSeconds: 10 * 60, shared: true },
  ask: { name: 'ask', limit: 15, windowSeconds: 10 * 60, shared: true },
  /** ผู้ช่วย AI: ช่วยค้นหา / ตอบเรื่องการใช้ระบบ */
  assistant: { name: 'assistant', limit: 30, windowSeconds: 10 * 60, shared: true },
  aiSearch: { name: 'ai-search', limit: 40, windowSeconds: 60, shared: true },
  search: { name: 'search', limit: 120, windowSeconds: 60 },
  suggest: { name: 'suggest', limit: 180, windowSeconds: 60 },
  memberAuth: { name: 'member-auth', limit: 30, windowSeconds: 10 * 60 },
  favorites: { name: 'favorites', limit: 120, windowSeconds: 60 },
} satisfies Record<string, RateLimitRule>;

// ---- ตัวนับในหน่วยความจำ (fixed window) ----
const MAX_KEYS = 10_000;
const memory = new Map<string, { count: number; resetAt: number }>();

export function memoryHit(key: string, rule: RateLimitRule, now = Date.now()): { allowed: boolean; retryAfter: number } {
  let entry = memory.get(key);
  if (!entry || entry.resetAt <= now) {
    if (memory.size >= MAX_KEYS) {
      for (const [k, v] of memory) if (v.resetAt <= now) memory.delete(k);
      if (memory.size >= MAX_KEYS) memory.delete(memory.keys().next().value as string);
    }
    entry = { count: 0, resetAt: now + rule.windowSeconds * 1000 };
    memory.set(key, entry);
  }
  entry.count += 1;
  return { allowed: entry.count <= rule.limit, retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
}

export function resetMemoryRateLimits() {
  memory.clear();
}

/** IP ของผู้ใช้ (Vercel/Proxy ใส่ไว้ใน x-forwarded-for ตัวแรก) */
export function clientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  const ip = forwarded?.split(',')[0]?.trim() || req.headers.get('x-real-ip')?.trim();
  return ip || 'unknown';
}

/** ไม่เก็บ IP จริง: hash พร้อม salt (เปลี่ยนเกลือได้ด้วย RATE_LIMIT_SALT) */
function clientKey(req: Request, rule: RateLimitRule): string {
  const salt = process.env.RATE_LIMIT_SALT || process.env.ADMIN_SESSION_SECRET || 'nbu-ir';
  const hash = createHash('sha256').update(`${salt}:${clientIp(req)}`).digest('base64url').slice(0, 22);
  return `${rule.name}:${hash}`;
}

let sharedUnavailable = false;

async function sharedHit(key: string, rule: RateLimitRule): Promise<boolean | null> {
  if (sharedUnavailable) return null;
  try {
    const { data, error } = await getPublicSupabase().rpc('rate_limit_hit', {
      p_key: key,
      p_window_seconds: rule.windowSeconds,
      p_max: rule.limit,
    });
    if (error) {
      if (isMissingFunction(error)) {
        sharedUnavailable = true;
        console.warn('[rate-limit] ไม่พบ RPC rate_limit_hit — กรุณารัน migration 20261205000007 (ตอนนี้นับในหน่วยความจำแทน)');
      } else {
        console.warn('[rate-limit] rate_limit_hit error:', error.message);
      }
      return null;
    }
    return data === true;
  } catch (err) {
    console.warn('[rate-limit]', err instanceof Error ? err.message : err);
    return null;
  }
}

/** โยน AppError 429 เมื่อเกินโควตา */
export async function enforceRateLimit(req: Request, rule: RateLimitRule): Promise<void> {
  if (process.env.RATE_LIMIT_DISABLED === '1') return;
  const key = clientKey(req, rule);
  const local = memoryHit(key, rule);
  // เกินในเครื่องนี้แล้ว ไม่ต้องถามฐานข้อมูล
  if (!local.allowed) throw tooMany(local.retryAfter);
  if (rule.shared) {
    const allowed = await sharedHit(key, rule);
    if (allowed === false) throw tooMany(rule.windowSeconds);
  }
}

function tooMany(retryAfter: number) {
  const minutes = Math.ceil(retryAfter / 60);
  return new AppError(429, `ใช้งานบ่อยเกินไป กรุณารอประมาณ ${minutes} นาทีแล้วลองใหม่`, { retryAfter });
}
