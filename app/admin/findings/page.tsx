// app/admin/findings/page.tsx
// สกัด "ข้อค้นพบสำคัญ" ของงานวิจัยทั้งคลังด้วย AI (ทำทีละชุด หยุด/ทำต่อได้)
// เป็นฐานข้อมูลของการถาม-ตอบจากงานวิจัยหลายเรื่องและผู้ช่วยค้นหางานวิจัยในขั้นถัดไป
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, Lightbulb, Loader2, Play, RefreshCw, Square } from "lucide-react";
import { useToast } from "../../components/ui/Toaster";
import type { ThesisFindings } from "../../lib/findings";
import { errorMessage, fetchJson } from "../../utils/http";
import { FindingsView } from "../_components/FindingsView";

interface Status {
  total: number;
  withText: number;
  extracted: number;
  insufficient: number;
  pending: number;
}

interface BatchItem {
  id: string | number;
  title: string | null;
  ok: boolean;
  insufficient?: boolean;
  findingsCount?: number;
  error?: string;
}

interface Recent {
  id: string | number;
  title_th: string | null;
  title_en?: string | null;
  findings: ThesisFindings;
  findings_updated_at: string | null;
}

const BATCH_SIZE = 6;

function Stat({ label, value, tone = "text-slate-800", hint }: { label: string; value: number; tone?: string; hint?: string }) {
  return (
    <div className="bg-white rounded-2xl p-5 border border-slate-200">
      <p className="text-xs font-bold text-slate-400">{label}</p>
      <p className={`text-3xl font-black ${tone}`}>{value.toLocaleString()}</p>
      {hint && <p className="text-[11px] text-slate-400 mt-1">{hint}</p>}
    </div>
  );
}

