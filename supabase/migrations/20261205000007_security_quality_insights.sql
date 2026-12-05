-- 20261205000007_security_quality_insights.sql
-- 1) rate_limit_hit: จำกัดจำนวนคำขอร่วมกันทุกเซิร์ฟเวอร์ (เก็บเฉพาะ IP ที่ถูก hash แล้ว)
-- 2) search_logs + log_search: เก็บประวัติคำค้น (ไม่เก็บ IP/ข้อมูลผู้ใช้)
-- 3) search_suggestions: คำแนะนำระหว่างพิมพ์ (Autocomplete)
-- 4) search_log_summary: สรุปคำค้นยอดนิยม/ค้นไม่เจอ สำหรับหน้าแอดมิน
-- 5) Authority Control รองรับ "ประเภทการวิจัย" (research_type)
-- 6) แปลงปีที่พิมพ์ที่เป็น ค.ศ. (เช่น 2020) เป็น พ.ศ. (2563)
-- รันซ้ำได้ปลอดภัย

-- ---------------------------------------------------------------------------
-- 1) Rate limit
-- ---------------------------------------------------------------------------
create table if not exists public.rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  count integer not null default 0
);
alter table public.rate_limits enable row level security;
-- ไม่สร้าง policy: เข้าถึงได้ผ่านฟังก์ชันด้านล่างเท่านั้น

create or replace function public.rate_limit_hit(p_key text, p_window_seconds integer, p_max integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  c integer;
  win interval;
begin
  if p_key is null or length(p_key) = 0 or length(p_key) > 200 then
    raise exception 'invalid rate limit key';
  end if;
  win := make_interval(secs => greatest(1, least(coalesce(p_window_seconds, 60), 86400)));

  insert into public.rate_limits as r (key, window_start, count)
  values (p_key, now(), 1)
  on conflict (key) do update set
    count = case when r.window_start <= now() - win then 1 else r.count + 1 end,
    window_start = case when r.window_start <= now() - win then now() else r.window_start end
  returning r.count into c;

  -- ล้างรายการเก่าเป็นครั้งคราว
  if random() < 0.01 then
    delete from public.rate_limits where window_start < now() - interval '1 day';
  end if;

  return c <= greatest(1, coalesce(p_max, 1));
end
$$;

revoke execute on function public.rate_limit_hit(text, integer, integer) from public;
grant execute on function public.rate_limit_hit(text, integer, integer) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2) ประวัติคำค้น
-- ---------------------------------------------------------------------------
create table if not exists public.search_logs (
  id bigint generated always as identity primary key,
  search_id uuid unique,
  query text not null,
  normalized text not null,
  mode text,
  field text,
  result_count integer,
  created_at timestamptz not null default now()
);
create index if not exists search_logs_created_at_idx on public.search_logs (created_at desc);
create index if not exists search_logs_normalized_idx on public.search_logs (normalized text_pattern_ops);
alter table public.search_logs enable row level security;
-- ไม่สร้าง policy: anon อ่าน/เขียนตรงไม่ได้ ต้องผ่าน log_search

