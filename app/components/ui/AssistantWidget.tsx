// components/ui/AssistantWidget.tsx
// "ผู้ช่วย AI" ปุ่มลอยมุมขวาล่าง: เปิดเป็นหน้าต่างแชท 3 แท็บ — ถามงานวิจัย / ช่วยค้นหา / วิธีใช้ระบบ
// พร้อมกล่องข้อความเชิญที่หมุนเปลี่ยนคำแนะนำไปเรื่อย ๆ
"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { BookOpenText, Bot, ExternalLink, HelpCircle, Loader2, Maximize2, MessageSquareText, Minimize2, Search, Send, Sparkles, X } from "lucide-react";
import { fetchJson, errorMessage } from "../../utils/http";
import { STANCE_LABELS, citationSegments, type AskResult, type Stance } from "../../lib/ask";
import { searchPageHref, type AssistantHelpResult, type AssistantSearchResult } from "../../lib/assistant";
import { HELP_TOPICS } from "../../lib/help-content";

export type AssistantTab = "research" | "search" | "help";
/** เปิดผู้ช่วยจากที่อื่นในหน้า: window.dispatchEvent(new CustomEvent(ASSISTANT_OPEN_EVENT, { detail: "help" })) */
export const ASSISTANT_OPEN_EVENT = "nbu-assistant-open";

const DISMISS_KEY = "nbu-ask-invite-dismissed";
const DISMISS_DAYS = 3;
const TIP_MS = 6000;
const EXPAND_KEY = "nbu-assistant-expanded";

type Message =
  | { role: "user"; text: string }
  | { role: "bot"; kind: "research"; data: AskResult }
  | { role: "bot"; kind: "search"; data: AssistantSearchResult }
  | { role: "bot"; kind: "help"; data: AssistantHelpResult }
  | { role: "bot"; kind: "error"; text: string };

