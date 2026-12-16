import { describe, it, expect, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { buildServer } from '../../src/server.js';
import { nullLogger, type Logger } from '../../src/utils/logger.js';
import { CONTENT_WORKFLOW_TEXT } from '../../src/contentapi/prompts.js';

async function connect(logger: Logger = nullLogger) {
  const client = { baseUrl: 'https://m.test', call: vi.fn(async () => ({})) };
  const server = buildServer({ client: client as never, logger });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const mcp = new Client({ name: 't', version: '0' }, { capabilities: {} });
  await Promise.all([server.connect(b), mcp.connect(a)]);
  return { mcp, client };
}

describe('server round trip (in-memory transport)', () => {
  it('tools/list returns the 16 tools with object schemas', async () => {
    const { mcp } = await connect();
    const { tools } = await mcp.listTools();
    expect(tools.length).toBe(16);
    expect(tools.every((t) => (t.inputSchema as { type?: string }).type === 'object')).toBe(true);
  });
  it('prompts/get returns the content_workflow text', async () => {
    const { mcp } = await connect();
    const { prompts } = await mcp.listPrompts();
    expect(prompts.map((p) => p.name)).toContain('content_workflow');
    const p = await mcp.getPrompt({ name: 'content_workflow' });
    expect((p.messages[0]!.content as { text: string }).text).toBe(CONTENT_WORKFLOW_TEXT);
  });
  it('a failed validation logs the kind and issue paths, never the received value', async () => {
    const warn = vi.fn();
    const { mcp } = await connect({ ...nullLogger, warn });
    const SECRET = 'VALUE-THAT-MUST-NOT-BE-LOGGED';
    const r = await mcp.callTool({ name: 'get_course_map', arguments: { courseid: SECRET } });
    expect(r.isError).toBe(true);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(SECRET);
    expect(JSON.stringify(warn.mock.calls)).toContain('courseid');
  });
});
