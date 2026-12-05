// app/admin/authority/page.tsx
// ควบคุมรายการหลักฐาน (Authority Control): รวมชื่อสาขา/อาจารย์ที่ปรึกษา ฯลฯ ที่เขียนต่างกันให้เป็นรูปแบบเดียว
"use client";

import { useMemo, useState } from "react";
import { ArrowRight, BookUser, Loader2, Merge, Search, Trash2 } from "lucide-react";
import { useToast } from "../../components/ui/Toaster";
import { useJsonQuery } from "../../hooks/useJsonQuery";
import { AUTHORITY_FIELDS, AUTHORITY_FIELD_LABELS, type AuthorityRule } from "../../lib/authority/normalize";
import type { AuthorityCluster, ValueCount } from "../../lib/authority/cluster";
import type { AuthorityField } from "../../types/thesis";
import { errorMessage, fetchJson } from "../../utils/http";

interface AuthorityResponse {
  field: AuthorityField;
  values: ValueCount[];
  clusters: AuthorityCluster[];
  rules: AuthorityRule[];
}

type MergeFn = (variants: string[], preferred: string) => Promise<void>;

function ClusterCard({ cluster, onMerge }: { cluster: AuthorityCluster; onMerge: MergeFn }) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set(cluster.members.map((m) => m.value)));
  const [preferred, setPreferred] = useState(cluster.suggested);
  const [busy, setBusy] = useState(false);

  const toggle = (value: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });

  const merge = async () => {
    setBusy(true);
    await onMerge(Array.from(selected), preferred);
    setBusy(false);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
      <div className="flex justify-between items-center">
        <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${cluster.kind === "exact" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
          {cluster.kind === "exact" ? "ต่างกันแค่ช่องว่าง/วรรคตอน/คำนำหน้า" : "สะกดคล้ายกัน (ตรวจสอบก่อนรวม)"}
        </span>
        <span className="text-xs font-bold text-slate-400">รวม {cluster.total.toLocaleString()} รายการ</span>
      </div>
      <ul className="space-y-1.5">
        {cluster.members.map((m) => (
          <li key={m.value} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={selected.has(m.value)} onChange={() => toggle(m.value)} className="w-4 h-4" />
            <button type="button" onClick={() => setPreferred(m.value)} className={`flex-1 text-left px-2 py-1 rounded-lg hover:bg-blue-50 ${preferred === m.value ? "bg-blue-50 font-bold text-blue-700" : "text-slate-700"}`} title="ใช้เป็นรูปแบบมาตรฐาน">
              <span className="whitespace-pre-wrap">{m.value.replace(/ /g, "·")}</span>
            </button>
            <span className="text-xs font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">{m.count}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center pt-2 border-t border-slate-100">
        <ArrowRight className="hidden sm:block w-4 h-4 text-slate-400 shrink-0" />
        <input value={preferred} onChange={(e) => setPreferred(e.target.value)} className="flex-1 p-2 border border-blue-200 rounded-lg text-sm font-semibold text-blue-800 outline-none focus:border-blue-500" placeholder="รูปแบบมาตรฐาน" />
        <button onClick={merge} disabled={busy || selected.size === 0 || !preferred.trim()} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Merge className="w-4 h-4" />} รวม {selected.size} รูปแบบ
        </button>
      </div>
    </div>
  );
}

function ManualMerge({ values, onMerge }: { values: ValueCount[]; onMerge: MergeFn }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [preferred, setPreferred] = useState("");
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? values.filter((v) => v.value.toLowerCase().includes(q)) : values;
  }, [values, query]);

  const toggle = (value: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });

  const merge = async () => {
    setBusy(true);
    await onMerge(Array.from(selected), preferred);
    setSelected(new Set());
    setPreferred("");
    setBusy(false);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="p-4 border-b border-slate-100 flex flex-col md:flex-row gap-3 md:items-center">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-500" placeholder={`ค้นหาจาก ${values.length.toLocaleString()} ค่า...`} />
        </div>
        <input value={preferred} onChange={(e) => setPreferred(e.target.value)} className="flex-1 p-2 border border-blue-200 rounded-lg text-sm font-semibold text-blue-800 outline-none focus:border-blue-500" placeholder="รูปแบบมาตรฐาน (คลิกชื่อด้านล่างเพื่อเลือก)" />
        <button onClick={merge} disabled={busy || selected.size === 0 || !preferred.trim()} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Merge className="w-4 h-4" />} รวมที่เลือก ({selected.size})
        </button>
      </div>
      <ul className="max-h-[420px] overflow-y-auto divide-y divide-slate-50">
        {filtered.map((v) => (
          <li key={v.value} className="flex items-center gap-2 px-4 py-1.5 text-sm hover:bg-slate-50">
            <input type="checkbox" checked={selected.has(v.value)} onChange={() => toggle(v.value)} className="w-4 h-4" />
            <button type="button" onClick={() => setPreferred(v.value)} className="flex-1 text-left text-slate-700 hover:text-blue-700">{v.value}</button>
            <span className="text-xs font-bold text-slate-500">{v.count}</span>
          </li>
        ))}
        {filtered.length === 0 && <li className="p-6 text-center text-sm text-slate-400">ไม่พบค่าที่ค้นหา</li>}
      </ul>
    </div>
  );
}

