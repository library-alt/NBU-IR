// app/lib/ask-server.ts
// ถามจากงานวิจัยหลายเรื่อง:
//  1) ค้นเล่มที่เกี่ยวข้องด้วยการค้นแบบผสม (คำค้น + ความหมาย) ที่ใช้ในหน้าค้นหา
//  2) ดึง "ข้อค้นพบที่สกัดไว้" ของเล่มเหล่านั้น (หน้า แอดมิน → ข้อค้นพบ (AI))
//  3) ให้ AI คัดเรื่องที่ตอบคำถามโดยตรง ตัดสินจุดยืนของแต่ละเรื่อง และเขียนคำตอบพร้อมเลขอ้างอิง
//  4) นับมาตรวัด (ใช่/ไม่ใช่/ผสม/อาจจะ) จากจุดยืนที่ผ่านการกันพลาดแล้ว
import 'server-only';
import {
  ASK_SYSTEM_PROMPT, type AskCandidate, type AskResult, buildAskPrompt, computeMeter, normalizeAskStudies, renumberCitations,
} from './ask';
import type { ThesisFindings } from './findings';
import { completeJson } from './openai';
import { runSearch } from './search-service';
import { getAdminSupabase } from './supabase';
import { displayTitle } from './title';
import { searchRequestSchema } from './validation';

/** จำนวนเล่มที่ค้นมาพิจารณา / ส่งให้ AI */
const SEARCH_LIMIT = 40;
const MAX_CANDIDATES = 20;
const CACHE_MS = 60 * 60_000;
const CACHE_MAX = 200;
const cache = new Map<string, { at: number; result: AskResult }>();

async function findCandidates(question: string): Promise<{ candidates: AskCandidate[]; considered: number }> {
  const search = await runSearch(searchRequestSchema.parse({ query: question, mode: 'Hybrid', sortBy: 'relevance', pageSize: SEARCH_LIMIT }));
  const rows = search.results as Record<string, unknown>[];
  if (rows.length === 0) return { candidates: [], considered: 0 };

  const ids = rows.map((r) => String(r.id));
  const { data, error } = await getAdminSupabase().from('theses').select('id, findings').in('id', ids);
  if (error) throw error;
  const findingsById = new Map((data || []).map((d) => [String(d.id), d.findings as ThesisFindings | null]));

  const usable: AskCandidate[] = [];
  for (const r of rows) {
    const findings = findingsById.get(String(r.id));
    if (!findings || findings.insufficient || findings.key_findings.length === 0) continue;
    usable.push({
      id: String(r.id),
      title: displayTitle({ title_th: r.title_th as string | null, title_en: r.title_en as string | null }) || '(ไม่มีชื่อเรื่อง)',
      author: (r.author as string | null) ?? null,
      year: r.publish_year ? String(r.publish_year) : null,
      findings,
    });
  }
  return { candidates: usable.slice(0, MAX_CANDIDATES), considered: usable.length };
}

export async function askResearch(question: string): Promise<AskResult> {
  const key = question.trim().toLowerCase().replace(/\s+/g, ' ');
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.result;

  const { candidates, considered } = await findCandidates(question);
  let result: AskResult;
  if (candidates.length === 0) {
    result = { question, yesNo: false, answer: 'ไม่พบงานวิจัยในคลังที่มีข้อค้นพบเกี่ยวกับคำถามนี้ ลองใช้คำที่กว้างขึ้นหรือระบุตัวแปรที่สนใจ', meter: null, studies: [], considered: 0 };
  } else {
    const { data } = await completeJson(
      [
        { role: 'system', content: ASK_SYSTEM_PROMPT },
        { role: 'user', content: buildAskPrompt(question, candidates) },
      ],
      0.1,
    );
    const yesNo = data.question_type === 'yes_no';
    const { studies, refMap } = normalizeAskStudies(data.studies, candidates, yesNo);
    const answer = typeof data.answer === 'string' && data.answer.trim()
      ? renumberCitations(data.answer, refMap)
      : 'ไม่พบงานวิจัยในคลังที่ตอบคำถามนี้โดยตรง';
    result = { question, yesNo, answer, meter: yesNo ? computeMeter(studies) : null, studies, considered };
  }

  cache.set(key, { at: Date.now(), result });
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
  return result;
}
