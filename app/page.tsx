// app/page.tsx
"use client";

import { useState, useEffect, useRef, useSyncExternalStore } from "react";
import Image from "next/image";
import { useTheme } from "next-themes";
import { 
  Search, ChevronDown, Moon, Sun, Plus, Minus, Loader2, Filter, X, 
  ArrowUpDown, Type, Menu, BarChart2, Home as HomeIcon, MessageSquareText, Layers, Tag, 
  ChevronLeft, ChevronRight, RotateCcw, FlaskConical, Sparkles 
} from "lucide-react";
import Link from "next/link";

// Types & Constants & Hooks
import { Lang, Thesis } from "./types/thesis";
import { DICT, getSearchFields, MAJOR_MAPPING } from "./constants";
import { useSearch } from "./hooks/useSearch";
import { toDriveDirectDownload, toDrivePreview } from "./utils/drive";

// Components
import { ThesisCard } from "./components/thesis/ThesisCard";
import { UserMenu } from "./components/member/UserMenu";
import { ThesisModal } from "./components/thesis/ThesisModal";
import { StatsModal } from "./components/thesis/StatsModal";
import { ASSISTANT_OPEN_EVENT, AssistantWidget } from "./components/ui/AssistantWidget";
import { AISummaryModal } from "./components/thesis/AISummaryModal";
import { ThesisChatModal } from "./components/thesis/ThesisChatModal";
import { SearchSuggestInput, type Suggestion } from "./components/ui/SearchSuggest";

/** เลือกคำแนะนำประเภทไหน ค้นในเขตข้อมูลไหน */
const SUGGESTION_FIELD: Partial<Record<Suggestion["kind"], string>> = { advisor: "advisor", author: "author", major: "major" };

const subscribeNoop = () => () => {};

