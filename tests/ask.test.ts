import { describe, expect, it } from 'vitest';
import {
  buildAskPrompt, citationSegments, computeMeter, normalizeAskStudies, renumberCitations, type AskCandidate,
} from '../app/lib/ask';
import type { ThesisFindings } from '../app/lib/findings';

function findings(over: Partial<ThesisFindings> = {}): ThesisFindings {
  return {
    version: 3, insufficient: false, evidence_type: 'quantitative', summary: 'สรุป',
    objectives: [], independent_variables: [], dependent_variables: [], population: 'ครู', sample_size: 300, setting: null,
    key_findings: [
      { statement: 'ภาวะผู้นำสัมพันธ์ทางบวกกับประสิทธิผล', direction: 'positive', statistic: 'r = .72', variables: null },
      { statement: 'ระดับความคิดเห็นอยู่ในระดับมาก', direction: 'descriptive', statistic: 'x̄ = 4.10', variables: null },
    ],
    recommendations: [], sources: ['abstract_th'],
    ...over,
  } as ThesisFindings;
}

const cands: AskCandidate[] = [
  { id: 'a', title: 'เรื่อง A', author: 'ก', year: '2566', findings: findings() },
  { id: 'b', title: 'เรื่อง B', author: 'ข', year: '2567', findings: findings() },
  { id: 'c', title: 'เรื่อง C', author: 'ค', year: '2565', findings: findings({ evidence_type: 'review' }) },
];

describe('normalizeAskStudies', () => {
  it('keeps relevant refs in order, drops invalid/duplicate/irrelevant ones', () => {
    const { studies, refMap } = normalizeAskStudies([
      { ref: 'S2', relevant: true, finding_index: 1, stance: 'yes' },
      { ref: 'S2', relevant: true, finding_index: 1, stance: 'no' },
      { ref: 'S9', relevant: true, stance: 'yes' },
      { ref: 'S1', relevant: false, stance: 'yes' },
      { ref: 'S1', relevant: true, finding_index: 1, stance: 'no' },
    ], cands, true);
    expect(studies.map((s) => [s.id, s.ref, s.stance])).toEqual([['b', 1, 'yes'], ['a', 2, 'no']]);
    expect(refMap.get(1)).toBe(1);
    expect(refMap.get(0)).toBe(2);
    expect(studies[0].statistic).toBe('r = .72');
    expect(studies[0].tested).toBe(true);
  });

  it('turns a yes stance on a descriptive finding or a review into possibly', () => {
    const { studies } = normalizeAskStudies([
      { ref: 'S1', relevant: true, finding_index: 2, stance: 'yes' },
      { ref: 'S3', relevant: true, finding_index: 1, stance: 'yes' },
      { ref: 'S2', relevant: true, finding_index: 1 },
    ], cands, true);
    expect(studies.map((s) => [s.stance, s.tested])).toEqual([['possibly', false], ['possibly', false], ['possibly', true]]);
  });

  it('gives open questions no stance', () => {
    const { studies } = normalizeAskStudies([{ ref: 'S1', relevant: true, stance: 'yes' }], cands, false);
    expect(studies[0].stance).toBeNull();
    expect(computeMeter(studies)).toBeNull();
  });

  it('ignores non-array input', () => {
    expect(normalizeAskStudies(null, cands, true).studies).toEqual([]);
  });
});

describe('citations and meter', () => {
  it('renumbers [S#] and drops unknown refs', () => {
    const map = new Map([[1, 1], [0, 2]]);
    expect(renumberCitations('พบผลทางบวก [S2][S1] แต่ [S7] .', map)).toBe('พบผลทางบวก [1][2] แต่.');
  });

  it('splits the answer into text and refs', () => {
    expect(citationSegments('ก [1] ข[2]')).toEqual([{ text: 'ก ' }, { ref: 1 }, { text: ' ข' }, { ref: 2 }]);
  });

  it('counts stances', () => {
    const { studies } = normalizeAskStudies([
      { ref: 'S1', relevant: true, finding_index: 1, stance: 'yes' },
      { ref: 'S2', relevant: true, finding_index: 1, stance: 'mixed' },
      { ref: 'S3', relevant: true, finding_index: 1, stance: 'no' },
    ], cands, true);
    expect(computeMeter(studies)).toEqual({ yes: 1, no: 0, mixed: 1, possibly: 1, tested: 2, total: 3 });
  });

  it('labels each study in the prompt', () => {
    const p = buildAskPrompt('ภาวะผู้นำส่งผลหรือไม่', cands);
    expect(p).toContain('ภาวะผู้นำส่งผลหรือไม่');
    expect(p).toContain('[S1] เรื่อง A (2566)');
    expect(p).toContain('[S3] เรื่อง C');
  });
});
