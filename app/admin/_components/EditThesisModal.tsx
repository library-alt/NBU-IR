// app/admin/_components/EditThesisModal.tsx
// ฟอร์มแก้ไขข้อมูล 1 รายการ + เครื่องมือ AI (สรุป, เตรียมแชท) + ตรวจรายการที่อาจซ้ำ
"use client";

import { useState } from "react";
import { Bookmark, Copy, Link2, Loader2, Minus, Plus, Save, SearchCheck, X } from "lucide-react";
import { EDUCATION_LEVELS, MAJOR_FILTER_OPTIONS, RESOURCE_TYPES } from "../../constants/catalog";
import { useToast } from "../../components/ui/Toaster";
import type { DuplicateCandidate, Thesis } from "../../types/thesis";
import { extractPdfText } from "../../utils/pdfChunker";
import { errorMessage, fetchJson } from "../../utils/http";
import { ChatIndexPanel } from "./ChatIndexPanel";
import { FindingsPanel } from "./FindingsPanel";
import { ComboInput } from "./ComboInput";
import { parseDegree } from "../../lib/degree";
import { toLibraryTitleCase } from "../../lib/title-case";
import { DEFAULT_PROGRAMS, facultyForMajor, facultyOptions, majorOptions } from "../../lib/programs";
import { usePrograms } from "../_lib/usePrograms";
import { PossibleDuplicates } from "./PossibleDuplicates";
import { KohaCallNumberLookup } from "./KohaCallNumberLookup";
import { SubjectHeadingLookup } from "./SubjectHeadingLookup";
import { addSubjectHeading } from "../../lib/subject-headings";
import { isEnglishOnly } from "../../lib/title";

interface Props {
  item: Thesis;
  onClose: () => void;
  onSaved: () => void;
}

interface SummarizeResponse {
  summary: string;
  methodology?: Partial<Pick<Thesis, "research_type" | "sample_size" | "instruments" | "statistics">>;
}

const MAX_SUMMARY_CHARS = 100_000;
const inputClass = "w-full p-3 border border-slate-200 rounded-xl outline-none focus:border-blue-500 bg-white";
const smallInputClass = "w-full p-2.5 bg-white border rounded-xl text-sm";

function splitAuthors(author?: string): string[] {
  const list = (author || "").split(",").map((a) => a.trim()).filter(Boolean);
  return list.length > 0 ? list : [""];
}

