import type { MetadataRoute } from 'next';
import { BASE_PATH } from '@/lib/runtime';

export const dynamic = 'force-static';

/** Installable app ("Add to home screen") — mainly for drivers on phones. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'TransLogix: zarządzanie flotą',
    short_name: 'TransLogix',
    description: 'Flota, zlecenia, kierowcy, koszty i faktury firmy transportowej.',
    start_url: `${BASE_PATH}/`,
    scope: `${BASE_PATH}/`,
    display: 'standalone',
    background_color: '#141824',
    theme_color: '#141824',
    lang: 'pl',
    icons: [
      { src: `${BASE_PATH}/icons/icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: `${BASE_PATH}/icons/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: `${BASE_PATH}/icons/maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
