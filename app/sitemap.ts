// app/sitemap.ts
import type { MetadataRoute } from 'next';
import { getSiteUrl } from './lib/env';
import { getPublicSupabase } from './lib/supabase';

export const dynamic = 'force-dynamic';

const STEP = 1000;
const MAX_ROWS = 50_000; // ขีดจำกัดจำนวน URL ต่อ sitemap ตามมาตรฐาน

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getSiteUrl();
  const home: MetadataRoute.Sitemap[number] = { url: baseUrl, lastModified: new Date(), changeFrequency: 'daily', priority: 1.0 };

  const rows: { id: string | number; created_at?: string | null }[] = [];
  try {
    const supabase = getPublicSupabase();
    for (let from = 0; from < MAX_ROWS; from += STEP) {
      const { data, error } = await supabase
        .from('theses')
        .select('id, created_at')
        .order('id', { ascending: true })
        .range(from, from + STEP - 1);
      if (error || !data || data.length === 0) break;
      rows.push(...data);
      if (data.length < STEP) break;
    }
  } catch (err) {
    // ไม่มี env ตอน build หรือฐานข้อมูลล่ม: ส่งเฉพาะหน้าแรก
    console.error('Sitemap fetch error:', err);
  }

  return [
    home,
    ...rows.map((t) => ({
      url: `${baseUrl}/thesis/${t.id}`,
      lastModified: t.created_at ? new Date(t.created_at) : new Date(),
      changeFrequency: 'monthly' as const,
      priority: 0.8,
    })),
  ];
}
