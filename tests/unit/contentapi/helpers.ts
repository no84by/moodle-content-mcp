import { vi } from 'vitest';
import type { MoodleClient } from '../../../src/client/moodle-client.js';
import type { ToolContext } from '../../../src/tools/types.js';
import { nullLogger } from '../../../src/utils/logger.js';

export function makeCtx(
  impl: (fn: string, params?: Record<string, unknown>) => unknown = () => ({}),
  extra: Partial<ToolContext> = {},
) {
  const call = vi.fn(async (fn: string, params?: Record<string, unknown>) =>
    impl(fn, params),
  );
  const client: MoodleClient = {
    baseUrl: 'https://moodle.test',
    call: call as unknown as MoodleClient['call'],
  };
  const ctx: ToolContext = { client, logger: nullLogger, ...extra };
  return { ctx, call };
}
