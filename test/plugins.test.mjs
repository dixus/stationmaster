// node --test: agents from other folders. With throwaway plugins, never with real ones.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test, { after } from 'node:test';

const root = mkdtempSync(join(tmpdir(), 'plugins-')); process.env.ZENTRALE_DATEN = join(root, 'daten');
const { gather, INTERFACE, profiles, settings } = await import('../server/ort.mjs'), { buildState } = await import('../server/state.mjs'), { create, remove } = await import('../server/neu.mjs');
const at = (...f) => join(root, ...f).replaceAll('\\', '/'); after(() => rmSync(root, { recursive: true, force: true }));
const put = (file, x) => { mkdirSync(join(file, '..'), { recursive: true }); writeFileSync(file, typeof x === 'string' ? x : JSON.stringify(x)); }, card = (task, more = {}) => ({ name: task, group: 'G', task, purpose: '', steps: [], ...more });
const plugin = (name, cards, about = { name, version: '1', kern: INTERFACE }) => { if (about) put(at(name, 'plugin.json'), about); for (const [id, c] of Object.entries(cards)) put(at(name, 'agents', id + '.json'), c); return ids => ({ folder: at(name), ids: ids ?? Object.keys(cards) }); };
put(at('kern/alt.json'), card('Alt')); put(at('kern/bleibt.json'), card('Bleibt')); put(at('eigene/eigen-x.json'), card('Agent x', { runner: { model: 'haiku' }, purpose: '{repos}' }));
const load = (...plugins) => gather({ agents: at('kern'), own: at('eigene'), plugins }), ids = r => r.list.map(p => p.id).sort(), CORE = ['alt', 'bleibt', 'eigen-x'];

