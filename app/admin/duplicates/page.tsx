// app/admin/duplicates/page.tsx
// ตรวจหาข้อมูลซ้ำทั้งคลังด้วย AI (embedding similarity) แล้วให้แอดมินตัดสินใจ: ลบ / ยืนยันว่าไม่ซ้ำ
"use client";

import { useRef, useState } from "react";
import { CheckCircle2, CopyCheck, ExternalLink, Loader2, Play, Square, Trash2 } from "lucide-react";
import { useToast } from "../../components/ui/Toaster";
import type { Thesis } from "../../types/thesis";
import { errorMessage, fetchJson } from "../../utils/http";

interface Pair {
  a: string;
  b: string;
  similarity: number;
}

interface ScanResponse {
  total: number;
  nextOffset: number | null;
  pairs: Pair[];
  items: Record<string, Thesis>;
}

const BATCH_SIZE = 200;

function ItemCard({ item, onDelete }: { item?: Thesis; onDelete: () => void }) {
  if (!item) return <div className="flex-1 p-4 rounded-xl bg-slate-50 text-sm text-slate-400">(รายการถูกลบแล้ว)</div>;
  return (
    <div className="flex-1 min-w-0 p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5 text-sm">
      <div className="flex justify-between gap-2">
        <a href={`/thesis/${item.id}`} target="_blank" rel="noopener noreferrer" className="font-bold text-blue-700 hover:underline inline-flex items-start gap-1">
          #{item.id} {item.title_th || item.title_en} <ExternalLink className="w-3 h-3 mt-1 shrink-0" />
        </a>
      </div>
      {item.title_en && <p className="text-xs italic text-slate-500">{item.title_en}</p>}
      <p className="text-slate-700"><b>ผู้แต่ง:</b> {item.author || "-"}</p>
      <p className="text-slate-600 text-xs">{[item.resource_type, item.education_level, item.publish_year && `พ.ศ. ${item.publish_year}`].filter(Boolean).join(" · ")}</p>
      <p className="text-slate-600 text-xs line-clamp-1">{item.major || "-"}</p>
      {item.call_number && <p className="text-xs font-mono text-amber-700">{item.call_number}</p>}
      {item.abstract_th && <p className="text-xs text-slate-500 line-clamp-3">{item.abstract_th}</p>}
      <button onClick={onDelete} className="mt-1 text-xs font-bold text-red-600 bg-white border border-red-200 hover:bg-red-50 px-2.5 py-1 rounded-lg inline-flex items-center gap-1">
        <Trash2 className="w-3.5 h-3.5" /> ลบรายการนี้
      </button>
    </div>
  );
}

