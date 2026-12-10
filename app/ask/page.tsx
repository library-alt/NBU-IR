// app/ask/page.tsx
// หน้า "ถามจากงานวิจัย": ตอบคำถามจากข้อค้นพบของหลายเล่ม พร้อมมาตรวัดและอ้างอิง (แนว Consensus)
import type { Metadata } from "next";
import AskClient from "./AskClient";

export const metadata: Metadata = {
  title: "ถามจากงานวิจัย | คลังปัญญา NBU-IR",
  description: "พิมพ์คำถามวิจัย แล้วดูว่างานวิจัยของมหาวิทยาลัยนอร์ทกรุงเทพตอบว่าอย่างไร พร้อมอ้างอิงเล่มจริง",
};

export default function AskPage() {
  return <AskClient />;
}
