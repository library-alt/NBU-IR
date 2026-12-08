// app/components/member/FavoriteButton.tsx
// ปุ่มหัวใจ: ถูกใจ/เลิกถูกใจ — ยังไม่ล็อกอินจะพาไปเข้าสู่ระบบด้วย Google แล้วกลับมาหน้าเดิม
"use client";

import { Heart } from "lucide-react";
import { DICT } from "../../constants";
import { useMember } from "./MemberProvider";

interface Props {
  thesisId: string | number;
  /** ข้อความตามภาษา (ไม่ส่ง = ภาษาไทย) */
  t?: { addFavorite: string; removeFavorite: string; loginToSave: string };
  /** แสดงข้อความข้างไอคอน */
  withLabel?: boolean;
  className?: string;
}

export function FavoriteButton({ thesisId, t = DICT.th, withLabel = false, className = "" }: Props) {
  const { user, isFavorite, toggleFavorite } = useMember();
  const active = Boolean(user) && isFavorite(thesisId);
  const label = !user ? t.loginToSave : active ? t.removeFavorite : t.addFavorite;

  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); void toggleFavorite(thesisId); }}
      disabled={user === undefined}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-bold transition-colors disabled:opacity-50 ${
        active
          ? "border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-900/20 dark:text-rose-400"
          : "border-slate-200 bg-white text-slate-500 hover:text-rose-600 hover:border-rose-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400"
      } ${className}`}
    >
      <Heart className={`w-4 h-4 ${active ? "fill-current" : ""}`} />
      {withLabel && <span>{active ? t.removeFavorite : t.addFavorite}</span>}
    </button>
  );
}