export default function AuthorityPage() {
  const toast = useToast();
  const [field, setField] = useState<AuthorityField>("major");
  const [threshold, setThreshold] = useState(0.82);
  const { data, loading, error, reload } = useJsonQuery<AuthorityResponse>(`/api/admin/authority?field=${field}&threshold=${threshold}`, { debounceMs: 200 });
  const current = data?.field === field ? data : undefined;

  const merge: MergeFn = async (variants, preferred) => {
    try {
      const { updated } = await fetchJson<{ updated: number }>("/api/admin/authority", { method: "POST", json: { field, variants, preferred } });
      toast.success(`รวมเป็น "${preferred}" แล้ว: แก้ไขข้อมูล ${updated} ช่อง และบันทึกกฎสำหรับข้อมูลใหม่`);
      reload();
    } catch (err) {
      toast.error(`รวมไม่สำเร็จ: ${errorMessage(err)}`);
    }
  };

  const deleteRule = async (rule: AuthorityRule) => {
    if (!confirm(`ลบกฎ "${rule.variant}" → "${rule.preferred}" ?\n(ข้อมูลที่รวมไปแล้วจะไม่ถูกเปลี่ยนกลับ)`)) return;
    try {
      await fetchJson("/api/admin/authority", { method: "DELETE", json: { field: rule.field, variant: rule.variant } });
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="p-6 md:p-10 max-w-7xl mx-auto text-slate-800 bg-slate-100 min-h-screen space-y-8">
      <div>
        <h1 className="text-3xl font-extrabold text-blue-700 flex items-center gap-3"><BookUser className="w-8 h-8" /> ควบคุมรายการหลักฐาน (Authority Control)</h1>
        <p className="text-slate-500 font-medium mt-1">
          รวมค่าที่เขียนต่างกันให้เป็นรูปแบบมาตรฐานเดียว — ระบบจะแก้ข้อมูลเดิมทั้งหมด และจำกฎไว้ปรับข้อมูลที่นำเข้าหรือแก้ไขในอนาคตโดยอัตโนมัติ
        </p>
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        {AUTHORITY_FIELDS.map((f) => (
          <button key={f} onClick={() => setField(f)} className={`px-4 py-2 rounded-xl text-sm font-bold border transition-colors ${f === field ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-200 hover:bg-blue-50"}`}>
            {AUTHORITY_FIELD_LABELS[f]}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-sm font-semibold text-slate-600 bg-white border border-slate-200 rounded-xl px-3 py-2">
          ความไวในการจับกลุ่ม
          <input type="range" min={0.7} max={1} step={0.01} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} />
          <span className="font-mono w-10 text-right">{threshold.toFixed(2)}</span>
        </label>
      </div>

      {error && <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 font-semibold text-sm">{error}</div>}
      {loading && !current && <div className="p-10 flex justify-center"><Loader2 className="w-8 h-8 animate-spin text-blue-500" /></div>}

      {current && (
        <>
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-slate-700">
              กลุ่มที่น่าจะเป็นรายการเดียวกัน <span className="text-sm font-semibold text-slate-400">({current.clusters.length} กลุ่ม)</span>
              {loading && <Loader2 className="inline w-4 h-4 ml-2 animate-spin text-blue-500" />}
            </h2>
            {current.clusters.length === 0 ? (
              <p className="text-sm text-slate-500 bg-white rounded-2xl border border-slate-200 p-6 text-center">ไม่พบค่าที่น่าจะซ้ำกันในช่องนี้ 🎉</p>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {current.clusters.map((c) => (
                  <ClusterCard key={`${c.key}|${c.members.map((m) => m.value).join("|")}`} cluster={c} onMerge={merge} />
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-bold text-slate-700">ค่าทั้งหมด — เลือกรวมเอง</h2>
            <ManualMerge key={field} values={current.values} onMerge={merge} />
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-bold text-slate-700">กฎที่บันทึกไว้ <span className="text-sm font-semibold text-slate-400">({current.rules.length})</span></h2>
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              {current.rules.length === 0 ? (
                <p className="p-6 text-center text-sm text-slate-400">ยังไม่มีกฎ</p>
              ) : (
                <table className="w-full text-sm">
                  <thead><tr className="bg-slate-50 text-slate-500 text-left"><th className="p-3">รูปแบบที่พบ</th><th className="p-3">รูปแบบมาตรฐาน</th><th className="p-3 w-16" /></tr></thead>
                  <tbody>
                    {current.rules.map((r) => (
                      <tr key={r.variant} className="border-t border-slate-100">
                        <td className="p-3 text-slate-500 line-through decoration-slate-300">{r.variant}</td>
                        <td className="p-3 font-semibold text-blue-700">{r.preferred}</td>
                        <td className="p-3 text-center"><button onClick={() => deleteRule(r)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg" title="ลบกฎ"><Trash2 className="w-4 h-4" /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
