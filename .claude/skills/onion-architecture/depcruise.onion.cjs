/**
 * Onion Architecture layer rules for the backend (`server/` + `reviewer-core/`).
 * Run through `scripts/check-layers.mjs`. Never edit a rule to make a violation
 * disappear — move the code to the ring it belongs to.
 *
 * Complements `server/eslint.config.mjs` (`pnpm lint`), which already forbids:
 * platform/adapters/db -> modules or the composition root, module -> sibling
 * module, module -> adapters. Those rules are NOT repeated here.
 *
 * Rings (dependencies point inward only):
 *   presentation   modules/<name>/routes.ts, schemas.ts
 *   application    modules/<name>/service.ts, ports.ts, other use-case files; platform/ports.ts
 *   domain         modules/<name>/domain.ts | domain/**, reviewer-core
 *   infrastructure modules/<name>/repository.ts | repository/**, adapters/**, db/**
 *   composition root: container.ts, app.ts, server.ts, modules/index.ts
 */
const MODULE = '^src/modules/[^/]+/';
const DOMAIN = '^src/modules/[^/]+/domain(\\.ts$|/)';
const REPOSITORY = '^src/modules/[^/]+/repository(\\.ts$|/)';
const ROUTES = '^src/modules/[^/]+/routes\\.ts$';
const SHARED = '^src/modules/_shared/';
const CORE = '^\\.\\./reviewer-core/src/';
const NPM = ['npm', 'npm-dev', 'npm-optional', 'npm-peer'];

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'domain-is-pure',
      severity: 'error',
      comment:
        'Domain imports nothing from outer rings: no adapters, db, container, nor routes/service/repository/ports of any module.',
      from: { path: DOMAIN },
      to: {
        path: '^src/(adapters|db)/|^src/container\\.ts$|^src/modules/[^/]+/(routes|service|repository|ports)',
      },
    },
    {
      name: 'domain-no-frameworks',
      severity: 'error',
      comment: 'Domain may use zod only; no fastify, drizzle, SDKs or other npm packages.',
      from: { path: DOMAIN },
      to: { dependencyTypes: NPM, pathNot: 'node_modules/zod/' },
    },
    {
      name: 'only-repository-touches-db',
      severity: 'error',
      comment:
        'drizzle-orm, postgres and src/db/** are infrastructure. Inside a module only repository.ts (or repository/**) may import them — type imports included.',
      from: { path: MODULE, pathNot: REPOSITORY },
      to: { path: 'node_modules/(drizzle-orm|postgres)/|^src/db/' },
    },
    {
      name: 'fastify-stays-in-presentation',
      severity: 'error',
      comment: 'Only routes.ts and modules/_shared may import fastify. Services receive plain values and a narrow logger type.',
      from: { path: MODULE, pathNot: `${ROUTES}|${SHARED}` },
      to: { path: 'node_modules/(fastify|@fastify|fastify-[^/]+)/' },
    },
    {
      name: 'container-is-not-a-service-locator',
      severity: 'error',
      comment:
        'Only routes.ts (and a module index.ts plugin) may see the Container. A service declares a narrow `<Name>Deps` interface instead.',
      from: { path: MODULE, pathNot: `${ROUTES}|^src/modules/[^/]+/index\\.ts$|${SHARED}` },
      to: { path: '^src/container\\.ts$' },
    },
    {
      name: 'routes-call-services-only',
      severity: 'error',
      comment: 'A route handler talks to the application layer (service), never to a repository.',
      from: { path: ROUTES },
      to: { path: REPOSITORY },
    },
    {
      name: 'application-does-not-import-repository',
      severity: 'error',
      comment:
        'service.ts and other use-case files depend on the port in ports.ts, never on repository.ts — not even for a type. The container wires the implementation.',
      from: { path: MODULE, pathNot: REPOSITORY + '|' + ROUTES + '|^src/modules/[^/]+/index\.ts$' },
      to: { path: REPOSITORY },
    },
    {
      name: 'schemas-are-presentation',
      severity: 'error',
      comment:
        'schemas.ts holds HTTP request/response schemas and DTO mappers. Only routes.ts imports it; services return domain types.',
      from: { path: MODULE, pathNot: ROUTES + '|^src/modules/[^/]+/schemas\.ts$' },
      to: { path: '^src/modules/[^/]+/schemas\.ts$' },
    },
    {
      name: 'core-is-pure',
      severity: 'error',
      comment: 'reviewer-core is the innermost ring: zod only, no SDKs.',
      from: { path: CORE },
      to: { dependencyTypes: NPM, pathNot: 'node_modules/zod/' },
    },
    {
      name: 'core-no-io',
      severity: 'error',
      comment: 'reviewer-core does no I/O of its own and never imports server code.',
      from: { path: CORE },
      to: { path: '^(node:)?(fs|child_process|net|http|https|dgram|worker_threads)(/|$)|^src/' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '^src/vendor/|\\.test\\.ts$' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types', 'typings'],
    },
  },
};
