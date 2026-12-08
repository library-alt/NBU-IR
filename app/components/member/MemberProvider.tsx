// app/components/member/MemberProvider.tsx
// สถานะสมาชิกฝั่งเบราว์เซอร์: ผู้ใช้ที่ล็อกอิน + ชุดรายการที่ถูกใจ (ใช้ร่วมกันทุกหน้า/ทุกการ์ด)
// ข้อมูลจริงอยู่ที่เซิร์ฟเวอร์ (/api/me, /api/favorites) — ไม่มี key หรือ token ใด ๆ อยู่ในเบราว์เซอร์
"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { fetchJson, errorMessage } from "../../utils/http";

export interface MemberUser {
  id: string;
  email: string | null;
  name: string | null;
  avatarUrl: string | null;
}

type ThesisId = string | number;

interface MemberContextValue {
  /** undefined = กำลังตรวจสอบ, null = ยังไม่ได้ล็อกอิน */
  user: MemberUser | null | undefined;
  isFavorite: (id: ThesisId) => boolean;
  favoriteCount: number;
  /** สลับถูกใจ/เลิกถูกใจ — ยังไม่ล็อกอินจะพาไปหน้าเข้าสู่ระบบ */
  toggleFavorite: (id: ThesisId) => Promise<void>;
  login: () => void;
  logout: () => Promise<void>;
  notice: string;
  clearNotice: () => void;
}

const MemberContext = createContext<MemberContextValue | null>(null);

const LOGIN_ERRORS: Record<string, string> = {
  cancelled: "ยกเลิกการเข้าสู่ระบบแล้ว",
  failed: "เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง",
  unavailable: "ระบบสมาชิกยังไม่พร้อมใช้งาน กรุณาติดต่อผู้ดูแลระบบ",
  too_many: "ลองเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่",
};

const key = (id: ThesisId) => String(id);

function currentPath(): string {
  const { pathname, search } = window.location;
  const params = new URLSearchParams(search);
  params.delete("login_error");
  const qs = params.toString();
  return `${pathname}${qs ? `?${qs}` : ""}`;
}

export function loginUrl(next?: string): string {
  return `/auth/login?next=${encodeURIComponent(next ?? currentPath())}`;
}

export function MemberProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<MemberUser | null | undefined>(undefined);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // แจ้งผลการเข้าสู่ระบบที่ไม่สำเร็จ แล้วลบพารามิเตอร์ออกจาก URL
      const params = new URLSearchParams(window.location.search);
      const loginError = params.get("login_error");
      if (loginError) {
        setNotice(LOGIN_ERRORS[loginError] ?? LOGIN_ERRORS.failed);
        window.history.replaceState(null, "", currentPath());
      }
      try {
        const me = await fetchJson<{ user: MemberUser | null }>("/api/me");
        if (cancelled) return;
        setUser(me.user);
        if (me.user) {
          const fav = await fetchJson<{ ids: ThesisId[] }>("/api/favorites");
          if (!cancelled) setFavorites(new Set(fav.ids.map(key)));
        }
      } catch {
        if (!cancelled) setUser(null);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const login = useCallback(() => {
    window.location.href = loginUrl();
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetchJson("/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
      setFavorites(new Set());
    }
  }, []);

  const toggleFavorite = useCallback(async (id: ThesisId) => {
    if (!user) {
      window.location.href = loginUrl();
      return;
    }
    const k = key(id);
    const wasFavorite = favorites.has(k);
    // อัปเดตหน้าจอทันที ถ้าเซิร์ฟเวอร์ปฏิเสธค่อยย้อนกลับ
    setFavorites((prev) => {
      const next = new Set(prev);
      if (wasFavorite) next.delete(k); else next.add(k);
      return next;
    });
    try {
      await fetchJson("/api/favorites", { method: wasFavorite ? "DELETE" : "POST", json: { thesisId: id } });
    } catch (err) {
      setFavorites((prev) => {
        const next = new Set(prev);
        if (wasFavorite) next.add(k); else next.delete(k);
        return next;
      });
      setNotice(errorMessage(err));
    }
  }, [user, favorites]);

  const value = useMemo<MemberContextValue>(() => ({
    user,
    isFavorite: (id) => favorites.has(key(id)),
    favoriteCount: favorites.size,
    toggleFavorite,
    login,
    logout,
    notice,
    clearNotice: () => setNotice(""),
  }), [user, favorites, toggleFavorite, login, logout, notice]);

  return (
    <MemberContext.Provider value={value}>
      {children}
      {notice && (
        <div role="status" className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[300] max-w-[90vw] flex items-center gap-3 px-4 py-3 rounded-2xl shadow-xl bg-slate-900 text-white text-sm font-bold">
          <span>{notice}</span>
          <button onClick={() => setNotice("")} className="text-slate-300 hover:text-white" aria-label="ปิด">✕</button>
        </div>
      )}
    </MemberContext.Provider>
  );
}

export function useMember(): MemberContextValue {
  const ctx = useContext(MemberContext);
  if (!ctx) throw new Error("useMember ต้องใช้ภายใน <MemberProvider>");
  return ctx;
}
