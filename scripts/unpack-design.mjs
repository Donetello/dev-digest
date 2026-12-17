// Unpacks a standalone design bundle ("DevDigest Design (standalone).html") into readable sources, so that the
// spec-creator agent can read the screens as text. Nothing from the bundle is run.
//   node scripts/unpack-design.mjs "<bundle>.html" <new or empty output folder>
// Use a folder outside the repository: the design is not committed, specs refer to it by file and screen name.
// Writes template.html, one file per design source (named after its first comment, e.g. screen_dashboard.jsx) and
// index.md with the artboards. Fonts and the libraries (React, Babel) are skipped.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';

function fail(msg) {
  console.error(`unpack-design: ${msg}`);
  process.exit(1);
}

const [bundle, out] = process.argv.slice(2);
if (!bundle || !out) fail('usage: node scripts/unpack-design.mjs "<bundle>.html" <output folder>');
if (!existsSync(bundle)) fail(`no such file: ${bundle}`);
const dir = resolve(out);
if (existsSync(dir) && readdirSync(dir).length) fail(`the output folder is not empty: ${dir}`);

const html = readFileSync(bundle, 'utf8');
const section = (name) => {
  const m = html.match(new RegExp(`<script[^>]*type="__bundler/${name}"[^>]*>([\\s\\S]*?)</script>`));
  if (!m) fail(`"${bundle}" has no __bundler/${name} block - not a standalone design bundle.`);
  return JSON.parse(m[1]);
};
const manifest = section('manifest');
const template = section('template');

const sources = [];
const skipped = [];
for (const [id, entry] of Object.entries(manifest)) {
  const raw = Buffer.from(entry.data, 'base64');
  const text = /javascript|jsx|css|html|json|svg/.test(entry.mime)
    ? (entry.compressed ? gunzipSync(raw) : raw).toString('utf8')
    : null;
  // Design sources name themselves in a comment at the top; only a plain file name is accepted as an output name.
  const name = text?.slice(0, 200).match(/(?:\/\*|\/\/)\s*([A-Za-z0-9_-]+\.(?:jsx?|tsx?|css))\b/)?.[1];
  if (name && !sources.some((s) => s.name === name)) sources.push({ name, text });
  else skipped.push(`${id} (${entry.mime})`);
}
if (!sources.length) fail('no named design sources found in the bundle.');
sources.sort((a, b) => a.name.localeCompare(b.name));

const everything = [template, ...sources.map((s) => s.text)].join('\n');
const artboards = [...everything.matchAll(/<DCArtboard\b[^>]*?\bid="([^"]+)"[^>]*?\blabel="([^"]+)"/g)];

mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'template.html'), template);
for (const s of sources) writeFileSync(join(dir, s.name), s.text);
writeFileSync(
  join(dir, 'index.md'),
  [
    '# Unpacked design',
    '',
    `Source: ${resolve(bundle)}`,
    `SHA-256: ${createHash('sha256').update(html).digest('hex')}`,
    '',
    '## Artboards (id - label), composed in template.html',
    ...artboards.map((m) => `- \`${m[1]}\` - ${m[2]}`),
    '',
    '## Sources',
    ...sources.map((s) => `- \`${s.name}\` (${s.text.split('\n').length} lines)`),
    '',
  ].join('\n'),
);
console.log(`unpack-design: ${sources.length} sources, ${artboards.length} artboards -> ${dir}`);
console.log(`skipped (fonts, libraries): ${skipped.length}`);
