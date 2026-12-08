import type { Metadata } from "next";
import { Noto_Sans_Thai } from "next/font/google";
import "./globals.css";

// ⭐️ เปลี่ยนมา Import จากไฟล์ที่เราสร้างใหม่แทน
import { ThemeProvider } from "./components/theme-provider";
import { MemberProvider } from "./components/member/MemberProvider";

const notoSansThai = Noto_Sans_Thai({ subsets: ["thai", "latin"] });

export const metadata: Metadata = {
  title: "ระบบสืบค้นวิทยานิพนธ์",
  description: "North Bangkok University",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // suppressHydrationWarning สำคัญมาก ต้องมีเพื่อไม่ให้ระบบเตือนเรื่องสี
    <html lang="th" suppressHydrationWarning>
      <body className={notoSansThai.className}>
        {/* ลิงก์ข้ามไปเนื้อหาหลัก: มองเห็นเมื่อกด Tab ครั้งแรก (WCAG 2.4.1) */}
        <a href="#main" className="skip-link">ข้ามไปยังเนื้อหาหลัก / Skip to main content</a>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <MemberProvider>{children}</MemberProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}