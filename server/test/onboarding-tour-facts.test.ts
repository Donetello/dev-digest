import { describe, it, expect } from 'vitest';
import {
  byPath,
  coverage,
  inTree,
  isSupporting,
  languageOf,
  mainLanguage,
  JS_TS,
} from '../src/modules/onboarding-tour/domain/tree.js';
import {
  envNames,
  manifestPath,
  parsePackageJson,
  rootFilesToRead,
  runSteps,
  stackOf,
  type ComposeService,
} from '../src/modules/onboarding-tour/domain/commands.js';

/** F-1 to F-6: the tree, the language, the commands and the stack. */

const svc = (name: string, over: Partial<ComposeService> = {}): ComposeService => ({
  name,
  hasImage: true,
  hasBuild: false,
  dependsOn: [],
  ...over,
});

const input = (paths: string[], extra: { files?: Record<string, string>; services?: ComposeService[]; lang?: string | null } = {}) => ({
  paths,
  mainLanguage: extra.lang === undefined ? mainLanguage(paths) : extra.lang,
  files: new Map(Object.entries(extra.files ?? {})),
  services: extra.services ?? [],
});

describe('tree (F-1, F-2, F-3, F-4)', () => {
  it('leaves out the excluded folders at any depth', () => {
    for (const dir of ['node_modules', 'dist', 'build', 'coverage', '.next', 'out', 'vendor', '.git']) {
      expect(inTree(`${dir}/a.ts`)).toBe(false);
      expect(inTree(`pkg/${dir}/a.ts`)).toBe(false);
    }
    expect(inTree('src/build.ts')).toBe(true);
    expect(inTree('src/outer/a.ts')).toBe(true);
  });

  it('knows supporting files', () => {
    for (const p of ['test/a.ts', 'src/__tests__/a.ts', 'docs/a.ts', 'x/e2e/a.ts', 'a/migrations/1.ts', 'a/generated/g.ts', 'src/a.test.ts', 'src/a.spec.ts', 'src/types.d.ts', 'vite.config.ts', 'a.stories.tsx', 'test_a.py', 'a_test.go']) {
      expect(isSupporting(p), p).toBe(true);
    }
    for (const p of ['src/a.ts', 'src/latest.ts', 'src/contest.ts', 'src/testing/a.ts', 'src/protest.py']) {
      expect(isSupporting(p), p).toBe(false);
    }
  });

  it('maps extensions to languages', () => {
    expect(languageOf('a/b.tsx')).toBe(JS_TS);
    expect(languageOf('a.MJS')).toBe(JS_TS);
    expect(languageOf('a.py')).toBe('Python');
    expect(languageOf('a.hpp')).toBe('C/C++');
    expect(languageOf('README.md')).toBeNull();
    expect(languageOf('Makefile')).toBeNull();
  });

  it('main language: the most files, supporting files not counted; a tie goes to the earlier one; none without a known file', () => {
    expect(mainLanguage(['a.py', 'b.py', 'c.ts', 'test/x.ts', 'test/y.ts', 'test/z.ts'])).toBe('Python');
    expect(mainLanguage(['a.py', 'b.ts'])).toBe(JS_TS);
    expect(mainLanguage(['a.go', 'b.rs'])).toBe('Go');
    expect(mainLanguage(['README.md', 'LICENSE'])).toBeNull();
  });

  it('coverage: 5,003 JS/TS files and 5,000 ranked -> 5,000 of 5,003', () => {
    const paths = Array.from({ length: 5003 }, (_, i) => `a/f${i}.ts`).concat(['a/x.py', 'node_modules/p/i.js']);
    const ranked = paths.slice(0, 5000);
    expect(coverage(paths, ranked)).toEqual({ indexed: 5000, total: 5003 });
  });

  it('byPath sorts by code unit', () => {
    expect(['b', 'B', 'a', 'Z'].sort(byPath)).toEqual(['B', 'Z', 'a', 'b']);
  });
});

