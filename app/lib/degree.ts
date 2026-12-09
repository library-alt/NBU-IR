// app/lib/degree.ts
// แยกชื่อปริญญาและสาขาวิชาจากชื่อหลักสูตร (ฟังก์ชันล้วน ใช้ได้ทั้งเซิร์ฟเวอร์และเบราว์เซอร์)

/** แยก "หลักสูตรปรัชญาดุษฎีบัณฑิต สาขาวิชาการจัดการ" → ชื่อปริญญา + สาขาวิชา */
export function parseDegree(major: string | null | undefined): { degree: string | null; discipline: string | null } {
  const m = (major ?? '').replace(/\s+/g, ' ').trim();
  if (!m) return { degree: null, discipline: null };
  const full = m.match(/^(?:หลักสูตร)?\s*(\S+บัณฑิต)\s*(?:สาขาวิชา|สาขา)\s*(.+)$/);
  if (full) return { degree: full[1], discipline: full[2].trim() };
  const degreeOnly = m.match(/^(?:หลักสูตร)?\s*(\S+บัณฑิต)$/);
  if (degreeOnly) return { degree: degreeOnly[1], discipline: null };
  return { degree: null, discipline: m.replace(/^(?:หลักสูตร|สาขาวิชา|สาขา)\s*/, '') || null };
}
