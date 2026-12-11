import type { ApiClient } from '../api/client.js';
import type { RefResolver } from '../refs.js';
import type { PollPolicy } from '../run-wait.js';

// SDK-free: server.ts maps these to and from the MCP SDK.

export interface ToolResult {
  text: string;
  structured?: Record<string, unknown>;
  isError?: boolean;
}

export interface ToolContext {
  signal: AbortSignal;
  /** No-op when the client sent no progressToken. */
  reportProgress(progress: number, message: string): Promise<void>;
}

export interface ToolDeps {
  api: ApiClient;
  refs: RefResolver;
  apiUrl: string;
  runTimeoutMs: number;
  poll?: PollPolicy;
}
