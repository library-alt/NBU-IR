import { beforeEach, describe, expect, it, vi } from 'vitest';
import { downgradeLevelOnly,
  FINDINGS_VERSION, buildFindingsPrompt, findingsToContext, hasFindingsSource, normalizeFindings,
} from '../app/lib/findings';

describe('findings normalisation', () => {
  it('cleans and bounds AI output', () => {
    const f = normalizeFindings({
      summary: '  ศึกษาภาวะผู้นำ   ของผู้บริหาร ',
      objectives: 'ข้อหนึ่ง; ข้อสอง',
      independent_variables: ['ภาวะผู้นำ', 'ภาวะผู้นำ', 'N/A'],
      dependent_variables: null,
      population: 'ไม่ระบุ',
      sample_size: '1,250 คน',
      key_findings: [
        { statement: 'ภาวะผู้นำสัมพันธ์ทางบวกกับประสิทธิผล', direction: 'Positive', statistic: 'r = .72', variables: 'ภาวะผู้นำ, ประสิทธิผล' },
        { statement: '', direction: 'positive' },
        'ครูมีความพึงพอใจอยู่ในระดับมาก',
        { statement: 'ไม่แตกต่างตามเพศ', direction: 'no effect', statistic: null },
        { statement: 'ทิศทางแปลก', direction: 'sideways' },
      ],
    }, ['abstract_th']);
    expect(f.version).toBe(FINDINGS_VERSION);
    expect(f.insufficient).toBe(false);
    expect(f.summary).toBe('ศึกษาภาวะผู้นำ ของผู้บริหาร');
    expect(f.objectives).toEqual(['ข้อหนึ่ง', 'ข้อสอง']);
    expect(f.independent_variables).toEqual(['ภาวะผู้นำ']);
    expect(f.dependent_variables).toEqual([]);
    expect(f.population).toBeNull();
    expect(f.sample_size).toBe(1250);
    expect(f.key_findings.map((k) => k.direction)).toEqual(['positive', 'descriptive', 'no_effect', 'descriptive']);
    expect(f.key_findings[0].variables).toEqual(['ภาวะผู้นำ', 'ประสิทธิผล']);
    expect(f.key_findings[1].statement).toBe('ครูมีความพึงพอใจอยู่ในระดับมาก');
  });

  it('classifies evidence and treats reviews as descriptive without borrowed statistics', () => {
    const quant = normalizeFindings({
      evidence_type: 'Mixed Methods',
      key_findings: [{ statement: 'พบผลบวก', direction: 'positive', statistic: 'r = .5' }],
    }, ['abstract_th']);
    expect(quant.evidence_type).toBe('mixed_methods');
    expect(quant.key_findings[0]).toMatchObject({ direction: 'positive', statistic: 'r = .5' });

    const review = normalizeFindings({
      evidence_type: 'review',
      key_findings: [
        { statement: 'AI ช่วยเพิ่มความเร็วได้ถึง 50%', direction: 'positive', statistic: '50%' },
        { statement: 'ยังมีความท้าทายด้านต้นทุน', direction: 'mixed' },
      ],
    }, ['abstract_th']);
    expect(review.evidence_type).toBe('review');
    expect(review.key_findings.map((k) => [k.direction, k.statistic])).toEqual([['descriptive', null], ['descriptive', null]]);
    expect(normalizeFindings({ evidence_type: 'survey?' }, []).evidence_type).toBe('other');
  });

  it('marks empty results as insufficient', () => {
    expect(normalizeFindings({}, []).insufficient).toBe(true);
    expect(normalizeFindings({ insufficient: true, summary: 'x' }, []).insufficient).toBe(true);
    expect(normalizeFindings({ sample_size: -3 }, []).sample_size).toBeNull();
  });

  it('decides whether there is enough source text and builds the prompt', () => {
    expect(hasFindingsSource({ abstract_th: 'สั้น' })).toBe(false);
    expect(hasFindingsSource({ abstract_th: 'ก'.repeat(80), ai_summary: 'ข'.repeat(60) })).toBe(true);
    const prompt = buildFindingsPrompt({ title_th: 'เรื่อง', abstract_th: 'ก'.repeat(7000), research_type: 'การวิจัยเชิงปริมาณ' });
    expect(prompt).toContain('ชื่อเรื่อง: เรื่อง');
    expect(prompt).toContain('ประเภทการวิจัย: การวิจัยเชิงปริมาณ');
    expect(prompt).not.toContain('[บทสรุปงานวิจัย');
    expect(prompt.length).toBeLessThan(6400);
  });

  it('renders compact context for the Q&A step', () => {
    const f = normalizeFindings({
      summary: 'สรุป', population: 'ครู', sample_size: 320,
      key_findings: [{ statement: 'พบผลบวก', direction: 'positive', statistic: 'r = .5' }],
    }, ['abstract_th']);
    expect(findingsToContext(f)).toBe('สรุป: สรุป\nประเภทหลักฐาน: other\nกลุ่มตัวอย่าง: ครู (n = 320)\nข้อค้นพบ 1 [positive]: พบผลบวก (r = .5)');
    expect(findingsToContext(normalizeFindings({}, []))).toBe('');
  });
});

