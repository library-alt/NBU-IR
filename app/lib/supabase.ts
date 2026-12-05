// app/lib/supabase.ts
// Supabase client ฝั่งเซิร์ฟเวอร์ สร้างแบบ lazy (ตอนเรียกใช้จริง) เพื่อไม่ให้ `next build` พังเมื่อไม่มี env
import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { optionalEnv, requireEnv } from './env';

let publicClient: SupabaseClient | null = null;
let adminClient: SupabaseClient | null = null;
let warnedFallback = false;

const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };

/** client ที่ใช้ anon key (สิทธิ์เท่ากับผู้ใช้ทั่วไป ตาม RLS) */
export function getPublicSupabase(): SupabaseClient {
  if (!publicClient) {
    publicClient = createClient(
      requireEnv('NEXT_PUBLIC_SUPABASE_URL'),
      requireEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
      clientOptions,
    );
  }
  return publicClient;
}

/**
 * client สำหรับงานแอดมิน ใช้ SUPABASE_SERVICE_ROLE_KEY (ห้ามตั้งชื่อขึ้นต้นด้วย NEXT_PUBLIC_ เด็ดขาด
 * เพราะจะถูกฝังไปในโค้ดฝั่งเบราว์เซอร์)
 * ถ้ายังไม่ได้ตั้งค่า จะถอยไปใช้ anon key เหมือนพฤติกรรมเดิม พร้อมเตือนใน log
 */
export function getAdminSupabase(): SupabaseClient {
  if (!adminClient) {
    const url = requireEnv('NEXT_PUBLIC_SUPABASE_URL');
    const serviceKey = optionalEnv('SUPABASE_SERVICE_ROLE_KEY');
    if (!serviceKey && !warnedFallback) {
      warnedFallback = true;
      console.warn('[supabase] ไม่พบ SUPABASE_SERVICE_ROLE_KEY กำลังใช้ anon key แทน (งานแอดมินจะพึ่ง RLS)');
    }
    adminClient = createClient(url, serviceKey || requireEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY'), clientOptions);
  }
  return adminClient;
}
