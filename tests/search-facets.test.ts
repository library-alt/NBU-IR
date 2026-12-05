import { describe, expect, it } from 'vitest';
import {
  EMPTY_FILTERS, computeDynamicFacets, computeFacets, relevanceScore, getSampleBucket, matchesFilters, matchesRefine, paginate, refineColumns, sortRows, splitTags,
  type Row,
} from '../app/lib/search-facets';
import { relevanceTerms } from '../app/lib/search-query';
import { searchRequestSchema } from '../app/lib/validation';

const rows: Row[] = [
  { id: 1, title_th: 'ข', publish_year: '2565', resource_type: 'วิทยานิพนธ์', major: 'การจัดการ ', advisor_1: 'ก', sample_size: '120 คน', instruments: 'แบบสอบถาม และ แบบสัมภาษณ์', statistics: 'ค่าเฉลี่ย, t-test', keywords: 'ภาวะผู้นำ' },
  { id: 2, title_th: 'ก', publish_year: '2567', resource_type: 'วิทยานิพนธ์', major: 'การจัดการ', advisor_1: 'ข', advisor_2: 'ก', sample_size: '1,500', instruments: 'แบบสอบถาม (5 ระดับ)', statistics: 'ค่าเฉลี่ย' },
  { id: 3, title_th: 'ค', publish_year: '2567', resource_type: 'การค้นคว้าอิสระ', major: 'การศึกษา', research_type: 'เชิงคุณภาพ' },
  { id: 4, title_th: 'ง', publish_year: '', resource_type: null, major: null },
];

describe('search facets', () => {
  it('buckets sample sizes and splits tags like the old client code', () => {
    expect(getSampleBucket('120 คน')).toBe('101 - 200 คน');
    expect(getSampleBucket('1,500')).toBe('มากกว่า 1,000 คน');
    expect(getSampleBucket('ไม่ระบุ')).toBeNull();
    expect(splitTags('แบบสอบถาม (5 ระดับ) และ แบบสัมภาษณ์, t')).toEqual(['แบบสอบถาม', 'แบบสัมภาษณ์']);
  });

  it('computes facet counts', () => {
    const f = computeFacets(rows);
    expect(f.resources).toEqual([{ val: 'การค้นคว้าอิสระ', count: 1 }, { val: 'วิทยานิพนธ์', count: 2 }]);
    expect(f.years).toEqual([{ val: '2567', count: 2 }, { val: '2565', count: 1 }]);
    expect(f.majors.find((m) => m.val === 'การจัดการ')?.count).toBe(2);
    expect(f.advisors.find((a) => a.val === 'ก')?.count).toBe(2);
    expect(f.instruments[0]).toEqual({ val: 'แบบสอบถาม', count: 2 });
    expect(f.sampleRanges.map((s) => s.val)).toEqual(['101 - 200 คน', 'มากกว่า 1,000 คน']);
  });

  it('filters by facets and year range', () => {
    const ids = (f: Partial<typeof EMPTY_FILTERS>) => rows.filter((r) => matchesFilters(r, { ...EMPTY_FILTERS, ...f })).map((r) => r.id);
    expect(ids({})).toEqual([1, 2, 3, 4]);
    expect(ids({ majors: ['การจัดการ'] })).toEqual([1, 2]);
    expect(ids({ advisors: ['ก'] })).toEqual([1, 2]);
    expect(ids({ instruments: ['แบบสัมภาษณ์'] })).toEqual([1]);
    expect(ids({ yearMin: 2566 })).toEqual([2, 3]);
    expect(ids({ years: ['2565'], yearMin: 2566 })).toEqual([1]);
    expect(ids({ sampleRanges: ['101 - 200 คน'], resources: ['วิทยานิพนธ์'] })).toEqual([1]);
  });

  it('evaluates "search within results" left to right, including the keyword field', () => {
    const r = rows[0];
    expect(matchesRefine(r, [{ text: 'ภาวะ', field: 'keyword', operator: 'AND' }])).toBe(true);
    expect(matchesRefine(r, [{ text: 'zzz', field: 'all', operator: 'AND' }, { text: 'ข', field: 'title', operator: 'OR' }])).toBe(true);
    expect(matchesRefine(r, [{ text: 'ข', field: 'title', operator: 'AND' }, { text: 'ภาวะ', field: 'all', operator: 'NOT' }])).toBe(false);
    expect(matchesRefine(r, [{ text: 'ข', field: 'title', operator: 'AND' }, { text: 'zzz', field: 'all', operator: 'NOT' }])).toBe(true);
    expect(matchesRefine(r, [{ text: 'ภาวะ', field: 'keyword', operator: 'NOT' }])).toBe(false);
    expect(refineColumns([{ text: 'x', field: 'advisor', operator: 'AND' }, { text: ' ', field: 'all', operator: 'AND' }]))
      .toEqual(['advisor_1', 'advisor_2', 'advisor_3']);
  });

  it('sorts stably (ties broken by newest id) and paginates with clamping', () => {
    expect(sortRows(rows, 'newest').map((r) => r.id)).toEqual([3, 2, 1, 4]);
    expect(sortRows(rows, 'alphabeticalAsc').map((r) => r.id)).toEqual([2, 1, 3, 4]);
    expect(sortRows([{ id: 1, similarity: 0.2 }, { id: 2, similarity: 0.9 }], 'relevance').map((r) => r.id)).toEqual([2, 1]);
    expect(paginate([1, 2, 3, 4, 5], 2, 2)).toEqual({ items: [3, 4], page: 2, totalPages: 3 });
    expect(paginate([1, 2, 3], 9, 2)).toEqual({ items: [3], page: 2, totalPages: 2 });
    expect(paginate([], 1, 10)).toEqual({ items: [], page: 1, totalPages: 1 });
  });

  it('scores relevance by field weight and title match', () => {
    const exact = { id: 1, title_th: 'ภาวะผู้นำ', keywords: '' };
    const inTitle = { id: 2, title_th: 'ภาวะผู้นำของครู', keywords: 'ภาวะผู้นำ' };
    const inKeywords = { id: 3, title_th: 'การบริหาร', keywords: 'ภาวะผู้นำ' };
    const abstractOnly = { id: 4, title_th: 'อื่น' };
    const scores = [exact, inTitle, inKeywords, abstractOnly].map((r) => relevanceScore(r, ['ภาวะผู้นำ']));
    expect(scores).toEqual([16, 13, 4, 0]);
    expect(relevanceScore({ id: 5, title_th: 'ภาวะ ของ ผู้นำ' }, ['ภาวะ ผู้นำ'])).toBe(6);
    const sorted = sortRows([abstractOnly, inKeywords, exact, inTitle].map((r) => ({ ...r, score: relevanceScore(r, ['ภาวะผู้นำ']) })), 'relevance');
    expect(sorted.map((r) => r.id)).toEqual([1, 2, 3, 4]);
    expect(relevanceTerms('ครู AND (ผู้นำ OR ภาวะ)', [{ text: 'โรงเรียน', operator: 'AND' }, { text: 'เอกชน', operator: 'NOT' }]))
      .toEqual(['ครู', 'ผู้นำ', 'ภาวะ', 'โรงเรียน']);
  });

  it('validates search requests with safe defaults', () => {
    const req = searchRequestSchema.parse({ query: 'x', page: '3', pageSize: 999, sortBy: 'bogus', filters: { years: ['2567'], yearMin: '' } });
    expect(req.page).toBe(3);
    expect(req.pageSize).toBe(10);
    expect(req.sortBy).toBe('relevance');
    expect(req.filters.years).toEqual(['2567']);
    expect(req.filters.yearMin).toBeNull();
    expect(req.filters.majors).toEqual([]);
    expect(searchRequestSchema.parse({ query: 'x' }).filters.resources).toEqual([]);
  });
});

