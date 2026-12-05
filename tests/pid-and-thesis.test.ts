import { describe, expect, it } from 'vitest';
import { dedupePairs, pairKey } from '../app/lib/duplicate-pairs';
import { doiUrl, formatPid, getPid, parsePid, persistentUrl } from '../app/lib/pid';
import { buildThesisEmbeddingText, cleanText, splitKeywords, splitPeople, toGregorianYear } from '../app/lib/thesis';

describe('PID', () => {
  it('formatPid / parsePid กลับไปกลับมาได้', () => {
    expect(formatPid(123)).toBe('NBU-IR-000123');
    expect(formatPid('1234567')).toBe('NBU-IR-1234567');
    expect(parsePid('NBU-IR-000123')).toBe('123');
    expect(parsePid('nbu-ir-000123')).toBe('123');
    expect(parsePid('NBU-IR-abc')).toBeNull();
    expect(parsePid('OTHER-1')).toBeNull();
  });

  it('ใช้ PID จากฐานข้อมูลก่อน ถ้าไม่มีจึงสร้างจาก id', () => {
    expect(getPid({ id: 5, pid: 'NBU-IR-CUSTOM' })).toBe('NBU-IR-CUSTOM');
    expect(getPid({ id: 5 })).toBe('NBU-IR-000005');
    expect(persistentUrl('https://ir.example.ac.th/', { id: 5 })).toBe('https://ir.example.ac.th/pid/NBU-IR-000005');
  });

  it('doiUrl รองรับหลายรูปแบบ และปฏิเสธค่าที่ไม่ใช่ DOI', () => {
    expect(doiUrl('10.1234/abc.1')).toBe('https://doi.org/10.1234/abc.1');
    expect(doiUrl('https://doi.org/10.1234/abc.1')).toBe('https://doi.org/10.1234/abc.1');
    expect(doiUrl('doi:10.1234/abc.1')).toBe('https://doi.org/10.1234/abc.1');
    expect(doiUrl('not a doi')).toBeNull();
    expect(doiUrl(null)).toBeNull();
  });
});

describe('thesis helpers', () => {
  it('cleanText', () => {
    expect(cleanText('  a\u200b\n b\t ')).toBe('a b');
    expect(cleanText('   ')).toBeNull();
    expect(cleanText(undefined)).toBeNull();
    expect(cleanText(2568)).toBe('2568');
  });

  it('splitPeople / splitKeywords', () => {
    expect(splitPeople('สมชาย ใจดี และ สมหญิง รักเรียน, John Smith and Jane Doe')).toEqual([
      'สมชาย ใจดี', 'สมหญิง รักเรียน', 'John Smith', 'Jane Doe',
    ]);
    expect(splitKeywords('a, b; a ,, c')).toEqual(['a', 'b', 'c']);
  });

  it('toGregorianYear', () => {
    expect(toGregorianYear('2568')).toBe(2025);
    expect(toGregorianYear('พ.ศ. 2560')).toBe(2017);
    expect(toGregorianYear('2020')).toBe(2020);
    expect(toGregorianYear('ม.ป.ป.')).toBeNull();
  });

  it('buildThesisEmbeddingText คงรูปแบบเดิม (ไม่ทำให้ embedding เดิมคลาดเคลื่อน)', () => {
    expect(buildThesisEmbeddingText({ title_th: 'T', major: 'M', resource_type: 'R', author: 'A', keywords: 'K', abstract_th: 'B' }))
      .toBe('ชื่อเรื่อง: T \nสาขาวิชา/ประเภท: M R\nผู้แต่ง: A \nคำสืบค้น: K \nบทคัดย่อ: B');
  });
});

describe('duplicate pairs', () => {
  it('รวมคู่ (a,b) กับ (b,a) และเก็บความคล้ายสูงสุด', () => {
    const pairs = dedupePairs([
      { id_a: '2', id_b: '1', similarity: 0.95 },
      { id_a: '1', id_b: '2', similarity: 0.96 },
      { id_a: '3', id_b: '3', similarity: 1 },
      { id_a: '4', id_b: '5', similarity: 0.99 },
    ]);
    expect(pairs).toEqual([
      { a: '4', b: '5', similarity: 0.99 },
      { a: '1', b: '2', similarity: 0.96 },
    ]);
    expect(pairKey('9', '10')).toBe(pairKey('10', '9'));
  });
});