describe('envNames (AC-28)', () => {
  it('keeps only names, never a value', () => {
    expect(envNames('API_KEY=abc123\nexport DB_URL = postgres://u:p@h/db\n# C=1\n\nEMPTY=\nBARE\nbad-name=1\n')).toEqual(['API_KEY', 'DB_URL', 'EMPTY', 'BARE']);
    expect(JSON.stringify(envNames('API_KEY=abc123'))).not.toContain('abc123');
  });
});

describe('parsePackageJson', () => {
  it('never throws', () => {
    for (const text of ['', '{', 'null', '[]', '"x"', '{"scripts":5,"bin":[1]}']) {
      const info = parsePackageJson(text);
      expect(info.scripts).toEqual({});
      expect(info.bin).toEqual([]);
    }
  });

  it('reads scripts, main, module, bin and the dependency names', () => {
    const info = parsePackageJson(
      JSON.stringify({ main: 'lib/app', module: 'esm.js', bin: { a: 'bin/a.js', b: 'bin/b.js' }, scripts: { dev: 'x', bad: 1 }, dependencies: { react: '1' }, devDependencies: { vitest: '1' } }),
    );
    expect(info).toEqual({ scripts: { dev: 'x' }, main: 'lib/app', module: 'esm.js', bin: ['bin/a.js', 'bin/b.js'], dependencies: ['react', 'vitest'] });
    expect(parsePackageJson('{"bin":"cli.js"}').bin).toEqual(['cli.js']);
  });
});

