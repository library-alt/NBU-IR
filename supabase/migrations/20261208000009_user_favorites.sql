-- 20261208000009_user_favorites.sql
-- ระบบสมาชิก (เข้าสู่ระบบด้วย Google ผ่าน Supabase Auth) + รายการงานวิจัยที่ถูกใจ
-- ผู้ใช้แต่ละคนเห็น/เพิ่ม/ลบได้เฉพาะรายการของตัวเอง (RLS ตาม auth.uid())
-- ลบบัญชีผู้ใช้ หรือลบวิทยานิพนธ์ → รายการที่ถูกใจที่เกี่ยวข้องถูกลบตามไปด้วย

do $$
declare
  id_type text;
begin
  -- ให้ชนิดของ thesis_id ตรงกับ theses.id (bigint / integer / uuid ...)
  select format_type(a.atttypid, a.atttypmod) into id_type
  from pg_attribute a
  where a.attrelid = 'public.theses'::regclass and a.attname = 'id' and not a.attisdropped;

  execute format($sql$
    create table if not exists public.user_favorites (
      user_id uuid not null references auth.users (id) on delete cascade,
      thesis_id %s not null references public.theses (id) on delete cascade,
      created_at timestamptz not null default now(),
      primary key (user_id, thesis_id)
    )
  $sql$, id_type);
end $$;

create index if not exists user_favorites_user_created_idx on public.user_favorites (user_id, created_at desc);
create index if not exists user_favorites_thesis_idx on public.user_favorites (thesis_id);

alter table public.user_favorites enable row level security;

drop policy if exists "favorites: read own" on public.user_favorites;
drop policy if exists "favorites: add own" on public.user_favorites;
drop policy if exists "favorites: remove own" on public.user_favorites;

create policy "favorites: read own" on public.user_favorites
  for select to authenticated using (user_id = (select auth.uid()));
create policy "favorites: add own" on public.user_favorites
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "favorites: remove own" on public.user_favorites
  for delete to authenticated using (user_id = (select auth.uid()));

-- anon ไม่มีสิทธิ์ใด ๆ, ผู้ใช้ที่ล็อกอินอ่าน/เพิ่ม/ลบได้ (ภายใต้ policy ข้างบน) แก้ไขไม่ได้
revoke all on public.user_favorites from anon, authenticated;
grant select, insert, delete on public.user_favorites to authenticated;
grant all on public.user_favorites to service_role;

-- จำนวนคนที่ถูกใจแต่ละเล่ม (สถิติรวม ไม่เปิดเผยว่าใครถูกใจ) — ใช้แสดงยอดนิยมในอนาคต
create or replace function public.thesis_favorite_counts(p_limit integer default 10)
returns table (thesis_id text, favorites bigint)
language sql
stable
security definer
set search_path = public
as $$
  select f.thesis_id::text, count(*) as favorites
  from public.user_favorites f
  group by f.thesis_id
  order by favorites desc
  limit least(greatest(coalesce(p_limit, 10), 1), 100);
$$;

revoke execute on function public.thesis_favorite_counts(integer) from public, anon, authenticated;
grant execute on function public.thesis_favorite_counts(integer) to service_role;
