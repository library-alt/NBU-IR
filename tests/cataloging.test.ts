import { describe, expect, it } from 'vitest';
import { bangkokDay, bangkokRange, catalogingCsv, isIsoDay, summarizeCataloging, thaiDateTime, type CatalogingRow } from '../app/lib/cataloging';
import { normalizeSubjectHeading, splitSubjectHeadings } from '../app/lib/thesis';

const row = (over: Partial<CatalogingRow>): CatalogingRow => ({
  id: 1, title_th: 'เรื่อง', title_en: null, author: 'ก', resource_type: 'สารนิพนธ์', education_level: 'ปริญญาโท',
  major: 'หลักสูตร ก', faculty: 'คณะ ก', created_at: '2026-12-01T03:00:00Z', updated_at: null, ...over,
});

describe('bangkokRange', () => {
  it('covers whole Thai days', () => {
    expect(bangkokRange('2026-12-01', '2026-12-31')).toEqual({ start: '2026-11-30T17:00:00.000Z', end: '2026-12-31T17:00:00.000Z', days: 31 });
    expect(bangkokRange('2026-12-13', '2026-12-13').days).toBe(1);
  });
  it('rejects bad input', () => {
    expect(() => bangkokRange('2026-12-31', '2026-12-01')).toThrow();
    expect(() => bangkokRange('2026-02-30', '2026-03-01')).toThrow();
    expect(() => bangkokRange('2020-01-01', '2026-01-01')).toThrow();
    expect(isIsoDay('2026-12-13')).toBe(true);
  });
  it('uses Thai time for the day key', () => {
    expect(bangkokDay('2026-12-12T18:30:00Z')).toBe('2026-12-13');
    expect(thaiDateTime('2026-12-12T18:30:00Z')).toBe('13 ธ.ค. 2569 01:30');
  });
});

describe('summarizeCataloging', () => {
  it('counts per day and per field', () => {
    const s = summarizeCataloging([
      row({ id: 1 }),
      row({ id: 2, created_at: '2026-12-01T20:00:00Z', faculty: null }),
      row({ id: 3, created_at: '2026-12-03T01:00:00Z', resource_type: 'วิทยานิพนธ์' }),
    ], 'created', 31);
    expect(s.total).toBe(3);
    expect(s.perDay).toEqual([{ name: '2026-12-01', count: 1 }, { name: '2026-12-02', count: 1 }, { name: '2026-12-03', count: 1 }]);
    expect(s.activeDays).toBe(3);
    expect(s.byResourceType[0]).toEqual({ name: 'สารนิพนธ์', count: 2 });
    expect(s.byFaculty).toContainEqual({ name: 'ไม่ได้ระบุ', count: 1 });
  });
  it('falls back to created_at for the updated basis', () => {
    const s = summarizeCataloging([row({ updated_at: '2026-12-05T02:00:00Z' }), row({ id: 2 })], 'updated', 10);
    expect(s.perDay.map((d) => d.name)).toEqual(['2026-12-01', '2026-12-05']);
  });
});

describe('catalogingCsv', () => {
  it('adds BOM, quotes and neutralises formulas', () => {
    const csv = catalogingCsv([row({ title_th: 'ก, ข', author: '=HYPERLINK()' })], 'created', 'https://x.test/');
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv).toContain('"ก, ข"');
    expect(csv).toContain("'=HYPERLINK()");
    expect(csv).toContain('https://x.test/thesis/1');
  });
});

describe('subject headings', () => {
  it('splits headings stored on one line with spaces', () => {
    expect(splitSubjectHeadings('สวนสาธารณะ -- วิจัย สวนสาธารณะในเมือง -- วิจัย สถานพักผ่อนหย่อนใจ -- วิจัย การจัดการภาครัฐและเอกชน -- วิจัย')).toEqual([
      'สวนสาธารณะ -- วิจัย', 'สวนสาธารณะในเมือง -- วิจัย', 'สถานพักผ่อนหย่อนใจ -- วิจัย', 'การจัดการภาครัฐและเอกชน -- วิจัย',
    ]);
  });
  it('keeps English headings and lines intact', () => {
    expect(splitSubjectHeadings('Public parks -- Research\nการจัดการ -- วิจัย')).toEqual(['Public parks -- Research', 'การจัดการ -- วิจัย']);
  });
  it('normalises separators', () => {
    expect(normalizeSubjectHeading('สวนสาธารณะ--วิจัย ---  กรุงเทพฯ')).toBe('สวนสาธารณะ -- วิจัย -- กรุงเทพฯ');
  });
});
