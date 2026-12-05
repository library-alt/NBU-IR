// app/lib/chat-stream.ts
// ตัวช่วยของ Chat AI แบบ streaming (ฟังก์ชันล้วน ทดสอบได้)
// โมเดลตอบเป็นข้อความธรรมดา แล้วตามด้วยบรรทัด SUGGESTION_MARKER และคำถามแนะนำทีละบรรทัด
// ฝั่งเซิร์ฟเวอร์ส่งให้เบราว์เซอร์เป็น NDJSON (1 บรรทัด = 1 event)

export const SUGGESTION_MARKER = '###คำถามแนะนำ###';

export type ChatSource = { page: number; content: string; chapter: number | null; isSummary: boolean };

export type ChatEvent =
  | { type: 'sources'; sources: ChatSource[] }
  | { type: 'delta'; text: string }
  | { type: 'suggestions'; items: string[] }
  | { type: 'error'; message: string }
  | { type: 'done' };

/**
 * แยกคำตอบออกจากคำถามแนะนำขณะที่ข้อความทยอยมา:
 * push() คืนข้อความที่แสดงได้ทันที (กันท้ายไว้ถ้าอาจเป็นจุดเริ่มของ marker)
 * finish() คืนข้อความที่เหลือ + คำถามแนะนำ
 */
export function createAnswerSplitter(marker = SUGGESTION_MARKER) {
  let buffer = '';
  let inSuggestions = false;
  let suggestionText = '';

  const holdBack = (text: string): number => {
    for (let n = Math.min(marker.length - 1, text.length); n > 0; n--) {
      if (marker.startsWith(text.slice(-n))) return n;
    }
    return 0;
  };

  return {
    push(chunk: string): string {
      if (inSuggestions) {
        suggestionText += chunk;
        return '';
      }
      buffer += chunk;
      const at = buffer.indexOf(marker);
      if (at >= 0) {
        inSuggestions = true;
        suggestionText += buffer.slice(at + marker.length);
        const out = buffer.slice(0, at);
        buffer = '';
        return out;
      }
      const keep = holdBack(buffer);
      const out = buffer.slice(0, buffer.length - keep);
      buffer = buffer.slice(buffer.length - keep);
      return out;
    },
    finish(): { rest: string; suggestions: string[] } {
      const rest = inSuggestions ? '' : buffer;
      buffer = '';
      const suggestions = suggestionText
        .split('\n')
        .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
        .filter((line) => line.length > 1)
        .slice(0, 3);
      return { rest, suggestions };
    },
  };
}

/** อ่าน NDJSON stream ทีละ event (ใช้ฝั่งเบราว์เซอร์) */
export async function* readNdjson(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buffer += decoder.decode(value, { stream: !done });
    let newline = buffer.indexOf('\n');
    while (newline >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (line) yield JSON.parse(line) as ChatEvent;
      newline = buffer.indexOf('\n');
    }
    if (done) break;
  }
  if (buffer.trim()) yield JSON.parse(buffer) as ChatEvent;
}
