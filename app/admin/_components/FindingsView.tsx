// app/admin/_components/FindingsView.tsx
// แสดงข้อค้นพบสำคัญที่ AI สกัด (ให้แอดมินตรวจคุณภาพ)
"use client";

import { EVIDENCE_TYPE_LABELS, FINDING_DIRECTION_LABELS, type FindingDirection, type ThesisFindings } from "../../lib/findings";

const DIRECTION_STYLES: Record<FindingDirection, string> = {
  positive: "bg-emerald-50 text-emerald-700 border-emerald-200",
  negative: "bg-rose-50 text-rose-700 border-rose-200",
  no_effect: "bg-slate-100 text-slate-600 border-slate-300",
  mixed: "bg-amber-50 text-amber-700 border-amber-200",
  descriptive: "bg-sky-50 text-sky-700 border-sky-200",
};

const SOURCE_LABELS: Record<string, string> = { abstract_th: "บทคัดย่อ (TH)", abstract_en: "บทคัดย่อ (EN)", ai_summary: "บทสรุป AI" };

function Tags({ label, items }: { label: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-wrap items-baseline gap-1.5">
      <span className="text-xs font-bold text-slate-500 shrink-0">{label}:</span>
      {items.map((v) => <span key={v} className="text-xs px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700">{v}</span>)}
    </div>
  );
}

export function FindingsView({ findings }: { findings: ThesisFindings }) {
  if (findings.insufficient) {
    return <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">ข้อความต้นทางไม่พอจะสกัดข้อค้นพบ — ควรเพิ่มบทคัดย่อหรือให้ AI สรุปจาก PDF ก่อน แล้วสกัดใหม่</p>;
  }
  return (
    <div className="space-y-3 text-sm">
      {findings.evidence_type && (
        <span className="inline-block text-[11px] font-bold px-2 py-0.5 rounded-md bg-violet-50 text-violet-700 border border-violet-200">
          ประเภทหลักฐาน: {EVIDENCE_TYPE_LABELS[findings.evidence_type] ?? findings.evidence_type}
        </span>
      )}
      {findings.summary && <p className="text-slate-800 leading-relaxed">{findings.summary}</p>}
      <div className="space-y-1.5">
        {(findings.population || findings.sample_size) && (
          <p className="text-xs text-slate-600"><b className="text-slate-500">กลุ่มตัวอย่าง:</b> {findings.population || "-"}{findings.sample_size ? ` (n = ${findings.sample_size.toLocaleString()})` : ""}</p>
        )}
        {findings.setting && <p className="text-xs text-slate-600"><b className="text-slate-500">บริบท:</b> {findings.setting}</p>}
        <Tags label="ตัวแปรต้น" items={findings.independent_variables} />
        <Tags label="ตัวแปรตาม" items={findings.dependent_variables} />
      </div>
      {findings.key_findings.length > 0 && (
        <ol className="space-y-2">
          {findings.key_findings.map((k, i) => (
            <li key={i} className="flex gap-2 items-start">
              <span className="text-xs font-black text-slate-400 mt-0.5">{i + 1}.</span>
              <div className="flex-1 space-y-1">
                <p className="text-slate-800">{k.statement}</p>
                <div className="flex flex-wrap gap-1.5">
                  <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${DIRECTION_STYLES[k.direction]}`}>{FINDING_DIRECTION_LABELS[k.direction]}</span>
                  {k.statistic && <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-slate-800 text-white">{k.statistic}</span>}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
      {findings.objectives.length > 0 && (
        <details className="text-xs text-slate-600">
          <summary className="cursor-pointer font-bold text-slate-500">วัตถุประสงค์ ({findings.objectives.length}) และข้อเสนอแนะ ({findings.recommendations.length})</summary>
          <ul className="list-disc pl-5 mt-1 space-y-0.5">{findings.objectives.map((o) => <li key={o}>{o}</li>)}</ul>
          {findings.recommendations.length > 0 && <ul className="list-[circle] pl-5 mt-2 space-y-0.5">{findings.recommendations.map((o) => <li key={o}>{o}</li>)}</ul>}
        </details>
      )}
      <p className="text-[11px] text-slate-400">สกัดจาก: {findings.sources.map((s) => SOURCE_LABELS[s] ?? s).join(", ") || "-"}</p>
    </div>
  );
}
