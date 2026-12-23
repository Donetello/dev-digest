import type { CiExportSettings } from './types.js';

export const WORKFLOW_VERSION = 1;

const TRIGGER_ORDER = ['opened', 'synchronize', 'reopened'] as const;

// Pinned to the commit of the release tag (`git ls-remote --tags`), never to the tag itself.
const CHECKOUT = 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1';
const UPLOAD_ARTIFACT = 'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2';

/**
 * The review workflow. Only `pull_request`, never the privileged target trigger;
 * no `${{ }}` inside `run`, so no pull request data becomes a command.
 */
export function generateWorkflow(settings: CiExportSettings): string {
  const types = TRIGGER_ORDER.filter((t) => settings.triggers.includes(t)).join(', ');
  const lines = [
    `# devdigest-workflow: v${WORKFLOW_VERSION}`,
    'name: DevDigest Review',
    'on:',
    '  pull_request:',
    `    types: [${types}]`,
    'permissions:',
    '  contents: read',
    ...(settings.post_as === 'none' ? [] : ['  pull-requests: write']),
    'jobs:',
    '  devdigest-review:',
    '    runs-on: ubuntu-latest',
    '    timeout-minutes: 15',
    '    steps:',
    '      # Runner, agents and skills come from the base branch; the pull request is data only.',
    `      - uses: ${CHECKOUT}`,
    '        with:',
    '          ref: ${{ github.event.pull_request.base.ref }}',
    '          sparse-checkout: .devdigest',
    '          persist-credentials: false',
    '      - name: Review',
    '        run: |',
    // Green only for the pull request that installs it: elsewhere a missing runner would pass the gate.
    '          if [ ! -f .devdigest/runner/index.cjs ]; then',
    '            if [ "$BASE_REF" = "$DEFAULT_BRANCH" ]; then',
    '              echo "::notice::DevDigest is not installed in the base branch yet"',
    '              exit 0',
    '            fi',
    '            echo "::error::DevDigest is not installed in the base branch of this pull request"',
    '            exit 1',
    '          fi',
    '          node .devdigest/runner/index.cjs',
    '        env:',
    '          BASE_REF: ${{ github.event.pull_request.base.ref }}',
    '          DEFAULT_BRANCH: ${{ github.event.repository.default_branch }}',
    '          OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}',
    '          GITHUB_TOKEN: ${{ github.token }}',
    `          DEVDIGEST_POST_AS: ${settings.post_as}`,
    `      - uses: ${UPLOAD_ARTIFACT}`,
    '        if: always()',
    '        with:',
    '          name: devdigest-result',
    '          path: devdigest-result.json',
    '          if-no-files-found: ignore',
  ];
  return `${lines.join('\n')}\n`;
}
