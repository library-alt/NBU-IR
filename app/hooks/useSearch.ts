// hooks/useSearch.ts
// สถานะการค้นหาฝั่ง client — การกรอง/นับ facet/เรียง/แบ่งหน้าทำที่เซิร์ฟเวอร์ (/api/search)
// เบราว์เซอร์ได้รับเฉพาะรายการในหน้าที่แสดง + จำนวนของแต่ละตัวกรอง
import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { Thesis, SearchQuery } from "../types/thesis";
import { MAJOR_MAPPING } from "../constants";
import { useJsonQuery } from "./useJsonQuery";
import { relevanceTerms } from "../lib/search-query";
import { highlightWords } from "../utils/highlight";
import { comparableYear } from "../lib/thesis";
import { buildSearchUrl, parseSearchUrl, writeSearchUrl, type SearchMode, type UrlSearchState } from "../utils/searchUrl";

/** โหมดเริ่มต้น: ผสม (คำค้น + ความหมาย) */
export const DEFAULT_SEARCH_MODE: SearchMode = "Hybrid";

interface FacetValue { val: string; count: number }

export interface SearchFacets {
  resources: FacetValue[];
  years: FacetValue[];
  advisors: FacetValue[];
  majors: FacetValue[];
  researchTypes: FacetValue[];
  sampleRanges: FacetValue[];
  instruments: FacetValue[];
  statistics: FacetValue[];
}

interface SearchResponse {
  results: Thesis[];
  total: number;
  baseTotal: number;
  page: number;
  pageSize: number;
  totalPages: number;
  facets: SearchFacets;
  /** โหมดที่เซิร์ฟเวอร์ใช้จริง */
  mode?: 'recent' | 'keyword' | 'semantic' | 'hybrid';
}

/** เงื่อนไขหลักของการค้นหา (เปลี่ยนเมื่อกดค้นหาใหม่เท่านั้น) */
interface SubmittedSearch {
  query: string;
  searchField: string;
  mode: string;
  extraQueries: SearchQuery[];
  isExactMatch: boolean;
  fetchAll: boolean;
  /** บังคับให้ค้นหาใหม่แม้เงื่อนไขเหมือนเดิม */
  nonce: number;
  /** รหัสการกดค้นหาครั้งนี้ ใช้บันทึกประวัติคำค้นครั้งเดียว (ไม่มี = ไม่บันทึก เช่น เปิดจากลิงก์/ย้อนกลับ) */
  searchId?: string;
}

const newSearchId = () =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : undefined;

const toMode = (mode: string): SearchMode => (mode === "Semantic" || mode === "Hybrid" ? mode : "Keyword");

const EMPTY_FACETS: SearchFacets = {
  resources: [], years: [], advisors: [], majors: [], researchTypes: [], sampleRanges: [], instruments: [], statistics: [],
};
const EMPTY_REFINE: SearchQuery[] = [{ text: '', field: 'all', operator: 'AND' }];

type StatBumps = Record<string, { view_count: number; download_count: number }>;

const toUrlState = (s: SubmittedSearch): UrlSearchState => ({
  query: s.query, searchField: s.searchField, mode: toMode(s.mode),
  extraQueries: s.extraQueries, isExactMatch: s.isExactMatch, fetchAll: s.fetchAll,
});

/** อ่านการค้นหาจาก URL ตอนเปิดหน้า (หน้านี้ render ฝั่ง client เท่านั้น) */
function readInitialUrl() {
  return parseSearchUrl(typeof window === "undefined" ? "" : window.location.search);
}

