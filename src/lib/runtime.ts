/**
 * Two builds from one codebase:
 *  - server build (default): Next.js with an API, accounts and a database file
 *  - browser-only build (`npm run build:pages`): static files for GitHub Pages, data kept in this browser
 */
export const LOCAL_MODE = process.env.NEXT_PUBLIC_LOCAL_MODE === '1';

/** Path prefix when the app isn't served from the domain root, e.g. /TransFlow on GitHub Pages. */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || '';

export const invoiceUrl = (id: string) => `${BASE_PATH}/invoice${LOCAL_MODE ? '/' : ''}?id=${encodeURIComponent(id)}`;
