// Browser-only version (GitHub Pages): `node scripts/pages.mjs build|dev`.
// BASE_PATH is the path on the host, e.g. transFlow for https://user.github.io/transFlow/ (case-sensitive).
import { spawnSync } from 'node:child_process';

const base = (process.env.BASE_PATH || '').replace(/^\/+|\/+$/g, '');
const command = process.argv[2] === 'dev' ? ['dev', '--webpack', '-H', '127.0.0.1'] : ['build', '--webpack'];
const { status } = spawnSync(process.execPath, ['node_modules/next/dist/bin/next', ...command, ...process.argv.slice(3)], {
  stdio: 'inherit',
  env: { ...process.env, NEXT_PUBLIC_LOCAL_MODE: '1', NEXT_PUBLIC_BASE_PATH: base && `/${base}` },
});
process.exit(status ?? 1);
