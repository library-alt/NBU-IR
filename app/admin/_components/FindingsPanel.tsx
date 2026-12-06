// app/admin/_components/FindingsPanel.tsx
// ข้อค้นพบสำคัญของรายการนี้ (หน้าแก้ไข): ดูผล และสั่งสกัดใหม่
"use client";

import { useEffect, useState } from "react";
import { Lightbulb, Loader2, RefreshCw } from "lucide-react";
import { useToast } from "../../components/ui/Toaster";
import type { ThesisFindings } from "../../lib/findings";
import { errorMessage, fetchJson } from "../../utils/http";
import { FindingsView } from "./FindingsView";

interface State {
  findings: ThesisFindings | null;
  outdated: boolean;
  updatedAt: string | null;
}

const dateFmt = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short" });

export function FindingsPanel({ thesisId, disabled }: { thesisId: string | number; disabled?: boolean }) {
  const toast = useToast();
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchJson<State>(`/api/admin/findings?id=${encodeURIComponent(String(thesisId))}`)
      .then((data) => { if (!cancelled) setState(data); })
      .catch((err) => { if (!cancelled) setError(errorMessage(err)); });
    return () => { cancelled = true; };
  }, [thesisId]);

  const extract = async () => {
    setBusy(true);
    try {
      const { findings } = await fetchJson<{ findings: ThesisFindings }>("/api/admin/findings", { method: "POST", json: { action: "one", id: thesisId } });
      setState({ findings, outdated: false, updatedAt: new Date().toISOString() });
      setError("");
      toast.success("สกัดข้อค้นพบสำเร็จ");
    } catch (err) {
      toast.error("สกัดไม่สำเร็จ: " + errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-5 border-2 border-amber-100 bg-amber-50/40 rounded-2xl space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-bold text-amber-800 flex items-center gap-1.5"><Lightbulb className="w-4 h-4" /> ข้อค้นพบสำคัญ (AI)</h3>
        {state?.updatedAt && <span className="text-[11px] text-slate-400">สกัดเมื่อ {dateFmt.format(new Date(state.updatedAt))}</span>}
        {state?.outdated && <span className="text-[11px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-md">บทคัดย่อเปลี่ยนแล้ว ควรสกัดใหม่</span>}
        <button type="button" onClick={extract} disabled={busy || disabled || Boolean(error && !state)} className="ml-auto bg-white border border-amber-200 text-amber-700 hover:bg-amber-100 font-bold py-1.5 px-3 rounded-lg text-xs flex items-center gap-1.5 disabled:opacity-50">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />} {state?.findings ? "สกัดใหม่" : "สกัดข้อค้นพบ"}
        </button>
      </div>
      <p className="text-[11px] text-slate-500">สกัดจากบทคัดย่อและบทสรุปที่<b>บันทึกแล้ว</b> — ถ้าแก้บทคัดย่อ ให้กดบันทึกก่อน (ระบบจะสกัดใหม่ให้อัตโนมัติ)</p>
      {error && <p className="text-xs text-amber-800">{error}</p>}
      {!error && !state && <p className="text-xs text-slate-400 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> กำลังโหลด...</p>}
      {state && !state.findings && <p className="text-xs text-slate-500">ยังไม่ได้สกัด</p>}
      {state?.findings && <FindingsView findings={state.findings} />}
    </div>
  );
}
