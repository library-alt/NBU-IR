import { beforeEach, describe, expect, it, vi } from 'vitest';

type R = Record<string, unknown>;
const calls: { selects: string[]; inIds: unknown[][]; rpcSelect: string[]; embeds: string[] } = { selects: [], inIds: [], rpcSelect: [], embeds: [] };
let table: R[] = [];
let rpcSupportsSelect = true;

function builder(rows: () => R[], select: string) {
  calls.selects.push(select);
  let filtered = rows();
  const api = {
    or: () => api, ilike: () => api, not: () => api,
    order: (col: string, { ascending }: { ascending: boolean }) => {
      filtered = [...filtered].sort((a, b) => (ascending ? 1 : -1) * (Number(a[col]) - Number(b[col])));
      return api;
    },
    in: (_c: string, ids: unknown[]) => { calls.inIds.push(ids); filtered = filtered.filter((r) => ids.includes(r.id)); return api; },
    limit: (n: number) => Promise.resolve({ data: filtered.slice(0, n), error: null }),
    range: (a: number, b: number) => Promise.resolve({ data: filtered.slice(a, b + 1), error: null }),
    then: (res: (v: unknown) => unknown) => Promise.resolve({ data: filtered, error: null }).then(res),
  };
  return api;
}

vi.mock('../app/lib/supabase', () => ({
  getPublicSupabase: () => ({
    from: () => ({ select: (s: string) => builder(() => table, s) }),
    rpc: () => {
      const data = table.slice(0, 30).map((r, i) => ({ ...r, embedding: [1, 2, 3], similarity: 1 - i / 100 }));
      const p = Promise.resolve({ data, error: null });
      return Object.assign(p, {
        select: (s: string) => {
          calls.rpcSelect.push(s);
          return Promise.resolve(rpcSupportsSelect ? { data, error: null } : { data: null, error: { code: 'PGRST100' } });
        },
      });
    },
  }),
}));
vi.mock('../app/lib/openai', () => ({ embedText: async (t: string) => { calls.embeds.push(t); return [0.1]; } }));

const { runSearch } = await import('../app/lib/search-service');
const { searchRequestSchema } = await import('../app/lib/validation');

beforeEach(() => {
  calls.selects = []; calls.inIds = []; calls.rpcSelect = []; calls.embeds = [];
  rpcSupportsSelect = true;
  table = Array.from({ length: 2500 }, (_, i) => ({
    id: i + 1, title_th: `เรื่อง ${i + 1}`, publish_year: String(2560 + (i % 5)), major: i % 2 ? 'การจัดการ' : 'การศึกษา',
    abstract_th: 'ยาว'.repeat(100),
  }));
});

describe('runSearch (server-side pagination)', () => {
  it('scans all batches with light columns but hydrates only the requested page', async () => {
    const res = await runSearch(searchRequestSchema.parse({ query: 'เรื่อง', page: 2, pageSize: 10, filters: { majors: ['การจัดการ'] } }));
    expect(res.baseTotal).toBe(2500);
    expect(res.total).toBe(1250);
    expect(res.totalPages).toBe(125);
    expect(res.results).toHaveLength(10);
    expect(res.results.every((r) => r.major === 'การจัดการ')).toBe(true);
    // newest year first, ties by id desc
    expect(res.results[0].publish_year).toBe('2564');
    expect(calls.selects[0]).not.toContain('abstract_th');
    expect(calls.selects.filter((s) => s === calls.selects[0])).toHaveLength(3); // 3 batches of 1000
    expect(calls.inIds).toHaveLength(1);
    expect(calls.inIds[0]).toHaveLength(10);
    expect(res.results[0].abstract_th).toBeDefined(); // full row for the page
    expect(res.facets.majors).toEqual([{ val: 'การจัดการ', count: 1250 }, { val: 'การศึกษา', count: 1250 }]);
  });

  it('fetches refine columns only when needed', async () => {
    await runSearch(searchRequestSchema.parse({ query: 'x', refine: [{ text: 'ยาว', field: 'all', operator: 'AND' }] }));
    expect(calls.selects[0]).toContain('abstract_th');
  });

  it('semantic: ranks by similarity, caches the query embedding, strips embeddings on fallback', async () => {
    const req = searchRequestSchema.parse({ query: 'ผู้นำ', mode: 'Semantic', pageSize: 5, sortBy: 'oldest' });
    const a = await runSearch(req);
    const b = await runSearch({ ...req, page: 2 });
    expect(calls.embeds).toEqual(['ผู้นำ']);
    expect(a.results.map((r) => r.id)).toEqual([1, 2, 3, 4, 5]);
    expect(b.results.map((r) => r.id)).toEqual([6, 7, 8, 9, 10]);
    expect(a.results[0].similarity).toBe(1);
    expect(calls.rpcSelect[0]).toContain('similarity');

    rpcSupportsSelect = false;
    const c = await runSearch({ ...req, query: 'อื่น' });
    expect(c.total).toBe(30);
    expect(c.results[0]).not.toHaveProperty('embedding');
  });

  it('recent items and empty-query validation', async () => {
    const res = await runSearch(searchRequestSchema.parse({ fetchAll: true, pageSize: 20 }));
    expect(res.baseTotal).toBe(20);
    expect(res.results.map((r) => r.id).slice(0, 1)).toEqual([2500]);
    await expect(runSearch(searchRequestSchema.parse({ query: '  ' }))).rejects.toThrow('กรุณาใส่คำค้นหา');
  });
});
