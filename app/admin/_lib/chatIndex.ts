// app/admin/_lib/chatIndex.ts
// สร้างข้อมูล Chat AI จาก PDF ที่อ่านแล้ว (ใช้ร่วมกันระหว่างฟอร์มแก้ไขและหน้านำเข้า TDC/PDF)
import { fetchJson } from "../../utils/http";
import { chunkSection, sectionText, type ChunkWithMeta, type Section, type StructuredThesis } from "../../utils/thesisStructure";

export type IndexMode = "full" | "summary" | "skip";
export type IndexChunk = ChunkWithMeta & { isSummary?: boolean };

interface ChapterSummary {
  sections: { title: string; content: string; page: number | null }[];
  truncated: boolean;
}

const BATCH_SIZE = 15;

export const sectionId = (s: Section) => String(s.key);

/** ค่าเริ่มต้น: ข้ามส่วนหน้า/ท้ายเล่ม, บทที่ 2 ที่ยาวให้ AI สรุป, ที่เหลือเก็บเต็ม */
export function defaultMode(section: Section, unstructured: boolean): IndexMode {
  if (unstructured) return "full";
  if (section.key === "front" || section.key === "back") return "skip";
  if (section.key === 2 && section.chars > 6000) return "summary";
  return "full";
}

export function defaultModes(structure: StructuredThesis): Record<string, IndexMode> {
  return Object.fromEntries(structure.sections.map((s) => [sectionId(s), defaultMode(s, structure.unstructured)]));
}

/** แบ่งชิ้น/สรุปตามโหมดของแต่ละส่วน */
/** ส่งเนื้อหาบทไปสรุปได้สูงสุดเท่านี้ (บทยาวมาก เช่น บทที่ 2 หลายร้อยหน้า) */
const CHAPTER_SEND_CHARS = 150_000;

export async function buildIndexChunks(
  structure: StructuredThesis,
  modes: Record<string, IndexMode>,
  onProgress?: (text: string) => void,
): Promise<IndexChunk[]> {
  const chunks: IndexChunk[] = [];
  for (const section of structure.sections) {
    const mode = modes[sectionId(section)] ?? "skip";
    if (mode === "full") chunks.push(...chunkSection(section));
    if (mode === "summary") {
      onProgress?.(`AI กำลังสรุป${section.label}...`);
      const heading = section.pages[0]?.lines.slice(0, 3).join(" ").slice(0, 200);
      const { sections } = await fetchJson<ChapterSummary>("/api/admin/summarize-chapter", {
        method: "POST",
        // เซิร์ฟเวอร์อ่านแค่ 150,000 ตัวอักษรแรกอยู่แล้ว — ตัดก่อนส่งให้คำขอเล็กลง
        json: { label: section.label, title: heading, text: sectionText(section).slice(0, CHAPTER_SEND_CHARS) },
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
}

/** ลบข้อมูลแชทเดิมของเล่มนี้แล้วบันทึกชิ้นใหม่ทีละชุด */
export async function uploadIndexChunks(
  thesisId: string | number,
  chunks: IndexChunk[],
  onProgress?: (text: string) => void,
): Promise<void> {
  if (chunks.length === 0) throw new Error("ไม่มีเนื้อหาที่เลือกไว้");
  await fetchJson(`/api/admin/index-chunks?thesisId=${encodeURIComponent(String(thesisId))}`, { method: "DELETE" });
  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    onProgress?.(`กำลังบันทึกข้อมูลแชท ${Math.min(i + BATCH_SIZE, chunks.length)}/${chunks.length} ส่วน`);
    await fetchJson("/api/admin/index-chunks", {
      method: "POST",
      json: { thesisId, chunks: chunks.slice(i, i + BATCH_SIZE), startIndex: i },
    });
  }
}
