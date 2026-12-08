// app/favorites/page.tsx
// หน้า "รายการที่ถูกใจ" ของสมาชิก (ข้อมูลส่วนตัว: ไม่ให้ search engine เก็บ)
import type { Metadata } from "next";
import FavoritesClient from "./FavoritesClient";

export const metadata: Metadata = {
  title: "รายการที่ถูกใจ | คลังปัญญา NBU-IR",
  robots: { index: false, follow: false },
};

export default function FavoritesPage() {
  return <FavoritesClient />;
}
