/**
 * Server-local ports — the interfaces feature modules code against for
 * adapters that have no contract in `@devdigest/shared`. Implementations live
 * under `adapters/`; the composition root (`src/container.ts`) wires them, and
 * tests swap them through `ContainerOverrides`. Modules import these types,
 * never the adapter files.
 */
import type {
  CloneOptions,
  CommitFilesPayload,
  FeatureModelChoice,
  FeatureModelId,
  GitClient,
  OpenPrPayload,
  RepoRef,
} from '@devdigest/shared';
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

/** A binding this file takes from another module (type-only ones left out). */
export interface ModuleImport {
  /** The name used in this file. */
  local: string;
  /** The name in the other module: an export, `default`, or `*` for the whole namespace. */
  imported: string;
  source: string;
}

/**
 * A name other modules can import from this file: either a binding of this file
 * (declared or imported here), or one passed on by `export … from`. A bare
 * `export * from` has the name `*`; `export * as ns from` imports `*` as `ns`.
 */
export type ModuleExport =
  | { name: string; local: string }
  | { name: string; imported: string; source: string };

/** A call through an imported binding: `ns.sub.go()` has the path `ns`, `sub`, `go`. */
export interface ModuleCall {
  path: string[];
  /** 1-based, the same line as in `ParsedReference`. */
  line: number;
}

/** How one file is tied to the others: what resolving through re-exports needs. */
export interface ParsedModule {
  imports: ModuleImport[];
  exports: ModuleExport[];
  calls: ModuleCall[];
}

/**
 * In-memory source parser. Every method is synchronous and does no I/O; a file
 * the parser does not support yields nothing (`[]`, or an empty module).
 */
export interface CodeParser {
  /** True when `file`'s extension is one this parser handles. */
  supports(file: string): boolean;
  parseSymbols(file: string, source: string): ParsedSymbol[];
  parseReferences(file: string, source: string): ParsedReference[];
  parseImports(file: string, source: string): ParsedImport[];
  parseInvocationHeads(file: string, source: string): ParsedInvocationHead[];
  parseModule(file: string, source: string): ParsedModule;
}

// ---------- DepGraph (file-level import graph) ----------

export interface FileEdge {
  from: string;
  to: string;
  /** The import strings in `from` that lead to `to`, as written: `./x`, `@scope/pkg`. */
  specifiers: string[];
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

// ---------- Intent layer ports (adapters implement them; modules code against them) ----------

/**
 * Reads one file as it is committed at a commit of the repo's clone — never the
 * working tree. Kept apart from `GitClient` (vendored shared contract).
 */
export interface GitRefReader {
  /**
   * Content of `path` at commit `ref` in the repo's clone, or null (bad ref/path,
   * missing, not a regular file, too big, any git error). Never throws.
   */
  readFileAtRef(repo: RepoRef, ref: string, path: string, opts: { maxBytes: number }): Promise<string | null>;
}

/** One committed file under a document root. `content` is null unless `state` is `ok`. */
export interface CommittedFile {
  path: string;
  state: 'ok' | 'too_large' | 'unreadable';
  content: string | null;
}

/** Reads the committed files of a clone at its HEAD commit — never the working tree. */
export interface CommittedFileReader {
  /**
   * The files under `roots` for which `accept(path)` holds, as committed at HEAD of the clone at
   * `clonePath`. Null when there is no clone there. Rejects on a git failure or after 30 s.
   */
  readCommitted(
    clonePath: string,
    opts: { roots: readonly string[]; accept: (path: string) => boolean; maxBytes: number },
  ): Promise<{ commit: string; files: CommittedFile[] } | null>;
}

/** One regular file of a commit (modes 100644 and 100755). `path` always uses `/`. */
export interface SnapshotFile {
  path: string;
  size: number;
  oid: string;
}

/** Reads the tree, the files and the history of ONE commit of a clone - never the working tree. */
export interface RepoSnapshotReader {
  /** The commit at HEAD, or null: no `.git` or no commit at HEAD. Never throws. */
  headCommit(clonePath: string): Promise<string | null>;
  /** Regular files of `commit` (modes 100644, 100755 only; symlinks and submodules are absent). */
  listFiles(clonePath: string, commit: string): Promise<SnapshotFile[]>;
  /** Text of the files that are at most `maxBytes` long and not binary; any other file is absent from the map. */
  readFiles(clonePath: string, files: SnapshotFile[], maxBytes: number): Promise<Map<string, string>>;
  /** Number of commits that changed each path (no merge commits, no commit that is listed in `.git/shallow`). */
  touchCounts(clonePath: string, commit: string): Promise<Map<string, number>>;
}

/** The repository's default branch as GitHub reports it (the remote's HEAD). */
export interface DefaultBranchReader {
  /** Branch name, or null when it could not be told (unreachable, no clone, odd name). */
  remoteDefaultBranch(repo: RepoRef): Promise<string | null>;
}

/** GitHub's own record of which issues a pull request closes. */
export interface ClosingIssueReader {
  /**
   * Issues GitHub links as closed by this PR (GraphQL closingIssuesReferences),
   * in GitHub's order. Throws on GitHub failure.
   */
  closingIssueRefs(repo: RepoRef, prNumber: number): Promise<{ owner: string; name: string; number: number }[]>;
}

// ---------- Export to CI (GitHub Actions) ----------

export interface CiWorkflowRun {
  id: string;
  attempt: number;
  event: string;
  /** Path of the workflow file, without the `@ref` suffix. */
  path: string;
  headSha: string;
  repositoryId: number;
  htmlUrl: string;
  /** When this attempt started. */
  createdAt: string;
  pullNumbers: number[];
}

export interface CiArtifactRef {
  id: number;
  name: string;
  sizeBytes: number;
  digest: string | null;
  expired: boolean;
  createdAt: string;
}

/** What the CI module needs from GitHub. Writes are sent once; reads may be retried. */
export interface CiGitHub {
  findOpenPr(repo: RepoRef, branch: string): Promise<{ url: string } | null>;
  /** fresh: build on `base` and move the branch there, whatever it held. */
  commitFiles(repo: RepoRef, payload: CommitFilesPayload & { fresh?: boolean }): Promise<{ branch: string }>;
  openPullRequest(repo: RepoRef, payload: OpenPrPayload): Promise<{ url: string }>;
  repoSecretStatus(repo: RepoRef, name: string): Promise<'set' | 'not_set' | 'unknown'>;
  listWorkflowRuns(repo: RepoRef, workflowFile: string, limit: number): Promise<CiWorkflowRun[]>;
  listArtifacts(repo: RepoRef, runId: string): Promise<CiArtifactRef[]>;
  downloadArtifact(repo: RepoRef, artifactId: number): Promise<Buffer>;
  pullNumbersForCommit(repo: RepoRef, sha: string): Promise<number[]>;
}

/** The bundled agent-runner that is copied into the target repository; null when it was not built. */
export interface RunnerBundle {
  read(): Promise<{ contents: string; sizeBytes: number; sha256: string } | null>;
}

/** The per-workspace model override of a system LLM feature (Settings → feature models). */
export interface FeatureModelSettings {
  /** The workspace's override for `id`, or undefined when unset / invalid. */
  featureModelOverride(workspaceId: string, id: FeatureModelId): Promise<FeatureModelChoice | undefined>;
}