export default function DuplicatesPage() {
  const toast = useToast();
  const [threshold, setThreshold] = useState(0.93);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [pairs, setPairs] = useState<Pair[]>([]);
  const [items, setItems] = useState<Record<string, Thesis>>({});
  const [finished, setFinished] = useState(false);
  const stopRef = useRef(false);

  const scan = async () => {
    stopRef.current = false;
    setScanning(true);
    setFinished(false);
    setPairs([]);
    setItems({});
    const seen = new Set<string>();
    let offset: number | null = 0;
    try {
      while (offset !== null && !stopRef.current) {
        const res: ScanResponse = await fetchJson<ScanResponse>(`/api/admin/duplicates?threshold=${threshold}&offset=${offset}&batchSize=${BATCH_SIZE}`);
        const fresh = res.pairs.filter((p) => !seen.has(`${p.a}|${p.b}`));
        fresh.forEach((p) => seen.add(`${p.a}|${p.b}`));
        setPairs((prev) => [...prev, ...fresh].sort((x, y) => y.similarity - x.similarity));
        setItems((prev) => ({ ...prev, ...res.items }));
        setProgress({ done: Math.min(res.nextOffset ?? res.total, res.total), total: res.total });
        offset = res.nextOffset;
      }
      setFinished(!stopRef.current);
    } catch (err) {
      toast.error(`สแกนไม่สำเร็จ: ${errorMessage(err)}`);
    } finally {
      setScanning(false);
    }
  };

  const dismiss = async (pair: Pair) => {
    try {
      await fetchJson("/api/admin/duplicates", { method: "POST", json: { idA: pair.a, idB: pair.b } });
      setPairs((prev) => prev.filter((p) => p !== pair));
      toast.success("บันทึกแล้วว่าไม่ใช่ข้อมูลซ้ำ");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const remove = async (id: string) => {
    const item = items[id];
    if (!confirm(`ลบรายการ #${id} "${item?.title_th ?? ""}" ?\n(การกระทำนี้ไม่สามารถกู้คืนได้)`)) return;
    try {
      await fetchJson(`/api/admin?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      setPairs((prev) => prev.filter((p) => p.a !== id && p.b !== id));
      toast.success(`ลบรายการ #${id} แล้ว`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const percent = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="p-6 md:p-10 max-w-7xl mx-auto text-slate-800 bg-slate-100 min-h-screen space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold text-blue-700 flex items-center gap-3"><CopyCheck className="w-8 h-8" /> ตรวจข้อมูลซ้ำด้วย AI</h1>
        <p className="text-slate-500 font-medium mt-1">
          เปรียบเทียบความหมายของชื่อเรื่อง ผู้แต่ง คำสืบค้น และบทคัดย่อ (embedding) จึงพบรายการซ้ำได้แม้สะกดหรือพิมพ์ต่างกัน
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-col md:flex-row gap-4 md:items-center">
        <label className="flex items-center gap-3 text-sm font-semibold text-slate-600">
          ความคล้ายขั้นต่ำ
          <input type="range" min={0.85} max={0.99} step={0.01} value={threshold} disabled={scanning} onChange={(e) => setThreshold(Number(e.target.value))} />
          <span className="font-mono w-12">{(threshold * 100).toFixed(0)}%</span>
        </label>
        <p className="text-xs text-slate-400 flex-1">ค่าสูง = พบน้อยแต่แม่นยำ · ค่าต่ำ = พบมากแต่ต้องตรวจสอบมากขึ้น (แนะนำ 92–95%)</p>
        {scanning ? (
          <button onClick={() => { stopRef.current = true; }} className="px-5 py-2.5 rounded-xl bg-red-100 text-red-700 font-bold inline-flex items-center gap-2"><Square className="w-4 h-4" /> หยุด</button>
        ) : (
          <button onClick={scan} className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold inline-flex items-center gap-2"><Play className="w-4 h-4" /> เริ่มสแกนทั้งคลัง</button>
        )}
      </div>

      {(scanning || progress.total > 0) && (
        <div className="space-y-1">
          <div className="flex justify-between text-sm font-bold text-slate-600">
            <span className="flex items-center gap-2">{scanning && <Loader2 className="w-4 h-4 animate-spin text-blue-500" />} ตรวจแล้ว {progress.done.toLocaleString()} / {progress.total.toLocaleString()} รายการ</span>
            <span>พบ {pairs.length} คู่</span>
          </div>
          <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden"><div className="h-full bg-blue-500 transition-all" style={{ width: `${percent}%` }} /></div>
        </div>
      )}

      {finished && pairs.length === 0 && (
        <div className="bg-white rounded-2xl border border-emerald-200 p-8 text-center text-emerald-700 font-bold flex flex-col items-center gap-2">
          <CheckCircle2 className="w-8 h-8" /> ไม่พบคู่ที่น่าจะซ้ำกันที่ระดับความคล้ายนี้
        </div>
      )}

      <div className="space-y-4">
        {pairs.map((pair) => (
          <div key={`${pair.a}|${pair.b}`} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
            <div className="flex justify-between items-center">
              <span className={`text-sm font-extrabold px-2.5 py-1 rounded-lg ${pair.similarity >= 0.97 ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>
                คล้ายกัน {(pair.similarity * 100).toFixed(1)}%
              </span>
              <button onClick={() => dismiss(pair)} className="text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 px-3 py-1.5 rounded-lg">
                ไม่ใช่ข้อมูลซ้ำ (ซ่อนคู่นี้)
              </button>
            </div>
            <div className="flex flex-col md:flex-row gap-3">
              <ItemCard item={items[pair.a]} onDelete={() => remove(pair.a)} />
              <ItemCard item={items[pair.b]} onDelete={() => remove(pair.b)} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
