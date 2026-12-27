import type { Metadata, Viewport } from 'next';
import { buildCsp } from '@/lib/csp';
import { BASE_PATH, LOCAL_MODE } from '@/lib/runtime';
import './globals.css';

export const metadata: Metadata = {
  title: 'TransLogix: zarządzanie flotą',
  description: 'Pojazdy, naczepy, kierowcy, terminy, serwis i zlecenia w jednym miejscu.',
  applicationName: 'TransLogix',
  icons: { icon: `${BASE_PATH}/icons/icon.svg`, apple: `${BASE_PATH}/icons/apple-touch-icon.png` },
  appleWebApp: { capable: true, title: 'TransLogix', statusBarStyle: 'black-translucent' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#141824',
};

// Applies the saved/system theme before first paint (no light flash in dark mode).
const themeScript = `try{var t=localStorage.getItem('theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pl" className="h-full antialiased" suppressHydrationWarning>
      <head>
        {/* static hosts can't send headers, so the policy travels with the page */}
        {LOCAL_MODE && <meta httpEquiv="Content-Security-Policy" content={buildCsp({ dev: process.env.NODE_ENV !== 'production', local: true })} />}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
