import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSessionToken, passwordMatches, readCookie, sessionSecret, verifySessionToken } from '../app/lib/session';

vi.mock('../app/lib/supabase', () => ({ getPublicSupabase: () => ({ rpc: async () => ({ data: null, error: { code: 'PGRST202' } }) }) }));

const env = { ...process.env };
beforeEach(() => {
  process.env.ADMIN_PASSWORD = 'correct horse';
  delete process.env.ADMIN_SESSION_SECRET;
});
afterEach(() => {
  process.env = { ...env };
});

describe('admin session cookie', () => {
  it('accepts a freshly signed token and rejects the old "true" cookie', () => {
    const token = createSessionToken();
    expect(verifySessionToken(token)).toBe(true);
    expect(verifySessionToken('true')).toBe(false);
    expect(verifySessionToken('')).toBe(false);
    expect(verifySessionToken(undefined)).toBe(false);
  });

  it('rejects tampered, expired and re-keyed tokens', () => {
    const now = Date.now();
    const token = createSessionToken(now);
    const [exp, nonce, sig] = token.split('.');
    expect(verifySessionToken(`${Number(exp) + 9999}.${nonce}.${sig}`, now)).toBe(false);
    // เปลี่ยนตัวท้ายเป็นตัวอื่นเสมอ (ถ้าลายเซ็นลงท้ายด้วย A อยู่แล้ว การแทนด้วย A จะไม่ได้แก้อะไร)
    const tampered = sig.slice(0, -1) + (sig.endsWith('A') ? 'B' : 'A');
    expect(verifySessionToken(`${exp}.${nonce}.${tampered}`, now)).toBe(false);
    expect(verifySessionToken(token, now + 9 * 3600 * 1000)).toBe(false); // หมดอายุ (8 ชม.)
    process.env.ADMIN_PASSWORD = 'changed';
    expect(verifySessionToken(token, now)).toBe(false); // เปลี่ยนรหัสผ่าน → session เดิมใช้ไม่ได้
  });

  it('prefers ADMIN_SESSION_SECRET and refuses to sign without any secret', () => {
    const token = createSessionToken();
    process.env.ADMIN_SESSION_SECRET = 'long-random-secret';
    expect(verifySessionToken(token)).toBe(false);
    delete process.env.ADMIN_SESSION_SECRET;
    delete process.env.ADMIN_PASSWORD;
    expect(sessionSecret()).toBeNull();
    expect(() => createSessionToken()).toThrow();
  });

  it('compares passwords safely', () => {
    expect(passwordMatches('correct horse')).toBe(true);
    expect(passwordMatches('correct horsE')).toBe(false);
    expect(passwordMatches('')).toBe(false);
    expect(passwordMatches(undefined)).toBe(false);
    expect(passwordMatches(123)).toBe(false);
    delete process.env.ADMIN_PASSWORD;
    expect(passwordMatches('')).toBe(false);
  });

  it('reads cookies from a header', () => {
    expect(readCookie('a=1; admin_session=x.y.z; b=2', 'admin_session')).toBe('x.y.z');
    expect(readCookie(null, 'admin_session')).toBeUndefined();
  });
});

describe('admin API protection', () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? walk(p) : p.endsWith('route.ts') ? [p] : [];
    });

  it('every handler under app/api/admin calls assertAdmin first', () => {
    const files = walk('app/api/admin');
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      const src = readFileSync(file, 'utf8');
      const handlers = src.match(/export async function (GET|POST|PUT|PATCH|DELETE)\([^)]*\)\s*\{\s*try\s*\{\s*([^\n]*)/g) || [];
      const all = src.match(/export async function (GET|POST|PUT|PATCH|DELETE)/g) || [];
      expect(handlers.length, file).toBe(all.length);
      for (const h of handlers) expect(h, file).toMatch(/assertAdmin\(req\);$/);
    }
  });

  it('proxy guards both admin pages and admin API', async () => {
    const { config, proxy } = await import('../proxy');
    expect(config.matcher).toEqual(expect.arrayContaining(['/admin/:path*', '/api/admin/:path*']));
    const { NextRequest } = await import('next/server');
    const api = proxy(new NextRequest('https://x.test/api/admin?id=1', { method: 'DELETE' }));
    expect(api.status).toBe(401);
    const page = proxy(new NextRequest('https://x.test/admin', { headers: { cookie: 'admin_session=true' } }));
    expect(page.status).toBe(307);
    expect(page.headers.get('location')).toBe('https://x.test/admin/login');
    const ok = proxy(new NextRequest('https://x.test/api/admin', { headers: { cookie: `admin_session=${createSessionToken()}` } }));
    expect(ok.headers.get('x-middleware-next')).toBe('1');
  });
});

describe('rate limit', () => {
  it('counts per window in memory and resets after the window', async () => {
    const { memoryHit, resetMemoryRateLimits } = await import('../app/lib/rate-limit');
    resetMemoryRateLimits();
    const rule = { name: 't', limit: 2, windowSeconds: 60 };
    expect(memoryHit('k', rule, 0).allowed).toBe(true);
    expect(memoryHit('k', rule, 1000).allowed).toBe(true);
    const third = memoryHit('k', rule, 2000);
    expect(third.allowed).toBe(false);
    expect(third.retryAfter).toBe(58);
    expect(memoryHit('k', rule, 61_000).allowed).toBe(true);
    expect(memoryHit('other', rule, 2000).allowed).toBe(true);
  });

  it('throws 429 per client IP and falls back to memory when the RPC is missing', async () => {
    const { enforceRateLimit, resetMemoryRateLimits } = await import('../app/lib/rate-limit');
    resetMemoryRateLimits();
    const rule = { name: 'login-test', limit: 2, windowSeconds: 900, shared: true };
    const req = (ip: string) => new Request('https://x.test', { headers: { 'x-forwarded-for': `${ip}, 10.0.0.1` } });
    await enforceRateLimit(req('1.1.1.1'), rule);
    await enforceRateLimit(req('1.1.1.1'), rule);
    await expect(enforceRateLimit(req('1.1.1.1'), rule)).rejects.toMatchObject({ status: 429 });
    await expect(enforceRateLimit(req('2.2.2.2'), rule)).resolves.toBeUndefined();
  });
});
