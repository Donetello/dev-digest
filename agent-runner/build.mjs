// Bundles the runner into the single file DevDigest copies into a repository. Not minified: the owner reads the PR.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.dirname(fileURLToPath(import.meta.url));
const version = (dir) => JSON.parse(readFileSync(path.join(root, dir, 'package.json'), 'utf8')).version;

await build({
  absWorkingDir: root,
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.cjs',
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  tsconfig: 'tsconfig.json',
  // One zod for the runner, reviewer-core and the shared contracts.
  alias: { zod: './node_modules/zod' },
  define: {
    __RUNNER_VERSION__: JSON.stringify(version('.')),
    __DEPENDENCIES__: JSON.stringify({
      openai: version('../reviewer-core/node_modules/openai'),
      zod: version('node_modules/zod'),
      yaml: version('node_modules/yaml'),
    }),
  },
  logLevel: 'info',
});