export default function Home() {
  const [lang, setLang] = useState<Lang>('th');
  // ภาษาของหน้า (โปรแกรมอ่านหน้าจออ่านออกเสียงถูกภาษา — WCAG 3.1.1)
  useEffect(() => { document.documentElement.lang = lang === 'ch' ? 'zh' : lang; }, [lang]);
  const t = DICT[lang];
  const SEARCH_FIELDS = getSearchFields(t);

  const { theme, setTheme, resolvedTheme } = useTheme();
  // true เฉพาะฝั่งเบราว์เซอร์ (ป้องกัน hydration mismatch ของธีม) โดยไม่ต้อง setState ใน effect
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const [showLangMenu, setShowLangMenu] = useState(false);
  const langMenuRef = useRef<HTMLDivElement>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [showStatsModal, setShowStatsModal] = useState(false);
  
  const [fontSizeIndex, setFontSizeIndex] = useState(1);
  
  // Modal States
  const [selectedThesis, setSelectedThesis] = useState<Thesis | null>(null);
  const [selectedAISummary, setSelectedAISummary] = useState<Thesis | null>(null);
  const [selectedChatThesis, setSelectedChatThesis] = useState<Thesis | null>(null);
  
  const [showMajorsList, setShowMajorsList] = useState(false);

  const searchData = useSearch();

  useEffect(() => { 
    searchData.loadRealMajors();

    const params = new URLSearchParams(window.location.search);
    const sharedId = params.get('id');
    if (sharedId) {
      fetch('/api/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ getById: sharedId }) })
      .then(res => res.json()).then(data => { if (data.thesis) setSelectedThesis(data.thesis); }).catch(console.error);
    }

    const handleClickOutside = (e: MouseEvent) => { if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) setShowLangMenu(false); };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const getDirectDownloadUrl = toDriveDirectDownload;
  const getPreviewUrl = toDrivePreview;

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    searchData.executeSearch(searchData.query, searchData.searchField, searchData.searchMode, searchData.showAdvanced ? searchData.extraQueries : [], false);
  };

  const handleSuggestionPick = (s: Suggestion) => {
    const field = SUGGESTION_FIELD[s.kind] ?? searchData.searchField;
    searchData.setQuery(s.text); searchData.setSearchField(field);
    searchData.executeSearch(s.text, field, searchData.searchMode, searchData.showAdvanced ? searchData.extraQueries : [], false);
  };

  const handleTagClick = (field: string, value: string, scrollToTop: boolean = true) => {
    if(!value) return; 
    if (scrollToTop) window.scrollTo({ top: 0, behavior: 'smooth' });
    else setTimeout(() => document.getElementById('results-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
    
    searchData.setSearchMode("Keyword"); searchData.setQuery(value.trim()); searchData.setSearchField(field); searchData.setShowAdvanced(false);
    searchData.executeSearch(value.trim(), field, "Keyword", [], true); 
  };

  if (!mounted) return null;
  const isDark = resolvedTheme === 'dark';

  return (
    <main id="main" tabIndex={-1} className={`min-h-screen flex flex-col relative overflow-x-hidden transition-colors duration-500 ${isDark ? 'bg-[#080d1a]' : 'bg-slate-50'} ${searchData.hasSearched ? 'justify-start pt-10' : 'justify-center'}`}>
      
      {/* ⭐️ สไตล์ 3D ของปุ่มทั้ง 2 และการปรับฟอนต์ (ยิงตรงผ่าน CSS บราวเซอร์ ไม่พึ่งพาคลาส Tailwind) */}
      <style dangerouslySetInnerHTML={{ __html: `
        html { font-size: ${fontSizeIndex === 0 ? '14px' : fontSizeIndex === 1 ? '16px' : '18px'} !important; transition: font-size 0.3s ease; }
        
        .btn-3d-blue {
          box-shadow: 0 6px 0 #1e3a8a !important;
          transition: all 0.15s ease !important;
        }
        .btn-3d-blue:active {
          box-shadow: 0 0 0 #1e3a8a !important;
          transform: translateY(6px) !important;
        }

        .btn-3d-green {
          box-shadow: 0 6px 0 #064e3b !important;
          transition: all 0.15s ease !important;
        }
        .btn-3d-green:active {
          box-shadow: 0 0 0 #064e3b !important;
          transform: translateY(6px) !important;
        }
      ` }} />

      <div className="absolute top-6 left-6 z-50">
        <button aria-label={t.a11yMenu} aria-expanded={isSidebarOpen} onClick={() => setIsSidebarOpen(true)} className="flex items-center justify-center w-10 h-10 rounded-full border shadow-md transition-all duration-300 bg-white hover:bg-slate-100 text-slate-700 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300">
          <Menu className="w-5 h-5" />
        </button>
      </div>
      
      <div className={`fixed inset-0 z-[200] bg-black/50 backdrop-blur-sm transition-opacity duration-300 ${isSidebarOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`} onClick={() => setIsSidebarOpen(false)}></div>
      <div className={`fixed top-0 left-0 h-full w-80 bg-white dark:bg-slate-900 shadow-2xl z-[200] transform transition-transform duration-500 border-r border-slate-200 dark:border-slate-800 ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="p-6 flex flex-col h-full">
          <div className="flex justify-between items-center mb-8 border-b border-slate-100 dark:border-slate-800 pb-4">
            <h2 className="font-extrabold text-xl text-blue-700 dark:text-blue-400">NBU SEARCH</h2>
            <button aria-label={t.a11yCloseMenu} onClick={() => setIsSidebarOpen(false)} className="p-2 hover:bg-red-100 text-slate-500 hover:text-red-500 rounded-full transition-colors"><X className="w-5 h-5" /></button>
          </div>
          <nav className="flex flex-col gap-3">
            <button onClick={() => { setIsSidebarOpen(false); searchData.handleReset(); }} className="flex items-center gap-3 w-full p-4 rounded-2xl bg-blue-50 dark:bg-blue-900/20 text-blue-700 font-bold hover:bg-blue-100"><HomeIcon className="w-5 h-5" /> {t.home}</button>
            <button onClick={() => { setIsSidebarOpen(false); setShowStatsModal(true); }} className="flex items-center gap-3 w-full p-4 rounded-2xl bg-slate-50 dark:bg-slate-800 font-bold hover:bg-slate-100"><BarChart2 className="w-5 h-5" /> {t.stats}</button>
            <button type="button" onClick={() => { setIsSidebarOpen(false); window.dispatchEvent(new CustomEvent(ASSISTANT_OPEN_EVENT)); }} className="flex items-center gap-3 w-full p-4 rounded-2xl bg-slate-50 dark:bg-slate-800 font-bold hover:bg-slate-100 text-left"><MessageSquareText className="w-5 h-5" /> {lang === 'th' ? 'ผู้ช่วย AI (ถามงานวิจัย / ช่วยค้นหา)' : 'AI Assistant'}</button>
          </nav>
        </div>
      </div>

      <div className="absolute top-6 right-6 z-50 flex items-center gap-3">
        <UserMenu t={t} />
        <div className="relative" ref={langMenuRef}>
          <button aria-label={`${lang.toUpperCase()} – ${t.a11yLanguage}`} aria-haspopup="menu" aria-expanded={showLangMenu} onClick={() => setShowLangMenu(!showLangMenu)} className="flex items-center justify-center w-10 h-10 rounded-full border shadow-sm font-extrabold text-sm uppercase bg-white dark:bg-slate-900 dark:border-slate-700 text-slate-700 dark:text-slate-300">{lang}</button>
          {showLangMenu && (
            <div className="absolute top-12 right-0 bg-white dark:bg-slate-800 border border-slate-200 rounded-xl shadow-lg py-2 w-24 flex flex-col items-center z-50">
              {['th','en','ch'].map(l => (
                <button key={l} onClick={() => {setLang(l as Lang); setShowLangMenu(false);}} className={`w-full py-2.5 text-sm font-bold hover:bg-slate-100 ${lang === l ? 'text-blue-600' : 'text-slate-700'}`}>{l.toUpperCase()}</button>
              ))}
            </div>
          )}
        </div>
        <button aria-label={t.a11yFontSize} onClick={() => setFontSizeIndex(p => (p + 1) % 3)} className="w-10 h-10 rounded-full border shadow-sm flex items-center justify-center bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300"><Type className="w-5 h-5" /></button>
        <button aria-label={t.a11yTheme} aria-pressed={isDark} onClick={() => setTheme(isDark ? 'light' : 'dark')} className="w-10 h-10 rounded-full border shadow-md flex items-center justify-center bg-white dark:bg-slate-900 text-slate-700">
          {isDark ? <Sun className="w-5 h-5 text-amber-500" /> : <Moon className="w-5 h-5 text-indigo-600" />}
        </button>
      </div>

      <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 flex flex-col items-center z-10 py-6">
        
        <div className="w-full flex justify-center relative z-10 mb-8 mt-4">
          <Image src="/nbu-logo.png" alt="NBU Logo" width={searchData.hasSearched ? 200 : 350} height={100} className="dark:brightness-125 dark:contrast-110 object-contain transition-all duration-500" />
        </div>

        <div className="w-full flex flex-col items-center">
          <div className="relative group w-full mb-6 z-20">
            <div className="absolute -inset-y-4 -inset-x-2 md:-inset-x-8 bg-rainbow-glow rounded-[100px] blur-[60px] opacity-30 group-hover:opacity-60 transition-opacity duration-700 pointer-events-none z-0" />
            
            <form onSubmit={handleSearch} className="relative z-10 flex flex-col w-full bg-white border-2 border-indigo-100 dark:bg-slate-900 dark:border-slate-700 rounded-3xl shadow-xl transition-all focus-within:border-indigo-400">
              <div className="flex flex-col sm:flex-row p-3 gap-3 w-full">
                <div className="order-1 sm:order-2 flex-1 relative w-full">
                  <SearchSuggestInput value={searchData.query} onChange={searchData.setQuery} onPick={handleSuggestionPick} lang={lang} placeholder={t.searchPlaceholder} className="bg-transparent outline-none w-full px-4 py-3 sm:py-2 transition-colors text-slate-900 dark:text-white" />
                </div>
                
                <div className="order-2 sm:order-1 flex items-center gap-2 w-full sm:w-auto">
                  <button aria-label={t.a11yAdvanced} aria-expanded={searchData.showAdvanced} type="button" onClick={() => {if(!searchData.showAdvanced && searchData.extraQueries.length === 0) searchData.setExtraQueries([{text: "", operator: "AND", field: "all"}]); searchData.setShowAdvanced(!searchData.showAdvanced); searchData.setSearchMode("Keyword");}} className={`p-2 rounded-full transition-transform duration-300 ${searchData.showAdvanced ? 'bg-indigo-100 text-indigo-700 rotate-45' : 'bg-gray-100 text-gray-500 hover:text-black dark:bg-slate-800 dark:text-slate-400 dark:hover:text-white'}`}><Plus className="w-5 h-5" /></button>
                  <div className="relative flex-1 sm:flex-none sm:border-r sm:pr-2 border-gray-200 dark:border-slate-700">
                    <select aria-label={t.a11ySearchField} value={searchData.searchField} onChange={e => searchData.setSearchField(e.target.value)} className="w-full appearance-none bg-indigo-50 dark:bg-indigo-900/30 rounded-xl sm:rounded-none outline-none pr-8 pl-3 py-2 text-sm font-bold text-indigo-700 dark:text-indigo-300 cursor-pointer">
                      {SEARCH_FIELDS.map(f => <option key={f.value} value={f.value} className="bg-white dark:bg-slate-900">{f.label}</option>)}
                    </select>
                    <ChevronDown className="w-4 h-4 text-indigo-500 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                <div className="order-3 flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto sm:border-l sm:pl-3 border-gray-300 dark:border-slate-700">
                  <div className="relative flex-1 sm:flex-none">
                    <select aria-label={t.a11ySearchMode} value={searchData.searchMode} onChange={e => { searchData.setSearchMode(e.target.value); if(e.target.value === "Semantic") searchData.setShowAdvanced(false); }} disabled={searchData.showAdvanced} className={`w-full appearance-none outline-none pr-8 pl-3 py-3 sm:py-2.5 text-sm font-bold rounded-xl cursor-pointer ${searchData.showAdvanced ? 'bg-slate-50 text-slate-400 dark:bg-slate-800/50 dark:text-slate-500' : 'bg-purple-50 text-purple-700 hover:bg-purple-100 dark:bg-purple-900/30 dark:text-purple-300'}`}>
                      <option value="Hybrid" className="bg-white dark:bg-slate-900">{t.modeHybrid}</option><option value="Keyword" className="bg-white dark:bg-slate-900">Keyword</option><option value="Semantic" className="bg-white dark:bg-slate-900">Semantic (AI)</option>
                    </select>
                    <ChevronDown className={`w-4 h-4 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${searchData.showAdvanced ? 'text-slate-300 dark:text-slate-600' : 'text-purple-500'}`} />
                  </div>
                  <div className="flex gap-2">
                    <button aria-label={t.a11yReset} title={t.a11yReset} type="button" onClick={searchData.handleReset} className="p-3 bg-gray-100 hover:bg-gray-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-xl text-gray-600 dark:text-gray-300"><RotateCcw className="w-5 h-5" /></button>
                    <button aria-label={t.a11ySearch} type="submit" disabled={searchData.isLoading} className="p-3 bg-blue-600 hover:bg-blue-700 rounded-xl text-white disabled:opacity-50 shadow-md">
                      {searchData.isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Search className="w-5 h-5" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className={`overflow-hidden transition-all duration-300 ease-in-out border-t border-gray-100 dark:border-slate-800 ${searchData.showAdvanced ? "max-h-[800px] opacity-100" : "max-h-0 opacity-0 border-transparent"}`}>
                <div className="p-5 space-y-4 bg-gray-50/50 dark:bg-slate-900/50 rounded-b-3xl">
                  {searchData.extraQueries.map((q, index) => (
                    <div key={index} className="flex flex-col sm:flex-row items-center gap-3 bg-slate-100 dark:bg-slate-800 p-2.5 rounded-2xl shadow-inner border border-slate-200 dark:border-slate-700">
                      <select aria-label={t.a11yOperator} value={q.operator} onChange={(e) => {const n=[...searchData.extraQueries]; n[index].operator=e.target.value; searchData.setExtraQueries(n);}} className="w-full sm:w-24 px-3 py-2.5 rounded-xl text-sm font-bold bg-white text-slate-900 border border-slate-200 outline-none cursor-pointer">
                        <option value="AND">AND</option><option value="OR">OR</option><option value="NOT">NOT</option>
                      </select>
                      <div className="relative w-full sm:w-48">
                        <select aria-label={t.a11ySearchField} value={q.field} onChange={(e) => {const n=[...searchData.extraQueries]; n[index].field=e.target.value; searchData.setExtraQueries(n);}} className="w-full appearance-none bg-white text-slate-900 pl-3 pr-8 py-2.5 text-sm font-bold border border-slate-200 rounded-xl outline-none cursor-pointer">
                          {SEARCH_FIELDS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
                        </select>
                        <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                      <div className="flex-1 flex w-full">
                        <input type="text" aria-label={t.a11ySearchText} value={q.text} onChange={(e) => {const n=[...searchData.extraQueries]; n[index].text=e.target.value; searchData.setExtraQueries(n);}} placeholder="..." className="w-full px-4 bg-white text-slate-900 border border-slate-200 rounded-xl outline-none placeholder-slate-400" />
                        <button aria-label={t.a11yRemoveField} type="button" onClick={() => {const n=[...searchData.extraQueries]; n.splice(index,1); searchData.setExtraQueries(n);}} className="ml-2 p-2.5 text-red-500 bg-white border border-red-100 hover:bg-red-50 rounded-xl transition-colors shadow-sm"><Minus className="w-5 h-5" /></button>
                      </div>
                    </div>
                  ))}
                  <div className="pt-2 flex justify-end">
                    <button type="button" onClick={() => searchData.setExtraQueries([...searchData.extraQueries, {text: "", operator: "AND", field: "all"}])} className="flex items-center gap-1.5 text-sm font-bold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:text-indigo-400 px-5 py-2.5 rounded-xl transition-colors">
                      <Plus className="w-4 h-4" /> {t.addSearchField}
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </div>

          {/* ⭐️ รวม 2 ปุ่มสไตล์ 3D: แสดงหลักสูตร (น้ำเงิน 3D) และ ข้อมูลเข้าใหม่ (เขียว 3D) */}
          {searchData.dynamicMajors.length > 0 && (
            <div className="w-full flex flex-col items-center relative z-10 mb-8">
              
              <div className="flex flex-wrap justify-center gap-4">
                {/* ปุ่มแสดงหลักสูตร (สีน้ำเงิน 3D แน่นอน) */}
                <button 
                  onClick={() => setShowMajorsList(!showMajorsList)} 
                  className="bg-blue-600 hover:bg-blue-500 text-white font-bold py-3.5 px-8 rounded-2xl flex items-center gap-3 btn-3d-blue cursor-pointer"
                >
                  <Layers className="w-5 h-5" /> {showMajorsList ? t.hideMajors : t.showMajors}
                </button>
                
                {/* ปุ่มข้อมูลเข้าใหม่ (สีเขียว 3D แน่นอน 100%) */}
                <button 
                  onClick={() => {
                    searchData.fetchRecentItems();
                    setTimeout(() => document.getElementById('results-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
                  }} 
                  className="bg-emerald-700 hover:bg-emerald-500 text-white font-bold py-3.5 px-8 rounded-2xl flex items-center gap-3 btn-3d-green cursor-pointer"
                >
                  <Sparkles className="w-5 h-5 text-amber-300" /> {t.recentItems || "ข้อมูลเข้าใหม่ (20 เล่มล่าสุด)"}
                </button>
              </div>

              <div className={`w-full overflow-hidden transition-all duration-500 ${showMajorsList ? 'max-h-[2000px] opacity-100 mt-8' : 'max-h-0 opacity-0 mt-0'}`}>
                <div className="text-sm font-bold text-slate-500 dark:text-slate-400 mb-4 flex items-center justify-center gap-1.5"><Tag className="w-4 h-4" /> {t.quickSelectTitle}</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {searchData.dynamicMajors.map(item => {
                    let displayMajor = item.major;
                    if (lang !== 'th' && MAJOR_MAPPING[item.major]?.en) {
                       displayMajor = MAJOR_MAPPING[item.major].en;
                    } else if (lang === 'th' && item.major.startsWith('ด้าน')) {
                       displayMajor = 'บทความวิจัยการประชุมวิชาการฯ ' + item.major;
                    }
                    
                    const isSelected = searchData.query === item.major && searchData.searchField === "major";

                    return (
                      <button 
                        key={item.major} 
                        onClick={() => handleTagClick("major", item.major, false)} 
                        className={`group w-full p-4 rounded-2xl border shadow-sm flex flex-col items-center justify-center text-center transition-all duration-300
                          ${isSelected 
                            ? 'bg-blue-50 border-blue-500 dark:bg-blue-900/40 dark:border-blue-500 ring-1 ring-blue-500/30' 
                            : 'bg-white border-slate-200 hover:bg-blue-50 hover:border-blue-400 hover:-translate-y-1 hover:shadow-md dark:bg-slate-900 dark:border-slate-700 dark:hover:bg-blue-900/30 dark:hover:border-blue-500'
                          }`}
                      >
                        <span className={`font-bold transition-colors leading-snug ${isSelected ? 'text-blue-700 dark:text-blue-400' : 'text-slate-700 dark:text-slate-200 group-hover:text-blue-700 dark:group-hover:text-blue-400'}`}>
                          {displayMajor}
                        </span>
                        <span className={`text-xs font-semibold mt-1.5 transition-colors ${isSelected ? 'text-blue-600/80 dark:text-blue-400/80' : 'text-slate-500 dark:text-slate-400 group-hover:text-blue-500/80 dark:group-hover:text-blue-300/80'}`}>
                          {item.count} {t.items}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        <div id="results-section" className="w-full pt-2"></div>

        {searchData.searchError && (
          <div role="alert" className="w-full mb-6 px-5 py-4 rounded-2xl border border-red-200 bg-red-50 text-red-700 text-sm font-semibold dark:bg-red-950/30 dark:border-red-900 dark:text-red-300">
            {searchData.searchError}
          </div>
        )}

        {/* Results Header & Tools */}
        {searchData.hasSearched && !searchData.isLoading && searchData.baseTotal > 0 && (
          <div className="w-full flex flex-col gap-4 mb-6 px-5 py-4 bg-white dark:bg-slate-900 rounded-3xl shadow-sm border border-gray-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-4">
                <p className="font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">{t.found} <span className="text-blue-600 font-bold text-xl">{searchData.totalResults}</span>{searchData.isRefreshing && <Loader2 className="inline w-4 h-4 ml-2 animate-spin text-blue-500" />} {t.items}</p>
                <div className="hidden sm:flex items-center gap-2 pl-4 border-l h-6 shrink-0 border-slate-200 dark:border-slate-700">
                  <span className="text-sm text-slate-500 dark:text-slate-400">{t.showPerPage}</span>
                  <select aria-label={t.a11yPerPage} value={searchData.itemsPerPage} onChange={e => searchData.setItemsPerPage(Number(e.target.value))} className="bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 outline-none font-bold text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                    <option value={10}>10</option><option value={20}>20</option><option value={50}>50</option><option value={100}>100</option>
                  </select>
                </div>
              </div>
              
              <div className="flex flex-row items-center gap-3">
                <div className="relative flex items-center bg-slate-50 dark:bg-slate-950 border border-gray-300 dark:border-slate-700 rounded-full px-4 py-2">
                  <ArrowUpDown className="w-4 h-4 text-slate-500 mr-2" />
                  <select aria-label={t.a11ySort} value={searchData.searchMode === "Semantic" ? "relevance" : searchData.sortBy} onChange={e => searchData.setSortBy(e.target.value)} disabled={searchData.searchMode === "Semantic"} className="bg-transparent outline-none text-sm font-bold cursor-pointer disabled:opacity-50 dark:text-white">
                    <option value="relevance" className="dark:bg-slate-800">{t.sortRelevance}</option><option value="newest" className="dark:bg-slate-800">{t.sortNewest}</option><option value="oldest" className="dark:bg-slate-800">{t.sortOldest}</option><option value="alphabeticalAsc" className="dark:bg-slate-800">{t.sortAlphaAsc}</option><option value="alphabeticalDesc" className="dark:bg-slate-800">{t.sortAlphaDesc}</option>
                  </select>
                </div>
                <button onClick={() => searchData.setShowFilters(!searchData.showFilters)} className={`flex items-center gap-2 px-5 py-2 text-sm font-bold rounded-full border transition-all cursor-pointer ${searchData.showFilters ? 'bg-blue-600 text-white border-blue-600 shadow-md' : 'bg-white text-slate-700 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700'}`}>
                  <Filter className="w-4 h-4" /> {t.filterBtn}
                </button>
              </div>
            </div>
            
            <div className="w-full flex flex-col gap-2">
              {searchData.refineQueries.map((q, index) => (
                <div key={index} className="flex items-center gap-2">
                  {index > 0 && <select aria-label={t.a11yOperator} value={q.operator} onChange={e => {const n=[...searchData.refineQueries]; n[index].operator=e.target.value; searchData.setRefineQueries(n);}} className="bg-slate-100 dark:bg-slate-800 rounded-xl px-3 py-2.5 outline-none text-sm font-bold border border-slate-200 dark:border-slate-700"><option value="AND">AND</option></select>}
                  <div className="flex items-center border border-gray-200 dark:border-slate-700 rounded-l-2xl bg-slate-50 dark:bg-slate-950">
                    <select aria-label={t.a11ySearchField} value={q.field} onChange={e => {const n=[...searchData.refineQueries]; n[index].field=e.target.value; searchData.setRefineQueries(n);}} className="bg-transparent px-4 py-2.5 text-sm outline-none font-bold text-indigo-600 dark:text-indigo-400 cursor-pointer">{SEARCH_FIELDS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}</select>
                  </div>
                  <input type="text" aria-label={index===0 ? t.searchInResults : t.a11ySearchText} value={q.text} onChange={e => {const n=[...searchData.refineQueries]; n[index].text=e.target.value; searchData.setRefineQueries(n);}} placeholder={index===0 ? t.searchInResults : '...'} className="flex-1 bg-slate-50 dark:bg-slate-950 border-y border-r border-gray-200 dark:border-slate-700 rounded-r-2xl px-4 py-2.5 text-base outline-none text-slate-900 dark:text-white placeholder-slate-400" />
                  {index === 0 ? <button aria-label={t.a11yAddRefine} onClick={() => searchData.setRefineQueries([...searchData.refineQueries, {text: '', field: 'all', operator: 'AND'}])} className="p-3 text-blue-600 bg-blue-50 dark:bg-blue-900/30 rounded-full hover:bg-blue-100 transition-colors shadow-sm cursor-pointer"><Plus className="w-4 h-4" /></button> 
                               : <button aria-label={t.a11yRemoveField} onClick={() => {const n=[...searchData.refineQueries]; n.splice(index,1); searchData.setRefineQueries(n);}} className="p-3 text-red-600 bg-red-50 dark:bg-red-900/20 rounded-full hover:bg-red-100 transition-colors shadow-sm cursor-pointer"><Minus className="w-4 h-4" /></button>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Filter Panel */}
        <div className={`w-full overflow-hidden transition-all duration-300 ${searchData.showFilters && searchData.baseTotal > 0 ? "max-h-[1600px] opacity-100 mb-6" : "max-h-0 opacity-0 mb-0"}`}>
          <div className="p-6 bg-white dark:bg-slate-900 rounded-3xl border border-gray-200 dark:border-slate-800 shadow-xl space-y-6">
             
             <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 pb-6 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <span className="block text-sm font-bold mb-3 border-b pb-2 dark:border-slate-700 dark:text-white">{t.filterResource}</span>
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-2 custom-scrollbar">
                    {searchData.availableFilters.resources.map(f => (
                      <label key={f.val} className="flex items-start gap-2 text-sm text-gray-600 dark:text-gray-300 cursor-pointer hover:text-blue-600">
                        <input type="checkbox" checked={searchData.selectedResources.includes(f.val)} onChange={() => searchData.setSelectedResources(searchData.selectedResources.includes(f.val) ? searchData.selectedResources.filter((i: string) => i!==f.val) : [...searchData.selectedResources, f.val])} className="w-4 h-4 mt-0.5 rounded text-blue-600" />
                        <span>{f.val} ({f.count})</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-sm font-bold mb-3 border-b pb-2 dark:border-slate-700 dark:text-white">{t.filterMajor}</span>
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-2 custom-scrollbar">
                    {searchData.availableFilters.majors.map(f => (
                      <label key={f.val} className="flex items-start gap-2 text-sm text-gray-600 dark:text-gray-300 cursor-pointer hover:text-blue-600">
                        <input type="checkbox" checked={searchData.selectedMajors.includes(f.val)} onChange={() => searchData.setSelectedMajors(searchData.selectedMajors.includes(f.val) ? searchData.selectedMajors.filter((i: string) => i!==f.val) : [...searchData.selectedMajors, f.val])} className="w-4 h-4 mt-0.5 rounded text-blue-600" />
                        <span>{f.val} ({f.count})</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-sm font-bold mb-3 border-b pb-2 dark:border-slate-700 dark:text-white">{t.filterAdvisor}</span>
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-2 custom-scrollbar">
                    {searchData.availableFilters.advisors.map(f => (
                      <label key={f.val} className="flex items-start gap-2 text-sm text-gray-600 dark:text-gray-300 cursor-pointer hover:text-blue-600">
                        <input type="checkbox" checked={searchData.selectedAdvisors.includes(f.val)} onChange={() => searchData.setSelectedAdvisors(searchData.selectedAdvisors.includes(f.val) ? searchData.selectedAdvisors.filter((i: string) => i!==f.val) : [...searchData.selectedAdvisors, f.val])} className="w-4 h-4 mt-0.5 rounded text-blue-600" />
                        <span>{f.val} ({f.count})</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-sm font-bold mb-3 border-b pb-2 dark:border-slate-700 dark:text-white">{t.filterYear}</span>
                  <div className="flex flex-col gap-3">
                    <div className="flex gap-2">
                      <button onClick={() => searchData.applyQuickYear(5)} className="flex-1 px-2 py-1.5 bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 text-xs font-bold rounded-lg border border-blue-200 dark:border-blue-800">{t.quick5Years}</button>
                      <button onClick={() => searchData.applyQuickYear(10)} className="flex-1 px-2 py-1.5 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 text-xs font-bold rounded-lg border border-indigo-200 dark:border-indigo-800">{t.quick10Years}</button>
                    </div>
                    
                    <div className="flex flex-col gap-1.5 bg-slate-50 dark:bg-slate-800 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                      <div className="flex justify-between items-center text-xs font-semibold">
                        <input type="number" placeholder={String(searchData.globalMinYear)} value={searchData.yearMin} onChange={e => { searchData.setYearMin(e.target.value===""?"":Number(e.target.value)); searchData.setSelectedYears([]); }} className="w-16 px-2 py-1 rounded-lg border text-center dark:bg-slate-900 text-xs" /> 
                        <span>-</span> 
                        <input type="number" placeholder={String(searchData.globalMaxYear)} value={searchData.yearMax} onChange={e => { searchData.setYearMax(e.target.value===""?"":Number(e.target.value)); searchData.setSelectedYears([]); }} className="w-16 px-2 py-1 rounded-lg border text-center dark:bg-slate-900 text-xs" />
                      </div>
                      <button onClick={() => { searchData.setYearMin(""); searchData.setYearMax(""); searchData.setSelectedYears([]); }} className="text-[10px] font-bold text-red-500 text-right hover:underline">ล้างช่วงปี</button>
                    </div>

                    <div className="border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 bg-slate-50/50 dark:bg-slate-800/40">
                      <span className="text-[11px] font-bold text-slate-400 block mb-1.5">ติ๊กเลือกรายปี:</span>
                      <div className="space-y-1 max-h-28 overflow-y-auto pr-1 custom-scrollbar">
                        {searchData.availableFilters.years.map(y => (
                          <label key={y.val} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer hover:text-blue-600">
                            <input type="checkbox" checked={searchData.selectedYears.includes(y.val)} onChange={() => { searchData.setYearMin(""); searchData.setYearMax(""); searchData.setSelectedYears(searchData.selectedYears.includes(y.val) ? searchData.selectedYears.filter((i: string) => i !== y.val) : [...searchData.selectedYears, y.val]); }} className="w-3.5 h-3.5 rounded text-blue-600" />
                            <span>พ.ศ. {y.val} ({y.count})</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
             </div>

             <div className="pt-2">
                <h4 className="text-sm font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 mb-4 flex items-center gap-1.5">
                  <FlaskConical className="w-5 h-5" /> ตัวกรองระเบียบวิธีวิจัย (Research Methodology Filters)
                </h4>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                  <div>
                    <span className="block text-sm font-bold mb-3 text-slate-700 dark:text-slate-300 border-b pb-2 dark:border-slate-700">ประเภทการวิจัย</span>
                    <div className="space-y-2.5 max-h-48 overflow-y-auto pr-2 custom-scrollbar">
                      {searchData.availableFilters.researchTypes.length > 0 ? searchData.availableFilters.researchTypes.map(f => (
                        <label key={f.val} className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer hover:text-indigo-600">
                          <input type="checkbox" checked={searchData.selectedResearchTypes.includes(f.val)} onChange={() => searchData.setSelectedResearchTypes(searchData.selectedResearchTypes.includes(f.val) ? searchData.selectedResearchTypes.filter((i: string) => i!==f.val) : [...searchData.selectedResearchTypes, f.val])} className="w-4 h-4 mt-0.5 rounded text-indigo-600 focus:ring-indigo-500" />
                          <span className="leading-snug">{f.val} ({f.count})</span>
                        </label>
                      )) : <p className="text-sm text-slate-400 italic">ไม่มีข้อมูลในผลลัพธ์นี้</p>}
                    </div>
                  </div>

                  <div>
                    <span className="block text-sm font-bold mb-3 text-slate-700 dark:text-slate-300 border-b pb-2 dark:border-slate-700">ขนาดกลุ่มตัวอย่าง (ช่วงหลักร้อย)</span>
                    <div className="space-y-2.5 max-h-48 overflow-y-auto pr-2 custom-scrollbar">
                      {searchData.availableFilters.sampleRanges.length > 0 ? searchData.availableFilters.sampleRanges.map(f => (
                        <label key={f.val} className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer hover:text-indigo-600">
                          <input type="checkbox" checked={searchData.selectedSampleRanges.includes(f.val)} onChange={() => searchData.setSelectedSampleRanges(searchData.selectedSampleRanges.includes(f.val) ? searchData.selectedSampleRanges.filter((i: string) => i!==f.val) : [...searchData.selectedSampleRanges, f.val])} className="w-4 h-4 mt-0.5 rounded text-indigo-600 focus:ring-indigo-500" />
                          <span className="font-semibold leading-snug">{f.val} ({f.count})</span>
                        </label>
                      )) : <p className="text-sm text-slate-400 italic">ไม่มีข้อมูลในผลลัพธ์นี้</p>}
                    </div>
                  </div>

                  <div>
                    <span className="block text-sm font-bold mb-3 text-slate-700 dark:text-slate-300 border-b pb-2 dark:border-slate-700">เครื่องมือวิจัย</span>
                    <div className="space-y-2.5 max-h-48 overflow-y-auto pr-2 custom-scrollbar">
                      {searchData.availableFilters.instruments.length > 0 ? searchData.availableFilters.instruments.map(f => (
                        <label key={f.val} className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer hover:text-indigo-600">
                          <input type="checkbox" checked={searchData.selectedInstruments.includes(f.val)} onChange={() => searchData.setSelectedInstruments(searchData.selectedInstruments.includes(f.val) ? searchData.selectedInstruments.filter((i: string) => i!==f.val) : [...searchData.selectedInstruments, f.val])} className="w-4 h-4 mt-0.5 rounded text-indigo-600 focus:ring-indigo-500" />
                          <span className="leading-snug">{f.val} ({f.count})</span>
                        </label>
                      )) : <p className="text-sm text-slate-400 italic">ไม่มีข้อมูลในผลลัพธ์นี้</p>}
                    </div>
                  </div>

                  <div>
                    <span className="block text-sm font-bold mb-3 text-slate-700 dark:text-slate-300 border-b pb-2 dark:border-slate-700">สถิติที่ใช้</span>
                    <div className="space-y-2.5 max-h-48 overflow-y-auto pr-2 custom-scrollbar">
                      {searchData.availableFilters.statistics.length > 0 ? searchData.availableFilters.statistics.map(f => (
                        <label key={f.val} className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer hover:text-indigo-600">
                          <input type="checkbox" checked={searchData.selectedStatistics.includes(f.val)} onChange={() => searchData.setSelectedStatistics(searchData.selectedStatistics.includes(f.val) ? searchData.selectedStatistics.filter((i: string) => i!==f.val) : [...searchData.selectedStatistics, f.val])} className="w-4 h-4 mt-0.5 rounded text-indigo-600 focus:ring-indigo-500" />
                          <span className="leading-snug">{f.val} ({f.count})</span>
                        </label>
                      )) : <p className="text-sm text-slate-400 italic">ไม่มีข้อมูลในผลลัพธ์นี้</p>}
                    </div>
                  </div>
                </div>
             </div>

          </div>
        </div>

        {/* Results List */}
        <div aria-busy={searchData.isLoading || searchData.isRefreshing} className={`w-full z-10 space-y-4 pb-20 transition-opacity ${searchData.isRefreshing ? "opacity-50 pointer-events-none" : ""}`}>
          
          {searchData.isLoading && (
            <div className="space-y-4 mt-4">
               {[...Array(3)].map((_, i) => (
                 <div key={i} className="bg-white dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-3xl p-5 md:p-8 shadow-sm flex flex-col gap-4 animate-pulse">
                    <div className="h-6 bg-slate-200 dark:bg-slate-800 rounded w-3/4 mb-2"></div>
                    <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-1/2"></div>
                    <div className="flex gap-3 mt-4">
                      <div className="h-8 bg-slate-200 dark:bg-slate-800 rounded-full w-24"></div>
                      <div className="h-8 bg-slate-200 dark:bg-slate-800 rounded-full w-32"></div>
                      <div className="h-8 bg-slate-200 dark:bg-slate-800 rounded-full w-20"></div>
                    </div>
                 </div>
               ))}
            </div>
          )}

          {!searchData.isLoading && searchData.hasSearched && searchData.totalResults === 0 && <div className="text-center py-16 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 font-bold text-lg dark:text-white">{t.noResults}</div>}
          
          {!searchData.isLoading && searchData.paginatedResults.map((item, i) => (
            <ThesisCard 
              key={i} 
              item={item} 
              t={t} 
              searchMode={searchData.searchMode} 
              onSelect={setSelectedThesis} 
              onAISummarySelect={setSelectedAISummary}
              onChatSelect={setSelectedChatThesis}
              onTagClick={handleTagClick} 
              onTrackStat={searchData.trackStat} 
              getPreviewUrl={getPreviewUrl} 
              getDirectDownloadUrl={getDirectDownloadUrl} 
              highlight={searchData.highlight}
            />
          ))}

          {/* Pagination */}
          {!searchData.isLoading && searchData.totalPages > 1 && (
            <div className="flex justify-end mt-8 pt-6 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-1">
                <button aria-label={`${t.page} ${searchData.currentPage - 1}`} onClick={() => searchData.setCurrentPage(p => Math.max(1, p-1))} disabled={searchData.currentPage===1} className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 disabled:opacity-50"><ChevronLeft className="w-5 h-5" /></button>
                <div className="flex items-center gap-1 px-3"><span className="text-sm font-bold text-blue-600 dark:text-blue-400">{t.page} {searchData.currentPage}</span><span className="text-sm text-slate-500 dark:text-slate-400">{t.of} {searchData.totalPages}</span></div>
                <button aria-label={`${t.page} ${searchData.currentPage + 1}`} onClick={() => searchData.setCurrentPage(p => Math.min(searchData.totalPages, p+1))} disabled={searchData.currentPage===searchData.totalPages} className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 disabled:opacity-50"><ChevronRight className="w-5 h-5" /></button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modals */}
      {selectedChatThesis && (
        <ThesisChatModal thesis={selectedChatThesis} onClose={() => setSelectedChatThesis(null)} />
      )}
      {selectedAISummary && (
        <AISummaryModal thesis={selectedAISummary} onClose={() => setSelectedAISummary(null)} onOpenFullDetails={(thesis) => setSelectedThesis(thesis)} />
      )}
      {selectedThesis && (
        <ThesisModal thesis={selectedThesis} onClose={() => setSelectedThesis(null)} t={t} onTagClick={handleTagClick} onTrackStat={searchData.trackStat} getPreviewUrl={getPreviewUrl} getDirectDownloadUrl={getDirectDownloadUrl} />
      )}
      <AssistantWidget lang={lang} />

      {showStatsModal && (
        <StatsModal onClose={() => setShowStatsModal(false)} t={t} />
      )}

    </main>
  );
}