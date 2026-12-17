/**
 * repo-intel constants. Phase-tagged: [T1] used now; [T2]/[T3]
 * exported early so the pipeline lands against a single source of truth.
 *
 * Not here on purpose (other layers need them too):
 *   - job kinds                           → modules/_shared/job-kinds.ts
 *   - SUPPORTED_EXT, MAX_SIGNATURE_CHARS  → platform/source-scope.ts
 */

// --- Walk / parse scope -----------------------------------------------------
/** [T1] Directories never walked. `.gitignore` is layered on top in T2 walk. */
export const EXCLUDED_DIRS = [
  'node_modules',
  'dist',
  'build',
  'coverage',
  '.next',
  'out',
  'vendor',
  '.git',
] as const;

// --- Read-time limits -------------------------------------------------------
/** [T1] Caller fan-out cap per changed symbol (ORDER BY rank DESC LIMIT N). */
export const MAX_CALLERS_PER_SYMBOL = 20;

/**
 * [T1] Bumped whenever the AST extractor or symbol schema changes. A mismatch
 * with `repo_index_state.indexer_version` forces a full reindex.
 *
 * v2 (T3): graph + decl_file resolution + file_rank + repo-map landed, so every
 * T2 `partial` index must be rebuilt to gain the rank-driven data.
 * v3: the graph sees imports between workspace packages. A resync on an unchanged
 * commit does nothing, so without the bump existing indexes keep the old graph.
 * v4: `decl_file` is found through re-exports, and `export default name` marks the
 * symbol as exported.
 */
export const INDEXER_VERSION = 4;

// --- [T2] Full-index limits (documented now, enforced in the pipeline) ------
export const MAX_INDEXED_FILES = 5000;
export const MAX_FILE_SIZE = 400 * 1024; // 400 KB
export const MAX_PARSE_MS_PER_FILE = 2000;
/**
 * Soft budget, compared only while files are queued, so it does not limit the
 * parsing (see pipeline/full.ts). The hard limit is the job's, in service.ts.
 */
export const INDEX_SOFT_BUDGET_MS = 110_000;

// --- [T3] Graph / hotness / repo-map ---------------------------------------
export const BFS_DEPTH = 2;
export const HOTNESS_WINDOW_DAYS = 180;
export const DEFAULT_REPO_MAP_TOKEN_BUDGET = 1500;