create or replace function public.log_search(
  p_search_id uuid, p_query text, p_mode text, p_field text, p_results integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  q text := btrim(regexp_replace(coalesce(p_query, ''), '\s+', ' ', 'g'));
begin
  if length(q) < 2 or length(q) > 200 then
    return;
  end if;
  insert into public.search_logs (search_id, query, normalized, mode, field, result_count)
  values (p_search_id, q, lower(q), left(p_mode, 20), left(p_field, 30), p_results)
  on conflict (search_id) do nothing;

  -- เก็บประวัติไว้ 1 ปี
  if random() < 0.001 then
    delete from public.search_logs where created_at < now() - interval '365 days';
  end if;
end
$$;

revoke execute on function public.log_search(uuid, text, text, text, integer) from public;
grant execute on function public.log_search(uuid, text, text, text, integer) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3) Autocomplete
--    แนะนำจาก: คำค้นยอดนิยมที่ค้นแล้วเจอ (ต้องมีคนค้นอย่างน้อย 2 ครั้ง เพื่อไม่เปิดเผยคำค้นเฉพาะบุคคล),
--    คำสืบค้น, ชื่อเรื่อง, สาขาวิชา, อาจารย์ที่ปรึกษา, ผู้แต่ง
-- ---------------------------------------------------------------------------
create or replace function public.search_suggestions(p_prefix text, p_limit integer default 8)
returns table (suggestion text, kind text, hits bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  q text := lower(btrim(regexp_replace(coalesce(p_prefix, ''), '\s+', ' ', 'g')));
  esc text;
  lim integer := greatest(1, least(coalesce(p_limit, 8), 20));
begin
  if length(q) < 2 or length(q) > 100 then
    return;
  end if;
  esc := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');

  return query
  with
  popular as (
    select mode() within group (order by l.query) as s, 'query'::text as k, count(*)::bigint as n
    from public.search_logs l
    where l.created_at > now() - interval '180 days'
      and coalesce(l.result_count, 0) > 0
      and (l.normalized like esc || '%' or l.normalized like '% ' || esc || '%')
    group by l.normalized
    having count(*) >= 2
  ),
  kw as (
    select btrim(k.v) as s, 'keyword'::text as k, count(*)::bigint as n
    from public.theses t,
      lateral regexp_split_to_table(t.keywords, '\s*[,;]\s*') as k(v)
    where t.keywords ilike '%' || esc || '%'
      and lower(btrim(k.v)) like '%' || esc || '%'
      and length(btrim(k.v)) between 2 and 120
    group by btrim(k.v)
  ),
  titles as (
    select t.title_th as s, 'title'::text as k, 1::bigint as n
    from public.theses t
    where t.title_th ilike '%' || esc || '%'
    limit 50
  ),
  majors as (
    select t.major as s, 'major'::text as k, count(*)::bigint as n
    from public.theses t
    where t.major ilike '%' || esc || '%'
    group by t.major
  ),
  people as (
    select v as s, k, count(*)::bigint as n
    from (
      select t.advisor_1 as v, 'advisor'::text as k from public.theses t where t.advisor_1 ilike '%' || esc || '%'
      union all select t.advisor_2, 'advisor' from public.theses t where t.advisor_2 ilike '%' || esc || '%'
      union all select t.advisor_3, 'advisor' from public.theses t where t.advisor_3 ilike '%' || esc || '%'
      union all select t.author, 'author' from public.theses t where t.author ilike '%' || esc || '%'
    ) p
    where v is not null and btrim(v) <> ''
    group by v, k
  ),
  allrows as (
    select * from popular
    union all select * from kw
    union all select * from titles
    union all select * from majors
    union all select * from people
  ),
  ranked as (
    select a.s, a.k, a.n,
      row_number() over (partition by lower(a.s) order by
        case a.k when 'query' then 0 when 'keyword' then 1 when 'major' then 2 when 'advisor' then 3 when 'author' then 4 else 5 end) as dup
    from allrows a
    where a.s is not null and btrim(a.s) <> ''
  )
  select r.s, r.k, r.n
  from ranked r
  where r.dup = 1
  order by
    (lower(r.s) like esc || '%') desc,
    case r.k when 'query' then 0 when 'keyword' then 1 when 'major' then 2 when 'advisor' then 3 when 'author' then 4 else 5 end,
    r.n desc,
    length(r.s)
  limit lim;
end
$$;

revoke execute on function public.search_suggestions(text, integer) from public;
grant execute on function public.search_suggestions(text, integer) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4) สรุปคำค้นสำหรับแอดมิน (service_role เท่านั้น)
-- ---------------------------------------------------------------------------
create or replace function public.search_log_summary(p_days integer default 30, p_limit integer default 50)
returns table (query text, searches bigint, zero_results bigint, avg_results numeric, last_searched timestamptz)
language sql
stable
set search_path = public
as $$
  select
    mode() within group (order by l.query),
    count(*)::bigint,
    count(*) filter (where coalesce(l.result_count, 0) = 0)::bigint,
    round(avg(l.result_count), 1),
    max(l.created_at)
  from public.search_logs l
  where l.created_at > now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 3650)))
  group by l.normalized
  order by count(*) desc, max(l.created_at) desc
  limit greatest(1, least(coalesce(p_limit, 50), 500))
