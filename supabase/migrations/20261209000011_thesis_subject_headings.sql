-- 20261209000011_thesis_subject_headings.sql
-- เพิ่มช่อง "หัวเรื่องภาษาไทย" (Thai Subject Heading) — บรรทัดละ 1 หัวเรื่อง
-- ส่งออกเป็น MARC 650 _7 $a แบบเดียวกับ ThaiLIS/TDC (TDC แมปเป็น DC.Subject.ThaSH)
-- ตัวอย่าง: มวย -- การบริหาร -- วิจัย

alter table public.theses add column if not exists subject_headings text;

comment on column public.theses.subject_headings is 'หัวเรื่องภาษาไทย บรรทัดละ 1 หัวเรื่อง (MARC 650)';
