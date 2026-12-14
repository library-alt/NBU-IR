// app/admin/_components/SubjectHeadingLookup.tsx
// ปุ่ม "ค้นหัวเรื่อง": ค้นจากระบบ Smart Subject Finder → กดหัวเรื่องเพื่อนำมาเชื่อมคำ (ใส่ " -- " ให้) แล้วกด "ตกลง" จึงเพิ่มเป็นบรรทัดใหม่
// หรือกด "เพิ่มเลย" เพื่อเพิ่มหัวเรื่องนั้นทันที (เพิ่มได้หลายหัวเรื่อง)
"use client";

import { useState } from "react";
import { ArrowDownToLine, Check, ExternalLink, Link2, Loader2, Plus, Search, Tags, X } from "lucide-react";
import { type SubjectHeadingMode, type SubjectHeadingResult, type SubjectHeadingSearch, hasSubjectHeading, initialSubjectQuery } from "../../lib/subject-headings";
import { errorMessage, fetchJson } from "../../utils/http";
import { normalizeSubjectHeading } from "../../lib/thesis";

interface Props {
  /** ค่าปัจจุบันของช่องหัวเรื่อง (บรรทัดละ 1 หัวเรื่อง) ใช้แสดงว่าหัวเรื่องไหนเพิ่มแล้ว */
  value: string | null | undefined;
  /** คำสืบค้นของเล่ม (ใช้คำแรกเป็นคำค้นตั้งต้น) */
  keywords?: string | null;
  /** ชื่อเรื่อง (ใช้เป็นคำค้นตั้งต้นเมื่อไม่มีคำสืบค้น) */
  title?: string | null;
  /** เล่มภาษาอังกฤษ: แสดงหัวเรื่องภาษาอังกฤษก่อน */
  preferEnglish?: boolean;
  onAdd: (heading: string) => void;
}

const MODES: [SubjectHeadingMode, string, string][] = [
  ["all", "ผสม", "คำตรงตัว + ความหมายใกล้เคียง"],
  ["keyword", "คำตรงตัว", "เร็วที่สุด"],
  ["vector", "ความหมาย", "หาหัวเรื่องที่ความหมายใกล้เคียง แม้ไม่มีคำตรงกัน"],
];

const SITE_URL = "https://subjectheading.vercel.app";

/** หัวเรื่องย่อยที่ใช้บ่อย: กดเพื่อเชื่อมต่อท้าย */
const QUICK_TH = ["วิจัย", "การจัดการ", "การบริหาร", "ไทย", "กรุงเทพฯ"];
const QUICK_EN = ["Research", "Management", "Administration", "Thailand", "Bangkok"];

