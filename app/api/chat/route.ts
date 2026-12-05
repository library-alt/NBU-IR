// app/api/chat/route.ts
// ถาม-ตอบกับงานวิจัย 1 เล่ม (RAG: ค้นชิ้นเนื้อหาที่เกี่ยวข้องแล้วให้ AI ตอบพร้อมอ้างอิงหน้า)
import { NextResponse } from 'next/server';
import { handleRouteError, readJson } from '../../lib/errors';
import { CHUNK_EMBEDDING_DIMENSIONS, completeJson, embedText } from '../../lib/openai';
import { getPublicSupabase } from '../../lib/supabase';
import { chatRequestSchema } from '../../lib/validation';

const SYSTEM_PROMPT = `คุณคือผู้ช่วยวิจัยอัจฉริยะระดับสูงของมหาวิทยาลัยนอร์ทกรุงเทพ
หน้าที่ของคุณคือตอบคำถามของผู้ใช้เกี่ยวกับงานวิจัยเรื่องนี้ โดยอ้างอิงจากข้อมูลบริบทที่จัดเตรียมไว้ให้

ตอบกลับในรูปแบบ JSON ดังนี้เท่านั้น:
{
  "answer": "คำตอบของคุณ โดยถ้าข้อมูลมาจาก [เนื้อหาเจาะลึกจากหน้าต่างๆ] ให้ระบุ [หน้า X] ต่อท้ายประโยคนั้นเสมอ",
  "suggestedQuestions": ["คำถามต่อเนื่องที่ 1", "คำถามต่อเนื่องที่ 2", "คำถามต่อเนื่องที่ 3"]
}

แนวทางการตอบ:
1. ตอบให้ตรงประเด็น ละเอียด และสุภาพ
2. หากสรุปมาจากบทคัดย่อหรือภาพรวม ให้เขียนอธิบายได้อย่างมั่นใจ
3. สำคัญที่สุด: ใน "suggestedQuestions" ให้ส่งคำถามแนะนำต่อเนื่อง 2-3 ข้อเสมอ`;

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

export async function POST(req: Request) {
  try {
    const { thesisId, question } = chatRequestSchema.parse(await readJson(req));
    const supabase = getPublicSupabase();

    const { data: meta } = await supabase
      .from('theses')
      .select('title_th, abstract_th, ai_summary, research_type, sample_size, instruments, statistics')
      .eq('id', thesisId)
      .maybeSingle();

    const cleanQuestion = question.replace(EMOJI_RE, '').trim() || question;
    const questionEmbedding = await embedText(cleanQuestion, CHUNK_EMBEDDING_DIMENSIONS);

    const { data: chunkData } = await supabase.rpc('hybrid_search_thesis_chunks', {
      target_thesis_id: thesisId,
      query_text: cleanQuestion,
      query_embedding: questionEmbedding,
      match_count: 8,
    });
    const chunks = (chunkData || []) as MatchedChunk[];
    const chunkContext = chunks.map((c) => `[ข้อมูลจากหน้า ${c.page_number}]:\n${c.content}`).join('\n\n---\n\n');
    const totalContext = `${overview(meta as ThesisMeta | null)}\n\n====================\n[เนื้อหาเจาะลึกจากหน้าต่างๆ ในเล่ม]:\n${chunkContext}`;

    const { raw, data } = await completeJson(
      [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `บริบทของงานวิจัย:\n${totalContext}\n\nคำถามของผู้ใช้: ${cleanQuestion}\n\nกรุณาตอบกลับเป็น JSON format` },
      ],
      0.3,
    );

    const answer = typeof data.answer === 'string' ? data.answer : Object.keys(data).length ? '' : raw;
    const suggested = Array.isArray(data.suggestedQuestions)
      ? data.suggestedQuestions.filter((q): q is string => typeof q === 'string')
      : [];

    return NextResponse.json({
      answer,
      suggestedQuestions: suggested.length > 0 ? suggested : DEFAULT_SUGGESTIONS,
      sources: chunks.map((c) => ({ page: c.page_number, content: c.content })),
    });
  } catch (err) {
    return handleRouteError(err, 'chat');
  }
}
