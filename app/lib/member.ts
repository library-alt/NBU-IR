// app/lib/member.ts
// ระบบสมาชิก: เข้าสู่ระบบด้วยบัญชี Google ผ่าน Supabase Auth — ทำงานฝั่งเซิร์ฟเวอร์ทั้งหมด
// - session เก็บใน cookie แบบ httpOnly (JavaScript ในเบราว์เซอร์อ่านไม่ได้) และไม่ส่ง key ใด ๆ ไปเบราว์เซอร์
// - ใช้ใน Route Handler เท่านั้น (ต้องเขียน cookie ได้เมื่อ token ถูกต่ออายุ)
import 'server-only';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { requireEnv } from './env';
import { AppError } from './errors';

export interface MemberProfile {
  id: string;
  email: string | null;
  name: string | null;
  avatarUrl: string | null;
}

/** Supabase client ในนามของผู้ใช้ที่ล็อกอิน (สิทธิ์ตาม RLS ของผู้ใช้คนนั้น) */
export async function getMemberSupabase(): Promise<SupabaseClient> {
  const store = await cookies();
  return createServerClient(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), requireEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY'), {
    cookieOptions: {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax', // ต้องเป็น lax: Google ส่งผู้ใช้กลับมาที่ /auth/callback แบบข้ามเว็บ
      path: '/',
    },
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        for (const { name, value, options } of list) store.set(name, value, options);
      },
    },
    auth: { flowType: 'pkce', autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export function toProfile(user: User): MemberProfile {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  return {
    id: user.id,
    email: user.email ?? null,
    name: str(meta.full_name) ?? str(meta.name),
    avatarUrl: str(meta.avatar_url) ?? str(meta.picture),
  };
}

/** ผู้ใช้ปัจจุบัน (ตรวจกับ Supabase Auth ทุกครั้ง ไม่เชื่อค่าใน cookie ตรง ๆ) หรือ null ถ้ายังไม่ล็อกอิน */
export async function getMember(): Promise<{ supabase: SupabaseClient; user: User | null }> {
  const supabase = await getMemberSupabase();
  const { data, error } = await supabase.auth.getUser();
  return { supabase, user: error ? null : data.user };
}

export async function requireMember(): Promise<{ supabase: SupabaseClient; user: User }> {
  const { supabase, user } = await getMember();
  if (!user) throw new AppError(401, 'กรุณาเข้าสู่ระบบก่อน');
  return { supabase, user };
}

/**
 * กันคำขอเปลี่ยนข้อมูลจากเว็บอื่น (CSRF): ต้องมาจากโดเมนเดียวกัน
 * (cookie เป็น SameSite=Lax อยู่แล้ว นี่คืออีกชั้นหนึ่ง)
 */
export function assertSameOrigin(req: Request): void {
  const origin = req.headers.get('origin');
  if (!origin) {
    const site = req.headers.get('sec-fetch-site');
    if (site && site !== 'same-origin' && site !== 'none') throw new AppError(403, 'คำขอไม่ได้มาจากเว็บไซต์นี้');
    return;
  }
  if (origin !== new URL(req.url).origin) throw new AppError(403, 'คำขอไม่ได้มาจากเว็บไซต์นี้');
}

/** ปลายทางหลังล็อกอิน: อนุญาตเฉพาะ path ในเว็บเดียวกัน (กัน open redirect) */
export function safeNextPath(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/';
  if (/[\r\n]/.test(value)) return '/';
  return value.slice(0, 500);
}

// ---- ตรวจว่าเปิดผู้ให้บริการ Google ใน Supabase แล้วหรือยัง (จำผลไว้ 5 นาที) ----
let googleEnabledCache: { value: boolean; at: number } | null = null;
const PROVIDER_CACHE_MS = 5 * 60 * 1000;

/**
 * true = เปิดแล้ว, false = ยังไม่เปิด, null = ตรวจไม่ได้ (ให้ลองเข้าสู่ระบบตามปกติ)
 * ใช้ GET /auth/v1/settings ของ Supabase (ข้อมูลสาธารณะ บอกว่าเปิดผู้ให้บริการใดไว้บ้าง)
 */
export async function isGoogleProviderEnabled(now = Date.now()): Promise<boolean | null> {
  if (googleEnabledCache && now - googleEnabledCache.at < PROVIDER_CACHE_MS) return googleEnabledCache.value;
  try {
    const res = await fetch(`${requireEnv('NEXT_PUBLIC_SUPABASE_URL').replace(/\/+$/, '')}/auth/v1/settings`, {
      headers: { apikey: requireEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY') },
      signal: AbortSignal.timeout(5000),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { external?: Record<string, unknown> };
    const value = body.external?.google === true;
    googleEnabledCache = { value, at: now };
    return value;
  } catch {
    return null;
  }
}
