import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { logError } from './log.js';
import { INSTRUCTIONS } from './instructions.js';
import { TOOL_DEFS } from './tools/definitions.js';
import type { ToolContext, ToolDeps, ToolResult } from './tools/types.js';

// One of the two files that import the MCP SDK (the other is index.ts).

function toSdkResult(def: { outputSchema?: unknown }, r: ToolResult) {
  return {
    content: [{ type: 'text' as const, text: r.text }],
    ...(r.structured && !r.isError && def.outputSchema ? { structuredContent: r.structured } : {}),
    ...(r.isError ? { isError: true } : {}),
  };
}

export function createServer(deps: ToolDeps): McpServer {
  const server = new McpServer({ name: 'devdigest', version: '0.1.0' }, { instructions: INSTRUCTIONS });

  for (const def of TOOL_DEFS) {
    server.registerTool(
      def.name,
      {
        title: def.title,
        description: def.description,
        inputSchema: def.inputShape,
        ...(def.outputSchema ? { outputSchema: def.outputSchema } : {}),
        annotations: def.annotations,
      },
      async (args: unknown, extra) => {
        const token = extra._meta?.progressToken;
        const ctx: ToolContext = {
          signal: extra.signal,
          reportProgress: async (progress, message) => {
            if (token === undefined) return;
            try {
              await extra.sendNotification({
                method: 'notifications/progress',
                params: { progressToken: token, progress, message },
              });
            } catch (e) {
              logError('progress notification failed', { message: e instanceof Error ? e.message.slice(0, 100) : 'unknown' });
            }
          },
        };
        return toSdkResult(def, await def.run(deps, args, ctx));
      },
    );
  }
  return server;
}
