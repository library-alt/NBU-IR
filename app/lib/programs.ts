// app/lib/programs.ts
// หลักสูตร / สาขาวิชา / คณะ ของมหาวิทยาลัย (ฟังก์ชันล้วน ใช้ได้ทั้งเซิร์ฟเวอร์และเบราว์เซอร์)
// ค่าจริงเก็บในตาราง public.academic_programs (แก้ได้ที่เมนู "หลักสูตรและคณะ") — รายการด้านล่างใช้เมื่อยังไม่ได้รัน migration
import { parseDegree } from './degree';

export interface AcademicProgram {
  id?: number;
  /** ชื่อปริญญา เช่น ปรัชญาดุษฎีบัณฑิต */
  degree: string;
  /** สาขาวิชา เช่น การจัดการ */
  discipline: string;
  /** คณะ เช่น คณะบริหารธุรกิจ */
  faculty: string;
  /** ระดับการศึกษา (ปริญญาตรี / ระดับปริญญาโท / ระดับปริญญาเอก) */
  education_level?: string | null;
  active?: boolean;
}

const program = (degree: string, discipline: string, faculty: string, education_level: string): AcademicProgram =>
  ({ degree, discipline, faculty, education_level, active: true });

export const DEFAULT_PROGRAMS: AcademicProgram[] = [
  program('ปรัชญาดุษฎีบัณฑิต', 'การจัดการ', 'คณะบริหารธุรกิจ', 'ระดับปริญญาเอก'),
  program('ปรัชญาดุษฎีบัณฑิต', 'การบริหารการศึกษา', 'คณะศึกษาศาสตร์', 'ระดับปริญญาเอก'),
  program('ปรัชญาดุษฎีบัณฑิต', 'การพัฒนาธุรกิจและทุนมนุษย์', 'คณะศิลปศาสตร์', 'ระดับปริญญาเอก'),
  program('ปรัชญาดุษฎีบัณฑิต', 'ภาษาอังกฤษศึกษา', 'คณะศิลปศาสตร์', 'ระดับปริญญาเอก'),
  program('ปรัชญาดุษฎีบัณฑิต', 'รัฐศาสตร์', 'คณะรัฐศาสตร์', 'ระดับปริญญาเอก'),
  program('รัฐประศาสนศาสตรมหาบัณฑิต', 'การจัดการภาครัฐและเอกชน', 'คณะรัฐศาสตร์', 'ระดับปริญญาโท'),
  program('ศิลปศาสตรมหาบัณฑิต', 'การพัฒนาธุรกิจและทุนมนุษย์', 'คณะศิลปศาสตร์', 'ระดับปริญญาโท'),
  program('ศิลปศาสตรมหาบัณฑิต', 'ภาษาอังกฤษศึกษา', 'คณะศิลปศาสตร์', 'ระดับปริญญาโท'),
  program('บริหารธุรกิจมหาบัณฑิต', 'การจัดการ', 'คณะบริหารธุรกิจ', 'ระดับปริญญาโท'),
  program('ศึกษาศาสตรมหาบัณฑิต', 'การบริหารธุรกิจ', 'คณะศึกษาศาสตร์', 'ระดับปริญญาโท'),
  program('ศึกษาศาสตรมหาบัณฑิต', 'หลักสูตรและการสอน', 'คณะศึกษาศาสตร์', 'ระดับปริญญาโท'),
];

/** ชื่อเต็มที่เก็บในช่อง "หลักสูตร / สาขาวิชา" เช่น หลักสูตรปรัชญาดุษฎีบัณฑิต สาขาวิชาการจัดการ */
export function programLabel(p: Pick<AcademicProgram, 'degree' | 'discipline'>): string {
  return `หลักสูตร${p.degree.trim()}${p.discipline.trim() ? ` สาขาวิชา${p.discipline.trim()}` : ''}`;
}

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, '').trim();

/**
 * หาคณะจากชื่อหลักสูตร/สาขา:
 *  1) ปริญญา + สาขาตรงกัน (หรือสาขาขึ้นต้นเหมือนกัน เช่น "ภาษาอังกฤษ" ↔ "ภาษาอังกฤษศึกษา")
 *  2) ถ้าทุกหลักสูตรของปริญญานั้นอยู่คณะเดียวกัน ใช้คณะนั้น
 *  3) ไม่มีชื่อปริญญา: สาขาตรงกันและอยู่คณะเดียวกันทั้งหมด
 */
export function facultyForMajor(major: string | null | undefined, programs: readonly AcademicProgram[]): string | null {
  const { degree, discipline } = parseDegree(major);
  const list = programs.filter((p) => p.active !== false && p.faculty.trim());
  const only = (items: AcademicProgram[]) => {
    const faculties = Array.from(new Set(items.map((p) => p.faculty.trim())));
    return faculties.length === 1 ? faculties[0] : null;
  };
  const d = norm(discipline);
  const sameDiscipline = (p: AcademicProgram) => {
    const pd = norm(p.discipline);
    return Boolean(d && pd && (pd === d || pd.startsWith(d) || d.startsWith(pd)));
  };

  if (degree) {
    const byDegree = list.filter((p) => norm(p.degree) === norm(degree));
    const exact = byDegree.filter((p) => norm(p.discipline) === d);
    if (exact.length > 0) return only(exact);
    const close = byDegree.filter(sameDiscipline);
    if (close.length > 0 && only(close)) return only(close);
    return byDegree.length > 0 ? only(byDegree) : null;
  }
  return d ? only(list.filter(sameDiscipline)) : null;
}

/**
 * ปรับชื่อหลักสูตร/สาขาให้ตรงกับรายการหลักสูตรของมหาวิทยาลัย
 * เช่น AI แปลจากเล่มภาษาอังกฤษเป็น "หลักสูตรศิลปศาสตรมหาบัณฑิต สาขาวิชาภาษาอังกฤษ"
 * → "หลักสูตรศิลปศาสตรมหาบัณฑิต สาขาวิชาภาษาอังกฤษศึกษา" — ถ้าจับคู่ได้ไม่ชัด (0 หรือหลายหลักสูตร) คืนค่าเดิม
 */
export function canonicalMajor(major: string | null | undefined, programs: readonly AcademicProgram[]): string {
  const original = (major ?? '').trim();
  if (!original) return original;
  const { degree, discipline } = parseDegree(original);
  const d = norm(discipline);
  if (!d) return original;
  const list = programs.filter((p) => p.active !== false && p.discipline.trim());
  const close = (p: AcademicProgram) => {
    const pd = norm(p.discipline);
    return pd === d || pd.startsWith(d) || d.startsWith(pd);
  };
  const candidates = degree ? list.filter((p) => norm(p.degree) === norm(degree)) : list;
  const exact = candidates.filter((p) => norm(p.discipline) === d);
  const matches = exact.length > 0 ? exact : candidates.filter(close);
  return matches.length === 1 ? programLabel(matches[0]) : original;
}

/** รายชื่อคณะ (ไม่ซ้ำ) */
export function facultyOptions(programs: readonly AcademicProgram[]): string[] {
  return Array.from(new Set(programs.map((p) => p.faculty.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'th'));
}

/** ตัวเลือกช่อง "หลักสูตร / สาขาวิชา": หลักสูตรที่เปิดอยู่ + ค่าเพิ่มเติม (เช่น กลุ่มรายงานวิจัย) */
export function majorOptions(programs: readonly AcademicProgram[], extra: readonly string[] = []): string[] {
  return Array.from(new Set([...programs.filter((p) => p.active !== false).map(programLabel), ...extra]));
}
