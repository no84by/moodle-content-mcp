import type { MoodleClient } from '../client/moodle-client.js';

/** Undo the calling user's newest batch via the plugin. */
export function undoLast(client: MoodleClient, reason: string): Promise<unknown> {
  return client.call('local_contentapi_undo_last', { reason });
}
