// app/lib/findings-server.ts
// สกัดข้อค้นพบด้วย AI แล้วบันทึกลงคอลัมน์ theses.findings (migration 20261206000008)
import 'server-only';
import { AppError } from './errors';
import {
  FINDINGS_SYSTEM_PROMPT, FINDINGS_VERSION, buildFindingsPrompt, findingsSources, hasFindingsSource,
  insufficientFindings, normalizeFindings, type FindingsSource, type ThesisFindings,
} from './findings';
import { completeJson } from './openai';
import { getAdminSupabase } from './supabase';

const SOURCE_SELECT = 'id, title_th, title_en, abstract_th, abstract_en, ai_summary, research_type, sample_size, instruments, statistics';

/** มีข้อความต้นทาง (ไม่ว่าง) อย่างน้อย 1 ช่อง */
const HAS_TEXT = 'abstract_th.neq.,abstract_en.neq.,ai_summary.neq.';
/** ยังไม่ได้สกัด / ข้อความถูกแก้หลังสกัด / สกัดด้วยรูปแบบเก่า */
const NEEDS_EXTRACTION = `findings.is.null,findings_stale.is.true,findings_version.lt.${FINDINGS_VERSION}`;

type SourceRow = FindingsSource & { id: string | number };

function migrationHint(error: { code?: string; message?: string }): never {
  if (error.code === '42703' || error.code === 'PGRST204') {
    throw new AppError(503, 'ยังไม่ได้เปิดใช้ระบบข้อค้นพบ กรุณารัน migration 20261206000008_thesis_findings.sql');
  }
  throw error;
}

/** สกัดจากข้อมูลที่ให้มา (ไม่บันทึก) */
export async function extractFindings(source: FindingsSource): Promise<ThesisFindings> {
  const sources = findingsSources(source);
  if (!hasFindingsSource(source)) return insufficientFindings(sources);
  const { data } = await completeJson(
    [
      { role: 'system', content: FINDINGS_SYSTEM_PROMPT },
      { role: 'user', content: buildFindingsPrompt(source) },
    ],
    0,
  );
  return normalizeFindings(data, sources);
}

async function saveFindings(id: string | number, findings: ThesisFindings) {
  const { error } = await getAdminSupabase()
    .from('theses')
    .update({
      findings,
      findings_version: FINDINGS_VERSION,
      findings_stale: false,
      findings_updated_at: new Date().toISOString(),
    })
    .eq('id', id);
  if (error) migrationHint(error);
}

/** สกัดและบันทึกรายการเดียว */
export async function extractAndSaveFindings(id: string | number): Promise<ThesisFindings> {
  const { data, error } = await getAdminSupabase().from('theses').select(SOURCE_SELECT).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) throw new AppError(404, 'ไม่พบรายการที่ต้องการ');
  const findings = await extractFindings(data as unknown as SourceRow);
  await saveFindings(id, findings);
  return findings;
}

/**
 * ใช้หลังแก้ไข: สกัดเฉพาะเมื่อจำเป็น (ยังไม่เคยสกัด / trigger ทำเครื่องหมายว่าข้อความเปลี่ยน / รูปแบบเก่า)
 * หน้าแก้ไขส่งทุกช่องมาทุกครั้ง จึงต้องเช็กก่อน ไม่งั้นจะเรียก AI ทุกครั้งที่กดบันทึก
 */
export async function extractFindingsIfNeeded(id: string | number): Promise<void> {
  try {
    const { data, error } = await getAdminSupabase()
      .from('theses')
      .select(`findings_stale, findings_version, has_findings:findings->>version, ${SOURCE_SELECT}`)
      .eq('id', id)
      .maybeSingle();
    if (error) migrationHint(error);
    if (!data) return;
    const row = data as unknown as SourceRow & { findings_stale: boolean; findings_version: number | null; has_findings: string | null };
    const needed = row.has_findings === null || row.findings_stale || (row.findings_version ?? 0) < FINDINGS_VERSION;
    if (!needed || !(row.abstract_th || row.abstract_en || row.ai_summary)) return;
    await saveFindings(id, await extractFindings(row));
  } catch (err) {
    console.warn(`[findings] สกัดข้อค้นพบของรายการ ${id} ไม่สำเร็จ:`, err instanceof Error ? err.message : err);
  }
}

/** ใช้หลังนำเข้า/แก้ไข: สกัดเบื้องหลัง ถ้าล้มเหลวไม่เป็นไร (หน้าแอดมินจะนับเป็น "รอสกัด" ให้ทำภายหลัง) */
export async function extractFindingsQuietly(id: string | number): Promise<void> {
  try {
    await extractAndSaveFindings(id);
  } catch (err) {
    console.warn(`[findings] สกัดข้อค้นพบของรายการ ${id} ไม่สำเร็จ:`, err instanceof Error ? err.message : err);
  }
}

