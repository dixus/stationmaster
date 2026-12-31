// The template and the examiner: what docs/plugins.md promises must hold. Everything runs in a copy with throwaway folders.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';

const ROOT = join(import.meta.dirname, '..'), root = mkdtempSync(join(tmpdir(), 'vorlage-')), at = (...f) => join(root, ...f).replaceAll('\\', '/'); process.env.ZENTRALE_DATEN = at('daten'); after(() => rmSync(root, { recursive: true, force: true }));
const { examine } = await import('../runner/pruefen.mjs'), { gather } = await import('../server/ort.mjs'), { adapter } = await import('../server/adapter.mjs'); let n = 0;
const copy = (change = {}) => { const to = at('p' + n++); cpSync(join(ROOT, 'templates/plugin'), to, { recursive: true }); for (const [f, make] of Object.entries(change)) { let was = ''; try { was = readFileSync(join(to, f), 'utf8'); } catch { /* a new file */ } writeFileSync(join(to, f), make(was)); } return to; };
const CARD = 'agents/disk-space.json', card = more => ({ [CARD]: s => JSON.stringify({ ...JSON.parse(s), ...more }) });

test('the template is in order, its own tests too', () => { assert.deepEqual(examine(join(ROOT, 'templates/plugin')), { agents: ['disk-space'], wrong: [], hints: [] }); const { NODE_TEST_CONTEXT: _, ...env } = process.env, r = spawnSync(process.execPath, ['--test', 'test/rules.test.mjs'], { cwd: copy(), encoding: 'utf8', env }); assert.equal(r.status, 0, r.stdout); });
test('entered as it is, it runs through the core and shows its run', () => {
  const folder = copy(); writeFileSync(at('e.json'), JSON.stringify({ repos: root, plugins: [{ ordner: folder, agenten: ['disk-space'] }] }));
  const r = spawnSync(process.execPath, [join(ROOT, 'runner/plugin.mjs'), 'disk-space', '--probe'], { encoding: 'utf8', env: { ...process.env, ZENTRALE_EINSTELLUNGEN: at('e.json') } }); assert.equal(r.status, 0, r.stderr); assert.equal(readdirSync(at('daten/disk-space/laeufe')).length, 1);
  const p = gather({ plugins: [{ folder, ids: ['disk-space'] }] }).list.find(p => p.id === 'disk-space'), v = adapter(p).show(p); assert.equal(v.episodes.length, 1); assert.match(v.stats[0].value, /% is free/);
});
test('mistakes are named, and nothing of the plugin is run', () => {
  const bad = (change, why) => { const { wrong } = examine(copy(change)); assert.ok(wrong.some(w => why.test(w)), `${why}: ${wrong}`); };
  bad({ 'plugin.json': () => '{' }, /nicht lesbar/); bad({ 'plugin.json': () => '{"name":"x","kern":99}' }, /Version 99/); bad({ 'agents/Mein Agent.json': () => '{}' }, /Kennung/); bad(card({ task: undefined }), /task/); bad(card({ task: 'Zentrale Waechter' }), /gehört schon/);
  bad(card({ script: '{plugin}/fehlt.mjs' }), /Skript gibt es nicht/); bad(card({ script: '{plugin}/../../x.mjs' }), /Skript/); bad({ 'disk/run.mjs': () => 'export default function (' }, /Syntaxfehler/); bad({ 'disk/run.mjs': () => 'export const x = 1;' }, /export default/);
  bad(card({ adapter: '{plugin}/view.mjs#gibtesnicht' }), /kommt in der Datei nicht vor/); bad(card({ steps: [{ id: 'a', name: 'A', kind: 'x' }] }), /kind/); bad(card({ steps: [{ id: 'a', name: 'A', kind: 'script', retryTo: 'b' }] }), /kein früherer/); assert.match(examine(at('nirgends')).wrong[0], /plugin\.json/);
  const trap = `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(at('gelaufen'))}, ''); export default () => ({ disk: () => ({}) });`; assert.deepEqual(examine(copy({ 'disk/run.mjs': () => trap, 'view.mjs': () => trap })).wrong, []); assert.ok(!readdirSync(root).includes('gelaufen'));
});
test('what only works on one computer, and what has no effect, is a hint', () => { const { wrong, hints } = examine(copy(card({ files: ['D:/Meins/x', '{home}/y'], setup: {} }))); assert.deepEqual(wrong, []); for (const why of [/nur auf diesem Rechner/, /\{home\}/, /„setup“/]) assert.ok(hints.some(h => why.test(h)), String(why)); });
test('the tools a plugin is handed are the ones the documentation names, neither more nor fewer', () => {
  // (one of them is missing here: the interface was broken, so INTERFACE goes up. One is new: write it down)
  const folder = copy({ 'disk/run.mjs': () => "export default t => { const b = t.begin(); console.log(JSON.stringify([Object.keys(t), Object.keys(b)])); return b.go('x', () => b.finish('empty', '')); };" }); writeFileSync(at('w.json'), JSON.stringify({ plugins: [{ ordner: folder, agenten: ['disk-space'] }] }));
  const r = spawnSync(process.execPath, [join(ROOT, 'runner/plugin.mjs'), 'disk-space', '--probe'], { encoding: 'utf8', env: { ...process.env, ZENTRALE_EINSTELLUNGEN: at('w.json') } }), given = JSON.parse(r.stdout.split('\n')[0]);
  const [, first, second] = readFileSync(join(ROOT, 'docs/plugins.md'), 'utf8').split('| Tool | What it does |'), names = part => part.split(/\r?\n\r?\n/)[0].split(/\r?\n/).slice(2).flatMap(l => [...l.split('|')[1].matchAll(/`(\w+)/g)].map(m => m[1])).sort(); assert.deepEqual([names(first), names(second)], given.map(k => k.sort()));
});
