import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Airnet (D-34): a self-contained Node server in Docker. Vercel builds its own output.
  output: process.env.VERCEL ? undefined : 'standalone',
  serverExternalPackages: ['@electric-sql/pglite'],
  outputFileTracingIncludes: {
    '/**/*': ['./supabase/migrations/**/*', './supabase/seed.sql', './.demo/**/*', './node_modules/@electric-sql/pglite/dist/**/*'],
  },
  poweredByHeader: false,
  // Excel import (D6): files up to 5 MB.
  experimental: {
    serverActions: { bodySizeLimit: '6mb' },
    // U35: a page seen or fetched in the last 30 s opens at once. Every saved change empties this browser cache.
    staleTimes: { dynamic: 30, static: 30 },
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
