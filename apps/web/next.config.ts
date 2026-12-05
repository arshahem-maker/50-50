import type { NextConfig } from 'next';

/**
 * Authenticated pages read cookies and render per request. Cache Components is off: the app does not need
 * static shells, and it keeps every data read explicit.
 */
const SUPABASE = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const STRIPE = ['https://js.stripe.com', 'https://api.stripe.com', 'https://hooks.stripe.com'];

/** CSP and security headers (MASTER §4 Phase 10). Only the Supabase and Stripe origins are allowed. */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${STRIPE[0]}`,
  `connect-src 'self' ${SUPABASE} wss://${SUPABASE.replace(/^https?:\/\//, '')} ${STRIPE.join(' ')}`,
  `frame-src ${STRIPE[0]} ${STRIPE[2]}`,
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const nextConfig: NextConfig = {
  cacheComponents: false,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
