-- =====================================================================
-- Authority Control: กฎ "รูปแบบที่พบ (variant) → รูปแบบมาตรฐาน (preferred)"
-- สำหรับ สาขาวิชา, อาจารย์ที่ปรึกษา, ประเภททรัพยากร, ระดับการศึกษา
-- ต้องใช้ SUPABASE_SERVICE_ROLE_KEY (ตารางนี้ไม่เปิดให้ anon)
-- =====================================================================

create table if not exists public.authority_variants (
  id bigint generated always as identity primary key,
  field text not null check (field in ('major', 'advisor', 'resource_type', 'education_level')),
  variant text not null,
  preferred text not null,
  created_at timestamptz not null default now(),
  unique (field, variant)
);

alter table public.authority_variants enable row level security;
-- ไม่สร้าง policy: anon/authenticated อ่านเขียนไม่ได้, service_role ข้าม RLS

-- นับจำนวนรายการของแต่ละค่า (advisor รวม advisor_1..3)
create or replace function public.authority_value_counts(p_field text)
returns table (value text, n bigint)
language sql
stable
set search_path = public
as $$
  select v, count(*)::bigint
  from (
    select major as v from public.theses where p_field = 'major'
    union all select resource_type from public.theses where p_field = 'resource_type'
    union all select education_level from public.theses where p_field = 'education_level'
    union all select advisor_1 from public.theses where p_field = 'advisor'
    union all select advisor_2 from public.theses where p_field = 'advisor'
    union all select advisor_3 from public.theses where p_field = 'advisor'
  ) s
  where v is not null and btrim(v) <> ''
  group by v
  order by 2 desc, 1
$$;

-- รวมค่าหลายรูปแบบให้เป็นรูปแบบมาตรฐานเดียว (ทำในทรานแซกชันเดียว) คืนจำนวนช่องที่ถูกแก้
create or replace function public.authority_merge(p_field text, p_variants text[], p_preferred text)
returns integer
language plpgsql
set search_path = public
as $$
declare
  affected integer := 0;
  n integer;
begin
  if p_preferred is null or btrim(p_preferred) = '' then
    raise exception 'preferred value is required';
  end if;

  if p_field = 'major' then
    update public.theses set major = p_preferred where major = any (p_variants) and major is distinct from p_preferred;
    get diagnostics affected = row_count;
  elsif p_field = 'resource_type' then
    update public.theses set resource_type = p_preferred where resource_type = any (p_variants) and resource_type is distinct from p_preferred;
    get diagnostics affected = row_count;
  elsif p_field = 'education_level' then
    update public.theses set education_level = p_preferred where education_level = any (p_variants) and education_level is distinct from p_preferred;
    get diagnostics affected = row_count;
  elsif p_field = 'advisor' then
    update public.theses set advisor_1 = p_preferred where advisor_1 = any (p_variants) and advisor_1 is distinct from p_preferred;
    get diagnostics n = row_count; affected := affected + n;
    update public.theses set advisor_2 = p_preferred where advisor_2 = any (p_variants) and advisor_2 is distinct from p_preferred;
    get diagnostics n = row_count; affected := affected + n;
    update public.theses set advisor_3 = p_preferred where advisor_3 = any (p_variants) and advisor_3 is distinct from p_preferred;
    get diagnostics n = row_count; affected := affected + n;
  else
    raise exception 'invalid authority field: %', p_field;
  end if;

  insert into public.authority_variants (field, variant, preferred)
  select p_field, v, p_preferred
  from unnest(p_variants) as v
  where v is not null and v <> p_preferred
  on conflict (field, variant) do update set preferred = excluded.preferred;

  -- กฎเดิมที่ชี้ไปยังค่าที่เพิ่งถูกรวม ให้ชี้ไปยังรูปแบบมาตรฐานใหม่ (ไม่ให้เกิดกฎซ้อนกันเป็นทอดๆ)
  update public.authority_variants set preferred = p_preferred
  where field = p_field and preferred = any (p_variants) and preferred <> p_preferred;

  -- รูปแบบมาตรฐานต้องไม่เป็น variant ของค่าอื่น
  delete from public.authority_variants where field = p_field and variant = p_preferred;

  return affected;
end
$$;

revoke execute on function public.authority_value_counts(text) from public, anon, authenticated;
revoke execute on function public.authority_merge(text, text[], text) from public, anon, authenticated;
grant execute on function public.authority_value_counts(text) to service_role;
grant execute on function public.authority_merge(text, text[], text) to service_role;
