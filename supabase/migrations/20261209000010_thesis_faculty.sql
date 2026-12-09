-- 20261209000010_thesis_faculty.sql
-- เพิ่มช่อง "คณะ" ให้วิทยานิพนธ์/งานวิจัย (ใช้กรอก Faculty ใน ThaiLIS/TDC)
-- หลักสูตร ชื่อปริญญา และสาขาวิชา ใช้ข้อมูลจากช่อง major เดิม (เช่น "หลักสูตร...มหาบัณฑิต สาขาวิชา...")

alter table public.theses add column if not exists faculty text;

comment on column public.theses.faculty is 'คณะ/หน่วยงานที่ดูแลหลักสูตร';

-- ใส่คณะให้ทุกเล่มของหลักสูตรเดียวกันในครั้งเดียว (แก้ชื่อคณะ/หลักสูตรตามจริงก่อนรัน):
-- update public.theses set faculty = 'ชื่อคณะ' where major like 'หลักสูตรบริหารธุรกิจมหาบัณฑิต%' and (faculty is null or faculty = '');