const TEXT = {
  th: {
    button: "ผู้ช่วย AI",
    title: "ผู้ช่วย AI คลังปัญญา",
    subtitle: "ถามงานวิจัย ช่วยค้นหา และวิธีใช้ระบบ",
    close: "ปิด",
    expand: "ขยายหน้าต่าง",
    shrink: "ย่อหน้าต่าง",
    searchedFor: "ค้นด้วย",
    related: "เนื้อหาใกล้เคียง",
    dismiss: "ปิดข้อความเชิญ",
    tabs: { research: "ถามงานวิจัย", search: "ช่วยค้นหา", help: "วิธีใช้ระบบ" } as Record<AssistantTab, string>,
    placeholder: {
      research: "เช่น การฝึกอบรมส่งผลต่อประสิทธิภาพการทำงานหรือไม่",
      search: "บอกหัวข้อที่อยากหา เช่น งานวิจัยเรื่องแรงจูงใจครู",
      help: "ถามเรื่องการใช้ระบบ เช่น ดาวน์โหลดฉบับเต็มอย่างไร",
    } as Record<AssistantTab, string>,
    intro: {
      research: "พิมพ์คำถามวิจัย ระบบจะสรุปคำตอบจากข้อค้นพบของงานวิจัยหลายเล่ม พร้อมอ้างอิงเล่มจริง",
      search: "บอกสิ่งที่อยากหาเป็นภาษาธรรมดา AI จะช่วยตั้งคำค้นและค้นงานวิจัยที่ตรงที่สุดให้",
      help: "เลือกคำถามที่พบบ่อย หรือพิมพ์ถามเรื่องการใช้งานระบบได้เลย",
    } as Record<AssistantTab, string>,
    loading: { research: "กำลังอ่านข้อค้นพบจากงานวิจัย (10–20 วินาที)…", search: "กำลังค้นหา…", help: "กำลังหาคำตอบ…" } as Record<AssistantTab, string>,
    examples: "ลองถาม",
    send: "ส่ง",
    fullPage: "เปิดแบบเต็มหน้า",
    studies: "งานวิจัยที่ใช้ตอบ",
    tested: "ทดสอบจริง",
    found: (n: number) => `พบ ${n.toLocaleString()} รายการ`,
    seeAll: "ดูผลทั้งหมดในหน้าค้นหา",
    tryAlso: "ลองค้นด้วย",
    noResults: "ไม่พบงานวิจัยที่ตรงกัน ลองใช้คำค้นอื่นด้านล่าง",
    disclaimer: "คำตอบสร้างโดย AI ควรตรวจสอบกับเล่มต้นฉบับก่อนนำไปอ้างอิง",
    tips: [
      { tab: "research", title: "มีคำถามวิจัยไหม?", body: "ถาม AI จากงานวิจัยในคลังกว่า 3,000 เรื่อง ได้คำตอบพร้อมอ้างอิงเล่มจริง", cta: "ลองถามเลย" },
      { tab: "search", title: "หางานวิจัยไม่เจอ?", body: "บอกหัวข้อเป็นภาษาธรรมดา ผู้ช่วยจะตั้งคำค้นและค้นให้", cta: "ให้ช่วยค้น" },
      { tab: "help", title: "ใช้งานระบบไม่ถนัด?", body: "ถามได้เลย เช่น ดาวน์โหลดฉบับเต็ม ส่งออกรายการอ้างอิง หรือบันทึกรายการที่ถูกใจ", cta: "ดูวิธีใช้" },
      { tab: "research", title: "รู้ไหม?", body: "ผู้ช่วยบอกได้ว่างานวิจัยส่วนใหญ่ตอบว่า \"ใช่\" หรือ \"ไม่ใช่\" ต่อคำถามของคุณ", cta: "ลองถาม" },
      { tab: "help", title: "เคล็ดลับการค้น", body: "ค้นแบบความหมาย (AI) เจองานที่ใช้คำต่างกันแต่เนื้อหาเดียวกัน", cta: "อ่านเพิ่ม" },
    ] as { tab: AssistantTab; title: string; body: string; cta: string }[],
  },
  en: {
    button: "AI Assistant",
    title: "Repository AI Assistant",
    subtitle: "Ask the research, search help, how-to",
    close: "Close",
    expand: "Expand",
    shrink: "Shrink",
    searchedFor: "Searched",
    related: "related",
    dismiss: "Dismiss",
    tabs: { research: "Ask research", search: "Search help", help: "How to use" } as Record<AssistantTab, string>,
    placeholder: {
      research: "e.g. Does training improve job performance?",
      search: "Describe what you are looking for",
      help: "Ask how to use the system",
    } as Record<AssistantTab, string>,
    intro: {
      research: "Ask a research question. The answer summarises findings across theses and cites each one.",
      search: "Describe your topic in plain words and the assistant will pick search terms and search for you.",
      help: "Pick a common question or type your own.",
    } as Record<AssistantTab, string>,
    loading: { research: "Reading findings (10–20 seconds)…", search: "Searching…", help: "Looking for an answer…" } as Record<AssistantTab, string>,
    examples: "Try",
    send: "Send",
    fullPage: "Open full page",
    studies: "Studies used",
    tested: "tested",
    found: (n: number) => `${n.toLocaleString()} results`,
    seeAll: "See all results",
    tryAlso: "Also try",
    noResults: "No matching theses. Try one of the terms below.",
    disclaimer: "AI-generated. Check the original theses before citing.",
    tips: [
      { tab: "research", title: "Have a research question?", body: "Ask AI across 3,000+ theses and get answers that cite real studies.", cta: "Ask now" },
      { tab: "search", title: "Can't find a thesis?", body: "Describe your topic in plain words and let the assistant search.", cta: "Help me search" },
      { tab: "help", title: "New here?", body: "Ask how to download full text, export citations or save favorites.", cta: "How to use" },
    ] as { tab: AssistantTab; title: string; body: string; cta: string }[],
  },
};

const RESEARCH_EXAMPLES = [
  "ภาวะผู้นำการเปลี่ยนแปลงสัมพันธ์กับประสิทธิผลของโรงเรียนหรือไม่",
  "การใช้สื่อสังคมออนไลน์ส่งผลต่อการตัดสินใจซื้อหรือไม่",
];
const SEARCH_EXAMPLES = ["งานวิจัยเกี่ยวกับแรงจูงใจในการทำงานของครู", "การตลาดออนไลน์ของธุรกิจขนาดเล็ก"];

