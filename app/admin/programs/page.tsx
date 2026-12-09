// app/admin/programs/page.tsx
// เมนู "หลักสูตรและคณะ": เพิ่ม/แก้/ปิดใช้ หลักสูตร สาขาวิชา คณะ และเติมคณะให้รายการเดิม
"use client";

import { useState } from "react";
import { GraduationCap, Loader2, Pencil, Plus, Save, Trash2, Wand2, X } from "lucide-react";
import { EDUCATION_LEVELS } from "../../constants/catalog";
import { useToast } from "../../components/ui/Toaster";
import { facultyOptions, programLabel, type AcademicProgram } from "../../lib/programs";
import { errorMessage, fetchJson } from "../../utils/http";
import { ComboInput } from "../_components/ComboInput";
import { usePrograms } from "../_lib/usePrograms";

const EMPTY: AcademicProgram = { degree: "", discipline: "", faculty: "", education_level: "ระดับปริญญาโท", active: true };
const inputClass = "w-full p-2.5 bg-white border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-400";

interface BackfillResult { updated: number; unmatched: { major: string; count: number }[] }

export default function ProgramsPage() {
  const toast = useToast();
  const { programs, source, loading, error, reload } = usePrograms();
  const [draft, setDraft] = useState<AcademicProgram>(EMPTY);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [backfill, setBackfill] = useState<BackfillResult | null>(null);

  const readOnly = source === "default";
  const faculties = facultyOptions(programs);
  const set = <K extends keyof AcademicProgram>(k: K, v: AcademicProgram[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };

  const save = () => run(async () => {
    const body = { degree: draft.degree, discipline: draft.discipline, faculty: draft.faculty, education_level: draft.education_level || null, active: draft.active !== false };
    if (editingId) await fetchJson("/api/admin/programs", { method: "PUT", json: { id: editingId, ...body } });
    else await fetchJson("/api/admin/programs", { method: "POST", json: body });
    toast.success(editingId ? "แก้ไขหลักสูตรแล้ว" : "เพิ่มหลักสูตรแล้ว");
    setDraft(EMPTY);
    setEditingId(null);
    await reload();
  });

  const toggle = (p: AcademicProgram) => run(async () => {
    await fetchJson("/api/admin/programs", { method: "PUT", json: { id: p.id, active: p.active === false } });
    await reload();
  });

  const remove = (p: AcademicProgram) => {
    if (!confirm(`ลบ "${programLabel(p)}" ?\n(ข้อมูลงานวิจัยเดิมไม่ถูกแก้ไข)`)) return;
    void run(async () => {
      await fetchJson("/api/admin/programs", { method: "DELETE", json: { id: p.id } });
      toast.success("ลบหลักสูตรแล้ว");
      await reload();
    });
  };

  const runBackfill = (overwrite: boolean) => {
    if (overwrite && !confirm("เขียนทับคณะของทุกรายการตามหลักสูตร (รวมรายการที่กรอกคณะไว้แล้ว) ?")) return;
    void run(async () => {
      const res = await fetchJson<BackfillResult>("/api/admin/programs", { method: "POST", json: { action: "backfill", overwrite } });
      setBackfill(res);
      toast.success(`เติมคณะให้ ${res.updated.toLocaleString()} รายการ`);
    });
  };

  return (
    <div className="p-6 md:p-10 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold text-blue-700 flex items-center gap-3"><GraduationCap className="w-8 h-8" /> หลักสูตรและคณะ</h1>
        <p className="text-slate-500 font-medium mt-1">กำหนดว่าแต่ละหลักสูตร / สาขาวิชาอยู่คณะไหน ระบบใช้เติมช่องคณะให้อัตโนมัติในหน้านำเข้าและฟอร์มแก้ไข</p>
      </div>

      {readOnly && !loading && (
        <p className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-sm font-semibold text-amber-800">
          ยังไม่มีตารางหลักสูตรในฐานข้อมูล ตอนนี้ใช้รายการเริ่มต้น (แก้ไขไม่ได้) — รัน <code>supabase/migrations/20261209000013_academic_programs.sql</code> ใน Supabase SQL Editor แล้วรีเฟรชหน้านี้
        </p>
      )}
      {error && <p className="p-4 bg-red-50 border border-red-200 rounded-2xl text-sm font-semibold text-red-700">โหลดรายการไม่สำเร็จ: {error}</p>}

      {/* ฟอร์มเพิ่ม/แก้ไข */}
      <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-3">
        <h2 className="font-bold text-slate-700">{editingId ? "แก้ไขหลักสูตร" : "เพิ่มหลักสูตรใหม่"}</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div><label htmlFor="prog-degree" className="block text-xs font-bold text-slate-600 mb-1">ชื่อปริญญา *</label><input id="prog-degree" required value={draft.degree} onChange={(e) => set("degree", e.target.value)} className={inputClass} placeholder="เช่น บริหารธุรกิจมหาบัณฑิต" /></div>
          <div><label htmlFor="prog-discipline" className="block text-xs font-bold text-slate-600 mb-1">สาขาวิชา</label><input id="prog-discipline" value={draft.discipline} onChange={(e) => set("discipline", e.target.value)} className={inputClass} placeholder="เช่น การจัดการ" /></div>
          <div className="relative"><label htmlFor="prog-faculty" className="block text-xs font-bold text-slate-600 mb-1">คณะ *</label><ComboInput id="prog-faculty" value={draft.faculty} onChange={(v) => set("faculty", v)} options={faculties} inputClassName={inputClass} placeholder="เลือกหรือพิมพ์คณะใหม่" /></div>
          <div className="relative"><label htmlFor="prog-level" className="block text-xs font-bold text-slate-600 mb-1">ระดับการศึกษา</label><ComboInput id="prog-level" value={draft.education_level || ""} onChange={(v) => set("education_level", v)} options={EDUCATION_LEVELS} inputClassName={inputClass} /></div>
        </div>
        {draft.degree.trim() && <p className="text-xs text-slate-500">จะแสดงในช่องหลักสูตรเป็น: <b className="text-slate-700">{programLabel(draft)}</b></p>}
        <div className="flex gap-2">
          <button type="submit" disabled={busy || readOnly || !draft.degree.trim() || !draft.faculty.trim()} className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl flex items-center gap-2 disabled:opacity-50">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : editingId ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />} {editingId ? "บันทึกการแก้ไข" : "เพิ่มหลักสูตร"}
          </button>
          {editingId && <button type="button" onClick={() => { setEditingId(null); setDraft(EMPTY); }} className="px-5 py-2.5 bg-white border border-slate-300 font-bold rounded-xl flex items-center gap-2"><X className="w-4 h-4" /> ยกเลิก</button>}
        </div>
      </form>

      {/* รายการ */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-600 text-left">
            <tr><th className="p-3">หลักสูตร / สาขาวิชา</th><th className="p-3">คณะ</th><th className="p-3">ระดับ</th><th className="p-3 text-center">สถานะ</th><th className="p-3 text-center">จัดการ</th></tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} className="p-8 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-blue-500" /></td></tr>
            ) : programs.map((p) => (
              <tr key={p.id ?? programLabel(p)} className={`border-t border-slate-100 ${p.active === false ? "opacity-50" : ""}`}>
                <td className="p-3 font-semibold text-slate-800">{programLabel(p)}</td>
                <td className="p-3">{p.faculty}</td>
                <td className="p-3 text-slate-600">{p.education_level || "-"}</td>
                <td className="p-3 text-center">
                  <button type="button" disabled={busy || readOnly} onClick={() => void toggle(p)} className={`px-2.5 py-1 rounded-full text-xs font-bold border disabled:cursor-not-allowed ${p.active === false ? "bg-slate-100 text-slate-600 border-slate-200" : "bg-emerald-50 text-emerald-700 border-emerald-200"}`}>
                    {p.active === false ? "ปิดใช้" : "ใช้งาน"}
                  </button>
                </td>
                <td className="p-3">
                  <div className="flex justify-center gap-2">
                    <button type="button" disabled={busy || readOnly} onClick={() => { setEditingId(p.id ?? null); setDraft({ ...p }); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="p-2 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded-lg disabled:opacity-40" aria-label={`แก้ไข ${programLabel(p)}`}><Pencil className="w-4 h-4" /></button>
                    <button type="button" disabled={busy || readOnly} onClick={() => remove(p)} className="p-2 bg-red-50 text-red-600 hover:bg-red-100 rounded-lg disabled:opacity-40" aria-label={`ลบ ${programLabel(p)}`}><Trash2 className="w-4 h-4" /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* เติมคณะให้ข้อมูลเดิม */}
      <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-3">
        <h2 className="font-bold text-slate-700 flex items-center gap-2"><Wand2 className="w-5 h-5 text-purple-600" /> เติมคณะให้งานวิจัยที่มีอยู่แล้ว</h2>
        <p className="text-sm text-slate-500">ดูจากช่อง “หลักสูตร / สาขาวิชา” ของแต่ละเล่ม แล้วใส่คณะตามตารางด้านบน</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => runBackfill(false)} className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl disabled:opacity-50">เติมเฉพาะรายการที่คณะยังว่าง</button>
          <button type="button" disabled={busy} onClick={() => runBackfill(true)} className="px-5 py-2.5 bg-white border border-purple-300 text-purple-700 hover:bg-purple-50 font-bold rounded-xl disabled:opacity-50">เขียนทับทุกรายการ</button>
        </div>
        {backfill && (
          <div className="text-sm space-y-2">
            <p className="font-bold text-emerald-700">เติมคณะแล้ว {backfill.updated.toLocaleString()} รายการ</p>
            {backfill.unmatched.length > 0 && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl">
                <p className="font-bold text-amber-800 mb-1">หลักสูตรที่ยังจับคู่คณะไม่ได้ (เพิ่มในตารางด้านบน หรือรวมชื่อที่เมนู “ควบคุมรายการหลักฐาน”):</p>
                <ul className="list-disc pl-5 text-amber-900">
                  {backfill.unmatched.map((u) => <li key={u.major}>{u.major} <span className="text-amber-700">({u.count} เล่ม)</span></li>)}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
