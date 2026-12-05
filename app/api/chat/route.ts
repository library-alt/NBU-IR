// app/api/chat/route.ts
// ถาม-ตอบกับงานวิจัย 1 เล่ม (RAG):
//  1) ค้นชิ้นเนื้อหาที่เกี่ยวข้อง 20 ชิ้น (hybrid: คำค้น + ความหมาย)
//  2) จัดลำดับใหม่ด้วย reranker แล้วเลือก 8 ชิ้นที่ตรงที่สุด
//  3) ให้ AI ตอบแบบ streaming (ทยอยส่งเป็น NDJSON) พร้อมอ้างอิงหน้า และคำถามแนะนำ
import { type ChatEvent, type ChatSource, SUGGESTION_MARKER, createAnswerSplitter } from '../../lib/chat-stream';
import { handleRouteError, readJson } from '../../lib/errors';
import { CHAT_MODEL, CHUNK_EMBEDDING_DIMENSIONS, embedText, getOpenAI } from '../../lib/openai';
import { RATE_LIMITS, enforceRateLimit } from '../../lib/rate-limit';
import { rerank } from '../../lib/rerank';
import { getPublicSupabase } from '../../lib/supabase';
import { chatRequestSchema } from '../../lib/validation';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const CANDIDATES = 20;
const CONTEXT_CHUNKS = 8;

const SYSTEM_PROMPT = `คุณคือผู้ช่วยวิจัยอัจฉริยะระดับสูงของมหาวิทยาลัยนอร์ทกรุงเทพ
หน้าที่ของคุณคือตอบคำถามของผู้ใช้เกี่ยวกับงานวิจัยเรื่องนี้ โดยอ้างอิงจากข้อมูลบริบทที่จัดเตรียมไว้ให้

รูปแบบการตอบ:
1. ตอบเป็นข้อความธรรมดา (ไม่ใช่ JSON) ตรงประเด็น ละเอียด และสุภาพ
2. ถ้าข้อมูลมาจาก [เนื้อหาเจาะลึกจากหน้าต่างๆ] ให้ระบุ [หน้า X] ต่อท้ายประโยคนั้นเสมอ
3. ถ้าสรุปมาจากบทคัดย่อหรือภาพรวม เขียนอธิบายได้อย่างมั่นใจ ถ้าไม่มีข้อมูลในบริบทให้บอกตรงๆ ว่าไม่พบ
4. จบคำตอบแล้ว ให้ขึ้นบรรทัดใหม่ พิมพ์ ${SUGGESTION_MARKER} แล้วตามด้วยคำถามต่อเนื่องที่ผู้ใช้น่าจะถาม 2-3 ข้อ บรรทัดละ 1 ข้อ`;

const DEFAULT_SUGGESTIONS = ['🎯 วัตถุประสงค์ของการวิจัยนี้คืออะไร?', '👥 กลุ่มตัวอย่างมีกี่คน?', '💡 มีข้อเสนอแนะในการนำไปใช้อย่างไร?'];
const EMOJI_RE = /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu;

interface ThesisMeta {
  title_th: string | null;
  abstract_th: string | null;
  ai_summary: string | null;
  research_type: string | null;
  sample_size: string | null;
  instruments: string | null;
  statistics: string | null;
}

interface MatchedChunk {
  page_number: number;
  content: string;
  chapter?: number | null;
  is_summary?: boolean;
}

function chunkLabel(c: MatchedChunk): string {
  const chapter = c.chapter ? `บทที่ ${c.chapter} ` : '';
  return c.is_summary ? `[สรุป${chapter}โดย AI (เริ่มหน้า ${c.page_number})]` : `[ข้อมูลจาก${chapter}หน้า ${c.page_number}]`;
}

function overview(meta: ThesisMeta | null): string {
  if (!meta) return '';
  return `[ข้อมูลสังเขปและระเบียบวิธีวิจัย]:
ประเภทการวิจัย: ${meta.research_type || '-'}
กลุ่มตัวอย่าง: ${meta.sample_size || '-'}
เครื่องมือ: ${meta.instruments || '-'}
สถิติที่ใช้: ${meta.statistics || '-'}

[บทคัดย่อของเล่ม]:
${meta.abstract_th || ''}

[บทสรุปสำคัญของงานวิจัย]:
${meta.ai_summary || ''}`;
}

