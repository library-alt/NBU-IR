import { describe, expect, it } from 'vitest';
import { assertSameOrigin, safeNextPath, toProfile } from '../app/lib/member';
import type { User } from '@supabase/supabase-js';

describe('safeNextPath (กัน open redirect หลังล็อกอิน)', () => {
  it('keeps same-site paths', () => {
    expect(safeNextPath('/favorites')).toBe('/favorites');
    expect(safeNextPath('/?q=การตลาด&mode=Hybrid')).toBe('/?q=การตลาด&mode=Hybrid');
    expect(safeNextPath('/thesis/12')).toBe('/thesis/12');
  });
  it('rejects external or malformed targets', () => {
    for (const bad of [null, '', 'https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '/a\r\nSet-Cookie: x=1']) {
      expect(safeNextPath(bad)).toBe('/');
    }
  });
});

describe('assertSameOrigin (กัน CSRF)', () => {
  const req = (headers: Record<string, string>) => new Request('https://nbu-ir.vercel.app/api/favorites', { method: 'POST', headers });
  it('allows same-origin requests', () => {
    expect(() => assertSameOrigin(req({ origin: 'https://nbu-ir.vercel.app' }))).not.toThrow();
    expect(() => assertSameOrigin(req({ 'sec-fetch-site': 'same-origin' }))).not.toThrow();
    expect(() => assertSameOrigin(req({}))).not.toThrow();
  });
  it('blocks cross-site requests', () => {
    expect(() => assertSameOrigin(req({ origin: 'https://evil.example' }))).toThrow(/ไม่ได้มาจากเว็บไซต์นี้/);
    expect(() => assertSameOrigin(req({ 'sec-fetch-site': 'cross-site' }))).toThrow();
  });
});

describe('toProfile', () => {
  it('reads Google profile fields', () => {
    const user = { id: 'u1', email: 'a@gmail.com', user_metadata: { full_name: ' สมชาย ', avatar_url: 'https://lh3.googleusercontent.com/x' } } as unknown as User;
    expect(toProfile(user)).toEqual({ id: 'u1', email: 'a@gmail.com', name: 'สมชาย', avatarUrl: 'https://lh3.googleusercontent.com/x' });
    expect(toProfile({ id: 'u2', user_metadata: {} } as unknown as User)).toEqual({ id: 'u2', email: null, name: null, avatarUrl: null });
  });
});
