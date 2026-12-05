import { beforeEach, describe, expect, it, vi } from 'vitest';

type R = Record<string, unknown>;
const calls: { selects: string[]; inIds: unknown[][]; rpcs: { name: string; args: R }[]; embeds: string[] } = { selects: [], inIds: [], rpcs: [], embeds: [] };
let table: R[] = [];
let hasNewRpc = true;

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
    rpc: (name: string, args: R) => {
      calls.rpcs.push({ name, args });
      const top = table.slice(0, 30);
      if (name === 'match_thesis_ids') {
        return Promise.resolve(hasNewRpc
          ? { data: top.map((r, i) => ({ id: r.id, similarity: 1 - i / 100 })), error: null }
          : { data: null, error: { code: 'PGRST202' } });
      }
      return Promise.resolve({ data: top.map((r, i) => ({ ...r, embedding: [1, 2, 3], similarity: 1 - i / 100 })), error: null });
    },
  }),
}));
let embedFails = false;
let rerankOrder: string[] | null = null;
vi.mock('../app/lib/openai', () => ({
  embedText: async (t: string) => { calls.embeds.push(t); if (embedFails) throw new Error('openai down'); return [0.1]; },
}));
vi.mock('../app/lib/rerank', () => ({
  searchRerankEnabled: () => rerankOrder !== null,
  rerank: async (_q: string, docs: { id: string }[]) =>
    rerankOrder ? rerankOrder.filter((id) => docs.some((d) => d.id === id)).map((id, i) => ({ id, score: 1 - i / 100 })) : null,
}));

const { runSearch } = await import('../app/lib/search-service');
const { searchRequestSchema } = await import('../app/lib/validation');

beforeEach(() => {
  calls.selects = []; calls.inIds = []; calls.rpcs = []; calls.embeds = [];
  hasNewRpc = true;
  embedFails = false;
  rerankOrder = null;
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

  it('facet counts of other groups follow the selected filters', async () => {
    const res = await runSearch(searchRequestSchema.parse({ query: 'เรื่อง', filters: { years: ['2561'] } }));
    // ไม่กรอง = สาขาละ 1250 → กรองปี 2561 (500 รายการ) เหลือสาขาละ 250
    expect(res.total).toBe(500);
    expect(res.facets.majors).toEqual([{ val: 'การจัดการ', count: 250 }, { val: 'การศึกษา', count: 250 }]);
    expect(res.facets.years).toHaveLength(5);
  });

  it('fetches refine columns only when needed', async () => {
    await runSearch(searchRequestSchema.parse({ query: 'x', refine: [{ text: 'ยาว', field: 'all', operator: 'AND' }] }));
    expect(calls.selects[0]).toContain('abstract_th');
  });

  it('semantic: ranks by similarity, caches the query embedding, loads facet columns by id', async () => {
    const req = searchRequestSchema.parse({ query: 'ผู้นำ', mode: 'Semantic', pageSize: 5, sortBy: 'oldest' });
    const a = await runSearch(req);
    const b = await runSearch({ ...req, page: 2 });
    expect(calls.embeds).toEqual(['ผู้นำ']);
    expect(calls.rpcs[0]).toMatchObject({ name: 'match_thesis_ids', args: { match_threshold: 0.25, match_count: 200 } });
    expect(a.results.map((r) => r.id)).toEqual([1, 2, 3, 4, 5]);
    expect(b.results.map((r) => r.id)).toEqual([6, 7, 8, 9, 10]);
    expect(a.results[0].similarity).toBe(1);
    expect(a.facets.majors.length).toBeGreaterThan(0);
    expect(calls.selects[0]).not.toContain('abstract_th');
  });

  it('semantic: falls back to match_theses before migration 6', async () => {
    hasNewRpc = false;
    const res = await runSearch(searchRequestSchema.parse({ query: 'อื่น', mode: 'Semantic' }));
    expect(calls.rpcs.map((r) => r.name)).toEqual(['match_thesis_ids', 'match_theses']);
    expect(res.total).toBe(30);
    expect(res.results[0]).not.toHaveProperty('embedding');
  });

  it('keyword: ranks by relevance by default', async () => {
    table[100].title_th = 'ภาวะผู้นำ';
    table[200].keywords = 'ภาวะผู้นำ';
    const res = await runSearch(searchRequestSchema.parse({ query: 'ภาวะผู้นำ', pageSize: 3 }));
    expect(res.results.map((r) => r.id)).toEqual([101, 201, 2500]);
    expect(calls.selects[0]).toContain('keywords');
  });

  it('recent items and empty-query validation', async () => {
    const res = await runSearch(searchRequestSchema.parse({ fetchAll: true, pageSize: 20 }));
    expect(res.baseTotal).toBe(20);
    expect(res.results.map((r) => r.id).slice(0, 1)).toEqual([2500]);
    await expect(runSearch(searchRequestSchema.parse({ query: '  ' }))).rejects.toThrow('กรุณาใส่คำค้นหา');
  });

  it('hybrid: fuses keyword and semantic rankings (RRF)', async () => {
    const res = await runSearch(searchRequestSchema.parse({ query: 'เรื่อง', mode: 'Hybrid', pageSize: 3 }));
    expect(res.mode).toBe('hybrid');
    expect(res.baseTotal).toBe(2500);
    // id 1 อันดับ 1 ฝั่งความหมาย + ติดผลคำค้น → ชนะ id 2500 ที่อันดับ 1 ฝั่งคำค้นอย่างเดียว
    expect(res.results.map((r) => r.id)).toEqual([1, 2, 2500]);
    expect(res.results[0].similarity).toBe(1);
    expect(calls.rpcs[0]).toMatchObject({ name: 'match_thesis_ids', args: { match_threshold: 0.3, match_count: 50 } });
  });

  it('hybrid: falls back to keyword with advanced conditions or when embeddings fail', async () => {
    const adv = await runSearch(searchRequestSchema.parse({
      query: 'เรื่อง', mode: 'Hybrid', extraQueries: [{ text: 'x', field: 'title', operator: 'NOT' }],
    }));
    expect(adv.mode).toBe('keyword');
    expect(calls.embeds).toEqual([]);

    embedFails = true;
    const res = await runSearch(searchRequestSchema.parse({ query: 'อื่นๆ', mode: 'Hybrid', pageSize: 2 }));
    expect(res.mode).toBe('hybrid');
    expect(res.total).toBe(2500);
    expect(res.results.map((r) => r.id)).toEqual([2500, 2499]);
  });

  it('reranks the top results when a reranker is enabled', async () => {
    rerankOrder = ['3', '1'];
    const res = await runSearch(searchRequestSchema.parse({ query: 'เรื่อง', mode: 'Semantic', pageSize: 3 }));
    expect(res.results.map((r) => r.id)).toEqual([3, 1, 2]);
  });
});
