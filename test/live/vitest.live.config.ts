import { defineConfig } from 'vitest/config';

// Live smoke only: `include` of the default config covers tests/unit; this one covers test/live.
export default defineConfig({ test: { include: ['test/live/**/*.test.ts'], testTimeout: 120_000 } });
