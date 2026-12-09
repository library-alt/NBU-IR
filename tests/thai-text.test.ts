import { describe, expect, it } from 'vitest';
import { cleanAndRepairThaiText } from '../app/utils/thaiText';

describe('cleanAndRepairThaiText (sara am / spaces from PDF)', () => {
  it('joins nikhahit + sara aa even with a space between', () => {
    expect(cleanAndRepairThaiText('จํ านวน')).toBe('จำนวน');
    expect(cleanAndRepairThaiText('น้ํา')).toBe('น้ำ');
    expect(cleanAndRepairThaiText('นํ ้ า')).toBe('น้ำ');
  });

  it('removes a space inserted before sara am', () => {
    expect(cleanAndRepairThaiText('จ ำนวน 384 คน')).toBe('จำนวน 384 คน');
  });

  it('repairs common words whose sara am was lost', () => {
    expect(cleanAndRepairThaiText('สังกัดสานักงานเขตพื้นที่การศึกษา')).toBe('สังกัดสำนักงานเขตพื้นที่การศึกษา');
    expect(cleanAndRepairThaiText('การทางานและนาเสนอ')).toBe('การทำงานและนำเสนอ');
  });

  it('does not touch correct words', () => {
    const ok = 'หน้าที่ อย่างไร ต่างกัน ทางการ การไร่ เส้นทาง';
    expect(cleanAndRepairThaiText(ok)).toBe(ok);
  });
});
