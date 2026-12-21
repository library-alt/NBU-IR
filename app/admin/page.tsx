// app/admin/page.tsx
// ภาพรวม / จัดการข้อมูล: สถิติ + ตารางข้อมูล (ค้นหา/กรอง/แบ่งหน้า) + แก้ไข/ลบ
"use client";

import { useState } from "react";
import { Bookmark, Calendar, Edit, ExternalLink, Loader2, RotateCcw, Search, Trash2 } from "lucide-react";
import { MAJOR_FILTER_OPTIONS, RESOURCE_TYPES } from "../constants/catalog";
import { useToast } from "../components/ui/Toaster";
import { useJsonQuery } from "../hooks/useJsonQuery";
import type { Thesis } from "../types/thesis";
import { errorMessage, fetchJson } from "../utils/http";
import { EditThesisModal } from "./_components/EditThesisModal";
import { StatsPanel } from "./_components/StatsPanel";
import { displayTitle, displayTitleLang, secondaryTitle } from "../lib/title";
import { getPid } from "../lib/pid";

const PAGE_SIZE = 20;
const UNSPECIFIED = "ไม่ได้ระบุ";

function scrollToTable() {
  document.getElementById("table-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

export default function AdminDashboard() {
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [filterResourceType, setFilterResourceType] = useState("");
  const [filterMajor, setFilterMajor] = useState("");
  const [filterYear, setFilterYear] = useState("");
  const [filterTdc, setFilterTdc] = useState<"" | "yes" | "no">("");
  const [page, setPage] = useState(1);
  const [editingItem, setEditingItem] = useState<Thesis | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const params = new URLSearchParams({
    search,
    page: String(page),
    resource_type: filterResourceType,
    major: filterMajor,
    publish_year: filterYear,
    tdc: filterTdc,
  });
  const list = useJsonQuery<{ data: Thesis[]; total: number }>(`/api/admin?${params}`, { debounceMs: 300, refreshKey });
  const rows = list.data?.data ?? [];
  const total = list.data?.total ?? 0;
  const hasFilters = Boolean(filterResourceType || filterMajor || filterYear || filterTdc || search);

  const refresh = () => setRefreshKey((k) => k + 1);
  const resetPage = <T,>(setter: (v: T) => void) => (value: T) => { setter(value); setPage(1); };

  const toggleFilter = (current: string, setter: (v: string) => void) => (value: string) => {
    setter(current === value ? "" : value);
    setPage(1);
    scrollToTable();
  };

  const handleDelete = async (item: Thesis) => {
    if (!confirm(`คุณแน่ใจหรือไม่ที่จะลบข้อมูล: ${item.title_th || item.title_en} ?\n(การกระทำนี้ไม่สามารถกู้คืนได้)`)) return;
    try {
      await fetchJson(`/api/admin?id=${encodeURIComponent(String(item.id))}`, { method: "DELETE" });
      toast.success("ลบข้อมูลแล้ว");
      refresh();
    } catch (err) {
      toast.error(`ลบข้อมูลไม่สำเร็จ: ${errorMessage(err)}`);
    }
  };

  const clearFilters = () => {
    setFilterResourceType("");
    setFilterMajor("");
    setFilterYear("");
    setFilterTdc("");
    setSearch("");
    setPage(1);
  };

  return (
    <div className="p-6 md:p-10 max-w-7xl mx-auto text-slate-800 bg-slate-100 min-h-screen">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-blue-700">ภาพรวม / จัดการข้อมูล</h1>
          <p className="text-slate-500 font-medium mt-1">ข้อมูลทั้งหมดในระบบ: {total.toLocaleString()} รายการ</p>
        </div>
      </div>

      <StatsPanel
        selectedResourceType={filterResourceType}
        selectedMajor={filterMajor}
        onSelectResourceType={toggleFilter(filterResourceType, setFilterResourceType)}
        onSelectMajor={toggleFilter(filterMajor, setFilterMajor)}
        refreshKey={refreshKey}
      />

      <div id="table-section" className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 mb-4 scroll-mt-6">
        <div>
          <h2 className="text-xl font-bold text-slate-700 whitespace-nowrap">รายการข้อมูลในระบบ</h2>
          {(filterResourceType || filterMajor || filterYear || filterTdc) && (
            <p className="text-xs font-semibold text-blue-600 mt-1">
              กำลังกรอง: {filterResourceType && `[ประเภท: ${filterResourceType}] `}{filterMajor && `[สาขา: ${filterMajor}] `}{filterYear && `[ปีพิมพ์: ${filterYear}] `}{filterTdc && `[${filterTdc === "yes" ? "เผยแพร่บน TDC" : "ไม่ได้เผยแพร่บน TDC"}]`}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
          <select
            value={filterResourceType}
            onChange={(e) => resetPage(setFilterResourceType)(e.target.value)}
            className={`border rounded-xl px-3 py-2 text-xs sm:text-sm font-semibold outline-none shadow-sm cursor-pointer transition-colors ${filterResourceType ? "bg-blue-50 border-blue-500 text-blue-700 ring-1 ring-blue-300" : "bg-white border-slate-200 text-slate-700 focus:border-blue-500"}`}
          >
            <option value="">-- ทุกประเภททรัพยากร --</option>
            {RESOURCE_TYPES.map((t) => <option key={t} value={t}>{t.startsWith("บทความวิจัย") ? "บทความวิจัยการประชุมวิชาการฯ" : t}</option>)}
            <option value={UNSPECIFIED}>{UNSPECIFIED}</option>
          </select>

          <select
            value={filterMajor}
            onChange={(e) => resetPage(setFilterMajor)(e.target.value)}
            className={`border rounded-xl px-3 py-2 text-xs sm:text-sm font-semibold outline-none shadow-sm max-w-[180px] truncate cursor-pointer transition-colors ${filterMajor ? "bg-indigo-50 border-indigo-500 text-indigo-700 ring-1 ring-indigo-300" : "bg-white border-slate-200 text-slate-700 focus:border-blue-500"}`}
          >
            <option value="">-- ทุกสาขาวิชา --</option>
            {MAJOR_FILTER_OPTIONS.map((m) => <option key={m} value={m}>{m}</option>)}
            <option value={UNSPECIFIED}>{UNSPECIFIED}</option>
          </select>

          <select
            value={filterTdc}
            onChange={(e) => resetPage(setFilterTdc)(e.target.value as "" | "yes" | "no")}
            aria-label="สถานะการเผยแพร่บน TDC"
            className={`border rounded-xl px-3 py-2 text-xs sm:text-sm font-semibold outline-none shadow-sm cursor-pointer transition-colors ${filterTdc ? "bg-amber-50 border-amber-500 text-amber-800 ring-1 ring-amber-300" : "bg-white border-slate-200 text-slate-700 focus:border-blue-500"}`}
          >
            <option value="">-- ทุกสถานะ TDC --</option>
            <option value="yes">เผยแพร่บน TDC</option>
            <option value="no">ไม่ได้เผยแพร่บน TDC</option>
          </select>

          <div className="relative w-32">
            <input
              type="text"
              placeholder="ปีพิมพ์ (2568)"
              value={filterYear}
              onChange={(e) => resetPage(setFilterYear)(e.target.value)}
              className={`w-full pl-8 pr-3 py-2 rounded-xl border outline-none shadow-sm text-xs sm:text-sm font-semibold transition-colors ${filterYear ? "bg-purple-50 border-purple-500 text-purple-700 ring-1 ring-purple-300" : "bg-white border-slate-200 text-slate-700 focus:border-blue-500"}`}
            />
            <Calendar className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
          </div>

          {hasFilters && (
            <button onClick={clearFilters} className="p-2 bg-red-100 hover:bg-red-200 text-red-600 rounded-xl text-xs font-bold transition-colors flex items-center gap-1" title="ล้างการค้นหาและตัวกรองทั้งหมด">
              <RotateCcw className="w-4 h-4" /> <span className="hidden sm:inline">ล้างตัวกรอง</span>
            </button>
          )}

          <div className="relative flex-1 sm:w-60">
            <input
              type="text"
              placeholder="ค้นหาชื่อเรื่อง, ผู้แต่ง, PID..."
              value={search}
              onChange={(e) => resetPage(setSearch)(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 outline-none focus:border-blue-500 shadow-sm text-xs sm:text-sm bg-white"
            />
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-500 text-sm border-b border-slate-200">
                <th className="p-4 font-bold w-12 text-center">ID</th>
                <th className="p-4 font-bold">ชื่อเรื่อง (TH/EN)</th>
                <th className="p-4 font-bold w-48">ผู้แต่ง & สาขา</th>
                <th className="p-4 font-bold w-32 text-center">ประเภท</th>
                <th className="p-4 font-bold w-24 text-center">ปีที่พิมพ์</th>
                <th className="p-4 font-bold w-24 text-center">จัดการ</th>
              </tr>
            </thead>
            <tbody>
              {list.loading && rows.length === 0 ? (
                <tr><td colSpan={6} className="p-10 text-center"><Loader2 className="w-8 h-8 animate-spin mx-auto text-blue-500" /></td></tr>
              ) : list.error ? (
                <tr><td colSpan={6} className="p-10 text-center text-red-600 font-bold">โหลดข้อมูลไม่สำเร็จ: {list.error}</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={6} className="p-10 text-center text-slate-500 font-bold">ไม่พบข้อมูลตามเงื่อนไขที่เลือก</td></tr>
              ) : (
                rows.map((item) => (
                  <tr key={item.id} className={`border-b border-slate-100 hover:bg-slate-50 transition-colors ${list.loading ? "opacity-60" : ""}`}>
                    <td className="p-4 text-center text-sm font-semibold text-slate-400">
                      {item.id}
                      {item.pid && <span className="block text-[10px] font-mono text-slate-300">{item.pid}</span>}
                    </td>
                    <td className="p-4">
                      <p className="font-bold text-blue-700 line-clamp-1" lang={displayTitleLang(item)} title={displayTitle(item)}>{displayTitle(item)}</p>
                      {secondaryTitle(item) && <p className="text-sm text-slate-500 italic line-clamp-1">{secondaryTitle(item)}</p>}
                      <a href={`/pid/${encodeURIComponent(getPid(item))}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline mt-0.5 mr-2" title="เปิดหน้างานวิจัย (ลิงก์ถาวร)">
                        <ExternalLink className="w-3 h-3" /> /pid/{getPid(item)}
                      </a>
                      {item.call_number && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200 w-max mt-1">
                          <Bookmark className="w-3 h-3 text-amber-600" /> {item.call_number}
                        </span>
                      )}
                    </td>
                    <td className="p-4">
                      <p className="font-bold text-slate-700 text-sm line-clamp-1" title={item.author}>{item.author || "-"}</p>
                      <p className="text-xs text-slate-500 line-clamp-1 mt-0.5" title={item.major}>{item.major || "-"}</p>
                    </td>
                    <td className="p-4 text-center">
                      <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-purple-50 text-purple-700 border border-purple-100">{item.resource_type || "วิทยานิพนธ์"}</span>
                    </td>
                    <td className="p-4 text-center font-bold text-slate-600">{item.publish_year || "-"}</td>
                    <td className="p-4 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <button onClick={() => setEditingItem(item)} className="p-2 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded-lg transition-colors" title="แก้ไข"><Edit className="w-4 h-4" /></button>
                        <button onClick={() => handleDelete(item)} className="p-2 bg-red-50 text-red-600 hover:bg-red-100 rounded-lg transition-colors" title="ลบ"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="p-4 border-t border-slate-200 flex justify-between items-center bg-slate-50">
          <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-bold disabled:opacity-50 hover:bg-slate-50">ก่อนหน้า</button>
          <span className="text-sm font-bold text-slate-600">หน้า {page} จาก {Math.ceil(total / PAGE_SIZE) || 1}</span>
          <button onClick={() => setPage((p) => p + 1)} disabled={rows.length < PAGE_SIZE} className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-bold disabled:opacity-50 hover:bg-slate-50">ถัดไป</button>
        </div>
      </div>

      {editingItem && (
        <EditThesisModal
          key={String(editingItem.id)}
          item={editingItem}
          onClose={() => setEditingItem(null)}
          onSaved={() => { setEditingItem(null); refresh(); }}
        />
      )}
    </div>
  );
}