export function EditThesisModal({ item, onClose, onSaved }: Props) {
  const toast = useToast();
  // คณะยังว่าง: เติมจากหลักสูตรให้ (บันทึกเมื่อกดบันทึก)
  const [form, setForm] = useState<Thesis>(() => ({ ...item, faculty: item.faculty || facultyForMajor(item.major, DEFAULT_PROGRAMS) || item.faculty }));
  /** เล่มที่ยังไม่มีลิงก์ TDC ถือว่า "ไม่ได้เผยแพร่บน TDC" */
  const [notOnTdc, setNotOnTdc] = useState(() => !item.tdc_url?.trim());
  const { programs } = usePrograms();
  const [authors, setAuthors] = useState<string[]>(() => splitAuthors(item.author));
  const [isSaving, setIsSaving] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [isIndexing, setIsIndexing] = useState(false);
  const [isCheckingDup, setIsCheckingDup] = useState(false);
  const [similar, setSimilar] = useState<DuplicateCandidate[] | null>(null);

  const busy = isSaving || isSummarizing || isIndexing;
  const degreeInfo = parseDegree(form.major);
  const curriculum = degreeInfo.degree ? `หลักสูตร${degreeInfo.degree}` : "";
  const set = <K extends keyof Thesis>(key: K, value: Thesis[K]) => setForm((f) => ({ ...f, [key]: value }));

  const updateAuthors = (list: string[]) => {
    setAuthors(list);
    set("author", list.map((a) => a.trim()).filter(Boolean).join(", "));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const res = await fetchJson<{ reembedded?: boolean }>("/api/admin", { method: "PUT", json: form });
      toast.success(res.reembedded ? "บันทึกข้อมูลแล้ว (อัปเดต AI Embedding ให้ด้วย)" : "บันทึกข้อมูลเรียบร้อยแล้ว");
      onSaved();
    } catch (err) {
      toast.error(`บันทึกไม่สำเร็จ: ${errorMessage(err)}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSummarize = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsSummarizing(true);
    try {
      const text = await extractPdfText(file);
      if (!text.trim()) throw new Error("ไม่สามารถอ่านตัวหนังสือจากไฟล์ PDF ได้");
      const textToSend = text.length > MAX_SUMMARY_CHARS
        ? `${text.slice(0, MAX_SUMMARY_CHARS / 2)}\n\n...[ละเว้นเนื้อหากลางเล่ม]...\n\n${text.slice(-MAX_SUMMARY_CHARS / 2)}`
        : text;
      const data = await fetchJson<SummarizeResponse>("/api/admin/summarize", { method: "POST", json: { text: textToSend } });
      if (!data.summary) throw new Error("AI ไม่ได้ส่งบทสรุปกลับมา");
      setForm((f) => ({
        ...f,
        ai_summary: data.summary,
        research_type: data.methodology?.research_type || f.research_type,
        sample_size: data.methodology?.sample_size || f.sample_size,
        instruments: data.methodology?.instruments || f.instruments,
        statistics: data.methodology?.statistics || f.statistics,
      }));
      toast.success("AI สรุปเนื้อหาและสกัดระเบียบวิธีวิจัยสำเร็จ (อย่าลืมกดบันทึก)");
    } catch (err) {
      toast.error(`การประมวลผลล้มเหลว: ${errorMessage(err)}`);
    } finally {
      setIsSummarizing(false);
      e.target.value = "";
    }
  };

  const checkSimilar = async () => {
    setIsCheckingDup(true);
    try {
      const { matches } = await fetchJson<{ matches: DuplicateCandidate[] }>(`/api/admin/duplicates?id=${encodeURIComponent(String(item.id))}&threshold=0.9`);
      setSimilar(matches);
      if (matches.length === 0) toast.info("ไม่พบรายการที่คล้ายกันเกิน 90%");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setIsCheckingDup(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="bg-white w-full max-w-4xl max-h-[90vh] rounded-3xl shadow-2xl flex flex-col">
        <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50 rounded-t-3xl">
          <div>
            <h2 className="text-xl font-bold text-blue-700">แก้ไขข้อมูลวิทยานิพนธ์/งานวิจัย</h2>
            {item.pid && (
              <button type="button" onClick={() => { navigator.clipboard.writeText(item.pid!); toast.info(`คัดลอก ${item.pid} แล้ว`); }} className="mt-1 text-xs font-mono font-bold text-slate-500 hover:text-blue-600 inline-flex items-center gap-1">
                <Link2 className="w-3.5 h-3.5" /> {item.pid} <Copy className="w-3 h-3" />
              </button>
            )}
          </div>
          <button onClick={onClose} className="p-2 hover:bg-red-100 text-slate-500 hover:text-red-600 rounded-full" aria-label="ปิด"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-6 overflow-y-auto flex-1">
          <form id="edit-form" onSubmit={handleSave} className="space-y-6">
            <div className="space-y-4">
              <div><label htmlFor="edit-title-th" className="block text-sm font-bold mb-1">ชื่อเรื่อง (TH) <span className="font-normal text-slate-500 text-xs">— งานภาษาอังกฤษเว้นว่างได้</span></label><input id="edit-title-th" type="text" value={form.title_th || ""} onChange={(e) => set("title_th", e.target.value)} className={inputClass} required={!form.title_en?.trim()} /></div>
              <div><label htmlFor="edit-title-en" className="block text-sm font-bold mb-1">ชื่อเรื่อง (EN)</label><div className="flex gap-2"><input id="edit-title-en" type="text" value={form.title_en || ""} onChange={(e) => set("title_en", e.target.value)} className={inputClass} /><button type="button" onClick={() => set("title_en", toLibraryTitleCase(form.title_en))} title="ปรับตัวพิมพ์ตามหลักบรรณารักษ์ (คำแรกตัวใหญ่ ชื่อเฉพาะตัวใหญ่ ที่เหลือตัวเล็ก)" aria-label="ปรับตัวพิมพ์ชื่อเรื่องภาษาอังกฤษ" className="shrink-0 px-3 border border-slate-200 rounded-xl bg-white text-sm font-bold text-slate-700 hover:bg-blue-50 hover:text-blue-700">Aa</button></div></div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={checkSimilar} disabled={isCheckingDup} className="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 hover:bg-amber-100 px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50">
                {isCheckingDup ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <SearchCheck className="w-3.5 h-3.5" />} ตรวจหารายการที่คล้ายกัน (AI)
              </button>
            </div>
            {similar && <PossibleDuplicates matches={similar} title="รายการที่เนื้อหาคล้ายกัน" />}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-2xl">
                <label htmlFor="edit-call-number" className="block text-xs font-bold text-amber-800 mb-1.5 flex items-center gap-1.5"><Bookmark className="w-4 h-4 text-amber-600" /> เลขเรียกหนังสือ (Call Number)</label>
                <div className="flex gap-2"><input id="edit-call-number" type="text" value={form.call_number || ""} onChange={(e) => set("call_number", e.target.value)} className="w-full p-2.5 bg-white border border-amber-200 rounded-xl text-sm font-semibold text-slate-800 outline-none focus:border-amber-400 shadow-sm" placeholder="เช่น วพ 333.72 ว472น 2568" /><KohaCallNumberLookup title={form.title_th || form.title_en || ""} author={form.author || ""} onPick={(cn) => { set("call_number", cn); toast.success(`ใช้เลขเรียกหนังสือ ${cn} จาก Koha แล้ว`); }} /></div>
              </div>
              <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-2xl">
                <label className="block text-xs font-bold text-emerald-800 mb-1.5">DOI (ถ้ามี)</label>
                <input type="text" value={form.doi || ""} onChange={(e) => set("doi", e.target.value)} className="w-full p-2.5 bg-white border border-emerald-200 rounded-xl text-sm font-mono text-slate-800 outline-none focus:border-emerald-400 shadow-sm" placeholder="เช่น 10.14456/nbu.2025.12" />
              </div>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl">
              <label className="block text-sm font-bold mb-3 text-slate-700">ผู้จัดทำ / ผู้แต่ง (สามารถเพิ่มได้หลายคน)</label>
              {authors.map((author, idx) => (
                <div key={idx} className="flex items-center gap-2 mb-3">
                  <div className="bg-white border border-slate-200 text-slate-400 font-bold px-3.5 py-3 rounded-xl shadow-sm">{idx + 1}</div>
                  <input type="text" value={author} onChange={(e) => { const list = [...authors]; list[idx] = e.target.value; updateAuthors(list); }} className={`${inputClass} shadow-sm`} placeholder="ชื่อ - นามสกุล" required={idx === 0} />
                  <button type="button" onClick={() => { const list = authors.filter((_, i) => i !== idx); updateAuthors(list.length ? list : [""]); }} className="p-3 bg-white border border-red-200 text-red-500 hover:bg-red-50 rounded-xl transition-colors shadow-sm" title="ลบผู้แต่ง"><Minus className="w-5 h-5" /></button>
                </div>
              ))}
              <button type="button" onClick={() => setAuthors([...authors, ""])} className="text-sm font-bold text-blue-600 bg-white border border-blue-200 hover:bg-blue-50 px-4 py-2.5 rounded-xl flex items-center gap-1.5 transition-colors w-max shadow-sm mt-1">
                <Plus className="w-4 h-4" /> เพิ่มผู้แต่ง
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="relative"><label className="block text-sm font-bold mb-1">ปีที่พิมพ์</label><input type="text" value={form.publish_year || ""} onChange={(e) => set("publish_year", e.target.value)} className={inputClass} /></div>
              <div className="relative"><label className="block text-sm font-bold mb-1">ระดับการศึกษา</label><ComboInput value={form.education_level || ""} onChange={(v) => set("education_level", v)} options={EDUCATION_LEVELS} inputClassName={inputClass} /></div>
              <div className="relative"><label className="block text-sm font-bold mb-1">ประเภททรัพยากร</label><ComboInput value={form.resource_type || ""} onChange={(v) => set("resource_type", v)} options={RESOURCE_TYPES} inputClassName={inputClass} /></div>
              <div className="relative"><label className="block text-sm font-bold mb-1">หลักสูตร / สาขาวิชา</label><ComboInput value={form.major || ""} onChange={(v) => setForm((f) => ({ ...f, major: v, faculty: facultyForMajor(v, programs) || f.faculty }))} options={majorOptions(programs, MAJOR_FILTER_OPTIONS.filter((m) => !m.startsWith("หลักสูตร")))} inputClassName={inputClass} listClassName="right-0 w-[300px]" /></div>
            </div>

            {/* ข้อมูลหลักสูตรสำหรับ ThaiLIS/TDC: คณะกรอกเอง, ปริญญา/สาขาแยกจากช่องหลักสูตรให้อัตโนมัติ */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><label htmlFor="edit-faculty" className="block text-sm font-bold mb-1">คณะ (Faculty)</label><div className="relative"><ComboInput id="edit-faculty" value={form.faculty || ""} onChange={(v) => set("faculty", v)} options={facultyOptions(programs)} inputClassName={inputClass} placeholder="เลือกหรือพิมพ์ เช่น คณะบริหารธุรกิจ" /></div></div>
                <div><span className="block text-sm font-bold mb-1">หลักสูตร (Curriculum)</span><p className="p-3 border border-slate-200 rounded-xl bg-white text-sm text-slate-700 min-h-[46px]">{curriculum || <span className="text-slate-500">— เลือกในช่อง “หลักสูตร / สาขาวิชา” —</span>}</p></div>
              </div>
              <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1 text-sm">
                <div className="flex gap-2"><dt className="font-bold text-slate-600">ชื่อปริญญา (Degree name):</dt><dd className="text-slate-800">{degreeInfo.degree || "-"}</dd></div>
                <div className="flex gap-2"><dt className="font-bold text-slate-600">สาขาวิชา (Discipline):</dt><dd className="text-slate-800">{degreeInfo.discipline || "-"}</dd></div>
              </dl>
              <p className="text-xs text-slate-500">ชื่อปริญญาและสาขาวิชาแยกจากช่อง “หลักสูตร / สาขาวิชา” อัตโนมัติ (ส่งออก MARC 502 $b / $g) · คณะเติมให้ตามเมนู “หลักสูตรและคณะ” แก้เองได้</p>
            </div>

            <div className="p-5 bg-blue-50/60 border border-blue-200 rounded-2xl space-y-4">
              <h3 className="font-extrabold text-blue-800 text-sm flex items-center gap-1.5">🔬 ระเบียบวิธีวิจัย (Research Methodology)</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><label className="block text-xs font-bold text-slate-600 mb-1">ประเภทการวิจัย</label><input type="text" value={form.research_type || ""} onChange={(e) => set("research_type", e.target.value)} className={smallInputClass} placeholder="เช่น วิจัยเชิงปริมาณ, วิจัยเชิงคุณภาพ" /></div>
                <div><label className="block text-xs font-bold text-slate-600 mb-1">ประชากรและกลุ่มตัวอย่าง</label><input type="text" value={form.sample_size || ""} onChange={(e) => set("sample_size", e.target.value)} className={smallInputClass} placeholder="เช่น ผู้บริโภคจำนวน 384 คน" /></div>
                <div><label className="block text-xs font-bold text-slate-600 mb-1">เครื่องมือวิจัย (คำสั้นๆ คั่นด้วยลูกน้ำ)</label><input type="text" value={form.instruments || ""} onChange={(e) => set("instruments", e.target.value)} className={smallInputClass} placeholder="เช่น แบบสอบถาม, แบบสัมภาษณ์" /></div>
                <div><label className="block text-xs font-bold text-slate-600 mb-1">สถิติที่ใช้ (คำสั้นๆ คั่นด้วยลูกน้ำ)</label><input type="text" value={form.statistics || ""} onChange={(e) => set("statistics", e.target.value)} className={smallInputClass} placeholder="เช่น t-test, ANOVA, Regression" /></div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(["advisor_1", "advisor_2", "advisor_3"] as const).map((key, i) => (
                <div key={key}><label className="block text-sm font-bold mb-1">อ.ที่ปรึกษา {i + 1}</label><input type="text" value={form[key] || ""} onChange={(e) => set(key, e.target.value)} className={inputClass} /></div>
              ))}
            </div>
            <p className="-mt-3 text-xs text-slate-400">ระบบจะตัดคำนำหน้า/ตำแหน่งวิชาการ และปรับชื่อให้ตรงกับรายการหลักฐาน (Authority) อัตโนมัติเมื่อบันทึก</p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div><label className="block text-sm font-bold mb-1">ลิงก์ Google Drive</label><input type="url" value={form.drive_url || ""} onChange={(e) => set("drive_url", e.target.value)} className={inputClass} /></div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label htmlFor="edit-tdc-url" className="block text-sm font-bold">ลิงก์ TDC</label>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-amber-800 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={notOnTdc}
                      onChange={(e) => { setNotOnTdc(e.target.checked); if (e.target.checked) set("tdc_url", ""); }}
                      className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
                    />
                    ไม่ได้เผยแพร่บน TDC
                  </label>
                </div>
                <input
                  id="edit-tdc-url"
                  type="url"
                  value={notOnTdc ? "" : form.tdc_url || ""}
                  onChange={(e) => set("tdc_url", e.target.value)}
                  disabled={notOnTdc}
                  placeholder={notOnTdc ? "ไม่ได้เผยแพร่บน TDC" : "https://tdc.thailis.or.th/..."}
                  className={`${inputClass} ${notOnTdc ? "bg-slate-200/60 text-slate-400 italic cursor-not-allowed" : ""}`}
                />
              </div>
            </div>

            <div>
              <div className="flex items-end justify-between gap-2 mb-1">
                <label htmlFor="edit-subject-headings" className="block text-sm font-bold">หัวเรื่อง (Subject Heading)</label>
                <SubjectHeadingLookup value={form.subject_headings} keywords={form.keywords} title={form.title_th || form.title_en} preferEnglish={isEnglishOnly(form)} onAdd={(h) => { setForm((f) => ({ ...f, subject_headings: addSubjectHeading(f.subject_headings, h) })); toast.success(`เพิ่มหัวเรื่อง "${h}" แล้ว`); }} />
              </div>
              <textarea id="edit-subject-headings" value={form.subject_headings || ""} onChange={(e) => set("subject_headings", e.target.value)} className={`${inputClass} h-24`} placeholder={"บรรทัดละ 1 หัวเรื่อง เช่น\nมวย -- การบริหาร -- วิจัย\nการจัดการ -- วิจัย"} />
              <p className="mt-1 text-xs text-slate-500">พิมพ์บรรทัดละ 1 หัวเรื่อง ใช้ “ -- ” คั่นหัวเรื่องย่อย · เล่มภาษาอังกฤษใช้หัวเรื่องภาษาอังกฤษตามเล่ม · ส่งออก MARC 650</p>
            </div>
            <div><label className="block text-sm font-bold mb-1">คำสืบค้น (Keywords)</label><input type="text" value={form.keywords || ""} onChange={(e) => set("keywords", e.target.value)} className={inputClass} /></div>
            <div><label className="block text-sm font-bold mb-1">บทคัดย่อ (TH) / สารสังเขป</label><textarea value={form.abstract_th || ""} onChange={(e) => set("abstract_th", e.target.value)} className={`${inputClass} h-24`} /></div>
            <div><label className="block text-sm font-bold mb-1">บทคัดย่อ (EN)</label><textarea value={form.abstract_en || ""} onChange={(e) => set("abstract_en", e.target.value)} className={`${inputClass} h-24`} /></div>

            <div className="p-5 border-2 border-indigo-100 bg-indigo-50/50 rounded-2xl space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <label className="block text-sm font-bold text-indigo-800">✨ AI สรุปเนื้อหา (AI Summary)</label>
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  <input type="file" accept="application/pdf" id="pdf-upload" onChange={handleSummarize} className="hidden" />
                  <label htmlFor="pdf-upload" className="cursor-pointer bg-white border border-indigo-200 text-indigo-600 hover:bg-indigo-100 font-bold py-1.5 px-3 rounded-lg text-xs flex items-center gap-1.5 transition-colors shadow-sm">
                    {isSummarizing ? <Loader2 className="w-4 h-4 animate-spin" /> : "📄 อัปโหลด PDF ให้ AI สรุป"}
                  </label>
                </div>
                <ChatIndexPanel
                  thesisId={item.id}
                  hasChat={Boolean(form.has_chat)}
                  disabled={isSaving || isSummarizing}
                  onBusyChange={setIsIndexing}
                  onIndexed={(count) => { set("has_chat", true); toast.success(`เตรียมข้อมูลสำหรับแชทสำเร็จ (${count} ส่วน)`); }}
                />
              </div>
              <textarea
                value={form.ai_summary || ""}
                onChange={(e) => set("ai_summary", e.target.value)}
                className="w-full p-4 border border-indigo-200 rounded-xl outline-none focus:border-indigo-500 min-h-[160px] text-sm leading-relaxed bg-white"
                placeholder="เมื่ออัปโหลดไฟล์ PDF ระบบจะสกัดข้อความและให้ AI สรุปโครงสร้างการวิจัยมาไว้ที่นี่อัตโนมัติ..."
                disabled={isSummarizing || isIndexing}
              />
            </div>

            <FindingsPanel thesisId={item.id} disabled={busy} />
          </form>
        </div>

        <div className="p-6 border-t border-slate-100 bg-slate-50 flex justify-end gap-3 rounded-b-3xl">
          <button type="button" onClick={onClose} className="px-6 py-2.5 font-bold text-slate-600 bg-white border border-slate-300 rounded-xl">ยกเลิก</button>
          <button type="submit" form="edit-form" disabled={busy} className="px-6 py-2.5 font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl flex items-center gap-2 disabled:opacity-50">
            {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />} บันทึกการแก้ไข
          </button>
        </div>
      </div>
    </div>
  );
}
