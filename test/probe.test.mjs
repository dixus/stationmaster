// node --test: the trial run of an agent that does not exist yet. Claude is a stand-in that fails, or a run laid down by hand.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';

const root = mkdtempSync(join(tmpdir(), 'probe-')); process.env.ZENTRALE_DATEN = join(root, 'daten'); process.env.CLAUDE_EXE = process.execPath; const FOLDER = join(import.meta.dirname, 'stand'); // (the folder for temporary files is refused as too delicate)
const { hand, start, stop, view } = await import('../server/probe.mjs'), { create, draft, Invalid } = await import('../server/neu.mjs');
const at = (...f) => join(root, 'daten', ...f), form = { name: 'Eins', prompt: 'Such nach Neuigkeiten und berichte.', rights: 'web', model: 'sonnet', budget: 1, schedule: { kind: 'manual' } };
after(() => rmSync(root, { recursive: true, force: true }));
const sleeper = () => spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { windowsHide: true, stdio: 'ignore' }), gone = async () => { for (let i = 0; i < 100 && view().running; i++) await new Promise(ok => setTimeout(ok, 50)); };
const done = (more = {}) => { mkdirSync(at('laeufe/probe'), { recursive: true }); writeFileSync(at('laeufe/probe/20270101-070000-1.json'), JSON.stringify({ id: '20270101-070000-1', start: '2027-01-01T06:00:00Z', end: '2027-01-01T06:02:00Z', outcome: 'good', text: 'Neu', result: '# Neu', steps: [{ step: 'arbeit', prompt: 'GEHEIM', cost: 0.1, trace: [{ text: 'WebSearch: a' }] }], ...more })); };
const quick = () => spawn(process.execPath, ['-e', ''], { windowsHide: true, stdio: 'ignore' });

test('nothing tried yet', () => assert.deepEqual(view(), { running: false, run: null }));
test('one trial at a time, checked like the real thing, and it can be ended', async () => {
  assert.throws(() => start({ ...form, rights: 'alles' }, sleeper), Invalid); assert.throws(() => start({ ...form, rights: 'read', folder: 'C:\\Windows' }, sleeper), Invalid); assert.throws(stop, Invalid);
  start({ ...form, name: '' }, sleeper); assert.equal(view().running, true); assert.throws(() => start(form, sleeper), /läuft noch/); stop(); await gone(); assert.deepEqual([view().running, view().run.outcome], [false, 'stopped']);
});
test('the page gets the report, not the prompt', async () => { start(form, quick); await gone(); assert.equal(view().run.outcome, 'problem'); done(); assert.deepEqual([view().run.result, view().run.trace], ['# Neu', ['WebSearch: a']]); assert.ok(!JSON.stringify(view()).includes('GEHEIM')); });
test('the trial becomes the first run only of an agent with the same order', async () => {
  const windows = async () => {}; start(form, quick); await gone(); done();
  assert.equal(hand(await create({ ...form, name: 'Anders', prompt: 'Such nach etwas ganz anderem.' }, windows)), false); assert.equal(hand(await create({ ...form, name: 'Modell', model: 'haiku' }, windows)), false); assert.equal(hand(await create(form, windows)), true);
  assert.deepEqual(readdirSync(at('laeufe/eigen-eins')), ['20270101-070000-1.json']); assert.ok(!existsSync(at('laeufe/probe'))); assert.equal(hand(await create({ ...form, name: 'Zwei' }, windows)), false);
  const edit = { ...form, name: 'Drei', rights: 'edit', folder: FOLDER }; start(edit, quick); await gone(); done(); assert.equal(hand(await create(edit, windows)), false);
});
test('a trial that may change files only reads and says so; the agent itself is not told that', async () => {
  const edit = { ...form, name: 'Vier', rights: 'edit', folder: FOLDER }, told = id => { spawnSync(process.execPath, [join(import.meta.dirname, '../runner/lauf.mjs'), id], { env: process.env, timeout: 30000 }); const d = at('laeufe', id); return JSON.parse(readFileSync(join(d, readdirSync(d).at(-1)), 'utf8')).steps.find(s => s.step === 'arbeit').prompt; };
  start(edit, quick); await gone(); await create(edit, async () => {}); assert.match(told('probe'), /Das ist ein Probelauf.*Du kannst dabei nichts ändern/); assert.doesNotMatch(told('eigen-vier'), /Probelauf/);
});
test('a draft needs a wish, a change needs none', async () => { await assert.rejects(async () => draft({ text: 'kurz' }), /ein, zwei Sätzen/); await assert.rejects(async () => draft({}), Invalid); await assert.rejects(async () => draft({ text: '', change: 'kürzer', now: form }), /keinen brauchbaren Vorschlag/); });
