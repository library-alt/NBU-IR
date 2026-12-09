// app/admin/_components/KohaCallNumberLookup.tsx
// ปุ่ม "ค้นใน Koha": ค้นด้วยชื่อเรื่องหรือชื่อผู้แต่ง → แสดงรายละเอียดแต่ละระเบียนให้ตรวจก่อน → กดใช้เลขเรียกหนังสือ
"use client";

import { useState } from "react";
import { BookOpen, ExternalLink, Loader2, Search, X } from "lucide-react";
import type { KohaRecord, KohaSearchBy } from "../../lib/koha";
import { HttpError, errorMessage, fetchJson } from "../../utils/http";

type Result = KohaRecord & { url: string };
interface LookupError { message: string; steps?: string[]; hint?: string; opacSearch?: string }

interface Props {
  /** ชื่อเรื่องที่ใช้ค้นตั้งต้น (ชื่อไทย ถ้าไม่มีใช้ชื่ออังกฤษ) */
  title: string;
  /** ชื่อผู้แต่งที่ใช้ค้นตั้งต้นเมื่อเลือกค้นด้วยผู้แต่ง (ใช้คนแรก ถ้ามีหลายคน) */
  author?: string;
  onPick: (callNumber: string, record: Result) => void;
}

const firstAuthor = (a?: string) => (a ?? "").split(/[;,\n]/)[0].trim();

