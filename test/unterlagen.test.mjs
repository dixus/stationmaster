// node --test: the documents lead somewhere. Every link to a file and to a heading in the Markdown files has to exist.
import assert from 'node:assert/strict';
import { existsSync, globSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';

const ROOT = join(import.meta.dirname, '..'), read = f => readFileSync(join(ROOT, f), 'utf8');
const files = ['*.md', 'docs/*.md', 'tickets/*.md', 'waechter/*.md', 'templates/**/*.md', '.github/*.md'].flatMap(p => globSync(p, { cwd: ROOT }));
const anchors = f => [...read(f).matchAll(/^#+ (.+)$/gm)].map(m => m[1].toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-'));

test('links between the documents lead somewhere', () => {
  assert.ok(files.length > 5); const lost = [];
  for (const f of files) for (const [, to] of read(f).replace(/```[\s\S]*?```/g, '').matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^https?:/.test(to)) continue; const [path, hash] = to.split('#'), target = path ? join(dirname(f), path) : f;
    if (!existsSync(join(ROOT, target)) || (hash && target.endsWith('.md') && !anchors(target).includes(hash))) lost.push(`${f}: ${to}`);
  }
  assert.deepEqual(lost, []);
});
