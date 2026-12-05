// app/components/ui/SearchSuggest.tsx
// ช่องค้นหาพร้อมคำแนะนำระหว่างพิมพ์ (Autocomplete) จาก /api/suggest
// - พิมพ์ 2 ตัวอักษรขึ้นไป รอ 200ms แล้วจึงถาม (ยกเลิกคำขอเก่าอัตโนมัติ)
// - ↑/↓ เลือก, Enter ใช้คำที่เลือก (ถ้าไม่ได้เลือก = ค้นหาตามที่พิมพ์), Esc ปิด
"use client";

import { useEffect, useId, useRef, useState } from "react";
import { BookOpen, GraduationCap, Hash, History, Layers, UserRound } from "lucide-react";
import type { Lang } from "../../types/thesis";

export type SuggestionKind = "query" | "keyword" | "title" | "major" | "advisor" | "author";

export interface Suggestion {
  text: string;
  kind: SuggestionKind;
  hits: number;
}

const KIND_LABELS: Record<Lang, Record<SuggestionKind, string>> = {
  th: { query: "ค้นบ่อย", keyword: "คำสืบค้น", title: "ชื่อเรื่อง", major: "สาขาวิชา", advisor: "อ.ที่ปรึกษา", author: "ผู้แต่ง" },
  en: { query: "Popular", keyword: "Keyword", title: "Title", major: "Major", advisor: "Advisor", author: "Author" },
  ch: { query: "热门", keyword: "关键词", title: "标题", major: "专业", advisor: "导师", author: "作者" },
};

const KIND_ICONS: Record<SuggestionKind, typeof History> = {
  query: History, keyword: Hash, title: BookOpen, major: Layers, advisor: GraduationCap, author: UserRound,
};

const MIN_CHARS = 2;
const DEBOUNCE_MS = 200;

const normalize = (s: string) => s.replace(/\s+/g, " ").trim();

interface Props {
  value: string;
  onChange: (value: string) => void;
  /** เลือกคำแนะนำ → ค้นหาทันที */
  onPick: (suggestion: Suggestion) => void;
  lang: Lang;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}

export function SearchSuggestInput({ value, onChange, onPick, lang, placeholder, className, disabled }: Props) {
  const listId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<{ q: string; items: Suggestion[] }>({ q: "", items: [] });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const q = normalize(value);
  const enabled = !disabled && q.length >= MIN_CHARS;

  useEffect(() => {
    if (!enabled || !open) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/suggest?q=${encodeURIComponent(q)}`, { signal: controller.signal });
        if (!res.ok) return;
        const data = (await res.json()) as { suggestions?: Suggestion[] };
        setResult({ q, items: data.suggestions ?? [] });
        setActive(-1);
      } catch {
        /* ยกเลิกหรือเครือข่ายมีปัญหา: ไม่แสดงคำแนะนำ */
      }
    }, DEBOUNCE_MS);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [q, enabled, open]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  // แสดงเฉพาะคำแนะนำของข้อความปัจจุบัน และไม่แสดงถ้าตรงกับที่พิมพ์อยู่แล้วทุกตัว
  const items = enabled && result.q === q
    ? result.items.filter((s) => normalize(s.text).toLowerCase() !== q.toLowerCase() || result.items.length > 1)
    : [];
  const showList = open && items.length > 0;

  const pick = (s: Suggestion) => {
    setOpen(false);
    setActive(-1);
    onPick(s);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showList) {
      if (e.key === "ArrowDown" && enabled) setOpen(true);
      return;
    }
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => (i + 1) % items.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => (i <= 0 ? items.length - 1 : i - 1)); }
    else if (e.key === "Escape") { setOpen(false); setActive(-1); }
    else if (e.key === "Enter") {
      if (active >= 0 && items[active]) { e.preventDefault(); pick(items[active]); }
      else setOpen(false); // ให้ฟอร์มค้นหาตามข้อความที่พิมพ์
    }
  };

  return (
    <div ref={wrapRef} className="relative w-full">
      <input
        type="text"
        value={value}
        onChange={(e) => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        disabled={disabled}
        className={className}
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
      />
      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-full mt-2 z-50 max-h-80 overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl py-1.5"
        >
          {items.map((s, i) => {
            const Icon = KIND_ICONS[s.kind] ?? Hash;
            return (
              <li
                key={`${s.kind}-${s.text}`}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => { e.preventDefault(); pick(s); }}
                onMouseEnter={() => setActive(i)}
                className={`flex items-center gap-3 px-4 py-2 cursor-pointer text-sm ${i === active ? "bg-indigo-50 dark:bg-indigo-900/40" : ""}`}
              >
                <Icon className="w-4 h-4 shrink-0 text-indigo-400" />
                <span className="flex-1 min-w-0 truncate text-slate-800 dark:text-slate-100">{s.text}</span>
                <span className="shrink-0 text-[11px] font-bold text-slate-400">{KIND_LABELS[lang][s.kind]}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