describe('runSteps (F-6, AC-26, AC-27)', () => {
  it('pnpm-lock, .env.example, compose with postgres and redis, script dev -> four commands in order', () => {
    const steps = runSteps(
      input(['package.json', 'pnpm-lock.yaml', '.env.example', 'docker-compose.yml', 'src/a.ts'], {
        files: { 'package.json': '{"scripts":{"dev":"x"}}', '.env.example': 'API_KEY=abc123\nDB=1\n' },
        services: [svc('postgres'), svc('redis')],
      }),
    );
    expect(steps.map((s) => s.command)).toEqual(['pnpm install', 'cp .env.example .env', 'docker compose up -d postgres redis', 'pnpm dev']);
    expect(steps[1]?.comment).toBe('set API_KEY, DB');
    expect(JSON.stringify(steps)).not.toContain('abc123');
  });

  it.each([
    [['package.json', 'yarn.lock'], 'yarn install', 'yarn dev'],
    [['package.json', 'bun.lockb'], 'bun install', 'bun run dev'],
    [['package.json', 'bun.lock'], 'bun install', 'bun run dev'],
    [['package.json', 'package-lock.json'], 'npm install', 'npm run dev'],
  ])('install by lock file %j', (paths, install, start) => {
    const steps = runSteps(input(paths, { files: { 'package.json': '{"scripts":{"dev":"x"}}' }, lang: JS_TS }));
    expect(steps.map((s) => s.command)).toEqual([install, start]);
  });

  it.each([
    [['uv.lock', 'pyproject.toml'], 'uv sync'],
    [['poetry.lock', 'pyproject.toml'], 'poetry install'],
    [['requirements.txt'], 'pip install -r requirements.txt'],
    [['pyproject.toml'], 'pip install -e .'],
    [['go.mod'], 'go mod download'],
    [['Cargo.toml'], 'cargo build'],
    [['Gemfile'], 'bundle install'],
    [['composer.json'], 'composer install'],
    [['pom.xml'], 'mvn install'],
    [['gradlew'], './gradlew build'],
    [['App.sln'], 'dotnet restore'],
    [['App.csproj'], 'dotnet restore'],
  ])('install by %j -> %s', (paths, install) => {
    expect(runSteps(input(paths, { lang: null }))[0]?.command).toBe(install);
  });

  it('start without package.json: manage.py, main.go, src/main.rs', () => {
    expect(runSteps(input(['manage.py', 'requirements.txt'])).map((s) => s.command)).toEqual(['pip install -r requirements.txt', 'python manage.py runserver']);
    expect(runSteps(input(['go.mod', 'main.go'])).map((s) => s.command)).toEqual(['go mod download', 'go run .']);
    expect(runSteps(input(['Cargo.toml', 'src/main.rs'])).map((s) => s.command)).toEqual(['cargo build', 'cargo run']);
  });

  it('only the first of dev, start, serve; none when the package has no such script (EC-16)', () => {
    const paths = ['package.json'];
    expect(runSteps(input(paths, { files: { 'package.json': '{"scripts":{"serve":"a","start":"b"}}' } })).map((s) => s.command)).toEqual(['npm install', 'npm run start']);
    expect(runSteps(input(paths, { files: { 'package.json': '{"scripts":{"build":"a"}}' } })).map((s) => s.command)).toEqual(['npm install']);
  });

  it('a broken package.json keeps the install command and makes no start command', () => {
    expect(runSteps(input(['package.json'], { files: { 'package.json': '{ nope' } })).map((s) => s.command)).toEqual(['npm install']);
  });

  it('a main language without its manifest -> the first match of the list', () => {
    expect(runSteps(input(['go.mod', 'a.py', 'b.py'], { lang: 'Python' }))[0]?.command).toBe('go mod download');
    expect(manifestPath(['go.mod'], 'Python')).toBe('go.mod');
    expect(manifestPath(['README.md'], 'Python')).toBeNull();
  });

  it('the main language decides between two manifests', () => {
    const paths = ['package.json', 'pyproject.toml', 'a.py'];
    expect(runSteps(input(paths, { lang: 'Python' }))[0]?.command).toBe('pip install -e .');
    expect(runSteps(input(paths, { lang: JS_TS }))[0]?.command).toBe('npm install');
  });

  it('manifest path (A-21): pyproject.toml for uv.lock, build.gradle for gradlew', () => {
    expect(manifestPath(['uv.lock', 'pyproject.toml'], 'Python')).toBe('pyproject.toml');
    expect(manifestPath(['poetry.lock', 'pyproject.toml'], 'Python')).toBe('pyproject.toml');
    expect(manifestPath(['gradlew', 'build.gradle.kts'], 'Kotlin')).toBe('build.gradle.kts');
    expect(manifestPath(['gradlew'], 'Java')).toBe('gradlew');
    expect(manifestPath(['package.json'], JS_TS)).toBe('package.json');
  });

  it('environment: up to 5 names, then "and {n} more"; 7 variables', () => {
    const text = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((n) => `${n}=1`).join('\n');
    const steps = runSteps(input(['.env.sample'], { files: { '.env.sample': text } }));
    expect(steps[0]).toEqual({ command: 'cp .env.sample .env', comment: 'set A, B, C, D, E and 2 more' });
    expect(runSteps(input(['.env.template'], { files: { '.env.template': 'A=1\nB=2' } }))[0]?.comment).toBe('set A, B');
    expect(runSteps(input(['.env.example'], { files: { '.env.example': '# nothing' } }))[0]?.comment).toBeNull();
  });

  it('services: only an image without an own build; a name with other characters is left out (AC-27)', () => {
    const services = [svc('db; rm -rf ~'), svc('redis'), svc('-d'), svc('app', { hasBuild: true }), svc('both', { hasBuild: true }), svc('cache.v2_x-1')];
    const cmd = runSteps(input(['docker-compose.yml'], { services })).map((s) => s.command);
    expect(cmd).toEqual(['docker compose up -d redis cache.v2_x-1']);
  });

  it('every service name refused -> no docker command', () => {
    const services = [svc('a b'), svc('-d'), svc('x$(y)'), svc('')];
    expect(runSteps(input(['compose.yml'], { services }))).toEqual([]);
  });

  it('only root files count', () => {
    expect(runSteps(input(['sub/package.json', 'sub/.env.example', 'sub/yarn.lock']))).toEqual([]);
  });
});

