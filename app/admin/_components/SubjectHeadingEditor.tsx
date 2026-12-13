// app/admin/_components/SubjectHeadingEditor.tsx
// ช่องหัวเรื่องแบบผสมคำ: พิมพ์หัวเรื่องหลัก กด + เพื่อเพิ่มหัวเรื่องย่อย (ระบบใส่ " -- " ให้) แล้วกด "ตกลง" จึงนำไปลงรายการ
// ค่าที่เก็บยังเป็นข้อความบรรทัดละ 1 หัวเรื่อง เหมือนเดิม (ส่งออก MARC 650 / OAI ได้ตามเดิม)
"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, ChevronUp, Pencil, Plus, X } from "lucide-react";
import { normalizeSubjectHeading, splitSubjectHeadings } from "../../lib/thesis";
import { SubjectHeadingLookup } from "./SubjectHeadingLookup";

interface Props {
  id: string;
  value: string | null | undefined;
  onChange: (value: string) => void;
  keywords?: string | null;
  title?: string | null;
  preferEnglish?: boolean;
  /** ขนาดตัวอักษรของป้ายช่อง (หน้านำเข้าใช้ป้ายเล็ก) */
  compact?: boolean;
}

/** หัวเรื่องย่อยที่ใช้บ่อย: กดเพื่อเติมต่อท้ายได้ทันที */
const QUICK_TH = ["วิจัย", "การจัดการ", "การบริหาร", "ไทย", "กรุงเทพฯ"];
const QUICK_EN = ["Research", "Management", "Administration", "Thailand", "Bangkok"];

