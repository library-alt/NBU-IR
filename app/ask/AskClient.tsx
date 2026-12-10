// app/ask/AskClient.tsx
"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { AlertTriangle, ArrowLeft, Calendar, FlaskConical, Loader2, MessageSquareText, Search, User, Users } from "lucide-react";
import { UserMenu } from "../components/member/UserMenu";
import { fetchJson, errorMessage } from "../utils/http";
import { STANCE_LABELS, citationSegments, type AskMeter, type AskResult, type Stance } from "../lib/ask";
import { EVIDENCE_TYPE_LABELS } from "../lib/findings";

const EXAMPLES = [
  "การใช้สื่อสังคมออนไลน์ส่งผลต่อการตัดสินใจซื้อหรือไม่",
  "ภาวะผู้นำการเปลี่ยนแปลงสัมพันธ์กับประสิทธิผลของโรงเรียนหรือไม่",
  "ปัจจัยใดที่มีผลต่อความพึงพอใจในการทำงานของบุคลากร",
];

const STANCE_STYLE: Record<Stance, { bar: string; badge: string }> = {
  yes: { bar: "bg-emerald-500", badge: "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800" },
  no: { bar: "bg-rose-500", badge: "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-900/30 dark:text-rose-300 dark:border-rose-800" },
  mixed: { bar: "bg-amber-500", badge: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800" },
  possibly: { bar: "bg-slate-400", badge: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700" },
};

const METER_ORDER: Stance[] = ["yes", "mixed", "no", "possibly"];

function Meter({ meter }: { meter: AskMeter }) {
  return (
    <section aria-label="มาตรวัดผลการวิจัย" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-bold text-slate-800 dark:text-slate-100">มาตรวัดผลการวิจัย</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          จากงานที่เกี่ยวข้อง {meter.total} เรื่อง (ทดสอบจริง {meter.tested} เรื่อง)
        </p>
      </div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        {METER_ORDER.map((s) => meter[s] > 0 && (
          <div key={s} className={STANCE_STYLE[s].bar} style={{ width: `${(meter[s] / meter.total) * 100}%` }} title={`${STANCE_LABELS[s]}: ${meter[s]}`} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {METER_ORDER.map((s) => (
          <li key={s} className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300">
            <span className={`inline-block w-2.5 h-2.5 rounded-full ${STANCE_STYLE[s].bar}`} aria-hidden />
            {STANCE_LABELS[s]} <span className="font-bold">{meter[s]}</span>
            <span className="text-slate-500">({Math.round((meter[s] / meter.total) * 100)}%)</span>
          </li>
        ))}
      </ul>
      {meter.tested === 0 && (
        <p className="text-xs text-amber-700 dark:text-amber-400">ไม่มีงานที่ทดสอบความสัมพันธ์หรือผลโดยตรง งานที่พบเป็นการสำรวจระดับความคิดเห็นเป็นส่วนใหญ่</p>
      )}
    </section>
  );
}

export default function AskClient() {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AskResult | null>(null);

  async function ask(q: string) {
    const text = q.trim();
    if (text.length < 5 || loading) return;
    setQuestion(text);
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const res = await fetchJson<AskResult>("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text }),
      });
      setResult(res);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void ask(question);
  }

  return (
    <main id="main" tabIndex={-1} className="min-h-screen bg-slate-50 dark:bg-[#080d1a] text-slate-900 dark:text-slate-100 py-10 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-3">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-bold text-blue-700 dark:text-blue-400 hover:underline">
            <ArrowLeft className="w-4 h-4" /> กลับสู่หน้าสืบค้นหลัก
          </Link>
          <UserMenu />
        </div>

        <header className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-extrabold flex items-center gap-3">
            <MessageSquareText className="w-7 h-7 text-blue-600" aria-hidden /> ถามจากงานวิจัย
          </h1>
          <p className="text-slate-600 dark:text-slate-400">พิมพ์คำถามวิจัย ระบบจะค้นข้อค้นพบจากวิทยานิพนธ์และงานวิจัยในคลัง แล้วสรุปคำตอบพร้อมอ้างอิงเล่มจริง</p>
        </header>

        <form onSubmit={onSubmit} className="space-y-3">
          <label htmlFor="ask-q" className="sr-only">คำถามวิจัย</label>
          <div className="flex gap-2">
            <input id="ask-q" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={300}
              placeholder="เช่น การฝึกอบรมส่งผลต่อประสิทธิภาพการทำงานหรือไม่"
              className="flex-1 min-w-0 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-200" />
            <button type="submit" disabled={loading || question.trim().length < 5}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-blue-600 text-white font-bold hover:bg-blue-700 disabled:opacity-50">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />} ถาม
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="text-xs text-slate-500 self-center">ตัวอย่าง:</span>
            {EXAMPLES.map((ex) => (
              <button key={ex} type="button" onClick={() => void ask(ex)} disabled={loading}
                className="text-xs px-3 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50">
                {ex}
              </button>
            ))}
          </div>
        </form>

        {loading && (
          <div role="status" className="flex items-center gap-3 text-slate-600 dark:text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin" /> กำลังค้นและอ่านข้อค้นพบจากงานวิจัย (ประมาณ 10–20 วินาที)…
          </div>
        )}

        {error && <div role="alert" className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-bold">{error}</div>}

        {result && (
          <div className="space-y-5">
            {result.meter && <Meter meter={result.meter} />}

            <section aria-label="คำตอบสรุป" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-2">
              <h2 className="font-bold text-slate-800 dark:text-slate-100">สรุปคำตอบ</h2>
              <p className="leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-line">
                {citationSegments(result.answer).map((seg, i) =>
                  "ref" in seg ? (
                    <a key={i} href={`#study-${seg.ref}`} className="inline-block mx-0.5 px-1.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300 text-xs font-bold align-super no-underline hover:bg-blue-200">{seg.ref}</a>
                  ) : (
                    <span key={i}>{seg.text}</span>
                  ),
                )}
              </p>
              <p className="text-xs text-slate-500">พิจารณาจากงานที่มีข้อค้นพบ {result.considered} เรื่อง · ใช้ตอบ {result.studies.length} เรื่อง</p>
            </section>

            {result.studies.length > 0 && (
              <section aria-label="งานวิจัยที่ใช้ตอบ" className="space-y-3">
                <h2 className="font-bold text-slate-800 dark:text-slate-100">งานวิจัยที่ใช้ตอบ</h2>
                <ol className="space-y-3">
                  {result.studies.map((s) => (
                    <li key={s.id} id={`study-${s.ref}`} className="scroll-mt-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-2 target:ring-2 target:ring-blue-400">
                      <div className="flex gap-3">
                        <span className="shrink-0 w-7 h-7 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300 text-sm font-bold flex items-center justify-center">{s.ref}</span>
                        <div className="min-w-0 space-y-1">
                          <Link href={`/thesis/${s.id}`} className="font-bold text-blue-700 dark:text-blue-400 hover:underline leading-snug block">{s.title}</Link>
                          <p className="text-sm text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-4 gap-y-1">
                            {s.author && <span className="inline-flex items-center gap-1"><User className="w-3.5 h-3.5" /> {s.author}</span>}
                            {s.year && <span className="inline-flex items-center gap-1"><Calendar className="w-3.5 h-3.5" /> {s.year}</span>}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 text-xs">
                        {s.stance && <span className={`px-2 py-0.5 rounded-full border font-bold ${STANCE_STYLE[s.stance].badge}`}>{STANCE_LABELS[s.stance]}</span>}
                        {s.evidenceType && <span className="px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">{EVIDENCE_TYPE_LABELS[s.evidenceType]}</span>}
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border ${s.tested ? "border-blue-200 text-blue-700 dark:border-blue-800 dark:text-blue-300" : "border-slate-200 text-slate-500 dark:border-slate-700"}`}>
                          <FlaskConical className="w-3 h-3" aria-hidden /> {s.tested ? "ทดสอบจริง" : "ระดับความคิดเห็น / พรรณนา"}
                        </span>
                        {(s.population || s.sampleSize) && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                            <Users className="w-3 h-3" aria-hidden /> {[s.population, s.sampleSize ? `n = ${s.sampleSize.toLocaleString()}` : null].filter(Boolean).join(" · ")}
                          </span>
                        )}
                      </div>
                      {s.finding && <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">{s.finding}</p>}
                      {s.statistic && <p className="text-xs font-mono text-slate-600 dark:text-slate-400">{s.statistic}</p>}
                    </li>
                  ))}
                </ol>
              </section>
            )}

            <p className="flex gap-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" aria-hidden />
              คำตอบสร้างโดย AI จากบทคัดย่อและบทสรุปของงานในคลังเท่านั้น ไม่ใช่การวิเคราะห์อภิมาน (meta-analysis) และงานส่วนใหญ่เป็นการสำรวจกลุ่มตัวอย่างเฉพาะ ควรตรวจสอบกับเล่มต้นฉบับก่อนนำไปอ้างอิง
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