$$;

revoke execute on function public.search_log_summary(integer, integer) from public, anon, authenticated;
grant execute on function public.search_log_summary(integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 5) Authority Control: เพิ่ม research_type
-- ---------------------------------------------------------------------------
-- ถ้ายังไม่ได้รัน migration 20261205000002 ให้สร้างตารางที่นี่เลย (โครงสร้างเดียวกัน)
create table if not exists public.authority_variants (
  id bigint generated always as identity primary key,
  field text not null,
  variant text not null,
  preferred text not null,
  created_at timestamptz not null default now(),
  unique (field, variant)
);
alter table public.authority_variants enable row level security;

do $$
declare
  con text;
begin
  for con in
    select c.conname from pg_constraint c
    where c.conrelid = 'public.authority_variants'::regclass and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%field%'
  loop
    execute format('alter table public.authority_variants drop constraint %I', con);
  end loop;
end $$;

alter table public.authority_variants
  add constraint authority_variants_field_check
  check (field in ('major', 'advisor', 'resource_type', 'education_level', 'research_type'));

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
    union all select research_type from public.theses where p_field = 'research_type'
    union all select advisor_1 from public.theses where p_field = 'advisor'
    union all select advisor_2 from public.theses where p_field = 'advisor'
    union all select advisor_3 from public.theses where p_field = 'advisor'
  ) s
  where v is not null and btrim(v) <> ''
  group by v
  order by 2 desc, 1
$$;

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
  elsif p_field = 'research_type' then
    update public.theses set research_type = p_preferred where research_type = any (p_variants) and research_type is distinct from p_preferred;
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

  update public.authority_variants set preferred = p_preferred
  where field = p_field and preferred = any (p_variants) and preferred <> p_preferred;

  delete from public.authority_variants where field = p_field and variant = p_preferred;

  return affected;
end
$$;

revoke execute on function public.authority_value_counts(text) from public, anon, authenticated;
revoke execute on function public.authority_merge(text, text[], text) from public, anon, authenticated;
grant execute on function public.authority_value_counts(text) to service_role;
grant execute on function public.authority_merge(text, text[], text) to service_role;

-- ---------------------------------------------------------------------------
-- 6) ปีที่พิมพ์: ค.ศ. → พ.ศ. (เฉพาะค่าที่เป็นตัวเลข 4 หลักช่วง 1900-2399 ล้วนๆ)
-- ---------------------------------------------------------------------------
do $$
declare
  col_type text;
  n integer := 0;
begin
  select data_type into col_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'theses' and column_name = 'publish_year';

  if col_type in ('text', 'character varying') then
    update public.theses
    set publish_year = (btrim(publish_year)::integer + 543)::text
    where btrim(publish_year) ~ '^(19|2[0-3])[0-9]{2}$';
    get diagnostics n = row_count;
  elsif col_type in ('integer', 'bigint', 'smallint', 'numeric') then
    execute 'update public.theses set publish_year = publish_year + 543 where publish_year between 1900 and 2399';
    get diagnostics n = row_count;
  end if;
  raise notice 'แปลงปี ค.ศ. เป็น พ.ศ. แล้ว % รายการ', n;
end $$;

-- ---------------------------------------------------------------------------
-- ผลลัพธ์ (SQL Editor แสดงผลเฉพาะคำสั่งสุดท้าย)
-- ---------------------------------------------------------------------------
select
  (select count(*) from public.theses where publish_year::text ~ '^(19|2[0-3])[0-9]{2}$') as remaining_ce_years,
  to_regprocedure('public.rate_limit_hit(text,integer,integer)') is not null as has_rate_limit,
  to_regprocedure('public.log_search(uuid,text,text,text,integer)') is not null as has_search_log,
  to_regprocedure('public.search_suggestions(text,integer)') is not null as has_suggestions;