/** ค้นชิ้นเนื้อหา แล้วจัดลำดับใหม่ด้วย reranker (ถ้าใช้ไม่ได้ ใช้ลำดับจากฐานข้อมูล) */
async function retrieveChunks(thesisId: string | number, question: string): Promise<MatchedChunk[]> {
  const questionEmbedding = await embedText(question, CHUNK_EMBEDDING_DIMENSIONS);
  const { data, error } = await getPublicSupabase().rpc('hybrid_search_thesis_chunks', {
    target_thesis_id: thesisId,
    query_text: question,
    query_embedding: questionEmbedding,
    match_count: CANDIDATES,
  });
  // ค้นชิ้นเนื้อหาไม่สำเร็จ: ยังตอบได้จากบทคัดย่อ/บทสรุป แต่บันทึกไว้ให้ผู้ดูแลเห็น
  if (error) console.error('[chat] hybrid_search_thesis_chunks:', error);
  const candidates = (data || []) as MatchedChunk[];
  if (candidates.length <= 1) return candidates;

  const ranked = await rerank(
    question,
    candidates.map((c, i) => ({ id: String(i), text: c.content })),
    CONTEXT_CHUNKS,
  );
  return ranked ? ranked.map((r) => candidates[Number(r.id)]) : candidates.slice(0, CONTEXT_CHUNKS);
}

export async function POST(req: Request) {
  let thesisId: string | number;
  let question: string;
  try {
    const parsed = chatRequestSchema.parse(await readJson(req));
    await enforceRateLimit(req, RATE_LIMITS.chat);
    thesisId = parsed.thesisId;
    question = parsed.question.replace(EMOJI_RE, '').trim() || parsed.question;
  } catch (err) {
    return handleRouteError(err, 'chat');
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ChatEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      try {
        const [{ data: meta }, chunks] = await Promise.all([
          getPublicSupabase()
            .from('theses')
            .select('title_th, abstract_th, ai_summary, research_type, sample_size, instruments, statistics')
            .eq('id', thesisId)
            .maybeSingle(),
          retrieveChunks(thesisId, question),
        ]);

        const sources: ChatSource[] = chunks.map((c) => ({
          page: c.page_number, content: c.content, chapter: c.chapter ?? null, isSummary: c.is_summary ?? false,
        }));
        send({ type: 'sources', sources });

        const chunkContext = chunks.map((c) => `${chunkLabel(c)}:\n${c.content}`).join('\n\n---\n\n');
        const context = `${overview(meta as ThesisMeta | null)}\n\n====================\n[เนื้อหาเจาะลึกจากหน้าต่างๆ ในเล่ม]:\n${chunkContext}`;

        const completion = await getOpenAI().chat.completions.create(
          {
            model: CHAT_MODEL,
            stream: true,
            temperature: 0.3,
            messages: [
              { role: 'system', content: SYSTEM_PROMPT },
              { role: 'user', content: `บริบทของงานวิจัย:\n${context}\n\nคำถามของผู้ใช้: ${question}` },
            ],
          },
          { signal: req.signal },
        );

        const splitter = createAnswerSplitter();
        for await (const part of completion) {
          const text = splitter.push(part.choices[0]?.delta?.content ?? '');
          if (text) send({ type: 'delta', text });
        }
        const { rest, suggestions } = splitter.finish();
        if (rest) send({ type: 'delta', text: rest });
        send({ type: 'suggestions', items: suggestions.length > 0 ? suggestions : DEFAULT_SUGGESTIONS });
        send({ type: 'done' });
      } catch (err) {
        if (!req.signal.aborted) {
          console.error('[chat]', err);
          send({ type: 'error', message: 'ขออภัย เกิดข้อผิดพลาดระหว่างสร้างคำตอบ กรุณาลองใหม่อีกครั้ง' });
        }
      } finally {
        try { controller.close(); } catch { /* ผู้ใช้ปิดหน้าต่างไปแล้ว */ }
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}
