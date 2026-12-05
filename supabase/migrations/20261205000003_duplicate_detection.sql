-- =====================================================================
-- ตรวจจับข้อมูลซ้ำด้วย embedding (pgvector, cosine similarity)
-- ใช้คอลัมน์ theses.embedding ที่มีอยู่แล้ว (text-embedding-3-small, 1536 มิติ)
-- =====================================================================

-- คู่ที่แอดมินยืนยันแล้วว่า "ไม่ใช่ข้อมูลซ้ำ" จะไม่ถูกแสดงอีก
create table if not exists public.duplicate_dismissals (
  pair_key text primary key,
  thesis_a text not null,
  thesis_b text not null,
  note text,
  created_at timestamptz not null default now()
);
alter table public.duplicate_dismissals enable row level security;

-- index สำหรับค้นหาเพื่อนบ้านใกล้สุด (ข้ามได้ถ้าคอลัมน์ไม่ได้กำหนดจำนวนมิติ)
do $$
begin
  create index if not exists theses_embedding_hnsw_idx on public.theses using hnsw (embedding vector_cosine_ops);
exception when others then
  raise notice 'ข้ามการสร้าง HNSW index: %', sqlerrm;
end
$$;

-- หารายการที่คล้ายกับ embedding ที่กำหนด (ใช้ตอนนำเข้าข้อมูลใหม่)
create or replace function public.find_similar_theses(
  p_embedding vector,
  p_threshold double precision default 0.9,
  p_limit integer default 5,
  p_exclude text default null
)
returns table (id text, title_th text, author text, publish_year text, similarity double precision)
language sql
stable
set search_path = public, extensions
as $$
  select * from (
    select t.id::text, t.title_th, t.author, t.publish_year::text,
           1 - (t.embedding <=> p_embedding) as similarity
    from public.theses t
    where t.embedding is not null
      and (p_exclude is null or t.id::text <> p_exclude)
    order by t.embedding <=> p_embedding
    limit greatest(p_limit, 1)
  ) nearest
  where nearest.similarity >= p_threshold
$$;

-- สแกนหาคู่ที่น่าจะซ้ำทีละช่วง (batch) เพื่อไม่ให้ชน statement timeout
-- คู่เดียวกันอาจถูกคืนสองทิศทาง (a,b) และ (b,a): ฝั่งแอปจะรวมให้
create or replace function public.find_duplicate_candidates(
  p_threshold double precision default 0.93,
  p_offset integer default 0,
  p_batch integer default 200,
  p_per_item integer default 5
)
returns table (id_a text, id_b text, similarity double precision)
language sql
stable
set search_path = public, extensions
as $$
  with batch as (
    select t.id, t.embedding
    from public.theses t
    where t.embedding is not null
    order by t.id
    offset greatest(p_offset, 0)
    limit greatest(p_batch, 1)
  )
  select a.id::text, nn.id::text, nn.similarity
  from batch a
  cross join lateral (
    select b.id, 1 - (b.embedding <=> a.embedding) as similarity
    from public.theses b
    where b.embedding is not null and b.id <> a.id
    order by b.embedding <=> a.embedding
    limit greatest(p_per_item, 1)
  ) nn
  where nn.similarity >= p_threshold
    and not exists (
      select 1 from public.duplicate_dismissals d
      where (d.thesis_a = a.id::text and d.thesis_b = nn.id::text)
         or (d.thesis_a = nn.id::text and d.thesis_b = a.id::text)
    )
$$;

revoke execute on function public.find_similar_theses(vector, double precision, integer, text) from public, anon, authenticated;
revoke execute on function public.find_duplicate_candidates(double precision, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.find_similar_theses(vector, double precision, integer, text) to service_role;
grant execute on function public.find_duplicate_candidates(double precision, integer, integer, integer) to service_role;