export function useSearch() {
  const [initial] = useState(readInitialUrl);
  const [searchMode, setSearchMode] = useState<string>(initial.search && !initial.search.fetchAll ? initial.search.mode : DEFAULT_SEARCH_MODE);
  const [query, setQuery] = useState(initial.search?.query ?? "");
  const [searchField, setSearchField] = useState(initial.search?.searchField ?? "all");
  const [showAdvanced, setShowAdvanced] = useState((initial.search?.extraQueries.length ?? 0) > 0);
  const [extraQueries, setExtraQueries] = useState<SearchQuery[]>(initial.search?.extraQueries ?? []);
  const [refineQueries, setRefineQueriesRaw] = useState<SearchQuery[]>(EMPTY_REFINE);

  const [submitted, setSubmitted] = useState<SubmittedSearch | null>(initial.search && { ...initial.search, nonce: 0 });
  const [sortBy, setSortByRaw] = useState("relevance");

  const [showFilters, setShowFilters] = useState(false);
  const [selectedResources, setSelectedResourcesRaw] = useState<string[]>([]);
  const [selectedYears, setSelectedYearsRaw] = useState<string[]>([]);
  const [selectedAdvisors, setSelectedAdvisorsRaw] = useState<string[]>([]);
  const [selectedMajors, setSelectedMajorsRaw] = useState<string[]>([]);
  const [selectedResearchTypes, setSelectedResearchTypesRaw] = useState<string[]>([]);
  const [selectedSampleRanges, setSelectedSampleRangesRaw] = useState<string[]>([]);
  const [selectedInstruments, setSelectedInstrumentsRaw] = useState<string[]>([]);
  const [selectedStatistics, setSelectedStatisticsRaw] = useState<string[]>([]);
  const [yearMin, setYearMinRaw] = useState<number | "">("");
  const [yearMax, setYearMaxRaw] = useState<number | "">("");

  const [currentPage, setCurrentPageRaw] = useState(initial.page);
  const [itemsPerPage, setItemsPerPageRaw] = useState(initial.search?.fetchAll ? 20 : 10);
  const [dynamicMajors, setDynamicMajors] = useState<{ major: string, count: number }[]>([]);
  const [statBumps, setStatBumps] = useState<{ source: unknown; map: StatBumps }>({ source: null, map: {} });

  /** เปลี่ยนหน้า + บันทึกเลขหน้าใน URL (แทนที่ history เดิม ไม่เพิ่มรายการย้อนกลับ) */
  const setCurrentPage: Dispatch<SetStateAction<number>> = (value) => {
    const next = typeof value === "function" ? value(currentPage) : value;
    setCurrentPageRaw(next);
    if (submitted) writeSearchUrl(buildSearchUrl(toUrlState(submitted), next), "replace");
  };

  // เปลี่ยนตัวกรอง/การเรียง/จำนวนต่อหน้า → กลับไปหน้า 1
  const resetsPage = <T,>(setter: Dispatch<SetStateAction<T>>): Dispatch<SetStateAction<T>> =>
    (value) => { setter(value); setCurrentPage(1); };

  const setRefineQueries = resetsPage(setRefineQueriesRaw);
  const setSortBy = resetsPage(setSortByRaw);
  const setSelectedResources = resetsPage(setSelectedResourcesRaw);
  const setSelectedYears = resetsPage(setSelectedYearsRaw);
  const setSelectedAdvisors = resetsPage(setSelectedAdvisorsRaw);
  const setSelectedMajors = resetsPage(setSelectedMajorsRaw);
  const setSelectedResearchTypes = resetsPage(setSelectedResearchTypesRaw);
  const setSelectedSampleRanges = resetsPage(setSelectedSampleRangesRaw);
  const setSelectedInstruments = resetsPage(setSelectedInstrumentsRaw);
  const setSelectedStatistics = resetsPage(setSelectedStatisticsRaw);
  const setYearMin = resetsPage(setYearMinRaw);
  const setYearMax = resetsPage(setYearMaxRaw);
  const setItemsPerPage = resetsPage(setItemsPerPageRaw);

  const clearFilters = () => {
    setRefineQueriesRaw(EMPTY_REFINE);
    setSelectedResourcesRaw([]); setSelectedYearsRaw([]); setSelectedAdvisorsRaw([]); setSelectedMajorsRaw([]);
    setSelectedResearchTypesRaw([]); setSelectedSampleRangesRaw([]); setSelectedInstrumentsRaw([]); setSelectedStatisticsRaw([]);
    setYearMinRaw(""); setYearMaxRaw(""); setCurrentPageRaw(1);
  };

  // กดย้อนกลับ/ไปข้างหน้าในเบราว์เซอร์ → แสดงการค้นหาตาม URL
  useEffect(() => {
    const onPopState = () => {
      const parsed = parseSearchUrl(window.location.search);
      const s = parsed.search;
      setQuery(s?.query ?? ""); setSearchField(s?.searchField ?? "all"); setSearchMode(s && !s.fetchAll ? s.mode : DEFAULT_SEARCH_MODE);
      setExtraQueries(s?.extraQueries ?? []); setShowAdvanced((s?.extraQueries.length ?? 0) > 0);
      setSubmitted(s && { ...s, nonce: Date.now() });
      setShowFilters(false);
      setRefineQueriesRaw(EMPTY_REFINE);
      setSelectedResourcesRaw([]); setSelectedYearsRaw([]); setSelectedAdvisorsRaw([]); setSelectedMajorsRaw([]);
      setSelectedResearchTypesRaw([]); setSelectedSampleRangesRaw([]); setSelectedInstrumentsRaw([]); setSelectedStatisticsRaw([]);
      setYearMinRaw(""); setYearMaxRaw("");
      setCurrentPageRaw(parsed.page);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const activeRefine = refineQueries.filter((q) => q.text.trim() !== "");
  const request = submitted && {
    query: submitted.query,
    searchField: submitted.searchField,
    mode: submitted.mode,
    extraQueries: submitted.extraQueries,
    isExactMatch: submitted.isExactMatch,
    fetchAll: submitted.fetchAll,
    filters: {
      resources: selectedResources, years: selectedYears, advisors: selectedAdvisors, majors: selectedMajors,
      researchTypes: selectedResearchTypes, sampleRanges: selectedSampleRanges,
      instruments: selectedInstruments, statistics: selectedStatistics,
      yearMin: yearMin === "" ? null : yearMin, yearMax: yearMax === "" ? null : yearMax,
    },
    refine: activeRefine,
    sortBy,
    searchId: submitted.searchId,
    page: currentPage,
    pageSize: itemsPerPage,
  };

  const { data, dataRefreshKey, error, loading } = useJsonQuery<SearchResponse>(submitted ? '/api/search' : null, {
    method: 'POST',
    json: request ?? undefined,
    // พิมพ์ "ค้นหาในผลลัพธ์" → รอให้พิมพ์เสร็จก่อนค่อยส่ง
    debounceMs: activeRefine.length > 0 ? 300 : 0,
    refreshKey: submitted?.nonce,
  });

  const loadRealMajors = async () => {
    try {
      const res = await fetch('/api/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ getMajors: true }) });
      const json = await res.json();
      if (json.majors) {
        const sortedMajors = (json.majors as { major: string; count: number }[]).sort((a, b) => (MAJOR_MAPPING[a.major]?.order ?? 999) - (MAJOR_MAPPING[b.major]?.order ?? 999));
        setDynamicMajors(sortedMajors);
      }
    } catch (e) { console.error("Failed to load real majors:", e); }
  };

  const handleReset = () => {
    setQuery(""); setSearchField("all"); setSearchMode(DEFAULT_SEARCH_MODE); setShowAdvanced(false);
    setExtraQueries([]); setSubmitted(null); setShowFilters(false); setSortByRaw("relevance");
    clearFilters(); loadRealMajors();
    writeSearchUrl("", "push");
  };

  // ดึงข้อมูลล่าสุด 20 รายการ
  const fetchRecentItems = () => {
    handleReset();
    setItemsPerPageRaw(20);
    const next: SubmittedSearch = { query: '', searchField: 'all', mode: 'Keyword', extraQueries: [], isExactMatch: false, fetchAll: true, nonce: Date.now() };
    setSubmitted(next);
    writeSearchUrl(buildSearchUrl(toUrlState(next)), "push");
  };

  const executeSearch = (searchText: string, field: string, mode: string, extras: SearchQuery[], isExactMatch: boolean = false) => {
    if (!searchText.trim() && extras.length === 0) return;
    setShowFilters(false);
    clearFilters();
    const next: SubmittedSearch = { query: searchText, searchField: field, mode, extraQueries: extras, isExactMatch, fetchAll: false, nonce: Date.now(), searchId: newSearchId() };
    setSubmitted(next);
    writeSearchUrl(buildSearchUrl(toUrlState(next)), "push");
  };

  const facets = data?.facets ?? EMPTY_FACETS;
  const years = facets.years.map((y) => comparableYear(y.val)).filter((y): y is number => y !== null);
  const globalMinYear = years.length === 0 ? 2500 : Math.min(...years);
  const globalMaxYear = years.length === 0 ? new Date().getFullYear() + 543 : Math.max(...years);

  const applyQuickYear = (yearsBack: number) => {
    setYearMinRaw(globalMaxYear - yearsBack + 1); setYearMaxRaw(globalMaxYear); setSelectedYearsRaw([]); setCurrentPage(1);
  };

  const paginatedResults = useMemo(() => {
    const results = data?.results ?? [];
    if (statBumps.source !== data) return results;
    return results.map((item) => {
      const bump = statBumps.map[String(item.id)];
      return bump
        ? { ...item, view_count: (item.view_count || 0) + bump.view_count, download_count: (item.download_count || 0) + bump.download_count }
        : item;
    });
  }, [data, statBumps]);

  /** บันทึกยอดวิว/ดาวน์โหลด (แสดงผลทันที แล้วส่งไปบวกในฐานข้อมูล) */
  const trackStat = useCallback((id: string | number, type: 'view' | 'download') => {
    const field = type === 'view' ? 'view_count' : 'download_count';
    setStatBumps((prev) => {
      const map = prev.source === data ? { ...prev.map } : {};
      const current = map[String(id)] ?? { view_count: 0, download_count: 0 };
      map[String(id)] = { ...current, [field]: current[field] + 1 };
      return { source: data, map };
    });
    fetch('/api/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trackStat: true, id, type }), keepalive: true }).catch(console.error);
  }, [data]);

  // คำที่ใช้ไฮไลต์บนการ์ด (เฉพาะโหมด Keyword — Semantic ไม่ได้จับคำตรงตัว)
  const highlightKey = submitted && !submitted.fetchAll && submitted.mode !== "Semantic"
    ? JSON.stringify([submitted.query, submitted.extraQueries, activeRefine.map((q) => q.operator === "NOT" ? "" : q.text)])
    : "";
  const highlight = useMemo(() => {
    if (!highlightKey) return [];
    const [q, extras, refine] = JSON.parse(highlightKey) as [string, SearchQuery[], string[]];
    return highlightWords([...relevanceTerms(q, extras), ...refine.filter(Boolean)]);
  }, [highlightKey]);

  const hasSearched = submitted !== null;
  // isLoading = ค้นหาใหม่ (แสดง skeleton) | isRefreshing = เปลี่ยนตัวกรอง/หน้า (คงผลเดิมไว้ระหว่างโหลด)
  const isLoading = hasSearched && loading && (data === undefined || dataRefreshKey !== submitted?.nonce);
  const isRefreshing = hasSearched && loading && !isLoading;
  const searchError = error ? `ขออภัย เกิดข้อผิดพลาดในการสืบค้นข้อมูล (${error})` : null;

  return {
    query, setQuery, searchField, setSearchField, searchMode, setSearchMode, showAdvanced, setShowAdvanced,
    extraQueries, setExtraQueries, refineQueries, setRefineQueries,
    isLoading, isRefreshing, searchError, hasSearched, sortBy, setSortBy,
    /** จำนวนผลลัพธ์หลังใช้ตัวกรอง */
    totalResults: data?.total ?? 0,
    /** โหมดที่ใช้จริง (เช่น เลือกผสมแต่มีเงื่อนไขขั้นสูง → ค้นด้วยคำค้น) */
    effectiveMode: data?.mode,
    /** จำนวนผลลัพธ์ของคำค้น (ก่อนใช้ตัวกรอง) */
    baseTotal: data?.baseTotal ?? 0,
    highlight,
    paginatedResults, totalPages: data?.totalPages ?? 0, currentPage, setCurrentPage, itemsPerPage, setItemsPerPage,
    showFilters, setShowFilters, availableFilters: facets, globalMinYear, globalMaxYear,
    selectedResources, setSelectedResources, selectedYears, setSelectedYears, selectedAdvisors, setSelectedAdvisors, selectedMajors, setSelectedMajors,
    selectedResearchTypes, setSelectedResearchTypes, selectedSampleRanges, setSelectedSampleRanges, selectedInstruments, setSelectedInstruments, selectedStatistics, setSelectedStatistics,
    yearMin, setYearMin, yearMax, setYearMax,
    dynamicMajors, loadRealMajors, executeSearch, trackStat, handleReset, applyQuickYear, fetchRecentItems
  };
}
