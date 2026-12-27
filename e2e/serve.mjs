// Serves out/ the way GitHub Pages does, for the browser tests only.
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

const ROOT = path.resolve('out');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const isFile = (f) => statSync(f, { throwIfNoEntry: false })?.isFile();

createServer((req, res) => {
  const target = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  const file = [target, path.join(target, 'index.html')].find((f) => f.startsWith(ROOT) && isFile(f));
  if (!file) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
}).listen(Number(process.argv[2]), '127.0.0.1');
