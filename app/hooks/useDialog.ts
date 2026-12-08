// app/hooks/useDialog.ts
// ทำให้หน้าต่างป๊อปอัป (modal) ใช้งานด้วยแป้นพิมพ์และโปรแกรมอ่านหน้าจอได้ (WCAG 2.1: 2.1.1, 2.1.2, 2.4.3)
// - กด Esc เพื่อปิด
// - ย้ายโฟกัสเข้าไปในหน้าต่างเมื่อเปิด และคืนโฟกัสให้ปุ่มเดิมเมื่อปิด
// - กด Tab วนอยู่ภายในหน้าต่าง (ไม่หลุดไปที่หน้าด้านหลัง)
"use client";

import { useEffect, useRef } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])';

export function useDialog<T extends HTMLElement = HTMLDivElement>(onClose: () => void) {
  const ref = useRef<T>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const node = ref.current;
    // ย้ายโฟกัสเข้ามา (ถ้าภายในยังไม่มีอะไรได้โฟกัส เช่น ช่องพิมพ์ที่ autoFocus)
    if (node && !node.contains(document.activeElement)) node.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab" || !ref.current) return;
      const items = Array.from(ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (items.length === 0) { e.preventDefault(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === ref.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, []);

  /** props ที่ใส่ให้กล่องหน้าต่าง */
  const dialogProps = (labelledBy: string) => ({
    ref,
    role: "dialog" as const,
    "aria-modal": true,
    "aria-labelledby": labelledBy,
    tabIndex: -1,
  });
  return { ref, dialogProps };
}
