// node --test: how the watcher's orders are carried out, with a repository made for the test. Without Claude, Docker and the real folders.
import assert from 'node:assert/strict'; import { spawnSync } from 'node:child_process'; import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import test, { after } from 'node:test';
const root = mkdtempSync(join(tmpdir(), 'umbau-')); process.env.ZENTRALE_DATEN = join(root, 'daten'); after(() => rmSync(root, { recursive: true, force: true }));
const U = await import('../waechter/auftraege.mjs'), { outside } = await import('../tickets/auftraege.mjs'), { broken, outcome } = await import('../tickets/container.mjs');
const main = join(root, 'agent'), g = (...a) => { const r = spawnSync('git', a, { cwd: main, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); }, put = (f, s) => writeFileSync(join(main, f), s), text = f => readFileSync(join(main, f), 'utf8');
mkdirSync(main); g('init', '-q'); g('config', 'user.name', 'Test'); g('config', 'user.email', 'test@example.com'); g('config', 'core.autocrlf', 'false'); put('a.txt', 'eins\n'); put('b.txt', 'b\n'); g('add', '-A'); g('commit', '-qm', 'start');
/** what the implementer does, without Claude */
function made(id, content) { const c = U.copy(main, join(root, 'kopie')), base = c.fresh(); writeFileSync(join(c.dir, 'a.txt'), content); assert.deepEqual(c.changed(), ['a.txt']); const commit = c.commit(id, base, 'fix: a\n'); U.keep(id, { state: 'bereit', commit, diff: c.diff() }); c.fresh(); return commit; }

test('a change waits in its own copy and comes in with a click, next to open work', () => {
  put('b.txt', 'halb fertig\n'); const key = made('v1', 'zwei\n'); assert.equal(text('a.txt'), 'eins\n'); assert.match(U.result('v1').diff, /\+zwei/);
  assert.throws(() => U.adopt(main, 'v1', 'andere'), /inzwischen eine andere/); assert.throws(() => U.adopt(main, 'v9', key), /keine fertige/);
  assert.deepEqual(U.adopt(main, 'v1', key).files, ['a.txt']); assert.equal(text('a.txt'), 'zwei\n'); assert.equal(text('b.txt'), 'halb fertig\n'); assert.equal(g('status', '--porcelain'), 'M b.txt'); assert.throws(() => U.adopt(main, 'v1', key), /keine fertige/);
});
test('it refuses where the user is at work, and never leaves a conflict', () => {
  const key = made('v2', 'drei\n'); assert.equal(U.outdated(main, 'v2', 0), false); assert.equal(U.outdated(main, 'v9'), false); const head = g('rev-parse', 'HEAD'); put('a.txt', 'von Hand\n'); assert.throws(() => U.adopt(main, 'v2', key), /noch nicht committet: a\.txt/); assert.equal(text('a.txt'), 'von Hand\n');
  g('add', 'b.txt'); assert.throws(() => U.adopt(main, 'v2', key), /zum Committen bereit/); g('reset', '-q'); assert.equal(g('rev-parse', 'HEAD'), head);
  g('commit', '-qm', 'von Hand', 'a.txt'); assert.throws(() => U.adopt(main, 'v2', key), /weiterentwickelt/); assert.equal(U.outdated(main, 'v2', 10000), false); assert.equal(U.outdated(main, 'v2', 30000), true); assert.equal(U.outdated(join(root, 'weg'), 'v2', 99999), false); assert.equal(text('a.txt'), 'von Hand\n'); assert.equal(g('status', '--porcelain'), 'M b.txt');
});
test('orders wait in line, and one nobody picks up does not wait for ever', () => {
  U.wish('vb'); U.wish('va'); const old = new Date(Date.now() - 5 * 60000); utimesSync(join(U.HOME, 'wuensche', 'vb'), old, old); assert.deepEqual(U.queue().map(w => w.id), ['vb', 'va']);
  assert.equal(U.progress('va').state, 'wartet'); assert.equal(U.progress('vb'), null); assert.equal(U.progress('vb', Date.now(), { id: 'vx', step: 'testen' }).state, 'wartet'); assert.deepEqual(U.progress('vx', Date.now(), { id: 'vx', step: 'testen' }), { state: 'laeuft', step: 'testen' });
  U.forget('vb'); assert.deepEqual(U.queue().map(w => w.id), ['va']); for (const id of ['../x', '__proto__', '']) { assert.throws(() => U.wish(id)); assert.equal(U.result(id), null); } assert.ok(!existsSync(join(U.HOME, 'x')));
});
test('only known folders, and nothing that decides about approvals, rights or access', async () => {
  const { ROOT } = await import('../server/ort.mjs'), p = U.place(ROOT), no = f => U.forbidden(p, f); assert.equal(U.place('D:/Repos/fremd'), null); assert.equal(U.place('constructor'), null);
  for (const f of ['server/aktionen.mjs', 'server/neu.mjs', 'server/adapter.mjs', 'runner/claude.mjs', 'plugin.json', 'waechter/umsetzen.mjs', 'autostart-an.ps1', 'package.json', '.env', 'a/.env.local', '.claude/settings.json', 'CLAUDE.md']) assert.ok(no(f), f); for (const f of ['morgen/lauf.mjs', 'README.md', 'test/a.test.mjs', 'server/state.mjs']) assert.ok(!no(f), f);
  assert.match(outside(null, ['waechter/x.mjs'], '+a', no), /geschützte/); assert.equal(outside(null, ['morgen/x.mjs'], '+a', no), null);
});
test('a plugin says what may be changed there; everything beside that folder stays untouched', async () => {
  const { gather } = await import('../server/ort.mjs'), plug = (dir, umbau) => { const folder = join(root, dir).replaceAll('\\', '/'); mkdirSync(join(folder, 'agents'), { recursive: true }); writeFileSync(join(folder, 'plugin.json'), JSON.stringify({ name: dir, version: '1', kern: 1, umbau })); return { folder, ids: [] }; };
  const u = { ordner: 'nacht', pruefen: 'npm test', dazu: ['package.json'], geschuetzt: '^nacht/telegram\\.mjs$' }, a = plug('firma', u), b = plug('buch/zentrale', { ...u, wurzel: '..' }), r = gather({ plugins: [a, b] }); assert.deepEqual([r.wrong, r.places.map(p => p.root)], [[], [a.folder, b.folder.slice(0, -9)]]);
  for (const bad of [{}, null, { ...u, ordner: '../x' }, { ...u, wurzel: '../..' }, { ...u, geschuetzt: '(' }, { ...u, dazu: ['a b'] }, { ...u, pruefen: '' }]) { const x = gather({ plugins: [plug('schlecht', bad)] }); assert.deepEqual([x.places, x.wrong.length], [[], 1], JSON.stringify(bad)); }
  const all = U.places(r.places), h = U.place(a.folder, `${a.folder}/nacht/lauf.mjs`, all); assert.ok(h); for (const f of [undefined, `${a.folder}/seo/lauf.mjs`, `${a.folder}/nachtx/a.mjs`]) assert.equal(U.place(a.folder, f, all), null);
  for (const f of ['posten.mjs', 'plugin.json', 'nacht/telegram.mjs', 'nacht/package.json', 'nachtx/a.mjs', 'nacht/../posten.mjs']) assert.ok(U.forbidden(h, f), f); assert.ok(!U.forbidden(h, 'nacht/redaktion.mjs'));
});
test('node tests are compared with the state before', () => {
  const out = (bad, pass) => `✔ gut (1.5ms)\n${bad.map(b => `✖ ${b} (2.1ms)\n`).join('')}ℹ tests ${pass + bad.length}\nℹ pass ${pass}\n`, before = outcome('node', 1, out(['nur Windows'], 20));
  assert.deepEqual([before.built, [...before.failed], before.passed], [true, ['nur Windows'], 20]); assert.equal(broken('node', before, 1, out(['nur Windows'], 21)), null); assert.match(broken('node', before, 1, out(['nur Windows', 'neu'], 19)), /neu/); assert.match(broken('node', before, 1, 'SyntaxError'), /nicht bauen/);
});
test('the record of the run comes from the proposal or from the order, and only if it is there', () => {
  const dir = join(root, 'laeufe'); mkdirSync(dir); writeFileSync(join(dir, '20261230-050001-12912.json'), '{}'); writeFileSync(join(dir, 'lauf-b.json'), '{}');
  assert.equal(U.evidence(dir, { run: 'lauf-b', auftrag: 'im Lauf 20261230-050001-12912' }), join(dir, 'lauf-b.json')); assert.equal(U.evidence(dir, { auftrag: 'Im Lauf 20261230-050001-12912 in Szene 3' }), join(dir, '20261230-050001-12912.json'));
  for (const p of [{ run: '../a.txt' }, { run: 'fehlt', problem: 'Lauf 20260101-000000-1' }, {}]) assert.equal(U.evidence(dir, p), null); assert.equal(U.evidence(null, { run: 'lauf-b' }), null);
  // (what the agents of Stationmaster read is private: neither record nor quote goes to Claude)
  const p = { agent: 'zentrale-verdichten', run: 'lauf-b', beleg: 'aus einer Mail' }; assert.equal(U.evidence(dir, p), null); assert.doesNotMatch(U.quote(p), /Mail/); assert.equal(U.quote({ ...p, agent: 'tickets' }), '„aus einer Mail“');
});
