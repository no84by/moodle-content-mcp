import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { zodToJsonSchema } from 'zod-to-json-schema';

import type { MoodleClient } from './client/moodle-client.js';
import type { FilesApi } from './contentapi/files.js';
import type { Logger } from './utils/logger.js';
import type { ToolDefinition } from './tools/types.js';
import { toErrorResponse } from './tools/types.js';

import { CONTENTAPI_TOOLS } from './contentapi/tools.js';
import { CONTENT_WORKFLOW_TEXT, PROMPTS } from './contentapi/prompts.js';

export const ALL_TOOLS: ReadonlyArray<ToolDefinition<unknown>> = [
  // ws_raw stays in the tree (upstream) but is deliberately NOT registered:
  // a raw call would bypass the hash / reason / undo controls.
  ...CONTENTAPI_TOOLS,
] as unknown as ReadonlyArray<ToolDefinition<unknown>>;

export interface BuildServerOptions {
  client: MoodleClient;
  logger: Logger;
  files?: FilesApi | undefined;
  name?: string;
  version?: string;
}

/**
 * Build and wire the MCP server. Registering happens eagerly; the caller
 * is responsible for connecting the transport (stdio in production, an
 * in-memory transport in tests).
 */
export function buildServer(opts: BuildServerOptions): Server {
  const server = new Server(
    {
      name: opts.name ?? 'moodle-content-mcp',
      version: opts.version ?? '0.1.0',
    },
    {
      capabilities: {
        tools: {},
        prompts: {},
      },
    },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: ALL_TOOLS.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: zodToJsonSchema(t.inputSchema, { target: 'openApi3' }) as Record<
        string,
        unknown
      >,
    })),
  }));

  server.setRequestHandler(ListPromptsRequestSchema, async () => ({ prompts: PROMPTS }));
  server.setRequestHandler(GetPromptRequestSchema, async (request) => {
    if (!PROMPTS.some((p) => p.name === request.params.name)) {
      throw new Error(`Unknown prompt: ${request.params.name}`);
    }
    return {
      messages: [{ role: 'user' as const, content: { type: 'text' as const, text: CONTENT_WORKFLOW_TEXT } }],
    };
  });

  const callToolHandler = async (request: {
    params: { name: string; arguments?: Record<string, unknown> };
  }): Promise<unknown> => {
    const { name, arguments: rawArgs } = request.params;
    const tool = ALL_TOOLS.find((t) => t.name === name);
    if (!tool) {
      return toErrorResponse(
        new Error(`Unknown tool: ${name}. Known: ${ALL_TOOLS.map((t) => t.name).join(', ')}`),
      );
    }
    try {
      const args = tool.inputSchema.parse(rawArgs ?? {});
      return await tool.handler(args, { client: opts.client, logger: opts.logger, files: opts.files });
    } catch (e) {
      // Never log the message of a validation error: it can echo the received values.
      const issues = (e as { issues?: Array<{ path?: unknown[] }> }).issues;
      opts.logger.warn('tool.invocation_failed', {
        tool: name,
        error_kind: (e as Error).name,
        ...(Array.isArray(issues) ? { issue_paths: issues.map((i) => (i.path ?? []).join('.')) } : {}),
      });
      return toErrorResponse(e);
    }
  };
  // SDK's `ServerResult` union has evolved to include optional `task` fields
  // for long-running tool invocations. We don't use that yet, so cast through
  // `never` — the runtime contract we produce (`ToolResponse`) is valid.
  server.setRequestHandler(CallToolRequestSchema, callToolHandler as never);

  return server;
}