export function SubjectHeadingEditor({ id, value, onChange, keywords, title, preferEnglish = false, compact = false }: Props) {
  const list = splitSubjectHeadings(value);
  const [parts, setParts] = useState<string[]>([""]);
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [rawMode, setRawMode] = useState(false);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);

  const draft = normalizeSubjectHeading(parts.join(" -- "));
  const quick = preferEnglish ? QUICK_EN : QUICK_TH;

  const save = (next: string[]) => onChange(next.join("\n"));
  const focusPart = (i: number) => setTimeout(() => inputs.current[i]?.focus(), 0);

  const setPart = (i: number, text: string) => {
    // พิมพ์หรือวาง "--" เอง: แยกเป็นหลายส่วนให้อัตโนมัติ
    if (/-{2,}/.test(text)) {
      const pieces = text.split(/\s*-{2,}\s*/);
      const next = [...parts.slice(0, i), ...pieces, ...parts.slice(i + 1)];
      setParts(next);
      focusPart(i + pieces.length - 1);
      return;
    }
    setParts(parts.map((p, j) => (j === i ? text : p)));
  };

  /** เพิ่มหัวเรื่องย่อย: ไม่ส่งข้อความ = ช่องว่างใหม่; ส่งข้อความ (ปุ่มเติมต่อท้าย) = ใส่ในช่องว่างสุดท้าย หรือต่อท้าย */
  const addPart = (text = "") => {
    if (!text) {
      setParts([...parts, ""]);
      focusPart(parts.length);
      return;
    }
    const lastEmpty = parts[parts.length - 1].trim() === "";
    setParts(lastEmpty ? [...parts.slice(0, -1), text] : [...parts, text]);
  };

  const removePart = (i: number) => {
    const next = parts.filter((_, j) => j !== i);
    setParts(next.length > 0 ? next : [""]);
  };

  const reset = () => {
    setParts([""]);
    setEditIndex(null);
    focusPart(0);
  };

  const confirm = () => {
    if (!draft) return;
    const others = list.filter((_, i) => i !== editIndex);
    if (others.includes(draft)) {
      reset();
      return;
    }
    const next = [...list];
    if (editIndex !== null) next[editIndex] = draft;
    else next.push(draft);
    save(next);
    reset();
  };

  const startEdit = (i: number) => {
    setEditIndex(i);
    setParts(list[i].split(" -- "));
    focusPart(0);
  };

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    save(next);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>, i: number) => {
    if (e.key === "Enter") {
      e.preventDefault();
      confirm();
    } else if (e.key === "+" || (e.key === "Tab" && !e.shiftKey && i === parts.length - 1 && parts[i].trim())) {
      e.preventDefault();
      addPart();
    } else if (e.key === "Backspace" && parts[i] === "" && parts.length > 1) {
      e.preventDefault();
      removePart(i);
      focusPart(Math.max(0, i - 1));
    }
  };

  const labelClass = compact ? "block text-xs font-bold text-slate-500" : "block text-sm font-bold";

  return (
    <div>
      <div className="flex items-end justify-between gap-2 mb-1">
        <label htmlFor={`${id}-0`} className={labelClass}>หัวเรื่อง (Subject Heading)</label>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setRawMode((v) => !v)} className="text-xs font-bold text-slate-500 hover:text-slate-800 underline-offset-2 hover:underline">
            {rawMode ? "กลับไปช่องผสมคำ" : "แก้เป็นข้อความ"}
          </button>
          <SubjectHeadingLookup value={value} keywords={keywords} title={title} preferEnglish={preferEnglish}
            onAdd={(h) => { setEditIndex(null); setParts(normalizeSubjectHeading(h).split(" -- ")); }} />
        </div>
      </div>

      {rawMode ? (
        <>
          <textarea id={`${id}-0`} value={value || ""} onChange={(e) => onChange(e.target.value)}
            className="w-full p-2.5 bg-white border border-slate-200 rounded-lg text-sm outline-none focus:border-blue-400 h-24"
            placeholder={"บรรทัดละ 1 หัวเรื่อง เช่น\nการจัดการ -- วิจัย"} />
          <p className="mt-1 text-xs text-slate-500">วางหลายหัวเรื่องได้ บรรทัดละ 1 หัวเรื่อง ใช้ “ -- ” คั่นหัวเรื่องย่อย</p>
        </>
      ) : (
        <div className="space-y-2">
          {/* รายการหัวเรื่องที่ลงแล้ว */}
          {list.length > 0 ? (
            <ol className="space-y-1.5">
              {list.map((h, i) => (
                <li key={`${h}-${i}`} className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm ${editIndex === i ? "border-amber-300 bg-amber-50" : "border-indigo-100 bg-indigo-50/60"}`}>
                  <span className="text-xs font-bold text-indigo-400 w-4 shrink-0">{i + 1}</span>
                  <span className="flex-1 min-w-0 break-words text-indigo-900">{h}</span>
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`เลื่อนหัวเรื่องที่ ${i + 1} ขึ้น`} className="p-1 rounded text-slate-400 hover:text-slate-700 disabled:opacity-30"><ChevronUp className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label={`เลื่อนหัวเรื่องที่ ${i + 1} ลง`} className="p-1 rounded text-slate-400 hover:text-slate-700 disabled:opacity-30"><ChevronDown className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={() => startEdit(i)} aria-label={`แก้หัวเรื่องที่ ${i + 1}`} className="p-1 rounded text-slate-400 hover:text-blue-600"><Pencil className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={() => { save(list.filter((_, j) => j !== i)); if (editIndex === i) reset(); }} aria-label={`ลบหัวเรื่องที่ ${i + 1}`} className="p-1 rounded text-slate-400 hover:text-red-600"><X className="w-3.5 h-3.5" /></button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-xs text-slate-400">ยังไม่มีหัวเรื่อง</p>
          )}

          {/* ช่องผสมคำ */}
          <div className="p-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {parts.map((p, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  {i > 0 && <span className="text-sm font-bold text-slate-400" aria-hidden>--</span>}
                  <div className="relative">
                    <input id={`${id}-${i}`} ref={(el) => { inputs.current[i] = el; }} value={p}
                      onChange={(e) => setPart(i, e.target.value)} onKeyDown={(e) => onKey(e, i)}
                      aria-label={i === 0 ? "หัวเรื่องหลัก" : `หัวเรื่องย่อยที่ ${i}`}
                      placeholder={i === 0 ? (preferEnglish ? "Main heading" : "หัวเรื่องหลัก") : (preferEnglish ? "Subdivision" : "หัวเรื่องย่อย")}
                      className={`h-9 pl-2.5 ${parts.length > 1 ? "pr-7" : "pr-2.5"} rounded-lg border border-slate-200 bg-white text-sm outline-none focus:border-blue-400`}
                      style={{ width: `${Math.min(Math.max((p.length || 10) + 3, 12), 36)}ch` }} />
                    {parts.length > 1 && (
                      <button type="button" onClick={() => removePart(i)} aria-label="ลบส่วนนี้" className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-300 hover:text-red-500"><X className="w-3.5 h-3.5" /></button>
                    )}
                  </div>
                </div>
              ))}
              <button type="button" onClick={() => addPart()} title="เพิ่มหัวเรื่องย่อย (ระบบเติม -- ให้)" aria-label="เพิ่มหัวเรื่องย่อย"
                className="h-9 w-9 flex items-center justify-center rounded-lg border border-blue-200 bg-white text-blue-600 hover:bg-blue-50"><Plus className="w-4 h-4" /></button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500">เติมต่อท้าย:</span>
              {quick.map((q) => (
                <button key={q} type="button" onClick={() => addPart(q)} className="px-2 py-0.5 rounded-full border border-slate-200 bg-white text-xs text-slate-600 hover:border-blue-300 hover:text-blue-700">+ {q}</button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600 min-w-0 break-words">
                {draft ? <>จะได้: <span className="font-bold text-slate-900">{draft}</span></> : "พิมพ์หัวเรื่องหลัก กด + หรือปุ่ม “เติมต่อท้าย” เพื่อเพิ่มหัวเรื่องย่อย"}
              </p>
              <div className="flex gap-2 shrink-0">
                {(draft || editIndex !== null) && (
                  <button type="button" onClick={reset} className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-200">ยกเลิก</button>
                )}
                <button type="button" onClick={confirm} disabled={!draft}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40">
                  <Check className="w-3.5 h-3.5" /> {editIndex !== null ? "บันทึกการแก้ไข" : "ตกลง เพิ่มหัวเรื่อง"}
                </button>
              </div>
            </div>
            {draft && <p className="text-xs font-bold text-amber-700">ยังไม่ได้เพิ่มลงรายการ — กด “ตกลง” หรือ Enter ก่อนบันทึกเล่ม</p>}
          </div>
          <p className="text-xs text-slate-500">
            Enter = ตกลง · พิมพ์ + หรือ Tab = เพิ่มหัวเรื่องย่อย · {preferEnglish ? "เล่มภาษาอังกฤษใช้หัวเรื่องภาษาอังกฤษ" : "เล่มภาษาไทยใช้หัวเรื่องภาษาไทย"} · ส่งออก MARC 650
          </p>
        </div>
      )}
    </div>
  );
}