describe('dynamic facets', () => {
  it('narrows other groups but keeps every option in the selected group', () => {
    const f = computeDynamicFacets(rows, { ...EMPTY_FILTERS, majors: ['การศึกษา'] });
    // กลุ่มอื่นเหลือเฉพาะค่าที่เกี่ยวข้องกับสาขาที่เลือก
    expect(f.resources).toEqual([{ val: 'การค้นคว้าอิสระ', count: 1 }]);
    expect(f.years).toEqual([{ val: '2567', count: 1 }]);
    expect(f.instruments).toEqual([]);
    // กลุ่มสาขายังแสดงครบเพื่อเลือกเพิ่มแบบ OR
    expect(f.majors.map((m) => m.val).sort()).toEqual(['การจัดการ', 'การศึกษา'].sort());
  });

  it('keeps selected values with count 0 and ignores the year range for the year group', () => {
    const f = computeDynamicFacets(rows, { ...EMPTY_FILTERS, majors: ['การศึกษา'], instruments: ['แบบสอบถาม'], yearMin: 2566 });
    expect(f.instruments).toEqual([{ val: 'แบบสอบถาม', count: 0 }]);
    expect(f.majors).toEqual([{ val: 'การจัดการ', count: 1 }, { val: 'การศึกษา', count: 0 }]);
    const g = computeDynamicFacets(rows, { ...EMPTY_FILTERS, yearMin: 2566 });
    expect(g.years.map((y) => y.val)).toEqual(['2567', '2565']);
    expect(g.resources.find((r) => r.val === 'วิทยานิพนธ์')?.count).toBe(1);
  });
});