test('only the agents that are listed, with their folder and where they come from', () => {
  const p = plugin('a', { neu: card('Neu', { files: ['{plugin}/x', '{repos}/y'] }), still: card('Still') }), r = load(p(['neu'])); assert.deepEqual(ids(r), [...CORE, 'neu']); assert.deepEqual(r.wrong, []);
  const neu = r.list.find(x => x.id === 'neu'); assert.deepEqual([neu.files, neu.plugin], [[at('a/x'), 'D:/Repos/y'], 'a']); assert.equal(r.list.find(x => x.id === 'alt').plugin, undefined);
});
test('a listed agent takes the place of the one in the core, without a complaint', () => { const r = load(plugin('b', { alt: card('Alt', { purpose: 'neu' }) })()); assert.deepEqual(ids(r), CORE); assert.deepEqual([r.list.find(p => p.id === 'alt').purpose, r.wrong], ['neu', []]); });
test('the same agent or Windows task twice: the first one stays, the second is named', () => {
  const one = plugin('c1', { alt: card('Alt', { purpose: 'eins' }), doppelt: card('Doppelt') }), two = plugin('c2', { alt: card('Alt', { purpose: 'zwei' }), doppelt: card('Anders'), dieb: card('BLEIBT') }), r = load(one(), two());
  assert.deepEqual(ids(r), ['alt', 'bleibt', 'doppelt', 'eigen-x']); assert.equal(r.list.find(p => p.id === 'alt').purpose, 'eins'); assert.equal(r.wrong.length, 3); assert.match(r.wrong[2], /Windows-Aufgabe „BLEIBT“/);
});
test('whatever is broken is left out, everything else still works', () => {
  const good = plugin('gut', { gut: card('Gut') }), bad = [{ folder: at('fehlt'), ids: ['x'] }, plugin('ohne', { x: card('X1') }, null)(), plugin('alt', { x: card('X2') }, { name: 'alt', kern: INTERFACE + 1 })(), plugin('text', { x: card('X3') }, '{')(), plugin('karte', { x: '{', y: card('a|b'), z: { name: 'Z' } })(['x', 'y', 'z', 'gibtesnicht'])];
  const r = load(...bad, good()); assert.deepEqual(ids(r), [...CORE, 'gut']); assert.equal(r.wrong.length, 8); assert.match(r.wrong[0], /gibt es nicht/); assert.match(r.wrong[2], /Version 2 der Schnittstelle/);
});
test('a plugin cannot declare an agent with the rights of the form; only the folder of own agents does', () => {
  const r = load(plugin('d', { frech: card('Frech', { own: true, runner: { rights: 'edit' } }) })()), p = r.list.find(x => x.id === 'frech'); assert.equal(p.own, undefined); assert.equal(p.runner, undefined);
  const x = r.list.find(x => x.id === 'eigen-x'); assert.equal(x.own, true); assert.equal(x.purpose, '{repos}');
});
test('the settings take whole folders and plain names only', () => {
  const read = plugins => { put(at('e.json'), { plugins }); return settings(at('e.json')); }; assert.deepEqual(read([{ ordner: 'D:\\X\\', agenten: ['a-1', 'a-1'] }]).plugins, [{ folder: 'D:/X', ids: ['a-1'] }]); assert.deepEqual(read(undefined).wrong, []);
  for (const bad of [{ ordner: 'x', agenten: [] }, { ordner: 'D:/X' }, { ordner: 'D:/X', agenten: ['../a'] }, { ordner: 'D:/X', agenten: ['eigen-x'] }, { ordner: 'D:/X', agenten: ['constructor/..'] }, null, 'D:/X']) { const s = read([bad]); assert.deepEqual([s.plugins, s.wrong.length], [[], 1], JSON.stringify(bad)); } assert.equal(read('D:/X').wrong.length, 1);
});
test('the page is built with the agents of the core alone', () => { const s = buildState({ tasks: [], events: [] }); assert.ok(s.agents.length); assert.ok(!s.issues.some(i => i.title === 'Einstellungen')); });
test('an agent made on the page lies with the data of the person, can be changed and goes into the bin', async () => {
  const b = { name: 'Probe', group: '', purpose: '', prompt: 'Sag mir jeden Tag etwas Nettes.', rights: 'none', model: 'haiku', budget: 1, schedule: { kind: 'manual' } }, asked = [], windows = async x => { asked.push(x.do); };
  const p = await create(b, windows); assert.equal(p.id, 'eigen-probe'); assert.ok(existsSync(at('daten/agenten/eigen-probe.md'))); assert.equal(profiles().find(x => x.id === p.id).own, true); await assert.rejects(create(b, windows), /gibt es schon/);
  await create({ ...b, prompt: 'Sag mir jede Woche etwas Nettes.' }, windows, { ...p }); assert.equal(buildState({ tasks: [], events: [] }).agents.find(a => a.id === p.id).own.prompt.trim(), 'Sag mir jede Woche etwas Nettes.');
  await remove(p, true, windows); assert.ok(!profiles().some(x => x.id === p.id)); assert.deepEqual(asked, ['register', 'remove']);
});
test('an agent of a plugin gets the tools of the core, and only a listed one with a script of its own runs', () => {
  const script = "export default async ({ id, begin, probe, named, saveJson, repo, pull, repos, args, paths }) => { if (args.length) return console.log(JSON.stringify([args, probe, paths])); if (![saveJson, repo, pull].every(f => typeof f === 'function') || typeof repos !== 'string') throw new Error('Werkzeug fehlt'); const { step, finish, say, go } = begin(); await go('Probe', async () => { await step('a', async s => { s.text = 'ok'; }); await say(named(`${id} für {name}`)); finish('good', String(probe)); }); };";
  const p = plugin('lauf', { gut: card('Gut', { script: '{plugin}/gut.mjs', paths: { home: '{plugin}/h' } }), ohne: card('Ohne'), fremd: card('Fremd', { script: at('fremd.mjs') }), still: card('Still', { script: '{plugin}/gut.mjs' }) })(['gut', 'ohne', 'fremd']); put(at('lauf/gut.mjs'), script); put(at('fremd.mjs'), script);
  put(at('lauf.json'), { sprache: 'de', name: 'Eva Muster', plugins: [{ ordner: p.folder, agenten: p.ids }] }); const go = (...a) => { const r = spawnSync(process.execPath, [join(import.meta.dirname, '../runner/plugin.mjs'), ...a], { encoding: 'utf8', env: { ...process.env, ZENTRALE_EINSTELLUNGEN: at('lauf.json'), ZENTRALE_DATEN: at('daten') } }); return [r.status, r.stdout + r.stderr]; };
  const [code, out] = go('gut', '--probe'); assert.equal(code, 0, out); assert.match(out, /gut für Eva/); assert.ok(existsSync(at('daten/gut/laeufe'))); assert.deepEqual(JSON.parse(go('gut', 'freigeben', 'a b', '--probe')[1]), [['freigeben', 'a b'], true, { home: at('lauf/h') }]); for (const [id, why] of [['still', /in keinem eingetragenen/], ['ohne', /kein Skript/], ['fremd', /nicht im Ordner/], ['../x', /runner/]]) { const [c, o] = go(id, '--probe'); assert.equal(c, 2, id); assert.match(o, why); }
});
test('a view comes from the folder of the plugin, and a broken one costs only its own agent', async () => {
  const { adapter } = await import('../server/adapter.mjs'), v = name => card(name, { adapter: '{plugin}/anzeige.mjs#' + name }), r = load(plugin('sicht', { gut: v('gut'), fehlt: v('fehlt'), fremd: card('Fremd', { adapter: at('boese.mjs#gut') }) })()), of = id => r.list.find(p => p.id === id);
  put(at('sicht/anzeige.mjs'), "export default ({ files, runs, lift }) => ({ gut: () => ({ stats: [{ label: 'a', value: [files.json, runs.recorded, lift].every(f => typeof f === 'function') ? 'ja' : 'nein' }] }) });"); put(at('boese.mjs'), 'export default () => ({ gut: () => ({}) });');
  assert.equal(adapter(of('gut')).show(of('gut')).stats[0].value, 'ja'); assert.throws(() => adapter(of('fehlt')), /fehlt/); assert.throws(() => adapter(of('fremd')), /gibt es nicht/); assert.throws(() => adapter({ adapter: 'constructor' }), /gibt es nicht/); assert.deepEqual(adapter({}).show(), {});
});
