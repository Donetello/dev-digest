/**
 * Which source files the code-intelligence stack understands, and how it trims
 * what it extracts. Shared by the parser/graph adapters and the repo-intel
 * indexer, so it lives below both.
 */

/** Files we parse (and walk, and build the import graph over). */
export const SUPPORTED_EXT = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'] as const;

/** Signatures are trimmed to this many chars in the parse phase (cache stability). */
export const MAX_SIGNATURE_CHARS = 120;
