import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import { AgentApi } from './api.ts';
import { TOOLS, type ToolDef } from './tools.ts';

export function createServer(
  api: AgentApi,
  newKey: () => string = () => crypto.randomUUID(),
): McpServer {
  const server = new McpServer({ name: 'agent-wallet', version: '0.1.0' });
  for (const tool of TOOLS as readonly ToolDef<z.ZodType>[]) {
    server.registerTool(
      tool.name,
      { description: tool.description, inputSchema: tool.inputSchema as z.ZodObject },
      async (input: unknown) => {
        const parsed = tool.inputSchema.safeParse(input ?? {});
        if (!parsed.success) {
          return {
            content: [
              {
                type: 'text' as const,
                text: `Invalid input: ${parsed.error.issues.map((i) => i.path.join('.') + ' ' + i.message).join('; ')}`,
              },
            ],
            isError: true,
          };
        }
        try {
          return await tool.run(api, parsed.data, newKey);
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Unknown error';
          return {
            content: [{ type: 'text' as const, text: `Request failed: ${message}` }],
            isError: true,
          };
        }
      },
    );
  }
  return server;
}
