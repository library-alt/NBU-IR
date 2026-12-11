import { describe, expect, it } from 'vitest';
import { buildCondition, notColumnsForField, parseBooleanQuery, toIlikePattern } from '../app/lib/search-query';

describe('toIlikePattern', () => {
  it('ตัดอักขระที่ทำให้ตัวกรอง PostgREST เสีย และแปลงช่องว่างเป็น %', () => {
    expect(toIlikePattern(' การ "จัดการ", (ภาครัฐ) ')).toBe('%การ%จัดการ%ภาครัฐ%');
    expect(toIlikePattern("a'b\\c")).toBe('%abc%');
  });
  it('คำค้นว่างคืน null', () => {
    expect(toIlikePattern('  ,() ')).toBeNull();
  });
});

describe('buildCondition', () => {
  it('ค้นหาหลายคอลัมน์ตามช่องค้นหา', () => {
    expect(buildCondition('title', 'ภาวะผู้นำ')).toBe('title_th.ilike.%ภาวะผู้นำ%,title_en.ilike.%ภาวะผู้นำ%');
    expect(buildCondition('subject', 'มลพิษทางอากาศ -- การจัดการ')).toBe('subject_headings.ilike.%มลพิษทางอากาศ%--%การจัดการ%');
    expect(buildCondition('all', 'x')).toContain('subject_headings.ilike.%x%');
    expect(buildCondition('advisor', 'สมชาย')).toBe('advisor_1.ilike.%สมชาย%,advisor_2.ilike.%สมชาย%,advisor_3.ilike.%สมชาย%');
  });
  it('ช่องที่ไม่รู้จักใช้ "ทุกช่อง"', () => {
    expect(buildCondition('unknown', 'x')).toBe(buildCondition('all', 'x'));
    expect(buildCondition('all', 'x')).toContain('call_number.ilike.%x%');
  });
  it('NOT ใช้คอลัมน์ตามพฤติกรรมเดิม', () => {
    expect(notColumnsForField('title')).toEqual(['title_th', 'title_en']);
    expect(notColumnsForField('keyword')).toEqual(['title_th', 'keywords']);
  });
});

describe('parseBooleanQuery', () => {
  it('AND แยกกลุ่ม, OR อยู่ในกลุ่ม', () => {
    expect(parseBooleanQuery('ภาวะผู้นำ AND (ครู OR โรงเรียน)')).toEqual([['ภาวะผู้นำ'], ['ครู', 'โรงเรียน']]);
    expect(parseBooleanQuery('a and b or c')).toEqual([['a'], ['b', 'c']]);
    expect(parseBooleanQuery('   ')).toEqual([]);
  });
});
