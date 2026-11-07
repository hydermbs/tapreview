import { defineConfig } from 'vitest/config';

// `source` resolves @tapreview/shared to its TypeScript sources, so tests never need a prior build.
export default defineConfig({
  resolve: { conditions: ['source'] },
  ssr: { resolve: { conditions: ['source'] } },
  test: { environment: 'node' },
});
