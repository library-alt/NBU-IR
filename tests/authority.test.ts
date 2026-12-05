import { describe, expect, it } from 'vitest';
import { boundedLevenshtein, clusterAuthorityValues, diceSimilarity } from '../app/lib/authority/cluster';
import {
  authorityKey, buildAuthorityLookup, cleanAuthorityValue, resolveAuthority, stripPersonTitles,
} from '../app/lib/authority/normalize';

describe('stripPersonTitles', () => {
  it.each([
    ['ผศ.ดร. สมชาย ใจดี', 'สมชาย ใจดี'],
    ['รองศาสตราจารย์ ดร.สมหญิง รักเรียน', 'สมหญิง รักเรียน'],
    ['ผู้ช่วยศาสตราจารย์สมศักดิ์ มั่นคง', 'สมศักดิ์ มั่นคง'],
    ['นางสาวมาลี สวยงาม', 'มาลี สวยงาม'],
    ['อ.ดร. วิชัย ทองดี', 'วิชัย ทองดี'],
    ['Assoc. Prof. Dr. John Smith', 'John Smith'],
    ['สมชาย ใจดี', 'สมชาย ใจดี'],
  ])('%s → %s', (input, expected) => {
    expect(stripPersonTitles(input)).toBe(expected);
  });

  it('ไม่ตัดจนเหลือค่าว่าง', () => {
    expect(stripPersonTitles('อาจารย์')).toBe('อาจารย์');
  });
});

describe('authorityKey', () => {
  it('ไม่สนช่องว่าง วรรคตอน และตัวพิมพ์', () => {
    expect(authorityKey('major', 'สาขาวิชา  การจัดการ')).toBe(authorityKey('major', 'สาขาวิชาการจัดการ'));
    expect(authorityKey('major', 'Management.')).toBe(authorityKey('major', 'management'));
  });

  it('สระอำที่พิมพ์แยก (ํ + า) เท่ากับ ำ', () => {
    expect(authorityKey('major', 'การจัดกําลัง')).toBe(authorityKey('major', 'การจัดกำลัง'));
  });

  it('อาจารย์ที่ปรึกษา: ตัดคำนำหน้าก่อนเทียบ', () => {
    expect(authorityKey('advisor', 'ผศ.ดร. สมชาย ใจดี')).toBe(authorityKey('advisor', 'สมชาย  ใจดี'));
  });

  it('สาขาวิชา: ไม่ตัดคำนำหน้าชื่อ', () => {
    expect(cleanAuthorityValue('major', 'อ. สาขา')).toBe('อ. สาขา');
  });
});

describe('resolveAuthority', () => {
  const lookup = buildAuthorityLookup([
    { field: 'major', variant: 'สาขาวิชา การจัดการ', preferred: 'หลักสูตรบริหารธุรกิจมหาบัณฑิต สาขาวิชาการจัดการ' },
    { field: 'advisor', variant: 'สมชาย ใจดี', preferred: 'สมชาย ใจดีมาก' },
  ]);

  it('แปลง variant เป็นรูปแบบมาตรฐาน (รวมที่ต่างกันแค่ช่องว่าง)', () => {
    expect(resolveAuthority(lookup, 'major', 'สาขาวิชาการจัดการ')).toBe('หลักสูตรบริหารธุรกิจมหาบัณฑิต สาขาวิชาการจัดการ');
    expect(resolveAuthority(lookup, 'advisor', 'รศ.ดร.สมชาย  ใจดี')).toBe('สมชาย ใจดีมาก');
  });

  it('ไม่มีกฎ: คืนค่าที่ล้างแล้ว / null เมื่อว่าง', () => {
    expect(resolveAuthority(lookup, 'major', '  สาขาอื่น  ')).toBe('สาขาอื่น');
    expect(resolveAuthority(lookup, 'advisor', 'ผศ. ใหม่ ใจดี')).toBe('ใหม่ ใจดี');
    expect(resolveAuthority(lookup, 'major', '   ')).toBeNull();
    expect(resolveAuthority(lookup, 'major', null)).toBeNull();
  });

  it('กฎของช่องหนึ่งไม่กระทบอีกช่อง', () => {
    expect(resolveAuthority(lookup, 'resource_type', 'สาขาวิชา การจัดการ')).toBe('สาขาวิชา การจัดการ');
  });
});

describe('similarity helpers', () => {
  it('diceSimilarity', () => {
    expect(diceSimilarity('abc', 'abc')).toBe(1);
    expect(diceSimilarity('night', 'nacht')).toBeCloseTo(0.25);
    expect(diceSimilarity('a', 'b')).toBe(0);
  });

  it('boundedLevenshtein', () => {
    expect(boundedLevenshtein('kitten', 'sitten', 1)).toBe(1);
    expect(boundedLevenshtein('kitten', 'sitting', 1)).toBe(2);
    expect(boundedLevenshtein('abc', 'abcdef', 1)).toBe(2);
  });
});

describe('clusterAuthorityValues', () => {
  it('จับกลุ่มค่าที่ต่างกันแค่ช่องว่าง (exact) และสะกดผิด 1 ตัว (fuzzy)', () => {
    const clusters = clusterAuthorityValues('advisor', [
      { value: 'สมชาย ใจดี', count: 10 },
      { value: 'ผศ.ดร. สมชาย ใจดี', count: 2 },
      { value: 'สมชาย  ใจดี', count: 1 },
      { value: 'สมหญิง รักเรียน', count: 5 },
      { value: 'สมหญิง รักเรียบ', count: 1 },
      { value: 'วิชัย ทองดี', count: 3 },
    ]);
    expect(clusters).toHaveLength(2);
    const [first, second] = clusters;
    expect(first.kind).toBe('exact');
    expect(first.suggested).toBe('สมชาย ใจดี');
    expect(first.members.map((m) => m.value).sort()).toEqual(['ผศ.ดร. สมชาย ใจดี', 'สมชาย  ใจดี', 'สมชาย ใจดี'].sort());
    expect(second.kind).toBe('fuzzy');
    expect(second.suggested).toBe('สมหญิง รักเรียน');
  });

  it('threshold = 1 ปิดการจับกลุ่มแบบคล้ายกัน', () => {
    const clusters = clusterAuthorityValues('advisor', [
      { value: 'สมหญิง รักเรียน', count: 5 },
      { value: 'สมหญิง รักเรียบ', count: 1 },
    ], 1);
    expect(clusters).toHaveLength(0);
  });

  it('ค่าที่ต่างกันชัดเจนไม่ถูกรวม', () => {
    const clusters = clusterAuthorityValues('major', [
      { value: 'หลักสูตรศึกษาศาสตรมหาบัณฑิต สาขาวิชาการบริหารการศึกษา', count: 50 },
      { value: 'หลักสูตรศึกษาศาสตรมหาบัณฑิต สาขาวิชาหลักสูตรและการสอน', count: 40 },
    ]);
    expect(clusters).toHaveLength(0);
  });
});
