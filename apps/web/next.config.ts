import type { NextConfig } from 'next';

/**
 * Authenticated pages read cookies and render per request. Cache Components is off: the app does not need
 * static shells, and it keeps every data read explicit. Security headers (CSP) arrive in Phase 10.
 */
const nextConfig: NextConfig = {
  cacheComponents: false,
  poweredByHeader: false,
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
