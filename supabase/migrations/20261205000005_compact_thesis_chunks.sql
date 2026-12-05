-- 20261205000005_compact_thesis_chunks.sql
-- ลดพื้นที่ของข้อมูล Chat AI (thesis_chunks)
--  1) ลบ ivfflat index: แชทค้นทีละเล่ม (หลักร้อยชิ้น) การเทียบทุกชิ้นเร็วพอและแม่นกว่า
--     ivfflat (probes = 1) ร่วมกับเงื่อนไข thesis_id อาจคืนผลไม่ครบ/ไม่คืนเลย
--  2) เก็บ embedding เป็น halfvec (16-bit) แทน vector (32-bit) → เล็กลงครึ่งหนึ่ง ไม่ต้องสร้าง embedding ใหม่
--  3) เพิ่ม chapter (บทที่) และ is_summary (ชิ้นที่เป็นบทสรุปโดย AI)
--  4) hybrid_search_thesis_chunks: ค้นแบบ exact ภายในเล่ม และคืนบท/สถานะสรุปด้วย
-- ต้องใช้ pgvector >= 0.7 (Supabase ปัจจุบันเป็น 0.8) | รันซ้ำได้ปลอดภัย

set search_path = public, extensions;

-- 1) ลบ ANN index บน embedding ของ thesis_chunks (ทุกตัว ไม่ว่าจะชื่ออะไร)
do $$
declare
  idx record;
begin
  for idx in
    select i.indexrelid::regclass as name
    from pg_index i
    join pg_class c on c.oid = i.indexrelid
    join pg_am am on am.oid = c.relam
    where i.indrelid = 'public.thesis_chunks'::regclass
      and am.amname in ('ivfflat', 'hnsw')
  loop
    execute format('drop index %s', idx.name);
  end loop;
end $$;

-- 2) vector → halfvec(512)
do $$
declare
  col_type text;
  bad_rows bigint;
begin
  select format_type(a.atttypid, a.atttypmod) into col_type
  from pg_attribute a
  where a.attrelid = 'public.thesis_chunks'::regclass and a.attname = 'embedding' and not a.attisdropped;

  if col_type like 'halfvec%' then
    raise notice 'thesis_chunks.embedding เป็น % อยู่แล้ว', col_type;
    return;
  end if;

  execute 'select count(*) from public.thesis_chunks where embedding is not null and vector_dims(embedding) <> 512'
    into bad_rows;
  if bad_rows > 0 then
    raise exception 'มี % แถวที่ embedding ไม่ใช่ 512 มิติ — กรุณาสร้างข้อมูลแชทของเล่มเหล่านั้นใหม่ก่อน', bad_rows;
  end if;

  alter table public.thesis_chunks
    alter column embedding type halfvec(512) using embedding::halfvec(512);
end $$;

-- 3) คอลัมน์ใหม่
alter table public.thesis_chunks add column if not exists chapter smallint;
alter table public.thesis_chunks add column if not exists is_summary boolean not null default false;

-- index สำหรับดึงทั้งเล่มตามลำดับ (แทน index thesis_id เดิมได้)
create index if not exists thesis_chunks_thesis_order_idx on public.thesis_chunks (thesis_id, chunk_index);
drop index if exists public.idx_thesis_chunks_thesis_id;

-- 4) ฟังก์ชันค้นหา (เปลี่ยนชนิดผลลัพธ์ จึงต้อง drop ก่อน)
drop function if exists public.hybrid_search_thesis_chunks(bigint, text, vector, integer);

create function public.hybrid_search_thesis_chunks(
  target_thesis_id bigint,
  query_text text,
  query_embedding vector,
  match_count integer default 10
)
returns table (
  id bigint,
  page_number integer,
  content text,
  similarity double precision,
  chapter smallint,
  is_summary boolean
)
language sql
stable
set search_path = public, extensions
as $$
  select
    tc.id,
    tc.page_number,
    tc.content,
    (1 - (tc.embedding <=> query_embedding::halfvec))::double precision as similarity,
    tc.chapter,
    tc.is_summary
  from public.thesis_chunks tc
  where tc.thesis_id = target_thesis_id
  order by tc.embedding <=> query_embedding::halfvec
  limit greatest(match_count, 1);
$$;

grant execute on function public.hybrid_search_thesis_chunks(bigint, text, vector, integer)
  to anon, authenticated, service_role;

analyze public.thesis_chunks;
