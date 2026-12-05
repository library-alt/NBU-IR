// app/lib/openai.ts
import 'server-only';
import OpenAI from 'openai';
import { requireEnv } from './env';

export const EMBEDDING_MODEL = 'text-embedding-3-small';
/** มิติของ embedding ระดับ "เล่ม" (คอลัมน์ theses.embedding) */
export const THESIS_EMBEDDING_DIMENSIONS = 1536;
/** มิติของ embedding ระดับ "ชิ้นเนื้อหา" (ตาราง thesis_chunks) */
export const CHUNK_EMBEDDING_DIMENSIONS = 512;
export const CHAT_MODEL = 'gpt-4o-mini';

let client: OpenAI | null = null;

export function getOpenAI(): OpenAI {
  if (!client) client = new OpenAI({ apiKey: requireEnv('OPENAI_API_KEY') });
  return client;
}

export async function embedText(input: string, dimensions = THESIS_EMBEDDING_DIMENSIONS): Promise<number[]> {
  const res = await getOpenAI().embeddings.create({ model: EMBEDDING_MODEL, input, dimensions });
  return res.data[0].embedding;
}

export async function embedTexts(inputs: string[], dimensions: number): Promise<number[][]> {
  const res = await getOpenAI().embeddings.create({ model: EMBEDDING_MODEL, input: inputs, dimensions });
  return res.data.map((d) => d.embedding);
}

/** เรียก chat completion แบบบังคับตอบเป็น JSON แล้ว parse ให้ (คืน {} ถ้า parse ไม่ได้) */
export async function completeJson(
  messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[],
  temperature: number,
): Promise<{ raw: string; data: Record<string, unknown> }> {
  const response = await getOpenAI().chat.completions.create({
    model: CHAT_MODEL,
    response_format: { type: 'json_object' },
    messages,
    temperature,
  });
  const raw = response.choices[0]?.message?.content || '{}';
  try {
    const parsed: unknown = JSON.parse(raw);
    return { raw, data: parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {} };
  } catch {
    return { raw, data: {} };
  }
}