describe('stackOf (F-5, A-5)', () => {
  it('shares of 9% and 10%: 10% is in, 9% is out', () => {
    const ts = Array.from({ length: 90 }, (_, i) => `a${i}.ts`);
    const py10 = Array.from({ length: 10 }, (_, i) => `p${i}.py`);
    expect(stackOf(input([...ts, ...py10]))).toEqual([JS_TS, 'Python']);
    const ts91 = Array.from({ length: 91 }, (_, i) => `a${i}.ts`);
    const py9 = Array.from({ length: 9 }, (_, i) => `p${i}.py`);
    expect(stackOf(input([...ts91, ...py9]))).toEqual([JS_TS]);
  });

  it('supporting files are not counted; at most 3 languages, the biggest first', () => {
    const paths = ['a.py', 'b.py', 'c.py', 'a.go', 'b.go', 'a.rs', 'a.rb', 'test/x.ts', 'test/y.ts', 'test/z.ts'];
    expect(stackOf(input(paths))).toEqual(['Python', 'Go', 'Ruby']);
  });

  it('adds the tool, the frameworks of package.json in the order of the spec, and the service names', () => {
    const files = { 'package.json': JSON.stringify({ dependencies: { jest: '1', react: '1', next: '1', left: '1' }, devDependencies: { vitest: '1' } }) };
    const stack = stackOf(input(['package.json', 'pnpm-lock.yaml', 'a.ts'], { files, services: [svc('postgres')] }));
    expect(stack).toEqual([JS_TS, 'pnpm', 'Next.js', 'React', 'Vitest', 'Jest', 'postgres']);
  });
});

describe('F-6 gaps', () => {
  it('the start command of manage.py, main.go, src/main.rs is only for a root without package.json', () => {
    const withPkg = runSteps(input(['package.json', 'manage.py', 'requirements.txt', 'a.py'], { files: { 'package.json': '{"scripts":{"build":"x"}}' } }));
    expect(withPkg.map((s) => s.command)).not.toContain('python manage.py runserver');
  });

  it('a manage.py, main.go or src/main.rs below the root is no start command', () => {
    expect(runSteps(input(['sub/manage.py', 'sub/main.go', 'sub/src/main.rs'])).map((s) => s.command)).toEqual([]);
  });

  it('the environment comment names only letters, digits and underscore and holds no value (AC-28)', () => {
    const steps = runSteps(input(['.env.example'], { files: { '.env.example': 'API_KEY=abc123\nBAD NAME=1\nA.B=2\nOK_1=secret-value\n' } }));
    expect(steps).toEqual([{ command: 'cp .env.example .env', comment: 'set API_KEY, OK_1' }]);
  });

  it('every command at most once and in the order install, environment, services, start', () => {
    const steps = runSteps(
      input(['package.json', 'package-lock.json', '.env.sample', 'compose.yaml', 'a.ts'], {
        files: { 'package.json': '{"scripts":{"start":"x"}}', '.env.sample': 'A=1' },
        services: [svc('db')],
      }),
    );
    expect(steps.map((s) => s.command)).toEqual(['npm install', 'cp .env.sample .env', 'docker compose up -d db', 'npm run start']);
  });
});

describe('rootFilesToRead', () => {
  it('names the root files the facts need, never one in a subfolder or an excluded folder', () => {
    const paths = ['package.json', 'sub/package.json', '.env.example', '.env', 'compose.yaml', 'README.rst', 'README.md', '.gitignore', 'a.ts'];
    expect(rootFilesToRead(paths)).toEqual(['package.json', '.gitignore', '.env.example', 'compose.yaml', 'README.md']);
    expect(rootFilesToRead(['a.ts'])).toEqual([]);
  });
});
