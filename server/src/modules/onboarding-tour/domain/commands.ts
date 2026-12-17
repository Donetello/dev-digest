import { JS_TS, LANGUAGE_ORDER, byPath, inTree, isSupporting, languageCounts } from './tree.js';

/**
 * Commands and stack of the tour (F-5, F-6), from files at the root only. Pure functions; every name
 * that comes from the repository is checked before it can stand in a command (AC-27).
 */

/** A compose service as the domain needs it (the platform's `ComposeService`, declared again here on purpose). */
export interface ComposeService {
  name: string;
  hasImage: boolean;
  hasBuild: boolean;
  dependsOn: string[];
}

export interface CommandInput {
  paths: string[];
  mainLanguage: string | null;
  /** Text of the root files named by `rootFilesToRead`, by path. */
  files: Map<string, string>;
  services: ComposeService[];
}

export interface PackageInfo {
  scripts: Record<string, string>;
  main: string | null;
  module: string | null;
  /** Files named by `bin`, as written. */
  bin: string[];
  /** Names of `dependencies` and `devDependencies`. */
  dependencies: string[];
}

export const ENV_EXAMPLE_FILES = ['.env.example', '.env.sample', '.env.template'] as const;
export const COMPOSE_FILES = ['docker-compose.yml', 'docker-compose.yaml', 'compose.yml', 'compose.yaml'] as const;
const START_SCRIPTS = ['dev', 'start', 'serve'] as const;
const MAX_ENV_NAMES = 5;

/** AC-27: only these characters, and no leading `-`. */
const SAFE_NAME = /^[A-Za-z0-9._][A-Za-z0-9._-]*$/;
const ENV_NAME = /^[A-Za-z0-9_]+$/;

export function isSafeName(name: string): boolean {
  return SAFE_NAME.test(name);
}

const isRoot = (path: string): boolean => !path.includes('/');

function rootNames(paths: readonly string[]): Set<string> {
  return new Set(paths.filter((p) => isRoot(p) && inTree(p)));
}

/** The root README: `README.md` first, then any other `README*`, by path. */
export function rootReadme(paths: readonly string[]): string | null {
  const readmes = [...rootNames(paths)].filter((p) => /^readme(\.|$)/i.test(p)).sort(byPath);
  return readmes.find((p) => p === 'README.md') ?? readmes[0] ?? null;
}

/** The root files whose text the facts need (they are small and are read from the commit). */
export function rootFilesToRead(paths: readonly string[]): string[] {
  const names = rootNames(paths);
  const wanted = ['package.json', '.gitignore', ...ENV_EXAMPLE_FILES, ...COMPOSE_FILES].filter((n) => names.has(n));
  const readme = rootReadme(paths);
  return readme ? [...wanted, readme] : wanted;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

/** The parts of a root `package.json` that the tour uses; never throws, anything unreadable is empty. */
export function parsePackageJson(text: string): PackageInfo {
  const empty: PackageInfo = { scripts: {}, main: null, module: null, bin: [], dependencies: [] };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return empty;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return empty;
  const obj = data as Record<string, unknown>;
  const scripts: Record<string, string> = {};
  if (typeof obj.scripts === 'object' && obj.scripts !== null && !Array.isArray(obj.scripts)) {
    for (const [name, value] of Object.entries(obj.scripts)) {
      if (typeof value === 'string' && name !== '__proto__') scripts[name] = value;
    }
  }
  const names = (value: unknown): string[] =>
    typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.keys(value) : [];
  let bin: string[] = [];
  if (typeof obj.bin === 'string') bin = [obj.bin];
  else if (typeof obj.bin === 'object' && obj.bin !== null && !Array.isArray(obj.bin)) bin = stringList(Object.values(obj.bin));
  return {
    scripts,
    main: typeof obj.main === 'string' && obj.main.length > 0 ? obj.main : null,
    module: typeof obj.module === 'string' && obj.module.length > 0 ? obj.module : null,
    bin,
    dependencies: [...new Set([...names(obj.dependencies), ...names(obj.devDependencies)])],
  };
}

/** AC-28: only the names of the variables; a value is never read into the result. */
export function envNames(text: string): string[] {
  const names: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    if (/^export\s/.test(line)) line = line.slice('export'.length).trim();
    const eq = line.indexOf('=');
    const name = (eq < 0 ? line : line.slice(0, eq)).trim();
    if (ENV_NAME.test(name) && !names.includes(name)) names.push(name);
  }
  return names;
}

