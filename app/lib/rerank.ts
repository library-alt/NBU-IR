// app/lib/rerank.ts
// Reranker: จัดลำดับเอกสารใหม่ตามความเกี่ยวข้องกับคำถามจริงๆ (แม่นกว่าความคล้ายของ embedding)
//  - cohere: ใช้ Cohere Rerank (รองรับภาษาไทย เร็ว ราคาถูก) เมื่อตั้ง COHERE_API_KEY
//  - openai: ให้ gpt-4o-mini ให้คะแนนความเกี่ยวข้อง (ไม่ต้องมีคีย์เพิ่ม แต่ช้ากว่า ~1-2 วินาที)
//  - none: ไม่จัดลำดับใหม่
// ตั้งค่าด้วย RERANK_PROVIDER=cohere|openai|none (ค่าเริ่มต้น: cohere ถ้ามีคีย์ ไม่งั้น openai)
// ถ้าเรียกไม่สำเร็จ จะคืน null ให้ผู้เรียกใช้ลำดับเดิม (ไม่ทำให้ค้นหา/แชตล้มเหลว)
import 'server-only';
import { optionalEnv } from './env';
import { completeJson } from './openai';

export type RerankProvider = 'cohere' | 'openai' | 'none';

export interface RerankDoc {
  id: string;
  text: string;
}

export interface RerankResult {
  id: string;
  score: number;
}

const COHERE_URL = 'https://api.cohere.com/v2/rerank';
const TIMEOUT_MS = 8000;
const MAX_DOC_CHARS = 2000;

export function rerankProvider(): RerankProvider {
  const configured = optionalEnv('RERANK_PROVIDER')?.toLowerCase();
  if (configured === 'none' || configured === 'off') return 'none';
  if (configured === 'cohere') return optionalEnv('COHERE_API_KEY') ? 'cohere' : 'none';
  if (configured === 'openai') return optionalEnv('OPENAI_API_KEY') ? 'openai' : 'none';
  if (optionalEnv('COHERE_API_KEY')) return 'cohere';
  return optionalEnv('OPENAI_API_KEY') ? 'openai' : 'none';
}

/** เปิด rerank ผลการค้นหาหน้าแรกไหม (ค่าเริ่มต้น: เปิดเมื่อใช้ Cohere เพราะเร็วพอ) */
export function searchRerankEnabled(): boolean {
  const flag = optionalEnv('SEARCH_RERANK');
  if (flag === '0' || flag === 'false') return false;
  if (flag === '1' || flag === 'true') return rerankProvider() !== 'none';
  return rerankProvider() === 'cohere';
}

async function cohereRerank(query: string, docs: RerankDoc[], topN: number): Promise<RerankResult[]> {
  const res = await fetch(COHERE_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${optionalEnv('COHERE_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: optionalEnv('COHERE_RERANK_MODEL') || 'rerank-v3.5',
      query,
      documents: docs.map((d) => d.text.slice(0, MAX_DOC_CHARS)),
      top_n: topN,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Cohere rerank HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as { results?: { index: number; relevance_score: number }[] };
  return (json.results || [])
    .filter((r) => docs[r.index])
    .map((r) => ({ id: docs[r.index].id, score: r.relevance_score }));
}

const OPENAI_PROMPT = `คุณเป็นระบบจัดอันดับความเกี่ยวข้อง ให้คะแนนแต่ละข้อความว่าช่วยตอบคำถามได้มากแค่ไหน
0 = ไม่เกี่ยวข้องเลย, 10 = ตอบคำถามได้ตรงที่สุด
ตอบเป็น JSON เท่านั้น: {"scores": [{"i": หมายเลขข้อความ, "s": คะแนน}, ...]} ให้ครบทุกข้อความ`;

async function openaiRerank(query: string, docs: RerankDoc[], topN: number): Promise<RerankResult[]> {
  const list = docs.map((d, i) => `[${i}] ${d.text.slice(0, 700).replace(/\s+/g, ' ')}`).join('\n\n');
  const { data } = await completeJson(
    [
      { role: 'system', content: OPENAI_PROMPT },
      { role: 'user', content: `คำถาม: ${query}\n\nข้อความ:\n${list}` },
    ],
    0,
  );
  const raw = Array.isArray(data.scores) ? data.scores : [];
  const scores = new Map<number, number>();
  for (const item of raw) {
    const { i, s } = (item || {}) as { i?: unknown; s?: unknown };
    if (Number.isInteger(i) && Number.isFinite(Number(s))) scores.set(Number(i), Number(s) / 10);
  }
  if (scores.size === 0) throw new Error('OpenAI rerank: ไม่ได้คะแนนกลับมา');
  return docs
    .map((d, i) => ({ id: d.id, score: scores.get(i) ?? 0, i }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, topN)
    .map(({ id, score }) => ({ id, score }));
}

/** คืนเอกสารเรียงตามความเกี่ยวข้อง (มากไปน้อย) หรือ null ถ้าไม่ได้ใช้/เรียกไม่สำเร็จ */
export async function rerank(
  query: string,
  docs: RerankDoc[],
  topN = docs.length,
  provider: RerankProvider = rerankProvider(),
): Promise<RerankResult[] | null> {
  if (provider === 'none' || docs.length === 0 || !query.trim()) return null;
  const n = Math.max(1, Math.min(topN, docs.length));
  try {
    return provider === 'cohere' ? await cohereRerank(query, docs, n) : await openaiRerank(query, docs, n);
  } catch (err) {
    console.warn(`[rerank:${provider}] ใช้ลำดับเดิมแทน:`, err instanceof Error ? err.message : err);
    return null;
  }
}
