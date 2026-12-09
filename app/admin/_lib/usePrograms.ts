// app/admin/_lib/usePrograms.ts
// โหลดรายการหลักสูตร/คณะสำหรับฟอร์มแอดมิน (ถ้าโหลดไม่ได้ใช้รายการเริ่มต้น)
"use client";

import { useCallback, useEffect, useState } from "react";
import { DEFAULT_PROGRAMS, type AcademicProgram } from "../../lib/programs";
import { fetchJson } from "../../utils/http";

export function usePrograms() {
  const [programs, setPrograms] = useState<AcademicProgram[]>(DEFAULT_PROGRAMS);
  const [source, setSource] = useState<"database" | "default">("default");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetchJson<{ programs: AcademicProgram[]; source: "database" | "default" }>("/api/admin/programs");
      setPrograms(res.programs);
      setSource(res.source);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchJson<{ programs: AcademicProgram[]; source: "database" | "default" }>("/api/admin/programs")
      .then((res) => { if (!cancelled) { setPrograms(res.programs); setSource(res.source); } })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : String(err)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    await load();
  }, [load]);
  return { programs, source, loading, error, reload };
}
