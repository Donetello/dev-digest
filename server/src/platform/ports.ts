/**
 * Server-local ports — the interfaces feature modules code against for
 * adapters that have no contract in `@devdigest/shared`. Implementations live
 * under `adapters/`; the composition root (`src/container.ts`) wires them, and
 * tests swap them through `ContainerOverrides`. Modules import these types,
 * never the adapter files.
 */
import type { CloneOptions, GitClient, RepoRef } from '@devdigest/shared';
import type { ExtractedReference, ExtractedSymbol } from './code-extract.js';

// ---------- CodeParser (AST-accurate TS/JS extraction) ----------

/** Superset of the regex extractor's symbol row. */
export interface ParsedSymbol extends ExtractedSymbol {
  /** True when the declaration is reached through an `export` form. */
  exported: boolean;
  /** Declaration head trimmed to MAX_SIGNATURE_CHARS; null for kinds without one. */
  signature: string | null;
  /** 1-based line of the closing token of the declaration body. */
  endLine: number;
}

export interface ParsedReference extends ExtractedReference {
  /** Path passed in by the caller — surfaced so consumers can fan-out. */
  refFile: string;
}

export interface ParsedImport {
  name: string;
  source: string;
  isType: boolean;
}

export interface ParsedInvocationHead {
  /** The bare identifier being invoked (callee name, ctor name, or JSX tag). */
  name: string;
  /** 1-based line of the invocation. */
  line: number;
  /** Which AST shape produced this head. */
  kind: 'call' | 'new' | 'jsx';
}

/**
 * In-memory source parser. Every method is synchronous and does no I/O; a file
 * the parser does not support yields `[]`.
 */
export interface CodeParser {
  /** True when `file`'s extension is one this parser handles. */
  supports(file: string): boolean;
  parseSymbols(file: string, source: string): ParsedSymbol[];
  parseReferences(file: string, source: string): ParsedReference[];
  parseImports(file: string, source: string): ParsedImport[];
  parseInvocationHeads(file: string, source: string): ParsedInvocationHead[];
}

// ---------- DepGraph (file-level import graph) ----------

export interface FileEdge {
  from: string;
  to: string;
}

export interface DepGraph {
  /**
   * Resolve the local import edges among `files` (repo-relative) under `root`.
   * Never throws — returns `[]` on any cruise failure.
   */
  buildEdges(root: string, files: string[]): Promise<FileEdge[]>;
}

// ---------- URL fetch (import a skill by URL) ----------

/** The body of a successful GET, or why there is none. Never throws. */
export type UrlFetchResult =
  | { ok: true; bytes: Buffer; contentType: string | null }
  | { ok: false; reason: 'too_large' | 'http_error' | 'network' | 'timeout'; status?: number };

export interface UrlFetcher {
  /** GET `url` (redirects followed), reading at most `maxBytes`; gives up after `timeoutMs`. */
  fetch(url: string, opts: { maxBytes: number; timeoutMs: number }): Promise<UrlFetchResult>;
}

// ---------- Tokenizer ----------

export interface Tokenizer {
  count(text: string): number;
}

// ---------- Git (abortable clone) ----------

/**
 * `CloneOptions` plus a cancellation signal. Kept here rather than in
 * `@devdigest/shared` because that package is vendored into the client too.
 */
export interface AbortableCloneOptions extends CloneOptions {
  /** When aborted, the clone/fetch subprocess is killed and the call rejects. */
  signal?: AbortSignal;
}

/**
 * The GitClient the container hands out: `clone` additionally accepts a
 * signal. Any plain `GitClient` (mocks included) is assignable — an
 * implementation that ignores the signal simply runs to completion.
 */
export interface AbortableGitClient extends GitClient {
  clone(repo: RepoRef, url: string, opts?: AbortableCloneOptions): Promise<{ path: string }>;
}
