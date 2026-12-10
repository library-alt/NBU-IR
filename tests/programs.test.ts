import { describe, expect, it } from 'vitest';
import { DEFAULT_PROGRAMS, canonicalMajor, facultyForMajor, facultyOptions, majorOptions, programLabel } from '../app/lib/programs';

const f = (major: string) => facultyForMajor(major, DEFAULT_PROGRAMS);

describe('หลักสูตร → คณะ', () => {
  it('ตรงทั้งปริญญาและสาขา', () => {
    expect(f('หลักสูตรปรัชญาดุษฎีบัณฑิต สาขาวิชาการจัดการ')).toBe('คณะบริหารธุรกิจ');
    expect(f('หลักสูตรปรัชญาดุษฎีบัณฑิต สาขาวิชาการบริหารการศึกษา')).toBe('คณะศึกษาศาสตร์');
    expect(f('หลักสูตรปรัชญาดุษฎีบัณฑิต สาขาวิชารัฐศาสตร์')).toBe('คณะรัฐศาสตร์');
    expect(f('หลักสูตรรัฐประศาสนศาสตรมหาบัณฑิต สาขาวิชาการจัดการภาครัฐและเอกชน')).toBe('คณะรัฐศาสตร์');
    expect(f('หลักสูตรบริหารธุรกิจมหาบัณฑิต สาขาวิชาการจัดการ')).toBe('คณะบริหารธุรกิจ');
    expect(f('หลักสูตรศึกษาศาสตรมหาบัณฑิต สาขาวิชาหลักสูตรและการสอน')).toBe('คณะศึกษาศาสตร์');
  });

  it('สาขาเขียนสั้น/ยาวต่างกัน หรือปริญญาเดียวกันอยู่คณะเดียว', () => {
    expect(f('หลักสูตรศิลปศาสตรมหาบัณฑิต สาขาวิชาภาษาอังกฤษ')).toBe('คณะศิลปศาสตร์');
    expect(f('หลักสูตรศึกษาศาสตรมหาบัณฑิต สาขาวิชาการบริหารการศึกษา')).toBe('คณะศึกษาศาสตร์');
    expect(f('บริหารธุรกิจมหาบัณฑิต')).toBe('คณะบริหารธุรกิจ');
  });

  it('ปริญญาที่อยู่หลายคณะและสาขาไม่ตรง → ไม่เดา', () => {
    expect(f('หลักสูตรปรัชญาดุษฎีบัณฑิต สาขาวิชาวิทยาการคอมพิวเตอร์')).toBeNull();
    expect(f('รายงานวิจัย')).toBeNull();
    expect(f('')).toBeNull();
  });

  it('หลักสูตรที่ปิดใช้ไม่ถูกนำมาจับคู่', () => {
    const list = [{ ...DEFAULT_PROGRAMS[0], active: false }];
    expect(facultyForMajor('หลักสูตรปรัชญาดุษฎีบัณฑิต สาขาวิชาการจัดการ', list)).toBeNull();
  });

  it('ชื่อเต็มและตัวเลือก', () => {
    expect(programLabel({ degree: 'บริหารธุรกิจมหาบัณฑิต', discipline: 'การจัดการ' })).toBe('หลักสูตรบริหารธุรกิจมหาบัณฑิต สาขาวิชาการจัดการ');
    expect(facultyOptions(DEFAULT_PROGRAMS)).toHaveLength(4);
    expect(majorOptions(DEFAULT_PROGRAMS, ['รายงานวิจัย'])).toContain('รายงานวิจัย');
  });
});

describe('canonicalMajor', () => {
  it('completes a shortened discipline to the official program name', () => {
    expect(canonicalMajor('หลักสูตรศิลปศาสตรมหาบัณฑิต สาขาวิชาภาษาอังกฤษ', DEFAULT_PROGRAMS)).toBe('หลักสูตรศิลปศาสตรมหาบัณฑิต สาขาวิชาภาษาอังกฤษศึกษา');
    expect(canonicalMajor('ศิลปศาสตรมหาบัณฑิต สาขาภาษาอังกฤษศึกษา', DEFAULT_PROGRAMS)).toBe('หลักสูตรศิลปศาสตรมหาบัณฑิต สาขาวิชาภาษาอังกฤษศึกษา');
  });

  it('keeps the value when nothing or several programs match', () => {
    expect(canonicalMajor('ภาษาอังกฤษ', DEFAULT_PROGRAMS)).toBe('ภาษาอังกฤษ');
    expect(canonicalMajor('หลักสูตรนิติศาสตรมหาบัณฑิต สาขาวิชากฎหมาย', DEFAULT_PROGRAMS)).toBe('หลักสูตรนิติศาสตรมหาบัณฑิต สาขาวิชากฎหมาย');
    expect(canonicalMajor('', DEFAULT_PROGRAMS)).toBe('');
  });
});
