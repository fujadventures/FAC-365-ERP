/** @type {import('next').NextConfig} */
const nextConfig = {
  // A separate build folder for the design check server (NEXT_DIST_DIR=.next-check); the live build stays in .next.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  turbopack: {
    root: __dirname,
  },
  rewrites() {
    return {
      fallback: [
        /* /marketing is the ERP Marketing & Events department (the SaaS landing page stays at /marketing.html) */
        {
          source: '/:module((?!api(?:/|$)|_next(?:/|$))[a-z][a-z0-9-]*)/:submodule([a-z0-9-]+)?',
          destination: '/',
        },
      ],
    };
  },
  generateEtags: false,
  poweredByHeader: false,
  reactStrictMode: true,
  async headers() {
    const isProd = process.env.NODE_ENV === 'production';
    const csp = isProd
      ? "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net https://unpkg.com; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss: https://cdn.jsdelivr.net https://unpkg.com https://tessdata.projectnaptha.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
      : "default-src 'self' 'unsafe-inline' 'unsafe-eval'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://unpkg.com; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss: http://192.168.60.191:3000 ws://192.168.60.191:3000 https://cdn.jsdelivr.net https://unpkg.com https://tessdata.projectnaptha.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
          { key: 'X-XSS-Protection', value: '1; mode=block' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          { key: 'Content-Security-Policy', value: csp },
        ],
      },
    ];
  },
};
module.exports = nextConfig;
