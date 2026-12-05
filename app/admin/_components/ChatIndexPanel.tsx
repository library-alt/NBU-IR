// app/admin/_components/ChatIndexPanel.tsx
// เตรียมข้อมูล Chat AI จาก PDF ทั้งเล่ม: ตรวจหาบทอัตโนมัติ แล้วเลือกได้ว่าแต่ละบทจะ
// เก็บเต็ม / ให้ AI สรุป / ข้าม — เพื่อลดพื้นที่ในฐานข้อมูล
"use client";

import { useState } from "react";
import { Loader2, Sparkles, X } from "lucide-react";
import { useToast } from "../../components/ui/Toaster";
import { errorMessage, fetchJson } from "../../utils/http";
import { extractPdfPages } from "../../utils/pdfChunker";
import {
  chunkSection, sectionText, structureThesis,
  type ChunkWithMeta, type Section, type StructuredThesis,
} from "../../utils/thesisStructure";

type Mode = "full" | "summary" | "skip";

interface Props {
  thesisId: string | number;
  hasChat: boolean;
  disabled?: boolean;
  onBusyChange: (busy: boolean) => void;
  onIndexed: (chunkCount: number) => void;
}

interface ChapterSummary {
  sections: { title: string; content: string; page: number | null }[];
  truncated: boolean;
}

type IndexChunk = ChunkWithMeta & { isSummary?: boolean };

const BATCH_SIZE = 15;
/** ขนาดโดยประมาณต่อชิ้นหลังรัน migration 20261205000005 (ข้อความ + halfvec 512) */
const APPROX_KB_PER_CHUNK = 3.5;
const SUMMARY_CHUNKS_ESTIMATE = 8;

const MODE_LABEL: Record<Mode, string> = { full: "เก็บเต็ม", summary: "AI สรุป", skip: "ข้าม" };

function defaultMode(section: Section, unstructured: boolean): Mode {
  if (unstructured) return "full";
  if (section.key === "front" || section.key === "back") return "skip";
  // บทที่ 2 (ทบทวนวรรณกรรม) มักยาวที่สุดแต่ใช้ตอบคำถามน้อย → สรุปแทน
  if (section.key === 2 && section.chars > 6000) return "summary";
  return "full";
}

const sectionId = (s: Section) => String(s.key);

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
      setModes(Object.fromEntries(result.sections.map((s) => [sectionId(s), defaultMode(s, result.unstructured)])));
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

  const buildChunks = async (): Promise<IndexChunk[]> => {
    const chunks: IndexChunk[] = [];
    for (const section of structure!.sections) {
      const mode = modes[sectionId(section)] ?? "skip";
      if (mode === "full") chunks.push(...chunkSection(section));
      if (mode === "summary") {
        setProgress(`AI กำลังสรุป${section.label}...`);
        const heading = section.pages[0]?.lines.slice(0, 3).join(" ").slice(0, 200);
        const { sections } = await fetchJson<ChapterSummary>("/api/admin/summarize-chapter", {
          method: "POST",
          json: { label: section.label, title: heading, text: sectionText(section) },
        });
        for (const s of sections) {
          chunks.push({
            pageNumber: s.page ?? section.startPage,
            chapter: typeof section.key === "number" ? section.key : null,
            content: `สรุป${section.label}${s.title ? ` — ${s.title}` : ""}: ${s.content}`,
            isSummary: true,
          });
        }
      }
    }
    return chunks;
  };

  const start = async () => {
    if (!structure) return;
    setBusy("กำลังเตรียมข้อมูล...");
    try {
      // สรุป/แบ่งชิ้นให้เสร็จก่อน แล้วค่อยลบข้อมูลเดิม (ถ้า AI ล้มเหลว ข้อมูลเดิมยังอยู่)
      const chunks = await buildChunks();
      if (chunks.length === 0) throw new Error("ไม่มีเนื้อหาที่เลือกไว้");
      await fetchJson(`/api/admin/index-chunks?thesisId=${encodeURIComponent(String(thesisId))}`, { method: "DELETE" });
      for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
        setProgress(`กำลังบันทึก ${Math.min(i + BATCH_SIZE, chunks.length)}/${chunks.length} ส่วน`);
        await fetchJson("/api/admin/index-chunks", {
          method: "POST",
          json: { thesisId, chunks: chunks.slice(i, i + BATCH_SIZE), startIndex: i },
        });
      }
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
