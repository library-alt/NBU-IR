// app/hooks/useJsonQuery.ts
// ดึงข้อมูล JSON ตาม "คีย์" ของคำขอ: เปลี่ยนพารามิเตอร์แล้วโหลดใหม่อัตโนมัติ (มี debounce ได้)
// สถานะ loading คำนวณจากคีย์ จึงไม่ต้อง setState ตรงๆ ใน useEffect
"use client";

import { useCallback, useEffect, useState } from "react";
import { errorMessage, fetchJson } from "../utils/http";

interface Options {
  method?: string;
  json?: unknown;
  debounceMs?: number;
  /** เปลี่ยนค่านี้เพื่อบังคับโหลดใหม่ (เช่นหลังบันทึกข้อมูล) */
  refreshKey?: string | number;
}

interface State<T> {
  key: string | null;
  data?: T;
  /** refreshKey ของคำขอที่ได้ data ชุดนี้มา */
  dataRefreshKey?: string | number;
  error?: string;
}

export function useJsonQuery<T>(url: string | null, options: Options = {}) {
  const [version, setVersion] = useState(0);
  const { method = "GET", json, debounceMs = 0, refreshKey = "" } = options;
  const body = json === undefined ? "" : JSON.stringify(json);
  const key = url ? `${version}|${refreshKey}|${method}|${url}|${body}` : null;
  const [state, setState] = useState<State<T>>({ key: null });

  useEffect(() => {
    if (!key || !url) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchJson<T>(url, { method, ...(body ? { json: JSON.parse(body) } : {}) })
        .then((data) => {
          if (!cancelled) setState({ key, data, dataRefreshKey: refreshKey });
        })
        .catch((err) => {
          if (!cancelled) setState((prev) => ({ key, data: prev.data, dataRefreshKey: prev.dataRefreshKey, error: errorMessage(err) }));
        });
    }, debounceMs);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key, url, method, body, debounceMs, refreshKey]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  return {
    data: state.data,
    dataRefreshKey: state.dataRefreshKey,
    error: state.key === key ? state.error : undefined,
    loading: key !== null && state.key !== key,
    reload,
  };
}