/** What a package manager is called and how it runs a script. */
function packageManager(names: Set<string>): { install: string; run: (script: string) => string; tool: string } {
  if (names.has('pnpm-lock.yaml')) return { install: 'pnpm install', run: (s) => `pnpm ${s}`, tool: 'pnpm' };
  if (names.has('yarn.lock')) return { install: 'yarn install', run: (s) => `yarn ${s}`, tool: 'Yarn' };
  if (names.has('bun.lock') || names.has('bun.lockb')) return { install: 'bun install', run: (s) => `bun run ${s}`, tool: 'Bun' };
  return { install: 'npm install', run: (s) => `npm run ${s}`, tool: 'npm' };
}

interface InstallMatch {
  command: string;
  manifest: string;
  tool: string;
}

interface InstallRule {
  languages: readonly string[];
  detect(names: Set<string>): InstallMatch | null;
}

const firstOf = (names: Set<string>, candidates: readonly string[]): string | undefined => candidates.find((c) => names.has(c));
const firstWithSuffix = (names: Set<string>, suffixes: readonly string[]): string | undefined =>
  [...names].filter((n) => suffixes.some((s) => n.endsWith(s))).sort(byPath)[0];

/** F-6 step 1, in the order of the table. */
const INSTALL_RULES: readonly InstallRule[] = [
  {
    languages: [JS_TS],
    detect(names) {
      if (!names.has('package.json')) return null;
      const pm = packageManager(names);
      return { command: pm.install, manifest: 'package.json', tool: pm.tool };
    },
  },
  {
    languages: ['Python'],
    detect(names) {
      const pyproject = names.has('pyproject.toml') ? 'pyproject.toml' : null;
      if (names.has('uv.lock')) return { command: 'uv sync', manifest: pyproject ?? 'uv.lock', tool: 'uv' };
      if (names.has('poetry.lock')) return { command: 'poetry install', manifest: pyproject ?? 'poetry.lock', tool: 'Poetry' };
      if (names.has('requirements.txt')) return { command: 'pip install -r requirements.txt', manifest: 'requirements.txt', tool: 'pip' };
      if (pyproject) return { command: 'pip install -e .', manifest: pyproject, tool: 'pip' };
      return null;
    },
  },
  { languages: ['Go'], detect: (n) => (n.has('go.mod') ? { command: 'go mod download', manifest: 'go.mod', tool: 'Go modules' } : null) },
  { languages: ['Rust'], detect: (n) => (n.has('Cargo.toml') ? { command: 'cargo build', manifest: 'Cargo.toml', tool: 'Cargo' } : null) },
  { languages: ['Ruby'], detect: (n) => (n.has('Gemfile') ? { command: 'bundle install', manifest: 'Gemfile', tool: 'Bundler' } : null) },
  { languages: ['PHP'], detect: (n) => (n.has('composer.json') ? { command: 'composer install', manifest: 'composer.json', tool: 'Composer' } : null) },
  { languages: ['Java', 'Kotlin'], detect: (n) => (n.has('pom.xml') ? { command: 'mvn install', manifest: 'pom.xml', tool: 'Maven' } : null) },
  {
    languages: ['Java', 'Kotlin'],
    detect(names) {
      if (!names.has('gradlew')) return null;
      const manifest = firstOf(names, ['build.gradle', 'build.gradle.kts']) ?? 'gradlew';
      return { command: './gradlew build', manifest, tool: 'Gradle' };
    },
  },
  {
    languages: ['C#'],
    detect(names) {
      const manifest = firstWithSuffix(names, ['.sln', '.csproj']);
      return manifest ? { command: 'dotnet restore', manifest, tool: '.NET' } : null;
    },
  },
];

/** F-6 step 1: by the main language, otherwise the first match of the table. */
function installMatch(paths: readonly string[], mainLanguage: string | null): InstallMatch | null {
  const names = rootNames(paths);
  if (mainLanguage) {
    for (const rule of INSTALL_RULES) {
      if (!rule.languages.includes(mainLanguage)) continue;
      const match = rule.detect(names);
      if (match) return match;
    }
  }
  for (const rule of INSTALL_RULES) {
    const match = rule.detect(names);
    if (match) return match;
  }
  return null;
}