export function SubjectHeadingLookup({ value, keywords, title, preferEnglish = false, onAdd }: Props) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<SubjectHeadingMode>("all");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<SubjectHeadingSearch | null>(null);
  // ช่องเชื่อมคำ: ส่วนของหัวเรื่องที่รอกด "ตกลง"
  const [parts, setParts] = useState<string[]>([]);
  const [manual, setManual] = useState("");
  const [lastAdded, setLastAdded] = useState("");

  const draft = normalizeSubjectHeading(parts.join(" -- "));
  const quick = preferEnglish ? QUICK_EN : QUICK_TH;

  /** เพิ่มส่วนต่อท้าย (รับข้อความที่มี "--" อยู่แล้ว จะแยกเป็นหลายส่วน) */
  const addPart = (text: string) => {
    const pieces = text.split(/\s*-{2,}\s*/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
    if (pieces.length > 0) setParts((prev) => [...prev, ...pieces]);
  };

  const addManual = () => {
    addPart(manual);
    setManual("");
  };

  const commit = (heading: string) => {
    const clean = normalizeSubjectHeading(heading);
    if (!clean) return;
    onAdd(clean);
    setLastAdded(clean);
  };

  const confirmDraft = () => {
    const pending = manual.trim() ? normalizeSubjectHeading([...parts, manual].join(" -- ")) : draft;
    if (!pending) return;
    commit(pending);
    setParts([]);
    setManual("");
  };

  const search = async (query: string, m: SubjectHeadingMode = mode) => {
    if (query.trim().length < 2) return;
    setLoading(true);
    setError(null);
    try {
      setData(await fetchJson<SubjectHeadingSearch>(`/api/admin/subject-headings?mode=${m}&q=${encodeURIComponent(query.trim())}`));
    } catch (err) {
      setError(errorMessage(err));
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  const start = () => {
    const query = initialSubjectQuery(keywords, title);
    setQ(query);
    setOpen(true);
    setError(null);
    setData(null);
    setParts([]);
    setManual("");
    setLastAdded("");
    if (query.length >= 2) void search(query);
  };

  const switchMode = (m: SubjectHeadingMode) => {
    if (m === mode) return;
    setMode(m);
    if (q.trim().length >= 2) void search(q, m);
  };

  const headingButton = (heading: string | null, lang: "TH" | "EN") => {
    if (!heading) return null;
    const added = hasSubjectHeading(value, heading);
    return (
      <div className={`flex items-stretch rounded-lg border text-sm overflow-hidden ${added ? "bg-emerald-50 border-emerald-200" : "bg-white border-slate-200"}`}>
        <button
          type="button"
          onClick={() => addPart(heading)}
          lang={lang === "TH" ? "th" : "en"}
          className="flex-1 min-w-0 text-left px-3 py-2 inline-flex items-start gap-2 hover:bg-teal-50 text-slate-800"
          title="นำไปเชื่อมคำในช่องด้านบน (ต่อด้วย -- ได้) แล้วกดตกลง"
        >
          <span className="shrink-0 mt-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">{lang}</span>
          <span className="flex-1 font-semibold">{heading}</span>
          <span className="shrink-0 text-xs font-bold inline-flex items-center gap-1 text-teal-700"><Link2 className="w-3.5 h-3.5" /> เชื่อมคำ</span>
        </button>
        <button
          type="button"
          onClick={() => commit(heading)}
          disabled={added}
          className={`shrink-0 px-3 border-l text-xs font-bold inline-flex items-center gap-1 ${added ? "border-emerald-200 text-emerald-700 cursor-default" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}
          title={added ? "อยู่ในช่องหัวเรื่องแล้ว" : "เพิ่มหัวเรื่องนี้เป็นบรรทัดใหม่ทันที"}
        >
          {added ? <><Check className="w-3.5 h-3.5" /> เพิ่มแล้ว</> : <><Plus className="w-3.5 h-3.5" /> เพิ่มเลย</>}
        </button>
      </div>
    );
  };

  const row = (r: SubjectHeadingResult) => {
    return (
      <article key={r.id} className="p-3 border border-slate-200 rounded-2xl space-y-2">
        <div className="space-y-1.5">
          {preferEnglish ? <>{headingButton(r.english, "EN")}{headingButton(r.thai, "TH")}</> : <>{headingButton(r.thai, "TH")}{headingButton(r.english, "EN")}</>}
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className={`px-2 py-0.5 rounded-full ${r.exact ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
            {r.exact ? "ตรงตัว" : r.similarity !== null ? `ใกล้เคียง ${(r.similarity * 100).toFixed(0)}%` : "ใกล้เคียง"}
          </span>
          {r.source && <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{r.source}</span>}
          {r.usedCount > 0 && <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-600">ถูกนำไปใช้ {r.usedCount} ครั้ง</span>}
        </div>
      </article>
    );
  };

  return (
    <>
      <button type="button" onClick={start} className="shrink-0 px-3 py-1.5 bg-white border border-teal-300 text-teal-800 hover:bg-teal-50 rounded-lg text-xs font-bold inline-flex items-center gap-1.5" title="ค้นหัวเรื่องจากระบบ Smart Subject Finder แล้วกดเพิ่มลงช่องหัวเรื่อง">
        <Tags className="w-3.5 h-3.5" /> ค้นหัวเรื่อง
      </button>

      {open && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-labelledby="subject-lookup-title" className="bg-white w-full max-w-2xl max-h-[85vh] rounded-3xl shadow-2xl flex flex-col">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-3">
              <h2 id="subject-lookup-title" className="font-extrabold text-teal-800 flex items-center gap-2"><Tags className="w-5 h-5" /> ค้นหัวเรื่อง</h2>
              <button type="button" onClick={() => setOpen(false)} className="p-2 rounded-full hover:bg-red-50 text-slate-500 hover:text-red-600" aria-label="ปิด"><X className="w-5 h-5" /></button>
            </div>

            <div role="radiogroup" aria-label="วิธีค้น" className="px-5 pt-4 flex flex-wrap gap-2">
              {MODES.map(([m, label, hint]) => (
                <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => switchMode(m)} disabled={loading} title={hint}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border ${mode === m ? "bg-teal-600 border-teal-600 text-white" : "bg-white border-slate-300 text-slate-700 hover:bg-teal-50"} disabled:opacity-60`}>
                  {label}
                </button>
              ))}
            </div>

            <form onSubmit={(e) => { e.preventDefault(); void search(q); }} className="p-5 pt-3 pb-3 flex gap-2">
              <label htmlFor="subject-lookup-q" className="sr-only">คำค้นหัวเรื่อง</label>
              <input id="subject-lookup-q" value={q} onChange={(e) => setQ(e.target.value)} className="flex-1 p-2.5 border border-slate-200 rounded-xl text-sm outline-none focus:border-teal-400" placeholder="พิมพ์คำค้น เช่น มลพิษ, การจัดการ, Pollution" />
              <button type="submit" disabled={loading || q.trim().length < 2} className="px-4 bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-xl text-sm inline-flex items-center gap-1.5 disabled:opacity-50">
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />} ค้นหา
              </button>
            </form>

            {/* ช่องเชื่อมคำ: กดหัวเรื่องจากผลค้น หรือพิมพ์เอง → ระบบใส่ " -- " ให้ → กดตกลงจึงเพิ่มลงช่องหัวเรื่อง */}
            <div className="mx-5 mb-3 p-3 rounded-2xl border border-dashed border-teal-300 bg-teal-50/40 space-y-2">
              <p className="text-xs font-bold text-teal-800 flex items-center gap-1.5"><Link2 className="w-3.5 h-3.5" /> เชื่อมคำหัวเรื่อง</p>
              <div className="flex flex-wrap items-center gap-1.5 min-h-9">
                {parts.length === 0 && <span className="text-xs text-slate-500">กด “เชื่อมคำ” ที่หัวเรื่องด้านล่าง หรือพิมพ์เองในช่องนี้</span>}
                {parts.map((p, i) => (
                  <span key={`${p}-${i}`} className="inline-flex items-center gap-1.5">
                    {i > 0 && <span className="text-sm font-bold text-slate-400" aria-hidden>--</span>}
                    <span className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-lg bg-white border border-teal-200 text-sm font-semibold text-slate-800">
                      {p}
                      <button type="button" onClick={() => setParts((prev) => prev.filter((_, j) => j !== i))} aria-label={`เอา "${p}" ออก`} className="p-0.5 rounded text-slate-400 hover:text-red-600"><X className="w-3 h-3" /></button>
                    </span>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <label htmlFor="subject-compose-input" className="sr-only">พิมพ์หัวเรื่องหรือหัวเรื่องย่อย</label>
                <input id="subject-compose-input" value={manual} onChange={(e) => setManual(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "+") { e.preventDefault(); addManual(); }
                    else if (e.key === "Enter") { e.preventDefault(); if (manual.trim() && e.shiftKey) addManual(); else confirmDraft(); }
                  }}
                  placeholder={parts.length ? (preferEnglish ? "Subdivision" : "พิมพ์หัวเรื่องย่อย แล้วกด +") : (preferEnglish ? "Main heading" : "พิมพ์หัวเรื่องหลัก แล้วกด +")}
                  className="flex-1 min-w-0 p-2 border border-slate-200 rounded-lg text-sm outline-none focus:border-teal-400 bg-white" />
                <button type="button" onClick={addManual} disabled={!manual.trim()} aria-label="เพิ่มเป็นส่วนต่อท้าย (ใส่ -- ให้)" title="เพิ่มเป็นส่วนต่อท้าย (ใส่ -- ให้)"
                  className="px-3 rounded-lg border border-teal-300 bg-white text-teal-700 hover:bg-teal-50 disabled:opacity-40"><Plus className="w-4 h-4" /></button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-slate-500">ต่อท้าย:</span>
                {quick.map((w) => (
                  <button key={w} type="button" onClick={() => addPart(w)} className="px-2 py-0.5 rounded-full border border-slate-200 bg-white text-xs text-slate-600 hover:border-teal-300 hover:text-teal-700">+ {w}</button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-600 min-w-0 break-words">
                  {draft || manual.trim() ? <>จะได้: <span className="font-bold text-slate-900">{normalizeSubjectHeading([...parts, manual].join(" -- "))}</span></> : lastAdded ? <span className="text-emerald-700 font-bold">เพิ่ม “{lastAdded}” ลงช่องหัวเรื่องแล้ว</span> : null}
                </p>
                <div className="flex gap-2 shrink-0">
                  {(parts.length > 0 || manual) && <button type="button" onClick={() => { setParts([]); setManual(""); }} className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-200">ล้าง</button>}
                  <button type="button" onClick={confirmDraft} disabled={!draft && !manual.trim()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-40">
                    <ArrowDownToLine className="w-3.5 h-3.5" /> ตกลง เพิ่มลงช่องหัวเรื่อง
                  </button>
                </div>
              </div>
            </div>

            <div className="px-5 pb-5 overflow-y-auto flex-1 space-y-3" aria-live="polite">
              {error && <p className="p-3 bg-red-50 border border-red-200 rounded-xl text-sm font-bold text-red-800">{error}</p>}
              {loading && <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> กำลังค้นหัวเรื่อง... (ครั้งแรกอาจใช้เวลาสักครู่)</p>}
              {!loading && data && data.modeUsed !== data.mode && (
                <p className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800">โมเดลค้นตามความหมายยังไม่พร้อม จึงแสดงผลแบบคำตรงตัวไปก่อน — กดค้นหาอีกครั้งในอีกสักครู่เพื่อดูหัวเรื่องที่ความหมายใกล้เคียง</p>
              )}
              {!loading && data && data.results.length === 0 && (
                <p className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-600">ไม่พบหัวเรื่อง — ลองคำที่สั้นลง หรือเลือกค้นแบบ &quot;ความหมาย&quot;</p>
              )}
              {!loading && data?.results.map(row)}
              {!loading && data && data.results.length > 0 && (
                <p className="text-xs text-slate-500 flex flex-wrap items-center gap-1">
                  {data.hasMore ? "แสดง 20 รายการแรก — พิมพ์คำค้นให้เจาะจงขึ้นถ้ายังไม่พบ ·" : ""}
                  <a href={`${SITE_URL}/`} target="_blank" rel="noopener noreferrer" className="font-bold text-teal-700 hover:underline inline-flex items-center gap-1">เปิด Smart Subject Finder (แท็บใหม่) <ExternalLink className="w-3 h-3" /></a>
                </p>
              )}
            </div>

            <div className="p-4 border-t border-slate-100 flex items-center justify-between gap-3">
              <p className="text-xs text-slate-500">“เชื่อมคำ” = นำไปต่อกันด้วย -- แล้วกดตกลง · “เพิ่มเลย” = เพิ่มทันที · Enter = ตกลง, + = เพิ่มส่วนต่อท้าย · แก้ไขได้ในช่องหัวเรื่องก่อนบันทึก</p>
              <button type="button" onClick={() => setOpen(false)} className="shrink-0 px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white font-bold rounded-xl text-sm">เสร็จ</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
