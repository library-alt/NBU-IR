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
ผู้ใช้จะบอกหัวข้อหรือสิ่งที่อยากหา ให้แยก "หัวข้อหลัก" ออกมาเป็นคำค้นที่จะพบในชื่อเรื่อง คำสำคัญ หรือบทคัดย่อ
กฎ:
- "terms": คำค้นหลัก 1-5 คำ แต่ละคำต้องมีความหมายเฉพาะหัวข้อ (คำนาม/วลีสั้น) เรียงจากตรงที่สุด รวมคำพ้องหรือคำที่ใช้บ่อยในงานวิจัยไทย
  ห้ามใส่คำกว้าง ๆ เช่น งานวิจัย การศึกษา วิทยานิพนธ์ เกี่ยวกับ ปัจจัย การพัฒนา คุณภาพ ประสิทธิภาพ เพียงลำพัง (ใช้ได้เมื่อเป็นส่วนหนึ่งของวลี เช่น "คุณภาพอากาศ")
- "concept": ประโยคบรรยายหัวข้อ 1 ประโยค สำหรับค้นแบบความหมาย
- "keywords": คำค้นอื่นที่ผู้ใช้ควรลอง (กว้างขึ้นหรือแคบลง) ไม่เกิน 4 คำ
- "tip": คำแนะนำการค้นสั้น ๆ 1 ประโยค
ตัวอย่าง: "งานวิจัยเกี่ยวกับอากาศ" → {"terms":["คุณภาพอากาศ","มลพิษทางอากาศ","ฝุ่นละออง","PM2.5"],"concept":"งานวิจัยเกี่ยวกับคุณภาพอากาศและมลพิษทางอากาศ","keywords":["สิ่งแวดล้อม","การจัดการมลพิษ"],"tip":"..."}
ตัวอย่าง: "แรงจูงใจครู" → {"terms":["แรงจูงใจในการปฏิบัติงานของครู","แรงจูงใจ ครู","ขวัญกำลังใจครู"], ...}
ตอบเป็น JSON เท่านั้น: { "terms": [], "concept": "", "keywords": [], "tip": "" } ห้ามแต่งชื่อเรื่องหรือชื่อผู้แต่งขึ้นเอง`;

const RESULT_LIMIT = 6;

type Hit = AssistantSearchResult['results'][number];
const toHit = (r: Record<string, unknown>, related = false): Hit => ({
  id: String(r.id),
  title: displayTitle(r as { title_th?: string | null; title_en?: string | null }),
  author: typeof r.author === 'string' && r.author.trim() ? r.author.trim() : null,
  year: r.publish_year ? String(r.publish_year) : null,
  ...(related ? { related: true } : {}),
});

const HELP_PROMPT = (knowledge: string, links: string) => `คุณเป็นผู้ช่วยตอบคำถามการใช้งานเว็บคลังปัญญา (NBU-IR) ของมหาวิทยาลัยนอร์ทกรุงเทพ
ตอบจาก "คู่มือ" ด้านล่างเท่านั้น ตอบสั้น กระชับ เป็นภาษาเดียวกับผู้ใช้ (ไม่เกิน 5 ประโยค)
ถ้าคู่มือไม่มีคำตอบ หรือเป็นเรื่องนอกการใช้ระบบ (เช่น เวลาเปิดปิด ค่าปรับ การยืมคืน) ให้บอกตรง ๆ ว่าไม่มีข้อมูล และแนะนำให้ติดต่อสำนักหอสมุด ห้ามเดาหรือแต่งข้อมูล
ถ้าผู้ใช้ถามหางานวิจัยเรื่องใดเรื่องหนึ่ง ให้แนะนำแท็บ "ช่วยค้นหา" หรือ "ถามงานวิจัย"
ตอบเป็น JSON เท่านั้น: { "answer": "คำตอบ", "links": ["ลิงก์ภายในที่เกี่ยวข้อง จากรายการนี้เท่านั้น: ${links}"] }

คู่มือ:
${knowledge}`;

/**
 * ค้นตามคำหลักก่อน (ต้องมีคำนั้นจริงในชื่อเรื่อง/คำสำคัญ/บทคัดย่อ เรียงตามความตรง)
 * ถ้าได้ไม่ครบ ค่อยเติมด้วยเล่มที่เนื้อหาใกล้เคียง (ค้นแบบความหมาย) และติดป้ายว่า "ใกล้เคียง"
 */
export async function assistantSearch(question: string): Promise<AssistantSearchResult> {
  const { data } = await completeJson(
    [
      { role: 'system', content: SEARCH_PROMPT },
      { role: 'user', content: question },
    ],
    0.2,
  );
  const plan = normalizeSearchPlan(data, question);
  const query = plan.terms.join(' OR ');
  const keyword = await runSearch(searchRequestSchema.parse({ query, mode: 'Keyword', sortBy: 'relevance', pageSize: RESULT_LIMIT }));
  const results = (keyword.results as Record<string, unknown>[]).map((r) => toHit(r));

  if (results.length < RESULT_LIMIT) {
    try {
      const semantic = await runSearch(searchRequestSchema.parse({ query: plan.concept, mode: 'Semantic', pageSize: RESULT_LIMIT * 2 }));
      const have = new Set(results.map((r) => r.id));
      for (const r of semantic.results as Record<string, unknown>[]) {
        if (results.length >= RESULT_LIMIT) break;
        if (have.has(String(r.id))) continue;
        results.push(toHit(r, true));
      }
    } catch (err) {
      console.warn('[assistant] ค้นแบบความหมายไม่สำเร็จ:', err instanceof Error ? err.message : err);
    }
  }
  return { query, terms: plan.terms, keywords: plan.keywords, tip: plan.tip, total: keyword.total, results };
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
