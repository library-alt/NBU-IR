// app/admin/cataloging/page.tsx
// สถิติการลงรายการ: เลือกช่วงวันที่ → สรุปจำนวน (ตามวัน/เดือน/ประเภท/ระดับ/คณะ/สาขา) + รายการ + ส่งออก CSV
"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ClipboardList, Download, ExternalLink, Loader2, Search } from "lucide-react";
import { fetchJson, errorMessage } from "../../utils/http";
import {
  CATALOGING_BASES, CATALOGING_BASIS_LABELS, type CatalogingBasis, type CatalogingRow, type CatalogingSummary, type NameCount,
  basisTimestamp, thaiDateTime, thaiDayLabel, thaiMonthLabel, todayBangkok,
} from "../../lib/cataloging";

interface Response { basis: CatalogingBasis; summary: CatalogingSummary; rows: CatalogingRow[]; truncated: boolean }

const PAGE_SIZE = 50;

function shiftDay(day: string, delta: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** ช่วงลัด: คำนวณจากวันนี้ (เวลาไทย) */
function presets(today: string): { label: string; from: string; to: string }[] {
  const [y, m] = today.split("-").map(Number);
  const monthStart = `${today.slice(0, 7)}-01`;
  const prevMonthEnd = shiftDay(monthStart, -1);
  // ปีงบประมาณ: 1 ต.ค. – 30 ก.ย.
  const fiscalStart = m >= 10 ? `${y}-10-01` : `${y - 1}-10-01`;
  return [
    { label: "วันนี้", from: today, to: today },
    { label: "7 วันล่าสุด", from: shiftDay(today, -6), to: today },
    { label: "เดือนนี้", from: monthStart, to: today },
    { label: "เดือนที่แล้ว", from: `${prevMonthEnd.slice(0, 7)}-01`, to: prevMonthEnd },
    { label: "ปีนี้", from: `${y}-01-01`, to: today },
    { label: "ปีงบประมาณนี้", from: fiscalStart, to: today },
  ];
}

function CountTable({ title, items, label = (n: string) => n }: { title: string; items: NameCount[]; label?: (name: string) => string }) {
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <section className="bg-white rounded-2xl p-5 border border-slate-200">
      <h3 className="font-extrabold text-slate-700 mb-3">{title}</h3>
      {items.length === 0 ? <p className="text-sm text-slate-400">ไม่มีข้อมูล</p> : (
        <ul className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
          {items.map((i) => (
            <li key={i.name} className="text-sm">
              <div className="flex justify-between gap-3">
                <span className="truncate text-slate-700" title={label(i.name)}>{label(i.name)}</span>
                <span className="font-bold text-slate-800 shrink-0">{i.count.toLocaleString()}</span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-100 mt-1"><div className="h-full rounded-full bg-blue-500" style={{ width: `${(i.count / max) * 100}%` }} /></div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function CatalogingStatsPage() {
  const today = todayBangkok();
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [basis, setBasis] = useState<CatalogingBasis>("created");
  const [query, setQuery] = useState({ from: `${today.slice(0, 7)}-01`, to: today, basis: "created" as CatalogingBasis });
  const [result, setResult] = useState<{ qs: string; data: Response | null; error: string } | null>(null);
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);

  const qs = `from=${query.from}&to=${query.to}&basis=${query.basis}`;

  useEffect(() => {
    let cancelled = false;
    fetchJson<Response>(`/api/admin/cataloging?${qs}`)
      .then((res) => { if (!cancelled) { setResult({ qs, data: res, error: "" }); setPage(1); } })
      .catch((err) => { if (!cancelled) setResult({ qs, data: null, error: errorMessage(err) }); });
    return () => { cancelled = true; };
  }, [qs]);
  // ผลของช่วงวันที่ปัจจุบันยังไม่มา = กำลังโหลด
  const loading = result?.qs !== qs;
  const data = loading ? null : result?.data ?? null;
  const error = loading ? "" : result?.error ?? "";

  const apply = (f = from, t = to, b = basis) => {
    setFrom(f); setTo(t); setBasis(b);
    setQuery({ from: f, to: t, basis: b });
  };

  const rows = useMemo(() => {
    const all = data?.rows ?? [];
    const q = filter.trim().toLowerCase();
    if (!q) return all;
    return all.filter((r) => [r.title_th, r.title_en, r.author, r.major, r.faculty, r.call_number].some((v) => v?.toLowerCase().includes(q)));
  }, [data, filter]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const visible = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const s = data?.summary;
  const label = CATALOGING_BASIS_LABELS[query.basis];

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-6xl">
      <div>
        <h2 className="text-2xl font-extrabold text-slate-800 flex items-center gap-2"><ClipboardList className="w-6 h-6 text-blue-600" /> สถิติการลงรายการ</h2>
        <p className="text-sm text-slate-500 mt-1">จำนวนรายการที่ลงในระบบตามช่วงวันที่ (เวลาประเทศไทย) พร้อมรายชื่อและส่งออกเป็นไฟล์ Excel (CSV)</p>
      </div>

      {/* ตัวเลือกช่วงวันที่ */}
      <section className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm font-bold text-slate-600">ตั้งแต่วันที่
            <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="block mt-1 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-normal" />
          </label>
          <label className="text-sm font-bold text-slate-600">ถึงวันที่
            <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="block mt-1 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-normal" />
          </label>
          <div className="text-sm font-bold text-slate-600">นับจาก
            <div className="flex gap-1 mt-1 bg-slate-100 p-1 rounded-lg">
              {CATALOGING_BASES.map((b) => (
                <button key={b} type="button" onClick={() => setBasis(b)} className={`px-3 py-1 rounded-md ${basis === b ? "bg-white text-blue-700 shadow-sm" : "text-slate-500"}`}>{CATALOGING_BASIS_LABELS[b]}</button>
              ))}
            </div>
          </div>
          <button type="button" onClick={() => apply()} disabled={!from || !to || from > to}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white font-bold hover:bg-blue-700 disabled:opacity-50">
            <Search className="w-4 h-4" /> แสดงสถิติ
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CalendarDays className="w-4 h-4 text-slate-400" />
          {presets(today).map((p) => (
            <button key={p.label} type="button" onClick={() => apply(p.from, p.to)}
              className={`px-3 py-1 rounded-full border text-xs font-bold ${query.from === p.from && query.to === p.to ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
              {p.label}
            </button>
          ))}
        </div>
      </section>

      {error && <div role="alert" className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-bold">{error}</div>}
      {loading && <div className="flex items-center gap-2 text-slate-400 text-sm"><Loader2 className="w-4 h-4 animate-spin" /> กำลังโหลด...</div>}

      {!loading && s && (
        <>
          {/* สรุป */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl p-5 bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-md">
              <p className="text-xs font-bold text-blue-100">{label} {thaiDayLabel(query.from)} – {thaiDayLabel(query.to)}</p>
              <p className="text-4xl font-black mt-1">{s.total.toLocaleString()} <span className="text-base font-medium">รายการ</span></p>
            </div>
            <div className="bg-white rounded-2xl p-5 border border-slate-200">
              <p className="text-xs font-bold text-slate-400">เฉลี่ยต่อวันที่มีการลงรายการ</p>
              <p className="text-3xl font-black text-slate-800">{s.activeDays ? (s.total / s.activeDays).toLocaleString(undefined, { maximumFractionDigits: 1 }) : 0}</p>
              <p className="text-xs text-slate-500">ลงรายการ {s.activeDays} วัน จาก {s.days} วัน</p>
            </div>
            <div className="bg-white rounded-2xl p-5 border border-slate-200 flex flex-col justify-between gap-2">
              <p className="text-xs font-bold text-slate-400">ส่งออกเก็บเป็นหลักฐาน</p>
              <a href={`/api/admin/cataloging?${qs}&format=csv`} className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-white bg-emerald-600 hover:bg-emerald-700 ${s.total === 0 ? "pointer-events-none opacity-50" : ""}`}>
                <Download className="w-4 h-4" /> ดาวน์โหลด Excel (CSV)
              </a>
            </div>
          </div>
          {data?.truncated && <p className="text-sm font-bold text-amber-700">ช่วงนี้มีรายการมากเกิน 20,000 รายการ แสดงไม่ครบ กรุณาเลือกช่วงวันที่ให้สั้นลง</p>}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {s.days <= 62
              ? <CountTable title="รายวัน" items={s.perDay} label={thaiDayLabel} />
              : <CountTable title="รายเดือน" items={s.perMonth} label={thaiMonthLabel} />}
            <CountTable title="ประเภททรัพยากร" items={s.byResourceType} />
            <CountTable title="ระดับการศึกษา" items={s.byLevel} />
            <CountTable title="คณะ" items={s.byFaculty} />
            <div className="lg:col-span-2"><CountTable title="หลักสูตร / สาขาวิชา" items={s.byMajor} /></div>
          </div>

          {/* รายการ */}
          <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100">
              <h3 className="font-extrabold text-slate-700">รายการ ({rows.length.toLocaleString()})</h3>
              <label className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }} placeholder="กรองชื่อเรื่อง ผู้แต่ง สาขา เลขเรียก..."
                  className="pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm w-72 max-w-full" />
              </label>
            </div>
            {rows.length === 0 ? <p className="p-6 text-center text-sm text-slate-400">ไม่มีรายการในช่วงนี้</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-slate-500 text-xs">
                    <tr>
                      <th className="px-3 py-2 text-left w-12">#</th>
                      <th className="px-3 py-2 text-left w-40">{label}</th>
                      <th className="px-3 py-2 text-left">ชื่อเรื่อง / ผู้แต่ง</th>
                      <th className="px-3 py-2 text-left w-36">ประเภท / ระดับ</th>
                      <th className="px-3 py-2 text-left w-40">คณะ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((r, i) => (
                      <tr key={r.id} className="border-t border-slate-100 align-top">
                        <td className="px-3 py-2 text-slate-400">{(page - 1) * PAGE_SIZE + i + 1}</td>
                        <td className="px-3 py-2 whitespace-nowrap text-slate-600">{thaiDateTime(basisTimestamp(r, query.basis))}</td>
                        <td className="px-3 py-2">
                          <Link href={`/thesis/${r.id}`} target="_blank" className="font-bold text-blue-700 hover:underline inline-flex gap-1">
                            {r.title_th || r.title_en || `#${r.id}`} <ExternalLink className="w-3 h-3 mt-1 shrink-0" />
                          </Link>
                          <p className="text-xs text-slate-500">{r.author}{r.call_number ? ` · ${r.call_number}` : ""}</p>
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-600">{r.resource_type}<br />{r.education_level}</td>
                        <td className="px-3 py-2 text-xs text-slate-600">{r.faculty}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {pages > 1 && (
              <div className="p-3 flex items-center justify-center gap-2 border-t border-slate-100 text-sm">
                <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="px-3 py-1 rounded-lg border disabled:opacity-40">ก่อนหน้า</button>
                <span className="text-slate-500">หน้า {page} / {pages}</span>
                <button type="button" onClick={() => setPage((p) => Math.min(pages, p + 1))} disabled={page === pages} className="px-3 py-1 rounded-lg border disabled:opacity-40">ถัดไป</button>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
