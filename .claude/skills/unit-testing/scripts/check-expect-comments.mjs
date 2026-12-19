#!/usr/bin/env node
// Lists every statement that calls `expect(` without a comment on the line directly above it.
// Usage: node check-expect-comments.mjs <file.test.ts> [...more files]
// Exit code 1 when something is missing, 0 when every expect has its comment.
import fs from 'node:fs';

// A statement starts with `expect(`, `await expect(`, `return expect(` or `const x = [await] expect(`.
const STATEMENT = /^(?:await\s+|return\s+|(?:const|let|var)\s+[\w{}\[\],\s]+=\s*(?:await\s+)?)?expect\s*\(/;
const COMMENT_END = /^\/\/|\*\/$/;

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('Usage: node check-expect-comments.mjs <file.test.ts> [...more files]');
  process.exit(2);
}

let missing = 0;
for (const file of files) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((raw, i) => {
    const text = raw.trim();
    if (!STATEMENT.test(text)) return;
    const above = (lines[i - 1] ?? '').trim();
    if (COMMENT_END.test(above)) return;
    missing += 1;
    console.log(`${file}:${i + 1}: ${text.slice(0, 100)}`);
  });
}

console.log(missing === 0 ? 'Every expect has a comment above it.' : `${missing} expect statement(s) without a comment above.`);
process.exit(missing === 0 ? 0 : 1);
