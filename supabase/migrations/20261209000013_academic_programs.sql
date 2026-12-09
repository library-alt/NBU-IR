-- 20261209000013_academic_programs.sql
-- หลักสูตร / สาขาวิชา / คณะ (แก้ได้ที่เมนูแอดมิน "หลักสูตรและคณะ") + เติมคณะให้รายการเดิม
-- รันซ้ำได้

create table if not exists public.academic_programs (
  id bigint generated always as identity primary key,
  degree text not null,
  discipline text not null default '',
  faculty text not null,
  education_level text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (degree, discipline)
);

alter table public.academic_programs enable row level security;
-- ไม่สร้าง policy: แก้ไข/อ่านผ่าน API ของแอดมิน (service_role) เท่านั้น

insert into public.academic_programs (degree, discipline, faculty, education_level) values
  ('ปรัชญาดุษฎีบัณฑิต', 'การจัดการ', 'คณะบริหารธุรกิจ', 'ระดับปริญญาเอก'),
  ('ปรัชญาดุษฎีบัณฑิต', 'การบริหารการศึกษา', 'คณะศึกษาศาสตร์', 'ระดับปริญญาเอก'),
  ('ปรัชญาดุษฎีบัณฑิต', 'การพัฒนาธุรกิจและทุนมนุษย์', 'คณะศิลปศาสตร์', 'ระดับปริญญาเอก'),
  ('ปรัชญาดุษฎีบัณฑิต', 'ภาษาอังกฤษศึกษา', 'คณะศิลปศาสตร์', 'ระดับปริญญาเอก'),
  ('ปรัชญาดุษฎีบัณฑิต', 'รัฐศาสตร์', 'คณะรัฐศาสตร์', 'ระดับปริญญาเอก'),
  ('รัฐประศาสนศาสตรมหาบัณฑิต', 'การจัดการภาครัฐและเอกชน', 'คณะรัฐศาสตร์', 'ระดับปริญญาโท'),
  ('ศิลปศาสตรมหาบัณฑิต', 'การพัฒนาธุรกิจและทุนมนุษย์', 'คณะศิลปศาสตร์', 'ระดับปริญญาโท'),
  ('ศิลปศาสตรมหาบัณฑิต', 'ภาษาอังกฤษศึกษา', 'คณะศิลปศาสตร์', 'ระดับปริญญาโท'),
  ('บริหารธุรกิจมหาบัณฑิต', 'การจัดการ', 'คณะบริหารธุรกิจ', 'ระดับปริญญาโท'),
  ('ศึกษาศาสตรมหาบัณฑิต', 'การบริหารธุรกิจ', 'คณะศึกษาศาสตร์', 'ระดับปริญญาโท'),
  ('ศึกษาศาสตรมหาบัณฑิต', 'หลักสูตรและการสอน', 'คณะศึกษาศาสตร์', 'ระดับปริญญาโท')
on conflict (degree, discipline) do nothing;

-- เติมคณะให้รายการเดิมที่ยังว่าง: ชื่อหลักสูตรตรงกัน (ปริญญา + สาขา)
update public.theses t
set faculty = p.faculty
from public.academic_programs p
where (t.faculty is null or btrim(t.faculty) = '')
  and regexp_replace(t.major, '\s+', '', 'g') = regexp_replace('หลักสูตร' || p.degree || 'สาขาวิชา' || p.discipline, '\s+', '', 'g');
