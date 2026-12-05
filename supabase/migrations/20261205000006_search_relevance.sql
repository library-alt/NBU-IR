-- 20261205000006_search_relevance.sql
-- 1) match_thesis_ids: ค้นแบบ Semantic คืนเฉพาะ id + similarity
--    (match_theses เดิมส่งบทคัดย่อทุกเล่มกลับมา และไม่มีคอลัมน์ที่ตัวกรองต้องใช้)
-- 2) trigram index บนบทคัดย่อ ให้ช่อง "ทุกเขตข้อมูล" ค้นในบทคัดย่อได้โดยไม่ต้องสแกนทั้งตาราง
-- รันซ้ำได้ปลอดภัย

set search_path = public, extensions;

create or replace function public.match_thesis_ids(
  query_embedding vector,
  match_threshold double precision,
  match_count integer
)
returns table (id bigint, similarity double precision)
language sql
stable
set search_path = public, extensions
as $$
  -- ตั้งใจเรียงด้วย similarity (ไม่ใช่ embedding <=> ...) เพื่อเทียบทุกเล่มแบบ exact:
  -- ถ้าใช้ HNSW index จะได้ผลไม่เกิน hnsw.ef_search (ค่าเริ่มต้น 40) รายการ
  select t.id::bigint, (1 - (t.embedding <=> query_embedding))::double precision as similarity
  from public.theses t
  where t.embedding is not null
    and 1 - (t.embedding <=> query_embedding) > match_threshold
  order by similarity desc
  limit greatest(match_count, 1);
$$;

grant execute on function public.match_thesis_ids(vector, double precision, integer) to anon, authenticated, service_role;

do $$
declare
  trgm_schema text;
begin
  select n.nspname into trgm_schema
  from pg_extension e join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pg_trgm';
  if trgm_schema is null then
    raise notice 'ไม่พบ pg_trgm — กรุณารัน migration 20261205000004 ก่อน';
    return;
  end if;
  execute format(
    'create index if not exists theses_abstract_th_trgm_idx on public.theses using gin (abstract_th %I.gin_trgm_ops)',
    trgm_schema
  );
end $$;
