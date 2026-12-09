// app/favorites/FavoritesClient.tsx
"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Calendar, Download, FileDown, Heart, Loader2, Search, User } from "lucide-react";
import { CITATION_FORMATS, toCitations, type CitationFormat } from "../lib/citation";
import { useMember } from "../components/member/MemberProvider";
import { UserMenu } from "../components/member/UserMenu";
import { FavoriteButton } from "../components/member/FavoriteButton";
import { fetchJson, errorMessage } from "../utils/http";
import { toDriveDirectDownload } from "../utils/drive";
import type { Thesis } from "../types/thesis";
import { displayTitle, displayTitleLang, secondaryTitle } from '../lib/title';

interface Item { thesis: Thesis; saved_at: string }

export default function FavoritesClient() {
  const { user, login, isFavorite } = useMember();
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");

  useEffect(() => {
    if (!user) return;
    fetchJson<{ items: Item[] }>("/api/favorites?full=1")
      .then((r) => setItems(r.items))
      .catch((err) => setError(errorMessage(err)));
  }, [user]);

  // กดเลิกถูกใจในหน้านี้ → ซ่อนรายการทันที (ข้อมูลหลักอยู่ใน MemberProvider)
  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (items ?? []).filter(({ thesis }) => isFavorite(thesis.id) && (!q ||
      `${thesis.title_th ?? ""} ${thesis.title_en ?? ""} ${thesis.author} ${thesis.keywords ?? ""} ${thesis.pid ?? ""}`.toLowerCase().includes(q)));
  }, [items, filter, isFavorite]);

  const exportCitations = (format: CitationFormat) => {
    const { mime, ext } = CITATION_FORMATS[format];
    const blob = new Blob([toCitations(visible.map((i) => i.thesis), format, window.location.origin)], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nbu-ir-favorites.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <main id="main" tabIndex={-1} className="min-h-screen bg-slate-50 dark:bg-[#080d1a] text-slate-800 dark:text-slate-100 py-10 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex justify-between items-center">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-2.5 rounded-xl shadow-sm">
            <ArrowLeft className="w-4 h-4" /> กลับสู่หน้าสืบค้นหลัก
          </Link>
          <UserMenu />
        </div>

        <h1 className="text-2xl font-extrabold flex items-center gap-2"><Heart className="w-6 h-6 text-rose-500 fill-current" /> รายการที่ถูกใจ</h1>

        {user === undefined && <Loader2 className="w-6 h-6 animate-spin text-slate-400" />}

        {user === null && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-4">
            <p className="text-slate-600 dark:text-slate-300">เข้าสู่ระบบด้วยบัญชี Google เพื่อบันทึกและดูงานวิจัยที่ถูกใจได้จากทุกอุปกรณ์</p>
            <button onClick={login} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white font-bold hover:bg-blue-700">เข้าสู่ระบบด้วย Google</button>
          </div>
        )}

        {user && error && <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-bold">{error}</div>}
        {user && !error && items === null && <Loader2 className="w-6 h-6 animate-spin text-slate-400" />}

        {user && items && (
          <>
            {items.length > 0 && (
              <label className="relative block">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="ค้นในรายการที่ถูกใจ..."
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200" />
              </label>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-slate-600 dark:text-slate-400">{visible.length.toLocaleString()} รายการ</p>
              {visible.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  <span className="text-xs text-slate-600 dark:text-slate-400 self-center">ส่งออกรายการอ้างอิง{filter.trim() ? " (เฉพาะที่ค้นพบ)" : ""}:</span>
                  {(["ris", "bibtex"] as const).map((f) => (
                    <button key={f} onClick={() => exportCitations(f)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">
                      <FileDown className="w-3.5 h-3.5" aria-hidden /> {f === "ris" ? "RIS (EndNote / Zotero / Mendeley)" : "BibTeX"}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {visible.length === 0 && (
              <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center text-slate-500">
                {items.length === 0 ? "ยังไม่มีรายการที่ถูกใจ — กดรูปหัวใจที่ผลการค้นหาเพื่อบันทึกไว้" : "ไม่พบรายการที่ตรงกับคำค้น"}
              </div>
            )}
            <ul className="space-y-3">
              {visible.map(({ thesis, saved_at }) => (
                <li key={thesis.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex gap-4">
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <Link href={`/thesis/${thesis.id}`} className="font-bold text-blue-700 dark:text-blue-400 hover:underline leading-snug block" lang={displayTitleLang(thesis)}>{displayTitle(thesis)}</Link>
                    {secondaryTitle(thesis) && <p lang="en" className="text-sm italic text-slate-500 dark:text-slate-400">{thesis.title_en}</p>}
                    <p className="text-sm text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-4 gap-y-1">
                      <span className="inline-flex items-center gap-1"><User className="w-3.5 h-3.5" /> {thesis.author}</span>
                      {thesis.publish_year && <span className="inline-flex items-center gap-1"><Calendar className="w-3.5 h-3.5" /> {thesis.publish_year}</span>}
                      {thesis.major && <span className="text-slate-500">{thesis.major}</span>}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">บันทึกเมื่อ {new Date(saved_at).toLocaleDateString("th-TH", { dateStyle: "medium" })}</p>
                  </div>
                  <div className="flex flex-col gap-2 shrink-0">
                    <FavoriteButton thesisId={thesis.id} />
                    {thesis.drive_url && (
                      <a href={toDriveDirectDownload(thesis.drive_url)} title="ดาวน์โหลด" aria-label="ดาวน์โหลด"
                        className="inline-flex items-center justify-center rounded-xl px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white"><Download className="w-4 h-4" /></a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </main>
  );
}
