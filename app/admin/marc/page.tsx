// app/admin/marc/page.tsx
// ส่งออกระเบียน MARC 21 เพื่อนำเข้าระบบห้องสมุดอัตโนมัติ MATRIX (Koha) — สร้างไฟล์ในเบราว์เซอร์
"use client";

import { useState } from "react";
import { Download, FileCode2, Library, Loader2, Search } from "lucide-react";
import {
  MARC_DEFAULTS, thesisToMarc, toIso2709File, toMarcText, toMarcXml, type MarcRecord, type MarcSource,
} from "../../lib/marc";
import { errorMessage, fetchJson } from "../../utils/http";

type DateField = "created_at" | "updated_at";
interface PageResult { total: number; siteUrl: string; rows: MarcSource[] }

const PAGE = 200;
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Bangkok" });

function download(data: BlobPart, type: string, filename: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function MarcExportPage() {
  const [dateField, setDateField] = useState<DateField>("created_at");
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [noCallNumber, setNoCallNumber] = useState(false);
  const [itemType, setItemType] = useState<string>(MARC_DEFAULTS.itemType);
  const [preview, setPreview] = useState<{ total: number; text: string } | null>(null);
  const [busy, setBusy] = useState<"" | "preview" | "mrc" | "xml">("");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");

  const query = (offset: number, limit: number) => {
    const p = new URLSearchParams({ dateField, offset: String(offset), limit: String(limit) });
    if (from) p.set("from", from);
    if (until) p.set("until", until);
    if (noCallNumber) p.set("noCallNumber", "1");
    return `/api/admin/marc?${p}`;
  };
  const toRecord = (row: MarcSource, siteUrl: string) => thesisToMarc(row, { siteUrl, itemType: itemType.trim() || MARC_DEFAULTS.itemType });

  const runPreview = async () => {
    setBusy("preview"); setError("");
    try {
      const page = await fetchJson<PageResult>(query(0, 1));
      setPreview({ total: page.total, text: page.rows[0] ? toMarcText(toRecord(page.rows[0], page.siteUrl)) : "" });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  };

  const runExport = async (format: "mrc" | "xml") => {
    setBusy(format); setError(""); setProgress(0);
    try {
      const records: MarcRecord[] = [];
      let total = Infinity;
      for (let offset = 0; offset < total; offset += PAGE) {
        const page = await fetchJson<PageResult>(query(offset, PAGE));
        total = page.total;
        records.push(...page.rows.map((r) => toRecord(r, page.siteUrl)));
        setProgress(total ? Math.min(100, Math.round((records.length / total) * 100)) : 100);
        if (page.rows.length < PAGE) break;
      }
      if (records.length === 0) throw new Error("ไม่พบรายการตามเงื่อนไข");
      const name = `nbu-ir-marc-${from || "all"}${until ? `_${until}` : ""}`;
      if (format === "mrc") download(toIso2709File(records) as BlobPart, "application/marc", `${name}.mrc`);
      else download(toMarcXml(records), "application/marcxml+xml", `${name}.xml`);
      setPreview((p) => (p ? { ...p, total: records.length } : { total: records.length, text: toMarcText(records[0]) }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  };

  const input = "border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-200";

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-5xl">
      <div>
        <h2 className="text-2xl font-extrabold text-slate-800 flex items-center gap-2"><Library className="w-6 h-6 text-blue-600" /> ส่งออก MARC 21 (MATRIX)</h2>
        <p className="text-sm text-slate-500 mt-1">
          สร้างไฟล์ระเบียนบรรณานุกรม MARC 21 (UTF-8) ไปนำเข้าระบบห้องสมุดอัตโนมัติ MATRIX / Koha — มีเลขเรียก (090), บทคัดย่อ (520),
          ชื่อภาษาอังกฤษ (246), อาจารย์ที่ปรึกษา (700), ลิงก์คลังปัญญา (856) และรหัสถาวร (035) ไว้จับคู่ ไม่รวมข้อมูลตัวเล่ม (952)
        </p>
      </div>

      <section className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <label className="space-y-1">
            <span className="block text-xs font-bold text-slate-500">เลือกตามวันที่</span>
            <select value={dateField} onChange={(e) => setDateField(e.target.value as DateField)} className={input}>
              <option value="created_at">เพิ่มเข้าคลัง</option>
              <option value="updated_at">แก้ไขล่าสุด</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="block text-xs font-bold text-slate-500">ตั้งแต่</span>
            <input type="date" value={from} max={until || today()} onChange={(e) => setFrom(e.target.value)} className={input} />
          </label>
          <label className="space-y-1">
            <span className="block text-xs font-bold text-slate-500">ถึง</span>
            <input type="date" value={until} min={from || undefined} onChange={(e) => setUntil(e.target.value)} className={input} />
          </label>
          <label className="space-y-1">
            <span className="block text-xs font-bold text-slate-500">ประเภทรายการ (942 $c)</span>
            <input value={itemType} onChange={(e) => setItemType(e.target.value)} className={`${input} w-24`} />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={noCallNumber} onChange={(e) => setNoCallNumber(e.target.checked)} />
          เฉพาะรายการที่ยังไม่มีเลขเรียก (มักเป็นรายการที่ยังไม่ได้ลงรายการใน MATRIX)
        </label>
        <p className="text-xs text-slate-400">ไม่ระบุวันที่ = ทั้งคลัง</p>

        <div className="flex flex-wrap gap-2">
          <button onClick={runPreview} disabled={busy !== ""} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            {busy === "preview" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />} ตรวจจำนวนและตัวอย่าง
          </button>
          <button onClick={() => runExport("mrc")} disabled={busy !== ""} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 disabled:opacity-50">
            {busy === "mrc" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} ดาวน์โหลด .mrc (MARC 21)
          </button>
          <button onClick={() => runExport("xml")} disabled={busy !== ""} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 text-sm font-bold hover:bg-blue-100 disabled:opacity-50">
            {busy === "xml" ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileCode2 className="w-4 h-4" />} ดาวน์โหลด MARCXML
          </button>
        </div>

        {(busy === "mrc" || busy === "xml") && (
          <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-blue-600 transition-all" style={{ width: `${progress}%` }} /></div>
        )}
        {error && <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-bold">{error}</div>}
        {preview && (
          <div className="space-y-2">
            <p className="text-sm font-bold text-slate-700">พบ {preview.total.toLocaleString()} รายการ{preview.text ? " — ตัวอย่างระเบียนแรก:" : ""}</p>
            {preview.text && <pre className="text-xs bg-slate-900 text-slate-100 rounded-xl p-4 overflow-x-auto whitespace-pre-wrap leading-relaxed">{preview.text}</pre>}
          </div>
        )}
      </section>

      <section className="bg-white rounded-2xl p-5 border border-slate-200 text-sm text-slate-600 space-y-3">
        <h3 className="font-extrabold text-slate-700">วิธีนำเข้า MATRIX (Koha)</h3>
        <ol className="list-decimal pl-5 space-y-1.5">
          <li>
            ครั้งแรก: สร้างกฎจับคู่ที่ <b>Administration → Record matching rules</b> — matchpoint 1: index <code>Other-control-number</code>,
            tag <code>035</code> $a, score 1000 · matchpoint 2: index <code>Title</code>, tag <code>245</code> $a, score 1000 · threshold 1000
            (ตรวจชื่อ index ให้ตรงกับระบบอีกครั้ง)
          </li>
          <li><b>Tools → Stage MARC records for import</b> → เลือกไฟล์ .mrc (หรือ MARCXML), Character encoding: <b>UTF-8</b></li>
          <li>เลือกกฎจับคู่ที่สร้างไว้ · Action if matching record found: <b>Ignore incoming record</b> (ไม่ทับระเบียนที่บรรณารักษ์ลงรายการไว้) · if no match: <b>Add incoming record</b> · Item processing: <b>Ignore items</b></li>
          <li>ตรวจรายการที่ stage แล้วในหน้า <b>Manage staged MARC records</b> ก่อนกด <b>Import this batch into the catalog</b> — นำเข้าผิดยังกด Undo ได้</li>
        </ol>
        <p className="text-xs text-slate-400">แนะนำให้ทดลองกับไฟล์ช่วงวันที่สั้น ๆ (ไม่กี่รายการ) ก่อนนำเข้าทั้งคลัง</p>
      </section>
    </div>
  );
}
