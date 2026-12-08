// app/robots.ts
import type { MetadataRoute } from 'next';
import { getSiteUrl } from './lib/env';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getSiteUrl();

  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/oai', '/pid/'],
        disallow: ['/admin/', '/api/', '/auth/', '/favorites'], // ⭐️ ปิดกั้นไม่ให้บอทเข้าไปยุ่งกับหน้าแอดมินและ API
      },
      {
        userAgent: 'Googlebot-Scholar', // ⭐️ เปิดไฟเขียวพิเศษให้หุ่นยนต์ Google Scholar โดยเฉพาะ
        allow: ['/', '/thesis/'],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`, // บอกที่อยู่แผนผังเว็บให้ Google ทราบ
  };
}