const STANCE_BAR: Record<Stance, string> = { yes: "bg-emerald-500", mixed: "bg-amber-500", no: "bg-rose-500", possibly: "bg-slate-400" };
const METER_ORDER: Stance[] = ["yes", "mixed", "no", "possibly"];

function ResearchAnswer({ data, t }: { data: AskResult; t: typeof TEXT.th }) {
  return (
    <div className="space-y-3">
      {data.meter && data.meter.total > 0 && (
        <div className="space-y-1.5">
          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            {METER_ORDER.map((s) => data.meter![s] > 0 && (
              <div key={s} className={STANCE_BAR[s]} style={{ width: `${(data.meter![s] / data.meter!.total) * 100}%` }} title={`${STANCE_LABELS[s]}: ${data.meter![s]}`} />
            ))}
          </div>
          <p className="text-[11px] text-slate-500 flex flex-wrap gap-x-3">
            {METER_ORDER.filter((s) => data.meter![s] > 0).map((s) => (
              <span key={s} className="inline-flex items-center gap-1"><span className={`w-2 h-2 rounded-full ${STANCE_BAR[s]}`} aria-hidden />{STANCE_LABELS[s]} {data.meter![s]}</span>
            ))}
          </p>
        </div>
      )}
      <p className="leading-relaxed whitespace-pre-line">
        {citationSegments(data.answer).map((seg, i) =>
          "ref" in seg ? (
            <sup key={i} className="mx-0.5 px-1 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300 text-[10px] font-bold">{seg.ref}</sup>
          ) : (
            <span key={i}>{seg.text}</span>
          ),
        )}
      </p>
      {data.studies.length > 0 && (
        <div>
          <p className="text-xs font-bold text-slate-500 mb-1.5">{t.studies}</p>
          <ol className="space-y-1.5">
            {data.studies.map((s) => (
              <li key={s.id} className="flex gap-2 text-xs">
                <span className="shrink-0 w-5 h-5 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300 font-bold flex items-center justify-center">{s.ref}</span>
                <span className="min-w-0">
                  <Link href={`/thesis/${encodeURIComponent(s.id)}`} className="font-semibold text-blue-700 dark:text-blue-400 hover:underline">{s.title}</Link>
                  <span className="block text-slate-500">
                    {[s.author, s.year, s.stance ? STANCE_LABELS[s.stance] : null, s.tested ? t.tested : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

function SearchAnswer({ data, t, onTry }: { data: AssistantSearchResult; t: typeof TEXT.th; onTry: (q: string) => void }) {
  return (
    <div className="space-y-2.5">
      {data.tip && <p className="leading-relaxed">{data.tip}</p>}
      <p className="text-xs text-slate-500">
        <Search className="inline w-3.5 h-3.5 -mt-0.5" aria-hidden /> {t.searchedFor}: {data.terms.map((x) => `“${x}”`).join(", ")} · {t.found(data.total)}
      </p>
      {data.results.length === 0 ? (
        <p className="text-sm">{t.noResults}</p>
      ) : (
        <ol className="space-y-1.5">
          {data.results.map((r) => (
            <li key={r.id} className="text-xs">
              <Link href={`/thesis/${encodeURIComponent(r.id)}`} className="font-semibold text-blue-700 dark:text-blue-400 hover:underline">{r.title}</Link>
              <span className="block text-slate-500">
                {[r.author, r.year].filter(Boolean).join(" · ")}
                {r.related && <span className="ml-1.5 px-1.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">{t.related}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
      {data.total > 0 && (
        <a href={searchPageHref(data.query)} className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 dark:text-blue-400 hover:underline">
          {t.seeAll} <ExternalLink className="w-3 h-3" aria-hidden />
        </a>
      )}
      {data.keywords.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-500">{t.tryAlso}:</span>
          {data.keywords.map((k) => (
            <button key={k} type="button" onClick={() => onTry(k)} className="text-[11px] px-2 py-0.5 rounded-full border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-800">{k}</button>
          ))}
        </div>
      )}
    </div>
  );
}

export function AssistantWidget({ lang = "th" }: { lang?: string }) {
  const t = lang === "th" ? TEXT.th : TEXT.en;
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState<AssistantTab>("research");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState<AssistantTab | null>(null);
  const [messages, setMessages] = useState<Record<AssistantTab, Message[]>>({ research: [], search: [], help: [] });
  const [showInvite, setShowInvite] = useState(false);
  const [tipIndex, setTipIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const tip = t.tips[tipIndex % t.tips.length];

  // กล่องเชิญ: ขึ้นหลังเปิดหน้า 1.5 วินาที (ถ้าไม่ได้ปิดไว้ภายใน 3 วัน) แล้วหมุนเปลี่ยนคำแนะนำทุก 6 วินาที
  useEffect(() => {
    let dismissedAt = 0;
    try { dismissedAt = Number(localStorage.getItem(DISMISS_KEY)) || 0; } catch { /* private mode */ }
    if (Date.now() - dismissedAt < DISMISS_DAYS * 86_400_000) return;
    const timer = setTimeout(() => setShowInvite(true), 1500);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!showInvite || open) return;
    const timer = setInterval(() => setTipIndex((i) => i + 1), TIP_MS);
    return () => clearInterval(timer);
  }, [showInvite, open]);

  const dismissInvite = useCallback(() => {
    setShowInvite(false);
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* private mode */ }
  }, []);

  const openPanel = useCallback((next?: AssistantTab) => {
    if (next) setTab(next);
    try { setExpanded(localStorage.getItem(EXPAND_KEY) === "1"); } catch { /* private mode */ }
    setOpen(true);
    dismissInvite();
  }, [dismissInvite]);

  // เปิดจากเมนูอื่นในหน้า
  useEffect(() => {
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent<AssistantTab | undefined>).detail;
      openPanel(detail === "search" || detail === "help" || detail === "research" ? detail : undefined);
    };
    window.addEventListener(ASSISTANT_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(ASSISTANT_OPEN_EVENT, onOpen);
  }, [openPanel]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, tab]);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading, tab]);

  const push = (target: AssistantTab, ...m: Message[]) => setMessages((prev) => ({ ...prev, [target]: [...prev[target], ...m] }));

  async function send(target: AssistantTab, raw: string) {
    const text = raw.trim();
    if (!text || loading) return;
    if (target === "research" && text.length < 5) return;
    setInput("");
    push(target, { role: "user", text });
    setLoading(target);
    try {
      if (target === "research") {
        const data = await fetchJson<AskResult>("/api/ask", { method: "POST", json: { question: text } });
        push(target, { role: "bot", kind: "research", data });
      } else {
        const data = await fetchJson<AssistantSearchResult & AssistantHelpResult>("/api/assistant", { method: "POST", json: { mode: target, question: text } });
        push(target, target === "search" ? { role: "bot", kind: "search", data } : { role: "bot", kind: "help", data });
      }
    } catch (err) {
      push(target, { role: "bot", kind: "error", text: errorMessage(err) });
    } finally {
      setLoading(null);
    }
  }

  function answerFaq(id: string) {
    const topic = HELP_TOPICS.find((x) => x.id === id);
    if (!topic) return;
    push("help", { role: "user", text: topic.question }, { role: "bot", kind: "help", data: { answer: topic.answer, links: topic.links ?? [] } });
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(tab, input);
  }

  const list = messages[tab];
  const tabIcon = { research: MessageSquareText, search: Search, help: HelpCircle } as const;

  return (
    <div className="fixed bottom-5 right-5 sm:bottom-6 sm:right-6 z-[90] flex flex-col items-end gap-3 pointer-events-none">
      {open && (
        <section
          role="dialog"
          aria-modal="false"
          aria-label={t.title}
          className={`ask-pop pointer-events-auto fixed inset-0 sm:static sm:inset-auto w-full h-full ${expanded ? "sm:w-[min(calc(100vw-3rem),820px)] sm:h-[min(calc(100vh-7rem),860px)]" : "sm:w-[440px] sm:h-[min(78vh,660px)]"} flex flex-col bg-white dark:bg-slate-900 sm:rounded-3xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden transition-[width,height] duration-300`}
        >
          <header className="flex items-center gap-3 px-4 py-3 bg-gradient-to-br from-blue-600 to-indigo-600 text-white">
            <span className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center"><Bot className="w-5 h-5" aria-hidden /></span>
            <div className="min-w-0 flex-1">
              <h2 className="font-extrabold leading-tight">{t.title}</h2>
              <p className="text-xs text-blue-100 truncate">{t.subtitle}</p>
            </div>
            <button type="button" onClick={() => setExpanded((v) => { const next = !v; try { localStorage.setItem(EXPAND_KEY, next ? "1" : "0"); } catch { /* private mode */ } return next; })}
              aria-label={expanded ? t.shrink : t.expand} title={expanded ? t.shrink : t.expand} aria-pressed={expanded}
              className="hidden sm:inline-flex p-1.5 rounded-full hover:bg-white/15">
              {expanded ? <Minimize2 className="w-[18px] h-[18px]" /> : <Maximize2 className="w-[18px] h-[18px]" />}
            </button>
            <button type="button" onClick={() => setOpen(false)} aria-label={t.close} className="p-1.5 rounded-full hover:bg-white/15">
              <X className="w-5 h-5" />
            </button>
          </header>

          <div role="tablist" aria-label={t.title} className="flex gap-1 p-1.5 bg-slate-100 dark:bg-slate-800">
            {(["research", "search", "help"] as const).map((key) => {
              const Icon = tabIcon[key];
              return (
                <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition-colors ${tab === key ? "bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-sm" : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"}`}>
                  <Icon className="w-3.5 h-3.5" aria-hidden /> {t.tabs[key]}
                </button>
              );
            })}
          </div>

          <div ref={bodyRef} role="tabpanel" aria-live="polite" className={`flex-1 overflow-y-auto p-4 space-y-3 text-sm text-slate-800 dark:text-slate-200 ${expanded ? "sm:px-6 sm:text-base sm:[&_.text-xs]:text-sm sm:[&_.text-\\[11px\\]]:text-xs" : ""}`}>
            <div className="rounded-2xl bg-blue-50 dark:bg-slate-800 p-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <p>{t.intro[tab]}</p>
              {tab === "research" && (
                <Link href="/ask" className="mt-1.5 inline-flex items-center gap-1 font-bold text-blue-700 dark:text-blue-400 hover:underline">
                  {t.fullPage} <ExternalLink className="w-3 h-3" aria-hidden />
                </Link>
              )}
            </div>

            {list.length === 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-slate-500">{t.examples}</p>
                {tab === "help"
                  ? HELP_TOPICS.slice(0, 8).map((topic) => (
                      <button key={topic.id} type="button" onClick={() => answerFaq(topic.id)} className="block w-full text-left text-xs px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800">
                        {topic.question}
                      </button>
                    ))
                  : (tab === "research" ? RESEARCH_EXAMPLES : SEARCH_EXAMPLES).map((ex) => (
                      <button key={ex} type="button" onClick={() => void send(tab, ex)} disabled={Boolean(loading)} className="block w-full text-left text-xs px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50">
                        {ex}
                      </button>
                    ))}
              </div>
            )}

            {list.map((m, i) =>
              m.role === "user" ? (
                <div key={i} className="flex justify-end">
                  <p className="max-w-[85%] px-3 py-2 rounded-2xl rounded-br-md bg-blue-600 text-white">{m.text}</p>
                </div>
              ) : (
                <div key={i} className="flex gap-2">
                  <span className="shrink-0 w-7 h-7 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 flex items-center justify-center"><Bot className="w-4 h-4" aria-hidden /></span>
                  <div className={`min-w-0 flex-1 px-3 py-2.5 rounded-2xl rounded-tl-md ${m.kind === "error" ? "bg-amber-50 text-amber-800 border border-amber-200" : "bg-slate-100 dark:bg-slate-800"}`}>
                    {m.kind === "research" && <ResearchAnswer data={m.data} t={t} />}
                    {m.kind === "search" && <SearchAnswer data={m.data} t={t} onTry={(q) => void send("search", q)} />}
                    {m.kind === "help" && (
                      <div className="space-y-2">
                        <p className="leading-relaxed whitespace-pre-line">{m.data.answer}</p>
                        {m.data.links.map((l) => (
                          <Link key={l.href} href={l.href} className="inline-flex items-center gap-1 mr-3 text-xs font-bold text-blue-700 dark:text-blue-400 hover:underline">
                            <BookOpenText className="w-3.5 h-3.5" aria-hidden /> {l.label}
                          </Link>
                        ))}
                      </div>
                    )}
                    {m.kind === "error" && <p className="text-xs font-semibold">{m.text}</p>}
                  </div>
                </div>
              ),
            )}

            {tab === "help" && list.length > 0 && !loading && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {HELP_TOPICS.filter((topic) => !list.some((m) => m.role === "user" && m.text === topic.question)).slice(0, 6).map((topic) => (
                  <button key={topic.id} type="button" onClick={() => answerFaq(topic.id)} className="text-[11px] px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800">
                    {topic.question}
                  </button>
                ))}
              </div>
            )}

            {loading === tab && (
              <p role="status" className="flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> {t.loading[tab]}
              </p>
            )}
            {tab !== "help" && list.some((m) => m.role === "bot" && m.kind === "research") && (
              <p className="text-[11px] text-slate-400">{t.disclaimer}</p>
            )}
          </div>

          <form onSubmit={onSubmit} className="flex gap-2 p-3 border-t border-slate-200 dark:border-slate-700">
            <label htmlFor="assistant-input" className="sr-only">{t.placeholder[tab]}</label>
            <input id="assistant-input" ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} maxLength={300}
              placeholder={t.placeholder[tab]}
              className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200" />
            <button type="submit" disabled={Boolean(loading) || input.trim().length < (tab === "research" ? 5 : 2)} aria-label={t.send}
              className="shrink-0 w-11 rounded-xl bg-blue-600 text-white flex items-center justify-center hover:bg-blue-700 disabled:opacity-50">
              {loading === tab ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </form>
        </section>
      )}

      {!open && showInvite && (
        <div role="status" aria-live="polite"
          className="ask-pop pointer-events-auto relative w-[min(80vw,300px)] rounded-2xl rounded-br-md bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-700 shadow-2xl p-4 pr-9">
          <button onClick={dismissInvite} aria-label={t.dismiss}
            className="absolute top-2 right-2 p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="w-4 h-4" />
          </button>
          <div key={tipIndex} className="ask-tip">
            <p className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-500" aria-hidden /> {tip.title}
            </p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{tip.body}</p>
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="flex gap-1" aria-hidden>
              {t.tips.map((_, i) => (
                <span key={i} className={`w-1.5 h-1.5 rounded-full transition-colors ${i === tipIndex % t.tips.length ? "bg-blue-600" : "bg-blue-200 dark:bg-slate-600"}`} />
              ))}
            </span>
            <button type="button" onClick={() => openPanel(tip.tab)} className="text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 px-3 py-1.5 rounded-lg">
              {tip.cta} →
            </button>
          </div>
          <span aria-hidden className="absolute -bottom-1.5 right-6 w-3 h-3 rotate-45 bg-white dark:bg-slate-900 border-r border-b border-blue-100 dark:border-slate-700" />
        </div>
      )}

      <button type="button" onClick={() => (open ? setOpen(false) : openPanel())} aria-label={open ? t.close : t.button} aria-expanded={open} title={t.button}
        className={`${open ? "hidden sm:flex" : "flex"} ask-float group pointer-events-auto relative items-center gap-2 h-14 pl-4 pr-5 rounded-full text-white font-bold shadow-xl shadow-blue-600/30 bg-gradient-to-br from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-300`}>
        {!open && <span aria-hidden className="ask-ring absolute inset-0 rounded-full bg-blue-500" />}
        {open ? <X className="relative w-6 h-6" aria-hidden /> : <Bot className="relative w-6 h-6" aria-hidden />}
        <span className="relative hidden sm:inline">{open ? t.close : t.button}</span>
      </button>
    </div>
  );
}
