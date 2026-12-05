-- =====================================================================
-- Persistent Identifier (PID), DOI, updated_at และบันทึกรายการที่ถูกลบ
-- ใช้โดย: /pid/[pid], OAI-PMH (/oai), หน้า /thesis/[id]
-- รันซ้ำได้ (idempotent)
-- =====================================================================

alter table public.theses add column if not exists pid text;
alter table public.theses add column if not exists doi text;
alter table public.theses add column if not exists created_at timestamptz default now();
alter table public.theses add column if not exists updated_at timestamptz;

update public.theses set updated_at = coalesce(created_at, now()) where updated_at is null;
alter table public.theses alter column updated_at set default now();
alter table public.theses alter column updated_at set not null;

-- รูปแบบ PID มาตรฐาน: NBU-IR-000123 (ต้องตรงกับ formatPid ใน app/lib/pid.ts)
create or replace function public.thesis_default_pid(p_id text)
returns text
language sql
immutable
as $$
  select 'NBU-IR-' || case when length(p_id) < 6 then lpad(p_id, 6, '0') else p_id end
$$;

update public.theses set pid = public.thesis_default_pid(id::text) where pid is null or pid = '';

create unique index if not exists theses_pid_key on public.theses (pid);
create unique index if not exists theses_doi_key on public.theses (lower(doi)) where doi is not null and doi <> '';
create index if not exists theses_updated_at_idx on public.theses (updated_at, id);

-- ---------------------------------------------------------------------
-- Trigger: กำหนด PID ตอนเพิ่มข้อมูล, ล็อก PID ไม่ให้เปลี่ยน,
-- และอัปเดต updated_at เฉพาะเมื่อ "ข้อมูลบรรณานุกรม" เปลี่ยน
-- (ยอดวิว/ดาวน์โหลดไม่ทำให้ OAI-PMH ต้องเก็บเกี่ยวรายการใหม่)
-- ---------------------------------------------------------------------
create or replace function public.theses_before_write()
returns trigger
language plpgsql
as $$
declare
  ignored text[] := array['view_count', 'download_count', 'has_chat', 'updated_at', 'embedding'];
begin
  if tg_op = 'INSERT' then
    if new.pid is null or new.pid = '' then
      new.pid := public.thesis_default_pid(new.id::text);
    end if;
    new.updated_at := now();
  else
    if old.pid is not null and old.pid <> '' then
      new.pid := old.pid;
    end if;
    if (to_jsonb(new) - ignored) is distinct from (to_jsonb(old) - ignored) then
      new.updated_at := now();
    else
      new.updated_at := old.updated_at;
    end if;
  end if;
  return new;
end
$$;

drop trigger if exists theses_before_write on public.theses;
create trigger theses_before_write
  before insert or update on public.theses
  for each row execute function public.theses_before_write();

-- ---------------------------------------------------------------------
-- Tombstone: เก็บ PID ของรายการที่ถูกลบ เพื่อให้ PID ยังตอบได้ว่า "ถูกถอนออก"
-- และให้ OAI-PMH แจ้ง harvester ว่ารายการถูกลบ (deletedRecord = transient)
-- ---------------------------------------------------------------------
create table if not exists public.deleted_theses (
  thesis_id text primary key,
  pid text,
  title_th text,
  deleted_at timestamptz not null default now()
);
create index if not exists deleted_theses_deleted_at_idx on public.deleted_theses (deleted_at, thesis_id);
create index if not exists deleted_theses_pid_idx on public.deleted_theses (pid);

alter table public.deleted_theses enable row level security;
grant select on public.deleted_theses to anon, authenticated;
drop policy if exists "deleted_theses are public" on public.deleted_theses;
create policy "deleted_theses are public" on public.deleted_theses for select to anon, authenticated using (true);

create or replace function public.theses_after_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.deleted_theses (thesis_id, pid, title_th, deleted_at)
  values (old.id::text, old.pid, old.title_th, now())
  on conflict (thesis_id) do update
    set pid = excluded.pid, title_th = excluded.title_th, deleted_at = excluded.deleted_at;
  return old;
end
$$;

drop trigger if exists theses_after_delete on public.theses;
create trigger theses_after_delete
  after delete on public.theses
  for each row execute function public.theses_after_delete();
