import { describe, expect, it } from 'vitest';
import { addSubjectHeading, hasSubjectHeading, initialSubjectQuery, parseSubjectHeadingResponse, subjectHeadingSearchUrl } from '../app/lib/subject-headings';

const apiBody = {
  api_version: '1',
  query: 'มลพิษ',
  mode: 'all',
  mode_used: 'keyword',
  has_more: true,
  results: [
    { id: 11, thai_heading: 'มลพิษ', english_heading: 'Pollution', similarity: 1, exact: true, source: 'LC', used_count: 5 },
    { id: '12', thai_heading: '  มลพิษ   ทางอากาศ ', english_heading: null, similarity: 0.912, exact: false, source: null, used_count: null },
    { id: 13, thai_heading: null, english_heading: '', similarity: 0.5 },
  ],
};

describe('ค้นหัวเรื่อง (Smart Subject Finder)', () => {
  it('สร้าง URL ค้นหาพร้อม encode คำค้นภาษาไทย', () => {
    const url = new URL(subjectHeadingSearchUrl('https://subjectheading.vercel.app', 'มลพิษ & ขยะ', 'keyword', 20));
    expect(url.pathname).toBe('/api/search');
    expect(url.searchParams.get('q')).toBe('มลพิษ & ขยะ');
    expect(url.searchParams.get('mode')).toBe('keyword');
    expect(url.searchParams.get('limit')).toBe('20');
  });

  it('แปลงคำตอบ API: id เป็นข้อความ, จัดช่องว่าง, ตัดรายการที่ไม่มีชื่อหัวเรื่อง, บอกโหมดที่ใช้จริง', () => {
    const r = parseSubjectHeadingResponse(apiBody);
    expect(r.mode).toBe('all');
    expect(r.modeUsed).toBe('keyword');
    expect(r.hasMore).toBe(true);
    expect(r.results).toHaveLength(2);
    expect(r.results[0]).toEqual({ id: '11', thai: 'มลพิษ', english: 'Pollution', similarity: 1, exact: true, source: 'LC', usedCount: 5 });
    expect(r.results[1]).toMatchObject({ id: '12', thai: 'มลพิษ ทางอากาศ', english: null, exact: false, source: null, usedCount: 0 });
  });

  it('ไม่มี mode_used (API รุ่นเก่า) ถือว่าใช้โหมดที่ขอ', () => {
    const withoutModeUsed: Record<string, unknown> = { ...apiBody };
    delete withoutModeUsed.mode_used;
    expect(parseSubjectHeadingResponse(withoutModeUsed).modeUsed).toBe('all');
  });

  it('คำตอบรูปแบบอื่นโยน error', () => {
    expect(() => parseSubjectHeadingResponse({ error: { code: 'rate_limited' } })).toThrow();
    expect(() => parseSubjectHeadingResponse(null)).toThrow();
  });

  it('เพิ่มหัวเรื่องเป็นบรรทัดใหม่ ไม่ซ้ำของเดิม', () => {
    expect(addSubjectHeading('', 'มลพิษ')).toBe('มลพิษ');
    expect(addSubjectHeading(null, 'มลพิษ')).toBe('มลพิษ');
    expect(addSubjectHeading('การจัดการ -- วิจัย', ' มลพิษ  ทางอากาศ ')).toBe('การจัดการ -- วิจัย\nมลพิษ ทางอากาศ');
    expect(addSubjectHeading('มลพิษ\nการจัดการ', 'มลพิษ')).toBe('มลพิษ\nการจัดการ');
    expect(addSubjectHeading('มลพิษ', '   ')).toBe('มลพิษ');
  });

  it('ตรวจว่าหัวเรื่องอยู่ในช่องแล้วหรือยัง', () => {
    expect(hasSubjectHeading('การจัดการ -- วิจัย\nมลพิษ', 'มลพิษ')).toBe(true);
    expect(hasSubjectHeading('การจัดการ', 'มลพิษ')).toBe(false);
    expect(hasSubjectHeading('มลพิษ', null)).toBe(false);
  });

  it('คำค้นตั้งต้น: คำสืบค้นคำแรก ถ้าไม่มีใช้ชื่อเรื่อง', () => {
    expect(initialSubjectQuery('มลพิษ, ขยะ, สิ่งแวดล้อม', 'ชื่อเรื่อง')).toBe('มลพิษ');
    expect(initialSubjectQuery('ก, การจัดการขยะ', 'ชื่อเรื่อง')).toBe('การจัดการขยะ');
    expect(initialSubjectQuery('', '  การศึกษา  ปัญหามลพิษ ')).toBe('การศึกษา ปัญหามลพิษ');
    expect(initialSubjectQuery(null, null)).toBe('');
    expect(initialSubjectQuery(undefined, 'ก'.repeat(400))).toHaveLength(300);
  });
});
