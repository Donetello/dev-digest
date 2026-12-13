// stdout belongs to the MCP protocol: every log line goes to stderr.
type Meta = Record<string, string | number>;

function write(level: string, msg: string, meta?: Meta): void {
  const tail = meta
    ? ' ' +
      Object.entries(meta)
        .map(([k, v]) => `${k}=${v}`)
        .join(' ')
    : '';
  process.stderr.write(`[devdigest-mcp] ${level} ${msg}${tail}\n`);
}

export function logError(msg: string, meta?: Meta): void {
  write('error', msg, meta);
}

export function logInfo(msg: string, meta?: Meta): void {
  write('info', msg, meta);
}
