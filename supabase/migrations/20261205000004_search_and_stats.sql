-- 20261205000004_search_and_stats.sql
-- 1) Trigram index ให้การค้นหาแบบ ilike '%คำ%' ไม่ต้องสแกนทั้งตาราง
-- 2) increment_thesis_stat: บวกยอดวิว/ดาวน์โหลดแบบ atomic + บันทึก usage_logs ในคำสั่งเดียว
-- 3) thesis_import_stats: สรุปสถิติการนำเข้าด้วย GROUP BY ในฐานข้อมูล
-- รันซ้ำได้ปลอดภัย

-- ---------------------------------------------------------------------------
-- 1) pg_trgm GIN indexes
-- ---------------------------------------------------------------------------
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

do $$
declare
  trgm_schema text;
  col text;
begin
  select n.nspname into trgm_schema
  from pg_extension e join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pg_trgm';

  foreach col in array array[
    'title_th', 'title_en', 'author', 'keywords', 'major',
    'advisor_1', 'advisor_2', 'advisor_3', 'call_number', 'resource_type'
  ] loop
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'theses' and column_name = col
        and data_type in ('text', 'character varying')
    ) then
      execute format(
        'create index if not exists %I on public.theses using gin (%I %I.gin_trgm_ops)',
        'theses_' || col || '_trgm_idx', col, trgm_schema
      );
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 2) increment_thesis_stat(p_id, p_type)
--    สร้างด้วย dynamic SQL เพื่อให้ชนิดของ p_id ตรงกับ theses.id (bigint / uuid / ...) และใช้ index ได้
-- ---------------------------------------------------------------------------
do $$
declare
  id_type text;
  log_type text;
  log_stmt text := '';
begin
  select format_type(a.atttypid, a.atttypmod) into id_type
  from pg_attribute a
  where a.attrelid = 'public.theses'::regclass and a.attname = 'id' and not a.attisdropped;

  select format_type(a.atttypid, a.atttypmod) into log_type
  from pg_attribute a
  where a.attrelid = to_regclass('public.usage_logs') and a.attname = 'thesis_id' and not a.attisdropped;

  if log_type is not null then
    log_stmt := format('insert into public.usage_logs (thesis_id, action_type) values (p_id::%s, p_type);', log_type);
  end if;

  execute format($fn$
    create or replace function public.increment_thesis_stat(p_id %1$s, p_type text)
    returns bigint
    language plpgsql
    security definer
    set search_path = public
    as $body$
    declare
      v_count bigint;
    begin
      if p_type = 'view' then
        update public.theses set view_count = coalesce(view_count, 0) + 1
        where id = p_id returning view_count into v_count;
      elsif p_type = 'download' then
        update public.theses set download_count = coalesce(download_count, 0) + 1
        where id = p_id returning download_count into v_count;
      else
        raise exception 'invalid stat type: %%', p_type using errcode = '22023';
      end if;

      if v_count is null then
        return null; -- ไม่พบรายการ: ไม่บันทึก log
      end if;
      %2$s
      return v_count;
    end
    $body$
  $fn$, id_type, log_stmt);

  execute format('revoke all on function public.increment_thesis_stat(%s, text) from public', id_type);
  execute format('grant execute on function public.increment_thesis_stat(%s, text) to anon, authenticated, service_role', id_type);
end $$;

-- ---------------------------------------------------------------------------
-- 3) thesis_import_stats(p_start, p_end)
--    dimension = 'resource_type' | 'major' | 'total'
-- ---------------------------------------------------------------------------
create or replace function public.thesis_import_stats(
  p_start timestamptz default null,
  p_end timestamptz default null
)
returns table (dimension text, name text, n bigint)
language sql
stable
security definer
set search_path = public
as $$
  with t as (
    select
      coalesce(nullif(btrim(resource_type), ''), 'ไม่ได้ระบุ') as rt,
      coalesce(nullif(btrim(major), ''), 'ไม่ได้ระบุ') as mj
    from public.theses
    where (p_start is null or created_at >= p_start)
      and (p_end is null or created_at <= p_end)
  )
  select 'resource_type', rt, count(*) from t group by rt
  union all
  select 'major', mj, count(*) from t group by mj
  union all
  select 'total', '', count(*) from t;
$$;

revoke all on function public.thesis_import_stats(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.thesis_import_stats(timestamptz, timestamptz) to service_role;