export default function FindingsPage() {
  const toast = useToast();
  const [status, setStatus] = useState<Status | null>(null);
  const [recent, setRecent] = useState<Recent[]>([]);
  const [loadError, setLoadError] = useState("");
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState<BatchItem[]>([]);
  const stopRef = useRef(false);

  const load = useCallback(async () => {
    try {
      const data = await fetchJson<{ status: Status; recent: Recent[] }>("/api/admin/findings");
      setStatus(data.status);
      setRecent(data.recent);
      setLoadError("");
    } catch (err) {
      setLoadError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchJson<{ status: Status; recent: Recent[] }>("/api/admin/findings")
      .then((data) => { if (!cancelled) { setStatus(data.status); setRecent(data.recent); } })
      .catch((err) => { if (!cancelled) setLoadError(errorMessage(err)); });
    return () => { cancelled = true; };
  }, []);

  const run = async () => {
    stopRef.current = false;
    setRunning(true);
    const failed: (string | number)[] = [];
    let done = 0;
    try {
      for (;;) {
        if (stopRef.current) break;
        const data = await fetchJson<{ results: BatchItem[]; status: Status }>("/api/admin/findings", {
          method: "POST",
          json: { action: "batch", limit: BATCH_SIZE, skipIds: failed.slice(-500) },
        });
        setStatus(data.status);
        setLog((prev) => [...data.results, ...prev].slice(0, 200));
        for (const r of data.results) {
          if (r.ok) done++;
          else failed.push(r.id);
        }
        if (data.results.length === 0 || data.status.pending <= failed.length) break;
      }
      toast.success(stopRef.current ? `หยุดแล้ว (สกัดไป ${done} เล่ม)` : `สกัดเสร็จ ${done} เล่ม${failed.length ? ` — ล้มเหลว ${failed.length} เล่ม` : ""}`);
    } catch (err) {
      toast.error("หยุดทำงาน: " + errorMessage(err));
    } finally {
      setRunning(false);
      load();
    }
  };

  const percent = status && status.withText > 0 ? Math.round(((status.withText - status.pending) / status.withText) * 100) : 0;

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-6xl">
      <div>
        <h2 className="text-2xl font-extrabold text-slate-800 flex items-center gap-2"><Lightbulb className="w-6 h-6 text-amber-500" /> ข้อค้นพบสำคัญ (AI)</h2>
        <p className="text-sm text-slate-500 mt-1">
          AI อ่านบทคัดย่อและบทสรุปของแต่ละเล่ม แล้วสกัดวัตถุประสงค์ ตัวแปร กลุ่มตัวอย่าง และข้อค้นพบพร้อมตัวเลขสถิติ
          — ใช้เป็นฐานของการถาม-ตอบจากงานวิจัยหลายเรื่อง เล่มที่นำเข้าหรือแก้ไขใหม่จะถูกสกัดให้อัตโนมัติ
        </p>
      </div>

      {loadError && <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-bold">{loadError}</div>}

      {status && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Stat label="งานวิจัยทั้งหมด" value={status.total} />
            <Stat label="มีบทคัดย่อ/บทสรุป" value={status.withText} hint={status.total - status.withText > 0 ? `ขาดบทคัดย่อ ${status.total - status.withText} เล่ม` : undefined} />
            <Stat label="สกัดแล้ว" value={status.extracted} tone="text-emerald-600" hint={status.insufficient ? `ข้อความไม่พอ ${status.insufficient} เล่ม` : undefined} />
            <Stat label="รอสกัด" value={status.pending} tone={status.pending ? "text-amber-600" : "text-slate-800"} hint="ยังไม่เคยสกัด หรือบทคัดย่อถูกแก้" />
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-[200px]">
                <div className="flex justify-between text-xs font-bold text-slate-500 mb-1"><span>ความคืบหน้า</span><span>{percent}%</span></div>
                <div className="h-3 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-emerald-500 transition-all" style={{ width: `${percent}%` }} /></div>
              </div>
              {running ? (
                <button onClick={() => { stopRef.current = true; }} className="px-5 py-2.5 rounded-xl font-bold bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-2">
                  <Square className="w-4 h-4" /> หยุดหลังชุดนี้
                </button>
              ) : (
                <button onClick={run} disabled={status.pending === 0} className="px-5 py-2.5 rounded-xl font-bold bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-2 disabled:opacity-50">
                  <Play className="w-4 h-4" /> {status.pending ? `เริ่มสกัด (${status.pending} เล่ม)` : "สกัดครบแล้ว"}
                </button>
              )}
              <button onClick={load} disabled={running} className="p-2.5 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-50" title="รีเฟรช"><RefreshCw className="w-4 h-4" /></button>
            </div>
            <p className="text-xs text-slate-400">
              ทำทีละ {BATCH_SIZE} เล่ม (ประมาณ 10-20 วินาทีต่อชุด) ปิดหน้านี้หรือกดหยุดได้ตลอด แล้วกลับมาทำต่อจากที่ค้างไว้ · ค่าใช้จ่ายราว 0.03 บาทต่อเล่ม
            </p>
            {(running || log.length > 0) && (
              <div className="max-h-56 overflow-y-auto border border-slate-100 rounded-xl divide-y divide-slate-50 text-sm">
                {running && <div className="px-3 py-2 text-slate-400 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> กำลังสกัดชุดถัดไป...</div>}
                {log.map((r, i) => (
                  <div key={`${r.id}-${i}`} className="px-3 py-2 flex items-center gap-2">
                    {r.ok ? (r.insufficient ? <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" /> : <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />) : <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />}
                    <span className="flex-1 truncate text-slate-700">#{r.id} {r.title}</span>
                    <span className="text-xs text-slate-400 shrink-0">{r.ok ? (r.insufficient ? "ข้อความไม่พอ" : `${r.findingsCount} ข้อค้นพบ`) : r.error}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <section className="space-y-3">
            <h3 className="font-extrabold text-slate-700">ผลที่สกัดล่าสุด <span className="text-xs font-bold text-slate-400">— ตรวจว่าตรงกับบทคัดย่อ ถ้าไม่ถูกต้องให้แก้บทคัดย่อแล้วสกัดใหม่ในหน้าแก้ไขรายการ</span></h3>
            {recent.length === 0 && <p className="text-sm text-slate-400">ยังไม่มีผลการสกัด</p>}
            {recent.map((r) => (
              <details key={r.id} className="bg-white rounded-2xl border border-slate-200 p-4 group">
                <summary className="cursor-pointer flex items-center gap-2 font-bold text-slate-800">
                  <span className="flex-1">#{r.id} {r.title_th || r.title_en || "(ไม่มีชื่อเรื่อง)"}</span>
                  <a href={`/thesis/${r.id}`} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="text-blue-600 hover:text-blue-800"><ExternalLink className="w-4 h-4" /></a>
                </summary>
                <div className="mt-3 pt-3 border-t border-slate-100"><FindingsView findings={r.findings} /></div>
              </details>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
