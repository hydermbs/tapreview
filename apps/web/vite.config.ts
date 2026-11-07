import react from '@vitejs/plugin-react';
import { defaultClientConditions } from 'vite';
import { defineConfig } from 'vitest/config';

// `source` makes @tapreview/shared resolve to its TypeScript sources, so the web app never needs it prebuilt.
const conditions = ['source', ...defaultClientConditions];
const API_DEV_URL = process.env.API_DEV_URL ?? 'http://localhost:4100';

export default defineConfig({
  plugins: [react()],
  resolve: { conditions },
  server: {
    host: true,
    port: 5180,
    strictPort: true,
    // Same as production (Vercel rewrite): the browser only ever talks to one origin.
    proxy: { '/api': { target: API_DEV_URL, changeOrigin: false } },
  },
  // No public source maps: they would publish the full source of the agent portal.
  build: { sourcemap: false },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    server: { deps: { inline: ['@tapreview/shared'] } },
  },
});
