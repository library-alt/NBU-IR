import type { NextConfig } from 'next';

/** header ความปลอดภัยพื้นฐานของทุกหน้า */
const SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
];

/** ส่วนแอดมิน: ห้ามฝังใน iframe ของเว็บอื่น (กัน clickjacking) และห้ามเก็บแคช */
const ADMIN_HEADERS = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'Cache-Control', value: 'no-store' },
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    serverActions: {
      bodySizeLimit: '10mb',
    },
  },
  // ปิดการแจ้งเตือนเรื่อง Turbopack
  turbopack: {},
  async headers() {
    return [
      { source: '/:path*', headers: SECURITY_HEADERS },
      { source: '/admin/:path*', headers: ADMIN_HEADERS },
      { source: '/api/admin/:path*', headers: ADMIN_HEADERS },
    ];
  },
};

export default nextConfig;
