-- 20261206000008_thesis_findings.sql
-- ข้อค้นพบสำคัญของแต่ละเล่ม (AI สกัดจากบทคัดย่อ/บทสรุป) — ฐานข้อมูลของผู้ช่วยค้นหางานวิจัยและการถาม-ตอบแบบ Consensus
--   findings            : ผลการสกัด (JSON ดู app/lib/findings.ts)
--   findings_version    : เวอร์ชันของรูปแบบการสกัด (เปลี่ยนรูปแบบ = สกัดใหม่ได้เฉพาะเล่มที่เก่ากว่า)
--   findings_stale      : บทคัดย่อ/บทสรุปถูกแก้หลังสกัด → ต้องสกัดใหม่ (trigger ตั้งให้อัตโนมัติ)
--   findings_updated_at : เวลาที่สกัดล่าสุด
-- รันซ้ำได้ปลอดภัย

alter table public.theses add column if not exists findings jsonb;
alter table public.theses add column if not exists findings_version smallint;
alter table public.theses add column if not exists findings_stale boolean not null default false;
alter table public.theses add column if not exists findings_updated_at timestamptz;

-- แก้ข้อความต้นทาง → ทำเครื่องหมายว่าข้อค้นพบล้าสมัย
create or replace function public.theses_mark_findings_stale()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.findings is not null
     and new.findings is not distinct from old.findings
     and (new.title_th is distinct from old.title_th
       or new.abstract_th is distinct from old.abstract_th
       or new.abstract_en is distinct from old.abstract_en
       or new.ai_summary is distinct from old.ai_summary) then
    new.findings_stale := true;
  end if;
  return new;
end
$$;

drop trigger if exists theses_findings_stale on public.theses;
create trigger theses_findings_stale
  before update on public.theses
  for each row execute function public.theses_mark_findings_stale();

-- ค้นเล่มที่ยังไม่ได้สกัด/ต้องสกัดใหม่ได้เร็ว
create index if not exists theses_findings_pending_idx
  on public.theses (id desc)
  where findings is null or findings_stale;

-- ผลลัพธ์ (SQL Editor แสดงเฉพาะคำสั่งสุดท้าย)
select
  count(*) as total,
  count(*) filter (where coalesce(btrim(abstract_th), '') <> '' or coalesce(btrim(abstract_en), '') <> '' or coalesce(btrim(ai_summary), '') <> '') as with_text,
  count(*) filter (where findings is not null and not findings_stale) as extracted
from public.theses;
