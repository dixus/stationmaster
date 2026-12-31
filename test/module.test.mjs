// The base version and its modules: a computer with nothing but Node, against a server of its own. No Windows task is ever made here.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after, before } from 'node:test';

const ROOT = join(import.meta.dirname, '..'), dir = mkdtempSync(join(tmpdir(), 'module-')), at = f => join(dir, f), PORT = 4961, URL_ = `http://127.0.0.1:${PORT}`; mkdirSync(at('home'));
const { gather, mailAllowed, ON, settings } = await import('../server/ort.mjs'), { registration } = await import('../server/einrichten.mjs'), { reader } = await import('../server/module.mjs'), { agentsOff } = { agentsOff: on => gather({ own: at('keine'), plugins: [], on }).list.map(p => p.id) };
let server, key; const get = p => fetch(URL_ + p).then(r => r.json()), post = async b => { const r = await fetch(URL_ + '/api/act', { method: 'POST', headers: { origin: URL_, 'content-type': 'application/json', 'x-zentrale': key }, body: JSON.stringify(b) }); return { status: r.status, text: await r.text() }; };
before(async () => {
  writeFileSync(at('e.json'), readFileSync(join(ROOT, 'settings.example.json'), 'utf8').replace('"data": ""', `"data": ${JSON.stringify(at('daten'))}`));
  const { ZENTRALE_DATEN: _, ZENTRALE_PLANNER: __, ...rest } = process.env; server = spawn(process.execPath, ['server/index.mjs'], { cwd: ROOT, stdio: 'ignore', env: { ...rest, PORT: String(PORT), ZENTRALE_TELEFON: String(PORT + 1), ZENTRALE_EINSTELLUNGEN: at('e.json'), ZENTRALE_OLLAMA: 'http://127.0.0.1:9', CLAUDE_EXE: at('gibtesnicht.exe'), CLAUDE_CONFIG_DIR: at('claude'), USERPROFILE: at('home') } });
  for (let i = 0; i < 100 && !key; i++) try { key = (await get('/api/state')).key; } catch { await new Promise(r => setTimeout(r, 200)); }
});
after(async () => { if (server) { const gone = new Promise(r => server.on('exit', r)); server.kill(); await gone; } rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

test('agents whose module is off are not there', () => {
  const none = agentsOff({}), all = agentsOff(Object.fromEntries(Object.keys(ON).map(k => [k, true]))); for (const id of ['tickets', 'ticket-umsetzer', 'zentrale-posteingang', 'zentrale-antwort', 'zentrale-alarm']) { assert.ok(!none.includes(id), id); assert.ok(all.includes(id), id); }
  assert.ok(none.includes('zentrale-waechter')); assert.equal(all.length, readdirSync(join(ROOT, 'agents')).length); assert.ok(agentsOff({ devops: true }).includes('tickets'));
});
test('mail goes to own models, never to Claude without consent, and to nobody while the entry is wrong', () => {
  assert.equal(mailAllowed({ endpoint: 'x' }, {}), true); assert.equal(mailAllowed({ endpoint: null }, { claude: true }), false); assert.equal(mailAllowed(null, { claude: false }), false); assert.equal(mailAllowed(null, null), false); assert.equal(mailAllowed(null, { claude: true }), true);
  writeFileSync(at('p.json'), JSON.stringify({ post: { mandant: 'm', app: 'a', eingang: true, claude: 'ja' } })); assert.equal(settings(at('p.json')).mail.claude, false);
  assert.equal(reader({ endpoint: 'x' }, true), 'azure'); assert.equal(reader({ endpoint: null }, true), null); assert.equal(reader(null, true), 'claude'); assert.equal(reader(null, false), null);
});
test('every built-in agent with a schedule can be set up, from its profile alone', () => {
  const list = gather({ own: at('keine'), plugins: [], on: Object.fromEntries(Object.keys(ON).map(k => [k, true])) }).list; for (const p of list) if (!p.onDemand) { const r = registration(p, null); assert.ok(r, p.id); assert.equal(r.name, p.task); assert.ok(!r.argument.includes('env-file')); }
  const p = list.find(p => p.id === 'zentrale-morgenbericht'), r = registration(p, 'D:/a b/t.env'); assert.ok(r.argument.startsWith(`--headless "${process.execPath}" "--env-file=D:\\a b\\t.env" "`)); assert.ok(r.argument.endsWith('lauf.mjs" bericht')); assert.deepEqual(r.schedule, { kind: 'daily', time: '07:00' });
  assert.ok(!registration(list.find(p => p.id === 'zentrale-waechter'), 'D:/t.env').argument.includes('env-file'), 'who sends nothing gets no access');
  for (const x of [{ ...p, plugin: 'x' }, { ...p, own: true }, { ...p, setup: undefined }, { ...p, setup: { script: '../x/y.mjs' } }, { ...p, setup: { script: 'gibt/esnicht.mjs' } }, { ...p, setup: { ...p.setup, args: ['a" b'] } }, undefined]) assert.equal(registration(x), null);
});
test('the base version starts with the example settings and says what is off', async () => {
  const s = await get('/api/state'), m = await get('/api/module'); assert.equal(s.on.devops, false); assert.deepEqual(s.issues.filter(i => i.title === 'Einstellungen'), []); assert.equal(m.reader, null); assert.ok(m.list.filter(x => x.id !== 'sicherung').every(x => !x.on && x.how)); assert.ok(!(await get('/api/dash')).tiles.some(t => t.key === 'tickets'));
});
test('the own list on the page: add, move, tick off, take what is odd for no', async () => {
  for (const b of [{ title: ' ' }, { title: 'x', due: 'bald' }, { title: 'x', bucket: 'Erledigt' }]) assert.equal((await post({ do: 'taskAdd', ...b })).status, 409);
  assert.equal((await post({ do: 'taskAdd', title: 'Rechnung', due: '2027-01-04' })).status, 200); const h = await get('/api/heute'), [t] = h.planner.tasks; assert.deepEqual([h.on.planner, t.title, t.bucket, h.planner.tasks.length], [false, 'Rechnung', 'Nächste', 1]);
  assert.equal((await post({ do: 'move', task: t.id, bucket: 'Wartet' })).status, 200); assert.equal((await post({ do: 'done', task: t.id })).status, 200); assert.deepEqual((await get('/api/heute')).planner.tasks, []);
});