// ---- ฝั่งเซิร์ฟเวอร์ (จำลอง Supabase + OpenAI) ----
type R = Record<string, unknown>;
let rows: R[] = [];
const updates: { id: unknown; values: R }[] = [];
const queries: string[][] = [];
let aiCalls = 0;
let aiFailFor: string | null = null;

vi.mock('../app/lib/openai', () => ({
  completeJson: async (messages: { content: string }[]) => {
    aiCalls++;
    if (aiFailFor && messages[1].content.includes(aiFailFor)) throw new Error('openai error');
    return { raw: '', data: { summary: 'สรุปผล', key_findings: [{ statement: 'ข้อค้นพบ', direction: 'positive' }] } };
  },
}));

vi.mock('../app/lib/supabase', () => ({
  getAdminSupabase: () => ({
    from: () => {
      const log: string[] = [];
      queries.push(log);
      let id: unknown;
      let updateValues: R | null = null;
      const api = {
        select: (s: string) => { log.push(`select:${s}`); return api; },
        or: (s: string) => { log.push(`or:${s}`); return api; },
        not: (c: string, op: string, v: string) => { log.push(`not:${c}.${op}.${v}`); return api; },
        order: () => api,
        limit: (n: number) => Promise.resolve({ data: rows.slice(0, n), error: null }),
        update: (v: R) => { updateValues = v; return api; },
        eq: (_c: string, v: unknown) => {
          id = v;
          if (updateValues) { updates.push({ id, values: updateValues }); return Promise.resolve({ error: null }); }
          return api;
        },
        maybeSingle: () => Promise.resolve({ data: rows.find((r) => String(r.id) === String(id)) ?? null, error: null }),
      };
      return api;
    },
  }),
}));

const server = await import('../app/lib/findings-server');
const longAbstract = 'บทคัดย่อ '.repeat(30);

beforeEach(() => {
  rows = []; updates.length = 0; queries.length = 0; aiCalls = 0; aiFailFor = null;
});

describe('findings extraction (server)', () => {
  it('extracts pending theses in a batch, saving insufficient ones without calling AI', async () => {
    rows = [
      { id: 3, title_th: 'สาม', abstract_th: longAbstract },
      { id: 2, title_th: 'สอง', abstract_th: 'สั้น' },
      { id: 1, title_th: 'หนึ่ง', abstract_th: `${longAbstract} พัง` },
    ];
    aiFailFor = 'พัง';
    const results = await server.extractPendingBatch(10, ['99']);
    expect(results).toEqual([
      { id: 3, title: 'สาม', ok: true, insufficient: false, findingsCount: 1 },
      { id: 2, title: 'สอง', ok: true, insufficient: true, findingsCount: 0 },
      { id: 1, title: 'หนึ่ง', ok: false, error: 'สกัดไม่สำเร็จ' },
    ]);
    expect(aiCalls).toBe(2);
    expect(updates.map((u) => u.id).sort()).toEqual([2, 3]);
    expect(updates[0].values).toMatchObject({ findings_version: FINDINGS_VERSION, findings_stale: false });
    expect(queries[0]).toContain(`or:findings.is.null,findings_stale.is.true,findings_version.lt.${FINDINGS_VERSION}`);
    expect(queries[0]).toContain('not:id.in.(99)');
  });

  it('re-extracts after an edit only when the findings are missing, stale or outdated', async () => {
    rows = [
      { id: 1, abstract_th: longAbstract, has_findings: '1', findings_stale: false, findings_version: FINDINGS_VERSION },
      { id: 2, abstract_th: longAbstract, has_findings: '1', findings_stale: true, findings_version: FINDINGS_VERSION },
      { id: 3, abstract_th: longAbstract, has_findings: null, findings_stale: false, findings_version: null },
      { id: 4, abstract_th: '', has_findings: null, findings_stale: false, findings_version: null },
    ];
    for (const id of [1, 2, 3, 4]) await server.extractFindingsIfNeeded(id);
    expect(updates.map((u) => u.id)).toEqual([2, 3]);
  });
});

describe('downgradeLevelOnly', () => {
  it('turns opinion-level means into descriptive', () => {
    expect(downgradeLevelOnly('positive', 'ค่าเฉลี่ย 4.80 แสดงถึงผลกระทบที่มีความสำคัญ', 'x̄ = 4.80, S.D. = 0.40')).toBe('descriptive');
    expect(downgradeLevelOnly('positive', 'ความพึงพอใจอยู่ในระดับมาก', null)).toBe('descriptive');
  });

  it('keeps tested relationships', () => {
    expect(downgradeLevelOnly('positive', 'ภาวะผู้นำสัมพันธ์กับประสิทธิผล', 'r = .72, p < .01')).toBe('positive');
    expect(downgradeLevelOnly('negative', 'ความเครียดส่งผลทางลบต่อผลการเรียน', 'β = -.31')).toBe('negative');
    expect(downgradeLevelOnly('positive', 'AI ช่วยเพิ่มประสิทธิภาพการแข่งขัน', null)).toBe('positive');
    expect(downgradeLevelOnly('descriptive', 'x', 'x̄ = 4.1')).toBe('descriptive');
  });
});