/** The manifest of the install step (A-21): the root file that tells what the project depends on, or null. */
export function manifestPath(paths: readonly string[], mainLanguage: string | null): string | null {
  return installMatch(paths, mainLanguage)?.manifest ?? null;
}

function envComment(names: string[]): string | null {
  if (names.length === 0) return null;
  const shown = names.slice(0, MAX_ENV_NAMES).join(', ');
  const rest = names.length - MAX_ENV_NAMES;
  return rest > 0 ? `set ${shown} and ${rest} more` : `set ${shown}`;
}

/** F-6: the commands in their order, each at most once. */
export function runSteps(input: CommandInput): { command: string; comment: string | null }[] {
  const names = rootNames(input.paths);
  const steps: { command: string; comment: string | null }[] = [];
  const add = (command: string, comment: string | null): void => {
    if (!steps.some((s) => s.command === command)) steps.push({ command, comment });
  };

  const install = installMatch(input.paths, input.mainLanguage);
  if (install) add(install.command, null);

  const envFile = firstOf(names, ENV_EXAMPLE_FILES);
  if (envFile) add(`cp ${envFile} .env`, envComment(envNames(input.files.get(envFile) ?? '')));

  const serviceNames = input.services.filter((s) => s.hasImage && !s.hasBuild && isSafeName(s.name)).map((s) => s.name);
  if (serviceNames.length > 0) add(`docker compose up -d ${[...new Set(serviceNames)].join(' ')}`, null);

  if (names.has('package.json')) {
    const scripts = parsePackageJson(input.files.get('package.json') ?? '').scripts;
    const script = START_SCRIPTS.find((s) => Object.hasOwn(scripts, s));
    if (script) add(packageManager(names).run(script), null);
  } else if (names.has('manage.py')) add('python manage.py runserver', null);
  else if (names.has('main.go')) add('go run .', null);
  else if (input.paths.includes('src/main.rs')) add('cargo run', null);

  return steps;
}

/** `dependencies` names of F-5, with the name shown in the stack, in the order of the spec. */
const FRAMEWORKS: readonly { label: string; packages: readonly string[] }[] = [
  { label: 'Next.js', packages: ['next'] },
  { label: 'React', packages: ['react'] },
  { label: 'Vue', packages: ['vue'] },
  { label: 'Angular', packages: ['@angular/core'] },
  { label: 'Svelte', packages: ['svelte'] },
  { label: 'Express', packages: ['express'] },
  { label: 'Fastify', packages: ['fastify'] },
  { label: 'NestJS', packages: ['@nestjs/core'] },
  { label: 'Koa', packages: ['koa'] },
  { label: 'Hono', packages: ['hono'] },
  { label: 'Electron', packages: ['electron'] },
  { label: 'Prisma', packages: ['prisma', '@prisma/client'] },
  { label: 'Drizzle', packages: ['drizzle-orm'] },
  { label: 'Vitest', packages: ['vitest'] },
  { label: 'Jest', packages: ['jest'] },
];

/** F-5: up to 3 languages with at least 10% of the known source files; the tool; the frameworks; the compose services. */
export function stackOf(input: CommandInput): string[] {
  const stack: string[] = [];
  const counts = languageCounts(input.paths.filter((p) => !isSupporting(p)));
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  const languages = LANGUAGE_ORDER.filter((name) => (counts.get(name) ?? 0) * 10 >= total && (counts.get(name) ?? 0) > 0)
    .sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || LANGUAGE_ORDER.indexOf(a) - LANGUAGE_ORDER.indexOf(b))
    .slice(0, 3);
  stack.push(...languages);

  const tool = installMatch(input.paths, input.mainLanguage)?.tool;
  if (tool) stack.push(tool);

  const text = input.files.get('package.json');
  if (text !== undefined && rootNames(input.paths).has('package.json')) {
    const deps = new Set(parsePackageJson(text).dependencies);
    for (const f of FRAMEWORKS) if (f.packages.some((p) => deps.has(p))) stack.push(f.label);
  }

  for (const service of input.services) stack.push(service.name);
  return [...new Set(stack)];
}
