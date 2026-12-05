// app/admin/_components/StatsPanel.tsx
// สถิติการนำข้อมูลเข้าระบบตามช่วงเวลา (คลิกเพื่อกรองตาราง)
"use client";

import { useState } from "react";
import { BarChart3, Check, Filter, Loader2 } from "lucide-react";
import { THAI_MONTHS } from "../../constants/catalog";
import { useJsonQuery } from "../../hooks/useJsonQuery";

interface NameCount {
  name: string;
  count: number;
}

interface StatsResponse {
  total: number;
  resources: NameCount[];
  majors: NameCount[];
}

interface Props {
  selectedResourceType: string;
  selectedMajor: string;
  onSelectResourceType: (value: string) => void;
  onSelectMajor: (value: string) => void;
  refreshKey: number;
}

const CURRENT_YEAR_BE = new Date().getFullYear() + 543;
const YEARS = Array.from({ length: 5 }, (_, i) => CURRENT_YEAR_BE - i);
const selectClass = "bg-slate-50 border rounded-lg px-2 py-1 outline-none focus:border-blue-500";

function CountList({ items, selected, onSelect, tone }: { items: NameCount[]; selected: string; onSelect: (v: string) => void; tone: "blue" | "indigo" }) {
  if (items.length === 0) return <p className="text-slate-400 text-sm">ไม่มีข้อมูลในช่วงเวลานี้</p>;
  const on = tone === "blue" ? "bg-blue-600 border-blue-600 ring-blue-300" : "bg-indigo-600 border-indigo-600 ring-indigo-300";
  const off = tone === "blue" ? "hover:bg-blue-50 hover:border-blue-200" : "hover:bg-indigo-50 hover:border-indigo-200";
  const badge = tone === "blue" ? "bg-blue-100 text-blue-700" : "bg-indigo-100 text-indigo-700";
  return (
    <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
      {items.map((item) => {
        const isSelected = selected === item.name;
        return (
          <button
            key={item.name}
            onClick={() => onSelect(item.name)}
            className={`w-full flex justify-between items-center px-4 py-2.5 rounded-xl border transition-all text-left group ${isSelected ? `${on} text-white shadow-sm ring-2` : `bg-slate-50 border-slate-100 text-slate-700 ${off}`}`}
          >
            <span className="font-semibold text-sm flex items-center gap-2 truncate mr-2">
              {isSelected && <Check className="w-4 h-4 shrink-0" />} {item.name}
            </span>
            <span className={`font-bold px-2.5 py-1 rounded-lg text-xs shrink-0 ${isSelected ? "bg-white/20 text-white" : badge}`}>
              {item.count.toLocaleString()}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function StatsPanel({ selectedResourceType, selectedMajor, onSelectResourceType, onSelectMajor, refreshKey }: Props) {
  const [startMonth, setStartMonth] = useState(1);
  const [endMonth, setEndMonth] = useState(12);
  const [startYear, setStartYear] = useState(CURRENT_YEAR_BE - 1);
  const [endYear, setEndYear] = useState(CURRENT_YEAR_BE);

  const { data, loading, error } = useJsonQuery<StatsResponse>("/api/admin", {
    method: "POST",
    json: { startYear, endYear, startMonth, endMonth },
    refreshKey,
  });
  const stats = error ? { total: 0, resources: [], majors: [] } : data ?? { total: 0, resources: [], majors: [] };

  return (
    <div className="bg-white rounded-3xl shadow-sm border border-slate-200 mb-8 overflow-hidden">
      <div className="bg-blue-50/50 p-5 border-b border-slate-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <h2 className="font-bold text-blue-800 flex items-center gap-2"><BarChart3 className="w-5 h-5" /> สถิติการนำข้อมูลเข้าระบบ</h2>
        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-600 bg-white p-2 rounded-xl border border-slate-200 shadow-sm">
          <Filter className="w-4 h-4 text-slate-400 ml-1" />
          <span>ตั้งแต่</span>
          <select value={startMonth} onChange={(e) => setStartMonth(Number(e.target.value))} className={selectClass}>{THAI_MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
          <select value={startYear} onChange={(e) => setStartYear(Number(e.target.value))} className={selectClass}>{YEARS.map((y) => <option key={y} value={y}>{y}</option>)}</select>
          <span>ถึง</span>
          <select value={endMonth} onChange={(e) => setEndMonth(Number(e.target.value))} className={selectClass}>{THAI_MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
          <select value={endYear} onChange={(e) => setEndYear(Number(e.target.value))} className={selectClass}>{YEARS.map((y) => <option key={y} value={y}>{y}</option>)}</select>
        </div>
      </div>

      <div className="p-6 relative min-h-[150px]">
        {loading && <div className="absolute inset-0 bg-white/60 backdrop-blur-sm z-10 flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-blue-500" /></div>}
        {error && <p className="mb-4 text-sm font-semibold text-red-600">โหลดสถิติไม่สำเร็จ: {error}</p>}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-1 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-2xl p-6 text-white flex flex-col justify-center shadow-md">
            <p className="font-medium text-blue-100 mb-1">ยอดนำเข้าในช่วงเวลานี้</p>
            <h3 className="text-5xl font-black">{stats.total.toLocaleString()} <span className="text-lg font-medium">รายการ</span></h3>
          </div>
          <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <div className="flex justify-between items-center mb-3">
                <h4 className="text-sm font-bold text-slate-500 uppercase tracking-wider">แยกตามประเภททรัพยากร</h4>
                <span className="text-[11px] font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md">คลิกเพื่อดูข้อมูล</span>
              </div>
              <CountList items={stats.resources} selected={selectedResourceType} onSelect={onSelectResourceType} tone="blue" />
            </div>
            <div>
              <div className="flex justify-between items-center mb-3">
                <h4 className="text-sm font-bold text-slate-500 uppercase tracking-wider">แยกตามสาขาวิชา (ทั้งหมด {stats.majors.length})</h4>
                <span className="text-[11px] font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">คลิกเพื่อดูข้อมูล</span>
              </div>
              <CountList items={stats.majors} selected={selectedMajor} onSelect={onSelectMajor} tone="indigo" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
