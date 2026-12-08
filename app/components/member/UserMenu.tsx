// app/components/member/UserMenu.tsx
// ปุ่มสมาชิกมุมขวาบน: ยังไม่ล็อกอิน = ปุ่ม Google, ล็อกอินแล้ว = รูปโปรไฟล์ + เมนู (รายการที่ถูกใจ / ออกจากระบบ)
"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Heart, LogOut, UserRound } from "lucide-react";
import { DICT } from "../../constants";
import { useMember } from "./MemberProvider";

interface Props {
  t?: { login: string; logout: string; myFavorites: string };
}

export function UserMenu({ t = DICT.th }: Props) {
  const { user, favoriteCount, login, logout } = useMember();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  if (user === undefined) {
    return <div className="w-10 h-10 rounded-full border bg-white dark:bg-slate-900 dark:border-slate-700 animate-pulse" aria-hidden />;
  }

  if (!user) {
    return (
      <button onClick={login} title={t.login} aria-label={t.login}
        className="flex items-center gap-2 h-10 px-3 rounded-full border shadow-sm bg-white dark:bg-slate-900 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-bold hover:bg-slate-50 dark:hover:bg-slate-800">
        <GoogleIcon />
        <span className="hidden sm:inline">{t.login}</span>
      </button>
    );
  }

  const initial = (user.name || user.email || "?").trim().charAt(0).toUpperCase();
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} title={user.email ?? undefined}
        className="w-10 h-10 rounded-full border shadow-sm overflow-hidden flex items-center justify-center bg-blue-600 text-white font-extrabold dark:border-slate-700">
        {user.avatarUrl
          // eslint-disable-next-line @next/next/no-img-element -- รูปโปรไฟล์ Google (โดเมนภายนอก ขนาดเล็ก)
          ? <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
          : initial}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-12 w-64 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl py-2 z-50">
          <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-700">
            <p className="font-bold text-slate-800 dark:text-slate-100 truncate flex items-center gap-1.5"><UserRound className="w-4 h-4 shrink-0" /> {user.name || "สมาชิก"}</p>
            {user.email && <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{user.email}</p>}
          </div>
          <Link href="/favorites" role="menuitem" onClick={() => setOpen(false)}
            className="flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700">
            <Heart className="w-4 h-4 text-rose-500" /> {t.myFavorites}
            <span className="ml-auto text-xs text-slate-400">{favoriteCount.toLocaleString()}</span>
          </Link>
          <button role="menuitem" onClick={() => { setOpen(false); void logout(); }}
            className="w-full flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700">
            <LogOut className="w-4 h-4 text-slate-500" /> {t.logout}
          </button>
        </div>
      )}
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="w-5 h-5" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/>
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/>
    </svg>
  );
}
