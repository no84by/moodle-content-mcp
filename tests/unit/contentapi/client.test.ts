import { describe, it, expect } from 'vitest';
import { createMoodleClient, flattenParams } from '../../../src/client/moodle-client.js';

describe('client', () => {
  it('client encodes nested params Moodle-style (regression kept from upstream)', async () => {
    expect(flattenParams({ items: [{ component: 'a', itemid: 3 }], dryrun: true })).toEqual([
      ['items[0][component]', 'a'],
      ['items[0][itemid]', '3'],
      ['dryrun', '1'],
    ]);
    let body = '';
    const f = (async (_u: string, init: { body: URLSearchParams }) => {
      body = init.body.toString();
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;
    const c = createMoodleClient({ url: 'https://m.test', token: 't', fetch: f, maxRetries: 0 });
    await c.call('local_contentapi_update_fields', { items: [{ field: 'x' }] });
    expect(decodeURIComponent(body)).toContain('items[0][field]=x');
  });
});
