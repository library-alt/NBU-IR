// app/admin/search-insights/page.tsx
// สรุปประวัติคำค้น: ผู้ใช้ค้นอะไรบ่อย และค้นอะไรแล้วไม่เจอ (ใช้วางแผนจัดหา/เพิ่มคำสืบค้น)
"use client";

import { useEffect, useState } from "react";
import { BarChart3, Loader2, SearchX, TrendingUp } from "lucide-react";
import { errorMessage, fetchJson } from "../../utils/http";

interface Row {
  query: string;
  searches: number;
  zeroResults: number;
  avgResults: number | null;
  lastSearched: string;
}

const RANGES = [
  { days: 7, label: "7 วัน" },
  { days: 30, label: "30 วัน" },
  { days: 90, label: "90 วัน" },
  { days: 365, label: "1 ปี" },
];

const dateFmt = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short" });

function QueryTable({ rows, empty, zero }: { rows: Row[]; empty: string; zero?: boolean }) {
  if (rows.length === 0) return <p className="text-sm text-slate-400 py-6 text-center">{empty}</p>;
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs text-slate-400 border-b border-slate-100">
          <th className="py-2 font-bold">คำค้น</th>
          <th className="py-2 font-bold text-right">{zero ? "ค้นแล้วไม่เจอ" : "จำนวนครั้ง"}</th>
          {!zero && <th className="py-2 font-bold text-right hidden sm:table-cell">ผลลัพธ์เฉลี่ย</th>}
          <th className="py-2 font-bold text-right hidden md:table-cell">ค้นล่าสุด</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.query} className="border-b border-slate-50 hover:bg-slate-50">
            <td className="py-2 pr-2">
              <a href={`/?q=${encodeURIComponent(r.query)}`} target="_blank" rel="noopener noreferrer" className="text-blue-700 hover:underline font-medium">{r.query}</a>
            </td>
            <td className="py-2 text-right font-bold text-slate-700">{(zero ? r.zeroResults : r.searches).toLocaleString()}</td>
            {!zero && <td className="py-2 text-right text-slate-500 hidden sm:table-cell">{r.avgResults ?? "-"}</td>}
            <td className="py-2 text-right text-slate-400 text-xs hidden md:table-cell">{dateFmt.format(new Date(r.lastSearched))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function SearchInsightsPage() {
  const [days, setDays] = useState(30);
  const [result, setResult] = useState<{ days: number; rows: Row[] } | null>(null);
  const [error, setError] = useState("");
  const loading = result?.days !== days && !error;

  useEffect(() => {
    let cancelled = false;
    fetchJson<{ days: number; rows: Row[] }>(`/api/admin/search-insights?days=${days}`)
      .then((data) => { if (!cancelled) { setResult(data); setError(""); } })
      .catch((err) => { if (!cancelled) setError(errorMessage(err)); });
    return () => { cancelled = true; };
  }, [days]);

  const rows = result?.rows ?? [];
  const total = rows.reduce((sum, r) => sum + r.searches, 0);
  const zeroTotal = rows.reduce((sum, r) => sum + r.zeroResults, 0);
  const zeroRows = rows.filter((r) => r.zeroResults > 0).sort((a, b) => b.zeroResults - a.zeroResults);

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-800 flex items-center gap-2"><BarChart3 className="w-6 h-6 text-blue-600" /> สถิติคำค้น</h2>
          <p className="text-sm text-slate-500 mt-1">ผู้ใช้ค้นหาอะไรบ่อย และค้นอะไรแล้วไม่พบ (ไม่เก็บข้อมูลส่วนตัวของผู้ใช้)</p>
        </div>
        <div className="flex gap-1 bg-white p-1 rounded-xl border border-slate-200">
          {RANGES.map((r) => (
            <button key={r.days} onClick={() => { setDays(r.days); setError(""); }} className={`px-3 py-1.5 rounded-lg text-sm font-bold ${days === r.days ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-bold">{error}</div>
      ) : loading ? (
        <div className="flex items-center gap-2 text-slate-400 text-sm"><Loader2 className="w-4 h-4 animate-spin" /> กำลังโหลด...</div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl p-5 border border-slate-200"><p className="text-xs font-bold text-slate-400">จำนวนการค้นหา</p><p className="text-3xl font-black text-slate-800">{total.toLocaleString()}</p></div>
            <div className="bg-white rounded-2xl p-5 border border-slate-200"><p className="text-xs font-bold text-slate-400">คำค้นไม่ซ้ำ</p><p className="text-3xl font-black text-slate-800">{rows.length.toLocaleString()}</p></div>
            <div className="bg-white rounded-2xl p-5 border border-slate-200"><p className="text-xs font-bold text-slate-400">ค้นแล้วไม่พบผลลัพธ์</p><p className="text-3xl font-black text-red-600">{total ? Math.round((zeroTotal / total) * 100) : 0}%</p></div>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white rounded-2xl p-5 border border-slate-200">
              <h3 className="font-extrabold text-slate-700 mb-3 flex items-center gap-2"><TrendingUp className="w-5 h-5 text-emerald-600" /> คำค้นยอดนิยม</h3>
              <QueryTable rows={rows.slice(0, 50)} empty="ยังไม่มีประวัติคำค้นในช่วงนี้" />
            </section>
            <section className="bg-white rounded-2xl p-5 border border-slate-200">
              <h3 className="font-extrabold text-slate-700 mb-1 flex items-center gap-2"><SearchX className="w-5 h-5 text-red-500" /> ค้นแล้วไม่พบ</h3>
              <p className="text-xs text-slate-400 mb-3">ควรเพิ่มเป็นคำสืบค้นของรายการที่เกี่ยวข้อง หรือพิจารณาจัดหาเพิ่ม</p>
              <QueryTable rows={zeroRows.slice(0, 50)} empty="ไม่มีคำค้นที่ไม่พบผลลัพธ์ 🎉" zero />
            </section>
          </div>
        </>
      )}
    </div>
  );
}
