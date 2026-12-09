// app/admin/_components/ChatIndexPanel.tsx
// เตรียมข้อมูล Chat AI จาก PDF ทั้งเล่ม: ตรวจหาบทอัตโนมัติ แล้วเลือกได้ว่าแต่ละบทจะ
// เก็บเต็ม / ให้ AI สรุป / ข้าม — เพื่อลดพื้นที่ในฐานข้อมูล
"use client";

import { useState } from "react";
import { Loader2, Sparkles, X } from "lucide-react";
import { useToast } from "../../components/ui/Toaster";
import { errorMessage, fetchJson } from "../../utils/http";
import { extractPdfPages } from "../../utils/pdfChunker";
import { chunkSection, structureThesis, type Section, type StructuredThesis } from "../../utils/thesisStructure";
import { buildIndexChunks, defaultModes, sectionId, uploadIndexChunks, type IndexMode as Mode } from "../_lib/chatIndex";

interface Props {
  thesisId: string | number;
  hasChat: boolean;
  disabled?: boolean;
  onBusyChange: (busy: boolean) => void;
  onIndexed: (chunkCount: number) => void;
}

/** ขนาดโดยประมาณต่อชิ้นหลังรัน migration 20261205000005 (ข้อความ + halfvec 512) */
const APPROX_KB_PER_CHUNK = 3.5;
const SUMMARY_CHUNKS_ESTIMATE = 8;

const MODE_LABEL: Record<Mode, string> = { full: "เก็บเต็ม", summary: "AI สรุป", skip: "ข้าม" };

export function ChatIndexPanel({ thesisId, hasChat, disabled, onBusyChange, onIndexed }: Props) {
  const toast = useToast();
  const [structure, setStructure] = useState<StructuredThesis | null>(null);
  const [modes, setModes] = useState<Record<string, Mode>>({});
  const [progress, setProgress] = useState<string | null>(null);

  const busy = progress !== null;
  const setBusy = (text: string | null) => { setProgress(text); onBusyChange(text !== null); };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy("กำลังอ่าน PDF...");
    try {
      const pages = await extractPdfPages(file, (done, total) => setProgress(`กำลังอ่าน PDF หน้า ${done}/${total}`));
      const result = structureThesis(pages);
      if (result.sections.length === 0) throw new Error("ไม่พบข้อความในไฟล์ PDF (อาจเป็นไฟล์สแกน)");
      setStructure(result);
      setModes(defaultModes(result));
    } catch (err) {
      toast.error(`อ่านไฟล์ไม่สำเร็จ: ${errorMessage(err)}`);
    } finally {
      setBusy(null);
    }
  };

  const estimates = structure
    ? structure.sections.map((s) => {
        const mode = modes[sectionId(s)] ?? "skip";
        return mode === "full" ? chunkSection(s).length : mode === "summary" ? SUMMARY_CHUNKS_ESTIMATE : 0;
      })
    : [];
  const totalChunks = estimates.reduce((a, b) => a + b, 0);

  const start = async () => {
    if (!structure) return;
    setBusy("กำลังเตรียมข้อมูล...");
    try {
      // สรุป/แบ่งชิ้นให้เสร็จก่อน แล้วค่อยลบข้อมูลเดิม (ถ้า AI ล้มเหลว ข้อมูลเดิมยังอยู่)
      const chunks = await buildIndexChunks(structure, modes, setProgress);
      await uploadIndexChunks(thesisId, chunks, setProgress);
      onIndexed(chunks.length);
      setStructure(null);
    } catch (err) {
      toast.error(`ประมวลผลล้มเหลว: ${errorMessage(err)}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <input type="file" accept="application/pdf" id="pdf-chat-index" onChange={handleFile} className="hidden" disabled={busy || disabled} />
      <label htmlFor="pdf-chat-index" className={`cursor-pointer bg-purple-600 hover:bg-purple-700 text-white font-bold py-1.5 px-3 rounded-lg text-xs flex items-center gap-1.5 transition-colors shadow-sm ${busy || disabled ? "opacity-60 pointer-events-none" : ""}`}>
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : hasChat ? "⚡ สร้างข้อมูล Chat AI ใหม่" : "⚡ เตรียมไฟล์สำหรับ Chat AI"}
      </label>

      {(structure || progress) && (
        <div className="basis-full mt-3 p-4 bg-white border border-purple-200 rounded-2xl space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h4 className="font-bold text-purple-800 text-sm flex items-center gap-1.5"><Sparkles className="w-4 h-4" /> เลือกเนื้อหาที่จะใช้กับ Chat AI</h4>
              <p className="text-xs text-slate-500 mt-0.5">อัปโหลด PDF ทั้งเล่มได้เลย ระบบแยกบทให้อัตโนมัติ — ส่วนหน้า บรรณานุกรม และภาคผนวกจะถูกข้ามเพื่อประหยัดพื้นที่</p>
            </div>
            {structure && !busy && (
              <button type="button" onClick={() => setStructure(null)} className="p-1 text-slate-400 hover:text-red-500" aria-label="ยกเลิก"><X className="w-4 h-4" /></button>
            )}
          </div>

          {structure?.unstructured && (
            <p className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              ตรวจไม่พบหัวข้อ &quot;บทที่ ...&quot; ในไฟล์นี้ ระบบจะใช้ทั้งเล่มเป็นเนื้อหาเดียว
            </p>
          )}

          {structure && (
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b"><th className="py-1.5">ส่วน</th><th>หน้า</th><th className="text-right">ชิ้น (ประมาณ)</th><th className="text-right">การเก็บ</th></tr>
              </thead>
              <tbody>
                {structure.sections.map((s, i) => (
                  <tr key={sectionId(s)} className="border-b border-slate-100">
                    <td className="py-1.5 font-semibold text-slate-700">{s.label}</td>
                    <td className="text-slate-500">{s.startPage}–{s.endPage}</td>
                    <td className="text-right text-slate-500">{estimates[i]}</td>
                    <td className="text-right">
                      <select value={modes[sectionId(s)]} disabled={busy} onChange={(e) => setModes((m) => ({ ...m, [sectionId(s)]: e.target.value as Mode }))} className="border border-slate-200 rounded-md px-1.5 py-1 bg-white">
                        {(Object.keys(MODE_LABEL) as Mode[]).map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              {progress ?? `รวมประมาณ ${totalChunks} ชิ้น (~${((totalChunks * APPROX_KB_PER_CHUNK) / 1024).toFixed(2)} MB)`}
            </p>
            {structure && (
              <button type="button" onClick={start} disabled={busy || totalChunks === 0} className="bg-purple-600 hover:bg-purple-700 text-white font-bold py-1.5 px-4 rounded-lg text-xs flex items-center gap-1.5 disabled:opacity-50">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null} เริ่มสร้างข้อมูลแชท
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
