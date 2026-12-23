# agent-runner — рев'ю в GitHub Actions (`@devdigest/agent-runner`)

Читає `.devdigest/` цільового репозиторію, бере diff PR з GitHub API, рев'юить через `reviewer-core`, пише
`devdigest-result.json`, публікує рев'ю й задає exit code. Корінь проєкту: [../CLAUDE.md](../CLAUDE.md).

## Стек
TypeScript (ESM) · Zod · `yaml` · esbuild. **npm** (не pnpm). Бандл — для Node 20+.

## Команди
- `npm run typecheck` (потребує `npm ci` і в `../reviewer-core`) · `npm run build` → `dist/index.cjs`.
- Тестів немає (рішення власника для першої версії).

## Карта (`src/`)
`index.ts` — порядок кроків і exit code · `event.ts` · `manifests.ts` · `github.ts` · `review.ts` · `publish.ts` · `result.ts`

## Конвенції (не дефолтні)
- `dist/index.cjs` **закомічений**: DevDigest кладе саме його в цільовий репозиторій. Після зміни `src/`,
  `reviewer-core/src` чи `vendor/shared` — `npm run build` і комітити `dist` (CI перевіряє `git diff`).
- Вміст PR — лише дані: runner, manifest і skills беруться з base-гілки.
- Stdout і тексти помилок не містять тексту PR чи моделі, ключі з них прибираються.
- Контракти manifest і артефакта — `server/src/vendor/shared/contracts/eval-ci.ts`.
