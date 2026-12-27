import type { NextConfig } from 'next';
import { buildCsp } from './src/lib/csp';

const isDev = process.env.NODE_ENV !== 'production';
const isLocal = process.env.NEXT_PUBLIC_LOCAL_MODE === '1';

const shared: NextConfig = {
  poweredByHeader: false,
  agentRules: false, // don't generate AGENTS.md
};

/** Static files for GitHub Pages. API routes, login, proxy and background jobs (*.server.ts) are left out. */
const staticBuild: NextConfig = {
  ...shared,
  output: 'export',
  trailingSlash: true,
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || undefined,
  pageExtensions: ['tsx', 'ts'],
};

const commonHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  ...(isDev ? [] : [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }]),
];

const serverBuild: NextConfig = {
  ...shared,
  // the Docker image uses the self-contained server; locally `npm start` runs the regular one
  output: process.env.BUILD_STANDALONE === '1' ? 'standalone' : undefined,
  pageExtensions: ['server.tsx', 'server.ts', 'tsx', 'ts'],
  async headers() {
    return [
      // app pages & API (everything except uploaded files)
      { source: '/((?!api/files/).*)', headers: [{ key: 'Content-Security-Policy', value: buildCsp({ dev: isDev, local: false }) }, ...commonHeaders] },
      { source: '/api/((?!files/).*)', headers: [{ key: 'Cache-Control', value: 'no-store' }] },
      // uploaded files: rendered in a sandbox, no scripts, cannot touch the app origin
      {
        source: '/api/files/:name',
        headers: [{ key: 'Content-Security-Policy', value: "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" }, ...commonHeaders],
      },
    ];
  },
};

export default isLocal ? staticBuild : serverBuild;
