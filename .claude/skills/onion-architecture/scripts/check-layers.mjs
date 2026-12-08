#!/usr/bin/env node
/**
 * Onion Architecture layer check for server/ + reviewer-core/.
 *
 *   node .claude/skills/onion-architecture/scripts/check-layers.mjs            # fail on NEW violations
 *   node .claude/skills/onion-architecture/scripts/check-layers.mjs --all      # list every violation, known ones too
 *   node .claude/skills/onion-architecture/scripts/check-layers.mjs --update-baseline
 *
 * Works from any cwd. Uses the dependency-cruiser already installed in server/.
 * Known violations live in ../known-violations.json (a ratchet: it may only
 * shrink — `--update-baseline` refuses to add entries).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const skillDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serverDir = path.resolve(skillDir, '../../../server');
const config = path.join(skillDir, 'depcruise.onion.cjs');
const baselineFile = path.join(skillDir, 'known-violations.json');
const cli = path.join(serverDir, 'node_modules/dependency-cruiser/bin/dependency-cruise.mjs');

const args = new Set(process.argv.slice(2));

if (!existsSync(cli)) {
  console.error(`dependency-cruiser is not installed. Run: cd server && pnpm install`);
  process.exit(2);
}

/** Run depcruise with JSON output and return the violation list. */
function cruise() {
  const res = spawnSync(
    process.execPath,
    [cli, 'src', '../reviewer-core/src', '--config', config, '--output-type', 'json'],
    { cwd: serverDir, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 },
  );
  if (!res.stdout) {
    console.error(res.stderr || 'dependency-cruiser produced no output');
    process.exit(2);
  }
  const out = JSON.parse(res.stdout);
  return out.summary.violations.map((v) => ({
    rule: v.rule.name,
    from: v.from,
    // pnpm paths carry a hash; keep only the package part so the baseline is stable.
    to: v.to.replace(/^.*node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?((?:@[^/]+\/)?[^/]+).*$/, 'npm:$1'),
  }));
}

const key = (v) => `${v.rule} | ${v.from} -> ${v.to}`;
const uniq = (list) => [...new Set(list.map(key))].sort();

const current = uniq(cruise());
const known = existsSync(baselineFile) ? JSON.parse(readFileSync(baselineFile, 'utf8')) : [];
const knownSet = new Set(known);

if (args.has('--update-baseline')) {
  const added = current.filter((k) => !knownSet.has(k));
  if (existsSync(baselineFile) && added.length > 0) {
    console.error('Refusing to add violations to the baseline. Fix these instead:');
    for (const k of added) console.error(`  ${k}`);
    process.exit(1);
  }
  writeFileSync(baselineFile, JSON.stringify(current, null, 2) + '\n');
  console.log(`Baseline written: ${current.length} known violation(s) (was ${known.length}).`);
  process.exit(0);
}

const fresh = current.filter((k) => !knownSet.has(k));
const fixed = known.filter((k) => !current.includes(k));

if (args.has('--all')) {
  console.log(`All violations (${current.length}):`);
  for (const k of current) console.log(`  ${knownSet.has(k) ? 'known' : 'NEW  '}  ${k}`);
}
if (fixed.length > 0) {
  console.log(`${fixed.length} known violation(s) no longer occur — shrink the baseline with --update-baseline:`);
  for (const k of fixed) console.log(`  ${k}`);
}
if (fresh.length > 0) {
  console.error(`\n${fresh.length} NEW layer violation(s):`);
  for (const k of fresh) console.error(`  ${k}`);
  console.error(`\nMove the code to the right ring (see references/layers.md). Do not edit the rules or the baseline.`);
  process.exit(1);
}
console.log(`Onion layers OK — 0 new violations (${current.length - fresh.length} known, tracked in known-violations.json).`);
