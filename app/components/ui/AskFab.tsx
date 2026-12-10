// components/ui/AskFab.tsx
// ปุ่มลอยมุมขวาล่างของหน้าแรก เชิญให้ลอง "ถามจากงานวิจัย" พร้อมกล่องข้อความแบบแอนิเมชัน
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MessageSquareText, Sparkles, X } from "lucide-react";

const DISMISS_KEY = "nbu-ask-invite-dismissed";
const DISMISS_DAYS = 3;

const TEXT = {
  th: {
    title: "มีคำถามวิจัยไหม?",
    body: "ลองถาม AI จากงานวิจัยในคลังกว่า 3,000 เรื่อง ได้คำตอบพร้อมอ้างอิงเล่มจริง",
    cta: "ลองถามเลย",
    button: "ถามจากงานวิจัย",
    close: "ปิดข้อความเชิญ",
  },
  en: {
    title: "Have a research question?",
    body: "Ask AI across 3,000+ theses in the repository and get answers that cite the actual studies.",
    cta: "Ask now",
    button: "Ask the research",
    close: "Dismiss invitation",
  },
};

export function AskFab({ lang = "th" }: { lang?: string }) {
  const t = lang === "th" ? TEXT.th : TEXT.en;
  const [showInvite, setShowInvite] = useState(false);

  useEffect(() => {
    let dismissedAt = 0;
    try { dismissedAt = Number(localStorage.getItem(DISMISS_KEY)) || 0; } catch { /* private mode */ }
    if (Date.now() - dismissedAt < DISMISS_DAYS * 86_400_000) return;
    const timer = setTimeout(() => setShowInvite(true), 1500);
    return () => clearTimeout(timer);
  }, []);

  function dismiss() {
    setShowInvite(false);
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* private mode */ }
  }

  return (
    <div className="fixed bottom-5 right-5 sm:bottom-6 sm:right-6 z-[90] flex flex-col items-end gap-3 pointer-events-none">
      {showInvite && (
        <div role="dialog" aria-label={t.title}
          className="ask-pop pointer-events-auto relative w-[min(80vw,300px)] rounded-2xl rounded-br-md bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-700 shadow-2xl p-4 pr-9">
          <button onClick={dismiss} aria-label={t.close}
            className="absolute top-2 right-2 p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="w-4 h-4" />
          </button>
          <p className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-amber-500" aria-hidden /> {t.title}
          </p>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{t.body}</p>
          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="flex gap-1" aria-hidden>
              {[0, 1, 2].map((i) => (
                <span key={i} className="ask-dot w-1.5 h-1.5 rounded-full bg-blue-500" style={{ animationDelay: `${i * 0.15}s` }} />
              ))}
            </span>
            <Link href="/ask" onClick={dismiss} className="text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 px-3 py-1.5 rounded-lg">
              {t.cta} →
            </Link>
          </div>
          {/* หางของกล่องข้อความ ชี้ไปที่ปุ่ม */}
          <span aria-hidden className="absolute -bottom-1.5 right-6 w-3 h-3 rotate-45 bg-white dark:bg-slate-900 border-r border-b border-blue-100 dark:border-slate-700" />
        </div>
      )}

      <Link href="/ask" onClick={() => showInvite && dismiss()} aria-label={t.button} title={t.button}
        className="ask-float group pointer-events-auto relative flex items-center gap-2 h-14 pl-4 pr-5 rounded-full text-white font-bold shadow-xl shadow-blue-600/30 bg-gradient-to-br from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-300">
        <span aria-hidden className="ask-ring absolute inset-0 rounded-full bg-blue-500" />
        <MessageSquareText className="relative w-6 h-6" aria-hidden />
        <span className="relative hidden sm:inline">{t.button}</span>
      </Link>
    </div>
  );
}
