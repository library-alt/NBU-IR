import { describe, expect, it } from 'vitest';
import { boldSegments, formatSummary, summaryLines } from '../app/lib/summary-format';

const ONE_LINE = '### 📌 ที่มา ปัญหาการวิจัย - การศึกษานี้มุ่งเน้น - พบว่ามีปัญหา ### 🎯 วัตถุประสงค์การวิจัย 1. เพื่อศึกษาความท้าทาย 2. เพื่อศึกษากลยุทธ์ ### 🛠️ ระเบียบวิธีวิจัยเชิงลึก - **เครื่องมือ**: แบบสอบถาม (ค่า IOC อยู่ระหว่าง 0.60-1.00) ### 📊 ผลการวิจัย - ค่าเฉลี่ย 3.38 และ (3.92)';

describe('formatSummary', () => {
  it('splits a one-line summary into headings, bullets and numbered items', () => {
    expect(formatSummary(ONE_LINE)).toBe([
      '📌 ที่มา ปัญหาการวิจัย',
      '- การศึกษานี้มุ่งเน้น',
      '- พบว่ามีปัญหา',
      '',
      '🎯 วัตถุประสงค์การวิจัย',
      '1. เพื่อศึกษาความท้าทาย',
      '2. เพื่อศึกษากลยุทธ์',
      '',
      '🛠️ ระเบียบวิธีวิจัยเชิงลึก',
      '- **เครื่องมือ**: แบบสอบถาม (ค่า IOC อยู่ระหว่าง 0.60-1.00)',
      '',
      '📊 ผลการวิจัย',
      '- ค่าเฉลี่ย 3.38 และ (3.92)',
    ].join('\n'));
  });

  it('keeps an already formatted summary and is idempotent', () => {
    const good = '📌 **ที่มา**\n- ข้อหนึ่ง\n- ข้อสอง\n\n🎯 **วัตถุประสงค์**\n1. ศึกษา';
    expect(formatSummary(good)).toBe(good);
    expect(formatSummary(formatSummary(ONE_LINE))).toBe(formatSummary(ONE_LINE));
  });

  it('turns literal \\n into new lines', () => {
    expect(formatSummary('📌 ที่มา\\n- ข้อ')).toBe('📌 ที่มา\n- ข้อ');
  });
});

describe('summaryLines / boldSegments', () => {
  it('classifies lines and strips bold markers from headings', () => {
    const lines = summaryLines('📌 **ที่มา**\n- ข้อ\n1. ศึกษา');
    expect(lines).toEqual([
      { kind: 'heading', text: '📌 ที่มา' },
      { kind: 'bullet', text: 'ข้อ' },
      { kind: 'numbered', num: '1', text: 'ศึกษา' },
    ]);
  });

  it('splits bold segments', () => {
    expect(boldSegments('**ตัวแปรต้น**: กลยุทธ์')).toEqual([
      { text: 'ตัวแปรต้น', bold: true },
      { text: ': กลยุทธ์', bold: false },
    ]);
  });
});
