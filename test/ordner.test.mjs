// node --test: agents that want the same folder. Claude is a stand-in that notes when it begins and ends.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test, { after } from 'node:test';

const root = mkdtempSync(join(tmpdir(), 'ordner-')); process.env.ZENTRALE_DATEN = join(root, 'daten');
const { claim, overlap } = await import('../runner/ordner.mjs'), MODULE = pathToFileURL(join(import.meta.dirname, '../runner/ordner.mjs')).href;
const kids = []; after(() => { for (const k of kids) k.kill(); rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });
const place = (...f) => { const d = join(root, ...f); mkdirSync(d, { recursive: true }); return d; }, a = place('a'), inner = place('a', 'innen'), b = place('ab');
/** another process that takes the folder and keeps it until it is ended */
const holder = (dir, folder, write) => new Promise((ok, no) => {
  const k = spawn(process.execPath, ['--input-type=module', '-e', `import { claim } from ${JSON.stringify(MODULE)}; await claim('Erster', ${JSON.stringify(folder)}, ${write}, { dir: ${JSON.stringify(dir)} }); console.log('hat'); setInterval(() => {}, 1000);`], { env: process.env, windowsHide: true });
  kids.push(k); k.stdout.once('data', () => ok(k)); k.once('exit', () => no(new Error('ended')));
});
const fast = { every: 20, longest: 200 };

test('the same folder or one inside the other, not one with a similar name', () => {
  assert.ok(overlap(a, a.toUpperCase() + '\\')); assert.ok(overlap(a, inner)); assert.ok(overlap(inner, a)); assert.ok(!overlap(a, b));
});
test('who writes is alone, readers share, other folders are free', async () => {
  const w = join(root, 'w'), r = join(root, 'r'); await Promise.all([holder(w, a, true), holder(r, a, false)]); let who = '';
  await assert.rejects(claim('Zweiter', inner, false, { ...fast, dir: w, wait: x => { who = x; } }), /„Erster“ arbeitet noch darin/); assert.equal(who, 'Erster');
  (await claim('Zweiter', b, true, { ...fast, dir: w }))(); (await claim('Zweiter', a, false, { ...fast, dir: r }))(); await assert.rejects(claim('Zweiter', a, true, { ...fast, dir: r }), /nicht frei/);
  assert.ok(!readdirSync(w).some(f => f.startsWith(`${process.pid}`)));
});
test('a dead process holds nothing', async () => {
  const dir = join(root, 'tot'), k = await holder(dir, a, true); assert.equal(readdirSync(dir).length, 1); const gone = new Promise(ok => k.once('exit', ok)); k.kill(); await gone;
  (await claim('Zweiter', a, true, { ...fast, dir }))(); assert.deepEqual(readdirSync(dir), []);
});
test('many at once: never two in the folder, and everybody gets a turn', async () => {
  const dir = join(root, 'viele'), log = join(root, 'viele.log'), code = `import { claim } from ${JSON.stringify(MODULE)}; import { appendFileSync } from 'node:fs'; const free = await claim('x', ${JSON.stringify(a)}, true, { dir: ${JSON.stringify(dir)}, every: 10 }); appendFileSync(${JSON.stringify(log)}, 'an '); await new Promise(r => setTimeout(r, 30)); appendFileSync(${JSON.stringify(log)}, 'aus '); free();`;
  await Promise.all(Array.from({ length: 6 }, () => new Promise(ok => { const k = spawn(process.execPath, ['--input-type=module', '-e', code], { env: process.env, windowsHide: true }); kids.push(k); k.on('exit', ok); })));
  assert.equal(readFileSync(log, 'utf8'), 'an aus '.repeat(6)); assert.deepEqual(readdirSync(dir), []);
});
test('an agent waits for the folder, says for whom, and then works', async () => {
  const own = place('daten', 'agenten'), k = await holder(join(root, 'daten', 'ordner'), a, true);
  writeFileSync(join(own, 'eigen-w.json'), JSON.stringify({ name: 'W', runner: { model: 'haiku', rights: 'read', folder: inner, budget: 1, remember: false } })); writeFileSync(join(own, 'eigen-w.md'), 'Lies und berichte.');
  const p = spawn(process.execPath, [join(import.meta.dirname, '../runner/lauf.mjs'), 'eigen-w'], { env: { ...process.env, CLAUDE_EXE: process.execPath }, windowsHide: true }), over = new Promise(ok => p.once('exit', ok)); kids.push(p);
  const runs = join(root, 'daten', 'laeufe', 'eigen-w'), read = () => { try { return JSON.parse(readFileSync(join(runs, readdirSync(runs).find(f => f.endsWith('.json'))), 'utf8')); } catch { return null; } };
  for (let i = 0; i < 200 && !read()?.steps[0].text; i++) await new Promise(ok => setTimeout(ok, 50));
  assert.match(read().steps[0].text, /^Wartet, bis „Erster“/); assert.equal(read().steps.length, 1); k.kill(); await over;
  assert.match(read().steps[0].text, /^Hat gewartet, bis „Erster“ mit dem Ordner fertig war\.$/); assert.equal(read().steps[1].step, 'arbeit'); assert.ok(!existsSync(join(root, 'daten', 'sperren', 'eigen-w'))); assert.deepEqual(readdirSync(join(root, 'daten', 'ordner')), []);
});
