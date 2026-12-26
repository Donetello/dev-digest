/**
 * The unified-diff parser moved to @devdigest/reviewer-core (the shared review engine
 * consumed by both this server and the CI agent-runner). This file is a thin
 * re-export shim so existing `platform/diff-parser.js` importers keep working.
 */
export { parseUnifiedDiff } from '@devdigest/reviewer-core';
