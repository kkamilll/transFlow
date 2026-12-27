/** Content-Security-Policy, sent as a header by the server and as a <meta> tag in the static build. */
export function buildCsp({ dev, local }: { dev: boolean; local: boolean }) {
  // tile hosts are derived from the configured tile URLs
  const tiles = [process.env.NEXT_PUBLIC_MAP_TILES_LIGHT || 'https://tile.openstreetmap.org/', process.env.NEXT_PUBLIC_MAP_TILES_DARK]
    .filter((u): u is string => !!u)
    .map((u) => new URL(u.replace(/\{[^}]+\}/g, 'x')).origin.replace('://x.', '://*.'));
  const connect = [
    ...(dev ? ['ws:', 'wss:'] : []),
    // without a server the browser itself asks for coordinates and road routes
    ...(local ? ['https://nominatim.openstreetmap.org', 'https://router.project-osrm.org'] : []),
  ];
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${[...new Set(tiles)].join(' ')}`,
    "font-src 'self'",
    `connect-src ${["'self'", ...connect].join(' ')}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(local ? [] : ["frame-ancestors 'none'"]), // not allowed in a <meta> tag
  ].join('; ');
}
