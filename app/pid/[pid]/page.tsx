// app/pid/[pid]/page.tsx
// ตัวแปลง Persistent Identifier: /pid/NBU-IR-000123 → /thesis/123 (308 Permanent Redirect)
// ถ้ารายการถูกลบ จะแสดงหน้า "ถูกถอนออก" แทน 404 เพื่อให้การอ้างอิงเดิมยังมีความหมาย
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { parsePid } from '../../lib/pid';
import { findDeletedByPid, findThesisIdByPid, getThesis } from '../../lib/thesis-repo';

interface Props {
  params: Promise<{ pid: string }>;
}

export const metadata: Metadata = { robots: { index: false, follow: true } };

async function resolveId(pid: string): Promise<string | null> {
  const byColumn = await findThesisIdByPid(pid);
  if (byColumn) return byColumn;
  // รองรับก่อนรัน migration: แปลง NBU-IR-000123 → 123
  const parsed = parsePid(pid);
  if (parsed && (await getThesis(parsed))) return parsed;
  return null;
}

export default async function PidPage({ params }: Props) {
  const pid = decodeURIComponent((await params).pid).trim().toUpperCase();
  const id = await resolveId(pid);
  if (id) permanentRedirect(`/thesis/${id}`);

  const tombstone = await findDeletedByPid(pid);
  if (!tombstone) notFound();

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#080d1a] p-6">
      <div className="max-w-xl w-full bg-white dark:bg-slate-900 rounded-3xl shadow-sm border border-slate-200 dark:border-slate-800 p-8 text-center">
        <p className="text-sm font-bold text-amber-600 mb-2">รายการนี้ถูกถอนออกจากคลังแล้ว</p>
        <h1 className="text-xl font-extrabold text-slate-800 dark:text-slate-100 mb-4">{tombstone.title_th || pid}</h1>
        <p className="text-slate-500 dark:text-slate-400 text-sm mb-1">ตัวระบุถาวร: <span className="font-mono">{pid}</span></p>
        <p className="text-slate-500 dark:text-slate-400 text-sm mb-6">
          ถอนออกเมื่อ {new Date(tombstone.deleted_at).toLocaleDateString('th-TH', { dateStyle: 'long' })}
        </p>
        <Link href="/" className="inline-block px-5 py-2.5 rounded-xl bg-blue-600 text-white font-bold hover:bg-blue-700">
          กลับไปหน้าค้นหา
        </Link>
      </div>
    </main>
  );
}
