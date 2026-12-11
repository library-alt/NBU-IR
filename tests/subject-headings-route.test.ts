import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../app/lib/errors';
import { GET } from '../app/api/admin/subject-headings/route';

let isAdmin = true;
vi.mock('../app/lib/admin-auth', () => ({
  assertAdmin: () => {
    if (!isAdmin) throw new AppError(401, 'กรุณาเข้าสู่ระบบผู้ดูแล');
  },
}));

const ok = (q: string, modeUsed = 'all') => ({
  query: q,
  mode: 'all',
  mode_used: modeUsed,
  has_more: false,
  results: [{ id: 1, thai_heading: 'มลพิษ', english_heading: 'Pollution', similarity: 1, exact: true, source: 'LC', used_count: 3 }],
});

// แต่ละ test ใช้คำค้นต่างกัน เพราะ route เก็บ cache ไว้ในหน่วยความจำ
describe('GET /api/admin/subject-headings', () => {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  let reply: () => Response;

  beforeEach(() => {
    isAdmin = true;
    calls.length = 0;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, headers: init.headers as Record<string, string> });
      return reply();
    }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const get = async (q: string) => {
    const res = await GET(new Request(`http://ir/api/admin/subject-headings?q=${encodeURIComponent(q)}`));
    return { status: res.status, body: await res.json() };
  };

  it('ค้นผ่านระบบหัวเรื่อง ส่ง API key และเก็บผลไว้ใน cache', async () => {
    vi.stubEnv('SUBJECT_HEADING_API_URL', 'https://sh.example/');
    vi.stubEnv('SUBJECT_HEADING_API_KEY', 'k123');
    reply = () => Response.json(ok('มลพิษ'));
    const first = await get('มลพิษ');
    expect(first.status).toBe(200);
    expect(first.body.results[0]).toMatchObject({ thai: 'มลพิษ', english: 'Pollution', exact: true });
    expect(new URL(calls[0].url).origin + new URL(calls[0].url).pathname).toBe('https://sh.example/api/search');
    expect(calls[0].headers['X-API-Key']).toBe('k123');
    await get('มลพิษ');
    expect(calls).toHaveLength(1);
  });

  it('ไม่ได้ตั้ง key: ไม่ส่ง header และใช้ URL ค่าเริ่มต้น', async () => {
    reply = () => Response.json(ok('ดิน'));
    await get('ดิน');
    expect(calls[0].url.startsWith('https://subjectheading.vercel.app/api/search?')).toBe(true);
    expect(calls[0].headers['X-API-Key']).toBeUndefined();
  });

  it('ผลที่ระบบหัวเรื่องค้นแบบตรงตัวแทน (โมเดลยังไม่พร้อม) ไม่เก็บ cache', async () => {
    reply = () => Response.json(ok('ขยะ', 'keyword'));
    await get('ขยะ');
    await get('ขยะ');
    expect(calls).toHaveLength(2);
  });

  it('ไม่ใช่ผู้ดูแล → 401, คำค้นสั้นเกินไป → 400 (ไม่เรียกระบบหัวเรื่อง)', async () => {
    reply = () => Response.json(ok('x'));
    isAdmin = false;
    expect((await get('abc')).status).toBe(401);
    isAdmin = true;
    expect((await get('a')).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('แปลงข้อผิดพลาดของระบบหัวเรื่องเป็นข้อความภาษาไทย', async () => {
    reply = () => Response.json({ error: { code: 'rate_limited', message: 'x' } }, { status: 429 });
    let r = await get('r1');
    expect(r.status).toBe(429);
    expect(r.body.error).toContain('ถี่เกินไป');

    reply = () => Response.json({ error: { code: 'model_unavailable', message: 'x' } }, { status: 503 });
    r = await get('r2');
    expect(r.status).toBe(502);
    expect(r.body.error).toContain('ยังไม่พร้อม');

    reply = () => Response.json({ nope: true });
    r = await get('r3');
    expect(r.status).toBe(502);
    expect(r.body.error).toContain('รูปแบบที่ไม่รู้จัก');

    reply = () => {
      throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
    };
    r = await get('r4');
    expect(r.status).toBe(502);
    expect(r.body.error).toContain('ตอบช้าเกินไป');
  });
});
