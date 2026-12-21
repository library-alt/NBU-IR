// app/lib/assistant-server.ts
// ผู้ช่วย AI: (1) ช่วยค้นหา — AI แปลงความต้องการเป็นคำค้น แล้วค้นแบบผสม (2) ตอบเรื่องการใช้ระบบจากคู่มือเท่านั้น
import 'server-only';
import { type AssistantHelpResult, type AssistantSearchResult, normalizeHelpAnswer, normalizeSearchPlan } from './assistant';
import { HELP_ALLOWED_LINKS, helpKnowledgeText } from './help-content';
import { completeJson } from './openai';
import { runSearch } from './search-service';
import { displayTitle } from './title';
import { searchRequestSchema } from './validation';

const SEARCH_PROMPT = `คุณเป็นบรรณารักษ์ช่วยค้นหาวิทยานิพนธ์และงานวิจัยในคลังปัญญาของมหาวิทยาลัยนอร์ทกรุงเทพ
ผู้ใช้จะบอกหัวข้อหรือสิ่งที่อยากหา ให้แปลงเป็นคำค้นที่เหมาะกับการค้นในคลัง
ตอบเป็น JSON เท่านั้น:
{ "query": "คำค้นหลัก สั้น กระชับ 2-6 คำ ภาษาเดียวกับผู้ใช้", "keywords": ["คำค้นอื่นที่ควรลอง (คำพ้อง/คำที่กว้างหรือแคบกว่า) ไม่เกิน 4 คำ"], "tip": "คำแนะนำการค้นสั้น ๆ 1 ประโยค" }
ห้ามแต่งชื่อเรื่องหรือชื่อผู้แต่งขึ้นเอง`;

const HELP_PROMPT = (knowledge: string, links: string) => `คุณเป็นผู้ช่วยตอบคำถามการใช้งานเว็บคลังปัญญา (NBU-IR) ของมหาวิทยาลัยนอร์ทกรุงเทพ
ตอบจาก "คู่มือ" ด้านล่างเท่านั้น ตอบสั้น กระชับ เป็นภาษาเดียวกับผู้ใช้ (ไม่เกิน 5 ประโยค)
ถ้าคู่มือไม่มีคำตอบ หรือเป็นเรื่องนอกการใช้ระบบ (เช่น เวลาเปิดปิด ค่าปรับ การยืมคืน) ให้บอกตรง ๆ ว่าไม่มีข้อมูล และแนะนำให้ติดต่อสำนักหอสมุด ห้ามเดาหรือแต่งข้อมูล
ถ้าผู้ใช้ถามหางานวิจัยเรื่องใดเรื่องหนึ่ง ให้แนะนำแท็บ "ช่วยค้นหา" หรือ "ถามงานวิจัย"
ตอบเป็น JSON เท่านั้น: { "answer": "คำตอบ", "links": ["ลิงก์ภายในที่เกี่ยวข้อง จากรายการนี้เท่านั้น: ${links}"] }

คู่มือ:
${knowledge}`;

export async function assistantSearch(question: string): Promise<AssistantSearchResult> {
  const { data } = await completeJson(
    [
      { role: 'system', content: SEARCH_PROMPT },
      { role: 'user', content: question },
    ],
    0.2,
  );
  const plan = normalizeSearchPlan(data, question);
  const search = await runSearch(searchRequestSchema.parse({ query: plan.query, mode: 'Hybrid', sortBy: 'relevance', pageSize: 6 }));
  const results = (search.results as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    title: displayTitle(r as { title_th?: string | null; title_en?: string | null }),
    author: typeof r.author === 'string' && r.author.trim() ? r.author.trim() : null,
    year: r.publish_year ? String(r.publish_year) : null,
  }));
  return { ...plan, total: search.total, results };
}

export async function assistantHelp(question: string): Promise<AssistantHelpResult> {
  const { data } = await completeJson(
    [
      { role: 'system', content: HELP_PROMPT(helpKnowledgeText(), HELP_ALLOWED_LINKS.map((l) => l.href).join(', ')) },
      { role: 'user', content: question },
    ],
    0.2,
  );
  return normalizeHelpAnswer(data);
}
