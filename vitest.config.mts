import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  test: {
    include: ['tests/**/*.test.ts'],
    // no calls to geocoding / routing services from tests
    env: { TZ: 'Europe/Warsaw', GEOCODING: 'off', ROUTING: 'off' },
  },
});
