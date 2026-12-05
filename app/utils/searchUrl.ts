// app/utils/searchUrl.ts
// เก็บเงื่อนไขการค้นหาไว้ใน URL เพื่อให้แชร์/บุ๊กมาร์กได้ และกดย้อนกลับแล้วผลยังอยู่
//   ?q=คำค้น&field=author&mode=semantic|hybrid&exact=1&x=AND~title~คำเพิ่ม&page=2
//   (ไม่มี mode = Keyword เพื่อให้ลิงก์เดิมยังได้ผลแบบเดิม)
//   ?recent=1  (รายการล่าสุด)
import type { SearchQuery } from "../types/thesis";

export type SearchMode = "Keyword" | "Semantic" | "Hybrid";

const MODE_PARAM: Record<string, SearchMode> = { semantic: "Semantic", hybrid: "Hybrid" };

export interface UrlSearchState {
  query: string;
  searchField: string;
  mode: SearchMode;
  extraQueries: SearchQuery[];
  isExactMatch: boolean;
  fetchAll: boolean;
}

export interface ParsedSearchUrl {
  /** null = URL ไม่มีการค้นหา */
  search: UrlSearchState | null;
  page: number;
}

const OPERATORS = new Set(["AND", "OR", "NOT"]);
const SEP = "~";

export function parseSearchUrl(search: string): ParsedSearchUrl {
  const params = new URLSearchParams(search);
  const page = Math.max(1, parseInt(params.get("page") || "1", 10) || 1);

  if (params.get("recent") === "1") {
    return {
      search: { query: "", searchField: "all", mode: "Keyword", extraQueries: [], isExactMatch: false, fetchAll: true },
      page,
    };
  }

  const extraQueries = params.getAll("x").flatMap((raw): SearchQuery[] => {
    const [operator, field, ...rest] = raw.split(SEP);
    const text = rest.join(SEP).trim();
    return OPERATORS.has(operator) && field && text ? [{ operator, field, text }] : [];
  });
  const query = (params.get("q") || "").trim();
  if (!query && extraQueries.length === 0) return { search: null, page: 1 };

  return {
    search: {
      query,
      searchField: params.get("field") || "all",
      mode: MODE_PARAM[params.get("mode") || ""] ?? "Keyword",
      extraQueries,
      isExactMatch: params.get("exact") === "1",
      fetchAll: false,
    },
    page,
  };
}

/** สร้าง query string (รวม "?") — คืน "" เมื่อไม่มีการค้นหา */
export function buildSearchUrl(search: UrlSearchState | null, page = 1): string {
  if (!search) return "";
  const params = new URLSearchParams();
  if (search.fetchAll) {
    params.set("recent", "1");
  } else {
    if (search.query.trim()) params.set("q", search.query.trim());
    if (search.searchField && search.searchField !== "all") params.set("field", search.searchField);
    if (search.mode !== "Keyword") params.set("mode", search.mode.toLowerCase());
    if (search.isExactMatch) params.set("exact", "1");
    for (const x of search.extraQueries) {
      if (x.text.trim()) params.append("x", [x.operator, x.field, x.text.trim()].join(SEP));
    }
  }
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

/** อัปเดต URL โดยไม่โหลดหน้าใหม่ (Next.js รองรับ history.pushState/replaceState โดยตรง) */
export function writeSearchUrl(queryString: string, mode: "push" | "replace") {
  if (typeof window === "undefined") return;
  if (queryString === window.location.search || (!queryString && !window.location.search)) return;
  const url = `${window.location.pathname}${queryString}${window.location.hash}`;
  if (mode === "push") window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
}