export function KohaCallNumberLookup({ title, author, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const [by, setBy] = useState<KohaSearchBy>("title");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<LookupError | null>(null);
  const [results, setResults] = useState<Result[] | null>(null);

  const search = async (query: string, mode: KohaSearchBy = by) => {
    if (query.trim().length < 2) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchJson<{ records: Result[] }>(`/api/admin/koha?by=${mode}&q=${encodeURIComponent(query.trim())}`);
      setResults(res.records);
    } catch (err) {
      const body = err instanceof HttpError ? (err.body as Partial<LookupError> | null) : null;
      setError({ message: errorMessage(err), steps: body?.steps, hint: body?.hint, opacSearch: body?.opacSearch });
      setResults(null);
    } finally {
      setLoading(false);
    }
  };

  const initial = (mode: KohaSearchBy) => (mode === "author" ? firstAuthor(author) : title.trim());

  const start = () => {
    // มีชื่อเรื่องค้นด้วยชื่อเรื่องก่อน ถ้าไม่มีแต่มีผู้แต่ง ค้นด้วยผู้แต่ง
    const mode: KohaSearchBy = title.trim() || !firstAuthor(author) ? "title" : "author";
    const query = initial(mode);
    setBy(mode);
    setQ(query);
    setOpen(true);
    setError(null);
    setResults(null);
    if (query) void search(query, mode);
  };

  const switchMode = (mode: KohaSearchBy) => {
    if (mode === by) return;
    const query = initial(mode);
    setBy(mode);
    setQ(query);
    setError(null);
    setResults(null);
    if (query) void search(query, mode);
  };

  return (
    <>
      <button type="button" onClick={start} className="shrink-0 px-3 py-2 bg-white border border-amber-300 text-amber-800 hover:bg-amber-100 rounded-lg text-xs font-bold inline-flex items-center gap-1.5" title="ค้นเลขเรียกหนังสือจากระบบห้องสมุด (Koha) ด้วยชื่อเรื่องหรือชื่อผู้แต่ง">
        <BookOpen className="w-3.5 h-3.5" /> ค้นใน Koha
      </button>

      {open && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-labelledby="koha-title" className="bg-white w-full max-w-3xl max-h-[85vh] rounded-3xl shadow-2xl flex flex-col">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-3">
              <h2 id="koha-title" className="font-extrabold text-amber-800 flex items-center gap-2"><BookOpen className="w-5 h-5" /> ค้นเลขเรียกหนังสือจาก Koha</h2>
              <button type="button" onClick={() => setOpen(false)} className="p-2 rounded-full hover:bg-red-50 text-slate-500 hover:text-red-600" aria-label="ปิด"><X className="w-5 h-5" /></button>
            </div>

            <div role="radiogroup" aria-label="ค้นด้วย" className="px-5 pt-4 flex gap-2">
              {([["title", "ชื่อเรื่อง"], ["author", "ชื่อผู้แต่ง"]] as const).map(([mode, label]) => (
                <button key={mode} type="button" role="radio" aria-checked={by === mode} onClick={() => switchMode(mode)} disabled={loading}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border ${by === mode ? "bg-amber-600 border-amber-600 text-white" : "bg-white border-slate-300 text-slate-700 hover:bg-amber-50"} disabled:opacity-60`}>
                  ค้นด้วย{label}
                </button>
              ))}
            </div>

            <form onSubmit={(e) => { e.preventDefault(); void search(q); }} className="p-5 pt-3 pb-3 flex gap-2">
              <label htmlFor="koha-q" className="sr-only">{by === "author" ? "ชื่อผู้แต่งที่ค้น" : "ชื่อเรื่องที่ค้น"}</label>
              <input id="koha-q" value={q} onChange={(e) => setQ(e.target.value)} className="flex-1 p-2.5 border border-slate-200 rounded-xl text-sm outline-none focus:border-amber-400" placeholder={by === "author" ? "พิมพ์ชื่อผู้แต่ง เช่น วราภร พันธุ์จันทร์ดี (ลองเฉพาะชื่อหรือนามสกุลถ้าไม่พบ)" : "พิมพ์ชื่อเรื่อง (ตัดให้สั้นลงถ้าไม่พบ)"} />
              <button type="submit" disabled={loading || q.trim().length < 2} className="px-4 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-sm inline-flex items-center gap-1.5 disabled:opacity-50">
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />} ค้นหา
              </button>
            </form>

            <div className="px-5 pb-5 overflow-y-auto flex-1 space-y-3" aria-live="polite">
              {error && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800 space-y-1.5">
                  <p className="font-bold">{error.message}</p>
                  {error.steps && error.steps.length > 0 && (
                    <ul className="list-disc pl-5 text-xs text-red-700">{error.steps.map((st) => <li key={st}>{st}</li>)}</ul>
                  )}
                  {error.hint && <p className="text-xs">{error.hint}</p>}
                  {error.opacSearch && (
                    <a href={error.opacSearch} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 hover:underline">
                      ค้นเองใน OPAC (แท็บใหม่) แล้วคัดลอกเลขเรียกมาวาง <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              )}
              {loading && <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> กำลังค้นใน Koha...</p>}
              {results && results.length === 0 && !loading && (
                <p className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-600">{by === "author" ? "ไม่พบใน Koha — ลองพิมพ์เฉพาะชื่อหรือเฉพาะนามสกุล หรือสลับไปค้นด้วยชื่อเรื่อง" : "ไม่พบใน Koha — ลองตัดชื่อเรื่องให้สั้นลง หรือสลับไปค้นด้วยชื่อผู้แต่ง"}</p>
              )}
              {results?.map((r) => (
                <article key={r.biblionumber} className="p-4 border border-slate-200 rounded-2xl space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-bold text-blue-700 leading-snug">{r.title || "(ไม่มีชื่อเรื่อง)"}</h3>
                    <a href={r.url} target="_blank" rel="noopener noreferrer" className="shrink-0 text-xs font-bold text-slate-500 hover:text-blue-600 inline-flex items-center gap-1">
                      ดูใน OPAC <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-slate-700">
                    <div className="flex gap-1.5"><dt className="font-bold text-slate-500">ผู้แต่ง:</dt><dd>{r.author || "-"}</dd></div>
                    <div className="flex gap-1.5"><dt className="font-bold text-slate-500">ปีที่พิมพ์:</dt><dd>{r.year || "-"}</dd></div>
                    {r.note && <div className="flex gap-1.5 sm:col-span-2"><dt className="font-bold text-slate-500 shrink-0">หมายเหตุ:</dt><dd>{r.note}</dd></div>}
                    <div className="flex gap-1.5"><dt className="font-bold text-slate-500">Biblionumber:</dt><dd className="font-mono">{r.biblionumber}</dd></div>
                    <div className="flex gap-1.5"><dt className="font-bold text-slate-500">จำนวนตัวเล่ม:</dt><dd>{r.items.length}</dd></div>
                    {r.items.some((it) => it.branch) && (
                      <div className="flex gap-1.5 sm:col-span-2"><dt className="font-bold text-slate-500 shrink-0">ห้องสมุด:</dt><dd>{Array.from(new Set(r.items.map((it) => it.branch).filter(Boolean))).join(", ")}</dd></div>
                    )}
                  </dl>
                  {r.callNumbers.length > 0 ? (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {r.callNumbers.map((cn) => (
                        <button key={cn} type="button" onClick={() => { onPick(cn, r); setOpen(false); }} className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg text-sm font-bold text-amber-900 inline-flex items-center gap-2">
                          <span className="font-mono">{cn}</span> <span className="text-xs text-amber-700">ใช้เลขนี้</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 italic">ระเบียนนี้ไม่มีเลขเรียกหนังสือ</p>
                  )}
                </article>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
