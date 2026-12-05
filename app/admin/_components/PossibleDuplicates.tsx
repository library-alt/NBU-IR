// app/admin/_components/PossibleDuplicates.tsx
// แสดงรายการที่ embedding ใกล้เคียง (อาจเป็นข้อมูลซ้ำ)
import { AlertTriangle, ExternalLink } from "lucide-react";
import type { DuplicateCandidate } from "../../types/thesis";

export function PossibleDuplicates({ matches, title = "พบรายการที่อาจซ้ำกัน" }: { matches: DuplicateCandidate[]; title?: string }) {
  if (matches.length === 0) return null;
  return (
    <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-sm space-y-2">
      <p className="font-bold flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> {title}</p>
      <ul className="space-y-1.5">
        {matches.map((m) => (
          <li key={m.id} className="flex items-start justify-between gap-2 bg-white/70 rounded-lg px-2.5 py-1.5 border border-amber-100">
            <span>
              <a href={`/thesis/${m.id}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-700 hover:underline inline-flex items-center gap-1">
                #{m.id} {m.title_th} <ExternalLink className="w-3 h-3" />
              </a>
              <span className="block text-xs text-slate-500">{[m.author, m.publish_year].filter(Boolean).join(" · ")}</span>
            </span>
            <span className="shrink-0 text-xs font-bold bg-amber-100 px-2 py-0.5 rounded-md">{(m.similarity * 100).toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
