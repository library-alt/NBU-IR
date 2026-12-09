// app/components/thesis/ThesisCard.tsx
import { User, BookOpen, GraduationCap, Calendar, Eye, Download, ExternalLink, FileText, Sparkles, Bot, Bookmark } from "lucide-react";
import { Thesis } from "../../types/thesis";
import type { Dictionary } from "../../constants";
import { Highlight } from "../ui/Highlight";
import { containsAny, snippetAround } from "../../utils/highlight";
import { FavoriteButton } from "../member/FavoriteButton";
import { displayTitle, displayTitleLang, secondaryTitle } from '../../lib/title';

interface ThesisCardProps {
  item: Thesis; 
  t: Dictionary;
  searchMode: string;
  onSelect: (item: Thesis) => void;
  onAISummarySelect?: (item: Thesis) => void;
  onChatSelect?: (item: Thesis) => void;
  onTagClick: (field: string, value: string) => void;
  onTrackStat: (id: string | number, type: 'view' | 'download') => void;
  getPreviewUrl: (url: string) => string;
  getDirectDownloadUrl: (url: string) => string;
  /** คำค้นที่จะไฮไลต์ (ผ่าน highlightWords แล้ว) */
  highlight?: readonly string[];
}

export function ThesisCard({ 
  item, t, searchMode, onSelect, onAISummarySelect, onChatSelect, onTagClick, onTrackStat, getPreviewUrl, getDirectDownloadUrl, highlight = []
}: ThesisCardProps) {
  // คำค้นไม่อยู่ในชื่อเรื่อง/คำสำคัญ แต่อยู่ในบทคัดย่อ → แสดงข้อความช่วงที่พบ
  const abstractSnippet = highlight.length > 0 && !containsAny(`${item.title_th} ${item.title_en ?? ""} ${item.keywords ?? ""}`, highlight)
    ? snippetAround(item.abstract_th, highlight)
    : null;

  
  const renderAuthors = (authorString: string) => {
    if (!authorString) return "-";
    const authors = authorString.split(/\s*,\s*|\s+และ\s+|\s+and\s+/i).map(a => a.trim()).filter(a => a);
    return authors.map((a, idx) => (
      <span key={idx} className="inline-flex items-center">
        <button onClick={(e) => { e.stopPropagation(); onTagClick("author", a); }} className="hover:text-blue-700 hover:underline transition-colors"><Highlight text={a} words={highlight} /></button>
        {idx < authors.length - 1 && <span className="text-slate-400 mx-1">,</span>}
      </span>
    ));
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-3xl p-5 md:p-8 shadow-sm hover:shadow-lg transition-all text-left group">
      
      {/* Title Section */}
      <div className="flex flex-col gap-1 mb-4">
        <h3 className="font-bold text-blue-700 dark:text-blue-400 leading-snug text-lg md:text-xl">
          {/* ปุ่มจริง: กด Enter/Space ได้ (WCAG 2.1.1) */}
          <button type="button" onClick={() => { onTrackStat(item.id, 'view'); onSelect(item); }} className="text-left cursor-pointer hover:underline">
            <span lang={displayTitleLang(item)}><Highlight text={displayTitle(item)} words={highlight} /></span>
          </button>
        </h3>
        {secondaryTitle(item) && (
          <p lang="en" onClick={() => { onTrackStat(item.id, 'view'); onSelect(item); }} className="font-semibold text-slate-500 dark:text-slate-400 leading-snug cursor-pointer hover:underline text-base md:text-lg italic">
            <Highlight text={item.title_en} words={highlight} />
          </p>
        )}
        {abstractSnippet && (
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
            <Highlight text={abstractSnippet} words={highlight} />
          </p>
        )}
      </div>

      {/* Meta Tags */}
      <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-600 dark:text-slate-400 mb-5 font-medium">
        
        {/* ผู้แต่ง */}
        <div className="bg-gray-100 dark:bg-slate-800 px-3 py-1.5 rounded-full flex items-center gap-1.5 transition-colors">
          <User className="w-3.5 h-3.5 text-slate-500" /> 
          <div className="flex flex-wrap">{renderAuthors(item.author)}</div>
        </div>

        {/* ⭐️ ป้ายเลขเรียกหนังสือ (Call Number) วางไว้ข้างหน้าให้เห็นชัดเจน */}
        {item.call_number && (
          <div className="bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 px-3 py-1.5 rounded-full font-bold flex items-center gap-1.5 transition-colors shadow-sm">
            <Bookmark className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>เลขเรียก: {item.call_number}</span>
          </div>
        )}
        
        {item.resource_type && (
          <button onClick={() => onTagClick("all", item.resource_type || "")} className="bg-purple-50 text-purple-600 dark:bg-purple-900/30 dark:text-purple-300 px-3 py-1.5 rounded-full flex items-center gap-1.5 hover:bg-purple-100 transition-colors border border-purple-100 dark:border-purple-800/50">
            <FileText className="w-3.5 h-3.5" /> {item.resource_type}
          </button>
        )}

        {item.major && (
          <button onClick={() => onTagClick("major", item.major || "")} className="bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-300 px-3 py-1.5 rounded-2xl flex items-start gap-1.5 border border-indigo-100 dark:border-indigo-800/50 hover:bg-indigo-100 transition-colors text-left max-w-full">
            <BookOpen className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" /> <span className="whitespace-normal break-words leading-tight">{item.major?.trim().replace(/\s+/g, ' ') || "-"}</span>
          </button>
        )}
        
        {item.education_level && (
          <button onClick={() => onTagClick("education_level", item.education_level || "")} className="bg-gray-100 dark:bg-slate-800 px-3 py-1.5 rounded-full hover:bg-blue-100 hover:text-blue-700 transition-colors flex items-center gap-1.5">
            <GraduationCap className="w-3.5 h-3.5" />{item.education_level || "-"}
          </button>
        )}
        
        <button onClick={() => item.publish_year && onTagClick("year", item.publish_year)} className={`px-3 py-1.5 rounded-full font-bold flex items-center gap-1.5 transition-colors ${item.publish_year ? 'bg-gray-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-blue-100 hover:text-blue-700 cursor-pointer' : 'bg-red-50 dark:bg-red-900/20 text-red-500 cursor-default'}`}>
          <Calendar className="w-3.5 h-3.5" />{item.publish_year ? `${item.publish_year}` : t.noYear}
        </button>
        
        {item.similarity && searchMode !== "Keyword" && (
          <span className="text-emerald-600 dark:text-emerald-400 font-bold ml-auto bg-emerald-50 dark:bg-emerald-900/20 px-3 py-1.5 rounded-lg border border-emerald-100 dark:border-emerald-800/50">
            {t.accuracy} {Math.min(99.9, Math.max(1, ((item.similarity - 0.35) * 2.2) * 100)).toFixed(1)}%
          </span>
        )}
      </div>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-5 pt-4 border-t border-slate-100 dark:border-slate-800">
        <div className="flex flex-wrap gap-2 flex-1">
          {item.keywords?.split(/[,，\n]+/).filter((k: string) => k.trim() !== '').map((kw: string, i: number) => (
            <button key={i} onClick={() => onTagClick("keyword", kw.trim())} className="px-2.5 py-1 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-300 transition-colors">
              #<Highlight text={kw.trim()} words={highlight} />
            </button>
          ))}
        </div>
        
        <div className="flex flex-wrap gap-2.5 justify-start sm:justify-end items-center w-full md:w-auto mt-3 md:mt-0">
          
          <div className="flex items-center gap-3.5 text-[15px] text-slate-600 dark:text-slate-300 font-extrabold mr-1 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 shadow-inner">
            <span title="ยอดเข้าชม" className="flex items-center gap-1.5"><Eye className="w-4 h-4 text-blue-500" />{item.view_count || 0}</span>
            <span className="w-px h-4 bg-slate-300 dark:bg-slate-600"></span>
            <span title="ยอดดาวน์โหลด" className="flex items-center gap-1.5"><Download className="w-4 h-4 text-emerald-500" />{item.download_count || 0}</span>
          </div>

          {Boolean(item.has_chat) && (
            <button
              onClick={() => onChatSelect ? onChatSelect(item) : onSelect(item)}
              className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 font-bold text-white bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 px-3.5 py-2 rounded-xl transition-all text-sm shadow-md hover:scale-[1.02] active:scale-95 cursor-pointer"
              title="พูดคุยสอบถามเนื้อหาในเล่มนี้กับ AI"
            >
              <Bot className="w-4 h-4 text-amber-200" />
              <span>แชท AI</span>
            </button>
          )}

          {Boolean(item.ai_summary) && (
            <button
              onClick={() => { 
                onTrackStat(item.id, 'view'); 
                if (typeof onAISummarySelect === 'function') onAISummarySelect(item);
                else onSelect(item);
              }}
              className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 font-bold text-white bg-gradient-to-r from-red-500 to-rose-600 hover:from-red-600 hover:to-rose-700 px-3.5 py-2 rounded-xl transition-all text-sm shadow-md hover:shadow-red-500/25 hover:scale-[1.02] active:scale-95 cursor-pointer"
              title="อ่านบทสรุปย่อโดย AI"
            >
              <Sparkles className="w-4 h-4 text-amber-200 animate-pulse" />
              <span>AI สรุป</span>
            </button>
          )}

          <FavoriteButton thesisId={item.id} t={t} className="flex-none" />

          {item.drive_url && (
            <a href={getDirectDownloadUrl(item.drive_url)} onClick={() => onTrackStat(item.id, 'download')} className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 font-bold text-white bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 rounded-xl transition-colors shadow-sm text-sm">
              <Download className="w-4 h-4" /> <span className="hidden sm:inline">{t.download}</span>
            </a>
          )}

          {/* ⭐️ เช็คสถานะ TDC: ถ้าไม่มีลิงก์ ให้แสดงป้ายสีเทาว่า "ไม่ได้เผยแพร่บน TDC" */}
          {item.tdc_url ? (
            <a href={item.tdc_url} target="_blank" rel="noreferrer" onClick={() => onTrackStat(item.id, 'view')} className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 font-bold text-white bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 rounded-xl transition-colors shadow-sm text-sm">
              <ExternalLink className="w-4 h-4" /> TDC
            </a>
          ) : (
            <span className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 font-semibold text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 px-3 py-2 rounded-xl text-xs select-none">
              ไม่ได้เผยแพร่บน TDC
            </span>
          )}

        </div>
      </div>
    </div>
  );
}