// app/admin/layout.tsx
"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { FileUp, LogOut, LayoutDashboard, TextSelect, BookUser, CopyCheck, BarChart3, Lightbulb, Library, GraduationCap, ClipboardList } from "lucide-react";
import { ToastProvider } from "../components/ui/Toaster";

const NAV_ITEMS = [
  { href: '/admin', label: 'ภาพรวม / จัดการข้อมูล', Icon: LayoutDashboard },
  { href: '/admin/import', label: 'นำเข้าข้อมูล (CSV)', Icon: FileUp },
  { href: '/admin/tdc', label: 'คัดลอก Metadata TDC', Icon: TextSelect },
  { href: '/admin/authority', label: 'ควบคุมรายการหลักฐาน', Icon: BookUser },
  { href: '/admin/programs', label: 'หลักสูตรและคณะ', Icon: GraduationCap },
  { href: '/admin/duplicates', label: 'ตรวจข้อมูลซ้ำ (AI)', Icon: CopyCheck },
  { href: '/admin/findings', label: 'ข้อค้นพบ (AI)', Icon: Lightbulb },
  { href: '/admin/cataloging', label: 'สถิติการลงรายการ', Icon: ClipboardList },
  { href: '/admin/search-insights', label: 'สถิติคำค้น', Icon: BarChart3 },
  { href: '/admin/marc', label: 'ส่งออก MARC (MATRIX)', Icon: Library },
];

// หน้าแอดมินออกแบบไว้สำหรับโหมดสว่างเท่านั้น: ถ้าผู้ใช้เปิดโหมดมืดที่หน้าเว็บหลัก (next-themes ตั้ง color-scheme: dark)
// ช่องกรอกจะได้ตัวอักษรสีอ่อนบนพื้นขาวจนมองไม่เห็น จึงบังคับ color-scheme: light และสีตัวอักษรไว้ที่นี่
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  if (pathname === '/admin/login') {
    return <ToastProvider><div className="min-h-screen bg-slate-50 text-slate-800 [color-scheme:light]">{children}</div></ToastProvider>;
  }

  const handleLogout = async () => {
    await fetch('/api/auth', { method: 'DELETE' });
    router.push('/admin/login');
  };

  return (
    <ToastProvider>
      <div className="flex h-screen bg-slate-100 text-slate-800 [color-scheme:light]">
        {/* Sidebar */}
        <aside className="w-64 bg-white border-r border-slate-200 flex flex-col shadow-sm">
          <div className="h-16 flex items-center justify-center border-b border-slate-100">
            <h1 className="font-extrabold text-blue-700 text-lg">NBU ADMIN PANEL</h1>
          </div>
          <nav className="flex-1 p-4 space-y-2">
            {NAV_ITEMS.map(({ href, label, Icon }) => (
              <Link key={href} href={href} className={`flex items-center gap-3 px-4 py-3 rounded-xl font-bold transition-colors ${pathname === href ? 'bg-blue-50 text-blue-600' : 'text-slate-600 hover:bg-slate-50 hover:text-blue-600'}`}>
                <Icon className="w-5 h-5" /> {label}
              </Link>
            ))}
          </nav>
          <div className="p-4 border-t border-slate-100">
            <button onClick={handleLogout} className="flex items-center gap-3 px-4 py-3 w-full rounded-xl font-bold text-red-600 hover:bg-red-50 transition-colors">
              <LogOut className="w-5 h-5" /> ออกจากระบบ
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 overflow-y-auto">
          {children}
        </main>
      </div>
    </ToastProvider>
  );
}
