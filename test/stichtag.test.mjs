// node --test: the cutoff in the order of an own agent, right before, on and right after it. Claude is a stand-in that fails.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { atLeast, cutoff, fill, moment } from '../runner/stichtag.mjs';

const root = mkdtempSync(join(tmpdir(), 'stichtag-')); after(() => rmSync(root, { recursive: true, force: true }));
const START = new Date('2026-12-31T14:47:48.116Z'), S = 1797518868, log = n => `${'0'.repeat(40)} ${'a'.repeat(40)} Eins <eins@example.org> ${n} +0100\tcommit: x`;

test('only what lies before the cutoff is older', () => {
  assert.equal(cutoff(START, 14), S); const young = new RegExp(fill('> {stichtag 14 muster} [+-][0-9]{4}', START));
  for (const [n, want] of [[S - 1, false], [S, true], [S + 1, true], [1797466000, false], [S - 86400, false], [S + 86400, true], [1700000000, false], [2000000000, true]]) assert.equal(young.test(log(n)), want, String(n));
});
test('the pattern compares like a number', () => {
  for (const n of [1797518868, 1799999999, 1800000000, 1789999990, 1999999999]) { const r = new RegExp(`^${atLeast(n)}$`); for (let i = 0; i < 10; i++) for (const m of [n - 10 ** i, n - 1, n, n + 1, n + 10 ** i]) if (String(m).length === 10) assert.equal(r.test(String(m)), m >= n, `${m} >= ${n}`); }
});
test('the moment names seconds and time zone, across the change of the clocks too', () => {
  const at = (tz, s) => spawnSync(process.execPath, ['-e', `import(${JSON.stringify(new URL('../runner/stichtag.mjs', import.meta.url).href)}).then(m => process.stdout.write(m.moment(${s})))`], { env: { ...process.env, TZ: tz }, encoding: 'utf8' }).stdout;
  assert.equal(at('Europe/Berlin', S), `17.12.2026, 15:47:48 Uhr (UTC+01:00, Unix-Sekunden ${S})`); assert.match(at('Europe/Berlin', 1792000000), /UTC\+02:00/); assert.match(at('America/St_Johns', S), /UTC-03:30/);
  assert.equal(fill('a {stichtag 14} b', START), `a ${moment(S)} b`); for (const same of ['{stichtag}', '{stichtag 0}', '{repos}', 'Stichtag 14']) assert.equal(fill(same, START), same);
});
test('a run counts from its own start', () => {
  const own = join(root, 'agenten'); mkdirSync(own, { recursive: true }); writeFileSync(join(own, 'eigen-s.json'), JSON.stringify({ name: 'S', runner: { model: 'haiku', rights: 'none', folder: '', budget: 1, remember: false } })); writeFileSync(join(own, 'eigen-s.md'), 'Ab {stichtag 14}, Muster {stichtag 14 muster}.');
  spawnSync(process.execPath, [join(import.meta.dirname, '../runner/lauf.mjs'), 'eigen-s'], { env: { ...process.env, ZENTRALE_DATEN: root, CLAUDE_EXE: process.execPath }, timeout: 30000 });
  const d = join(root, 'laeufe/eigen-s'), run = JSON.parse(readFileSync(join(d, readdirSync(d)[0]), 'utf8')), s = Math.floor(Date.parse(run.start) / 1000) - 14 * 86400;
  assert.ok(run.steps.find(x => x.step === 'arbeit').prompt.startsWith(`Ab ${moment(s)}, Muster ${atLeast(s)}.`));
});
