// app/lib/oai/sets.ts
// ชุดข้อมูล (sets) สำหรับการเก็บเกี่ยวแบบเลือกได้ — setSpec ต้องเป็นอักษรละติน จึงแมปจากค่าภาษาไทย

export interface OaiSet {
  spec: string;
  name: string;
  column: 'resource_type' | 'education_level';
  /** pattern ของ ilike (PostgREST) */
  pattern: string;
  matches: (value: string) => boolean;
}

export const OAI_SETS: OaiSet[] = [
  { spec: 'thesis', name: 'วิทยานิพนธ์ (Theses)', column: 'resource_type', pattern: 'วิทยานิพนธ์', matches: (v) => v === 'วิทยานิพนธ์' },
  { spec: 'independent-study', name: 'สารนิพนธ์ (Independent Studies)', column: 'resource_type', pattern: 'สารนิพนธ์', matches: (v) => v === 'สารนิพนธ์' },
  { spec: 'research-report', name: 'รายงานวิจัย (Research Reports)', column: 'resource_type', pattern: 'รายงานวิจัย', matches: (v) => v === 'รายงานวิจัย' },
  { spec: 'conference-paper', name: 'บทความวิจัยการประชุมวิชาการ (Conference Papers)', column: 'resource_type', pattern: 'บทความวิจัย%', matches: (v) => v.startsWith('บทความวิจัย') },
  { spec: 'doctoral', name: 'ระดับปริญญาเอก (Doctoral)', column: 'education_level', pattern: '%เอก%', matches: (v) => v.includes('เอก') },
  { spec: 'masters', name: 'ระดับปริญญาโท (Master’s)', column: 'education_level', pattern: '%โท%', matches: (v) => v.includes('โท') },
  { spec: 'bachelors', name: 'ระดับปริญญาตรี (Bachelor’s)', column: 'education_level', pattern: '%ตรี%', matches: (v) => v.includes('ตรี') },
];

export function findSet(spec: string): OaiSet | undefined {
  return OAI_SETS.find((s) => s.spec === spec);
}

export function setSpecsFor(record: { resource_type?: string | null; education_level?: string | null }): string[] {
  return OAI_SETS.filter((s) => {
    const value = record[s.column];
    return value ? s.matches(value.trim()) : false;
  }).map((s) => s.spec);
}
