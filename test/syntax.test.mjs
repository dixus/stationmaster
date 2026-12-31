// Every file of the code can be read. The agents run as processes of their own, so a broken one would otherwise only be noticed at night.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const ROOT = join(import.meta.dirname, '..'), all = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.name.startsWith('.') || ['node_modules', 'daten'].includes(e.name) ? [] : e.isDirectory() ? all(join(dir, e.name)) : /\.m?js$/.test(e.name) ? [join(dir, e.name)] : []));
const check = file => new Promise(ok => execFile(process.execPath, ['--check', file], { windowsHide: true }, (e, _, err) => ok(e ? `${file}: ${err}` : null)));
test('no file has a syntax error, not even half a merge', async () => { const files = all(ROOT), wrong = []; assert.ok(files.length > 80); await Promise.all([1, 2, 3, 4, 5, 6].map(async () => { for (let f; (f = files.pop()); ) { const w = await check(f); if (w) wrong.push(w); } })); assert.deepEqual(wrong, []); });