export interface FindingsStatus {
  total: number;
  /** มีบทคัดย่อ/บทสรุปให้สกัด */
  withText: number;
  /** สกัดแล้วและเป็นปัจจุบัน */
  extracted: number;
  /** ข้อความไม่พอ (สกัดแล้วแต่ใช้ตอบคำถามไม่ได้) */
  insufficient: number;
  /** รอสกัด (ยังไม่เคย / ข้อความถูกแก้ / รูปแบบเก่า) */
  pending: number;
}

export async function getFindingsStatus(): Promise<FindingsStatus> {
  const supabase = getAdminSupabase();
  const count = async (build: (q: ReturnType<typeof base>) => ReturnType<typeof base>) => {
    const { count: n, error } = await build(base());
    if (error) migrationHint(error);
    return n ?? 0;
  };
  const base = () => supabase.from('theses').select('id', { count: 'exact', head: true });

  const [total, withText, extracted, insufficient, pending] = await Promise.all([
    count((q) => q),
    count((q) => q.or(HAS_TEXT)),
    count((q) => q.not('findings', 'is', null).eq('findings_stale', false).gte('findings_version', FINDINGS_VERSION)),
    count((q) => q.eq('findings->>insufficient', 'true').eq('findings_stale', false)),
    count((q) => q.or(HAS_TEXT).or(NEEDS_EXTRACTION)),
  ]);
  return { total, withText, extracted, insufficient, pending };
}

export interface BatchItem {
  id: string | number;
  title: string | null;
  ok: boolean;
  insufficient?: boolean;
  findingsCount?: number;
  error?: string;
}

const CONCURRENCY = 3;

/** สกัดเล่มที่รอสกัดทีละชุด (ใหม่ก่อน) — คืนผลของแต่ละเล่ม */
export async function extractPendingBatch(limit: number, skipIds: (string | number)[] = []): Promise<BatchItem[]> {
  let q = getAdminSupabase()
    .from('theses')
    .select(SOURCE_SELECT)
    .or(HAS_TEXT)
    .or(NEEDS_EXTRACTION);
  // ข้ามเล่มที่ล้มเหลวไปแล้วในรอบนี้ ไม่ให้วนสกัดเล่มเดิมซ้ำ
  if (skipIds.length > 0) q = q.not('id', 'in', `(${skipIds.map((id) => Number(id) || 0).join(',')})`);
  const { data, error } = await q.order('id', { ascending: false }).limit(limit);
  if (error) migrationHint(error);

  const rows = (data || []) as unknown as SourceRow[];
  const results: BatchItem[] = new Array(rows.length);
  let next = 0;
  const worker = async () => {
    while (next < rows.length) {
      const i = next++;
      const row = rows[i];
      try {
        const findings = await extractFindings(row);
        await saveFindings(row.id, findings);
        results[i] = { id: row.id, title: row.title_th || row.title_en || null, ok: true, insufficient: findings.insufficient, findingsCount: findings.key_findings.length };
      } catch (err) {
        results[i] = { id: row.id, title: row.title_th || row.title_en || null, ok: false, error: err instanceof AppError ? err.message : 'สกัดไม่สำเร็จ' };
        if (err instanceof AppError && err.status === 503) throw err;
        console.warn(`[findings] รายการ ${row.id}:`, err instanceof Error ? err.message : err);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, rows.length) }, worker));
  return results;
}

/** ข้อค้นพบของเล่มเดียว (หน้าแก้ไขรายการ) */
export async function getThesisFindings(id: string | number) {
  const { data, error } = await getAdminSupabase()
    .from('theses')
    .select('findings, findings_stale, findings_version, findings_updated_at')
    .eq('id', id)
    .maybeSingle();
  if (error) migrationHint(error);
  if (!data) throw new AppError(404, 'ไม่พบรายการที่ต้องการ');
  const row = data as { findings: ThesisFindings | null; findings_stale: boolean; findings_version: number | null; findings_updated_at: string | null };
  return {
    findings: row.findings,
    outdated: Boolean(row.findings) && (row.findings_stale || (row.findings_version ?? 0) < FINDINGS_VERSION),
    updatedAt: row.findings_updated_at,
  };
}

/** ตัวอย่างผลที่สกัดล่าสุด (ให้แอดมินตรวจคุณภาพ) */
export async function recentFindings(limit: number) {
  const { data, error } = await getAdminSupabase()
    .from('theses')
    .select('id, title_th, title_en, findings, findings_updated_at')
    .not('findings', 'is', null)
    .order('findings_updated_at', { ascending: false, nullsFirst: false })
    .limit(limit);
  if (error) migrationHint(error);
  return (data || []) as { id: string | number; title_th: string | null; title_en: string | null; findings: ThesisFindings; findings_updated_at: string | null }[];
}
