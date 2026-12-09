-- 20261209000012_english_only_titles.sql
-- งานวิจัยภาษาอังกฤษไม่มีชื่อเรื่องภาษาไทย: อนุญาตให้ title_th ว่างได้ เมื่อมี title_en
-- (รันซ้ำได้ ไม่แตะข้อมูลเดิม)

alter table public.theses alter column title_th drop not null;

-- ต้องมีชื่อเรื่องอย่างน้อย 1 ภาษา
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'theses_has_title' and conrelid = 'public.theses'::regclass
  ) then
    alter table public.theses
      add constraint theses_has_title
      check (coalesce(nullif(btrim(title_th), ''), nullif(btrim(title_en), '')) is not null) not valid;
  end if;
end $$;
