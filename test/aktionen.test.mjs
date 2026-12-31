// The page's actions against stand-in agents in a temp folder; no real agent and no Windows task is touched.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, utimesSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after, before } from 'node:test';
import { recorded, merged } from '../server/adapters/aufgezeichnet.mjs';
import { check, Invalid } from '../server/neu.mjs';

// (a free port: a second checkout may be running the same tests)
const PORT = await new Promise(ok => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); }), root = mkdtempSync(join(tmpdir(), 'zentrale-')), at = (...f) => join(root, ...f), base = `http://127.0.0.1:${PORT}`; let server, key;
const get = p => fetch(base + p), state = async () => (await get('/api/state')).json();
const post = (body, headers = {}) => new Promise((ok, no) => { const r = request(base + '/api/act', { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json', 'X-Zentrale': key, ...headers } }, x => { let t = ''; x.on('data', d => { t += d; }).on('end', () => ok({ status: x.statusCode, text: t })); }); r.on('error', no); r.end(JSON.stringify(body)); });
before(async () => {
  for (const d of ['agenten', 'daten', 'x', 'hp', 'nacht/laeufe']) mkdirSync(at(d), { recursive: true });
  const profile = (id, p) => writeFileSync(at('agenten', id + '.json'), JSON.stringify({ name: id, group: 'Test', task: 'Gibt es nicht ' + id, purpose: '', steps: [{ id: 'a', name: 'A', kind: 'claude' }], ...p }));
  writeFileSync(at('x/STOPP.txt'), '26.12.2026, 02:39:17\nGrund\n');
  for (const e of ['.mp4', '-titelbild.jpg', '.txt']) writeFileSync(at('hp/01-reel' + e), 'eins'); writeFileSync(at('hp/zeitplan.json'), '[{"ab":"2030-01-01","name":"01-reel"}]');
  writeFileSync(at('befehl.mjs'), `if (process.argv[2] === 'ablehnen') { console.error('Error: geht nicht'); process.exit(1); } console.log(process.argv.slice(2).join(' '));`);
  profile('hn', { adapter: 'posten', control: at('befehl.mjs'), paths: { home: at('nacht') } }); writeFileSync(at('nacht/beitraege.json'), JSON.stringify([{ name: 'b1', title: 'B', state: 'wartet', key: 'k' }]));
  mkdirSync(at('plug/agents'), { recursive: true }); mkdirSync(at('pnacht')); writeFileSync(at('plug/plugin.json'), JSON.stringify({ name: 'Plug', version: '1', kern: 1 })); writeFileSync(at('pnacht/beitraege.json'), JSON.stringify([{ name: 'p1', title: 'P', state: 'wartet', key: 'pk' }]));
  writeFileSync(at('plug/agents/pp.json'), JSON.stringify({ name: 'pp', group: 'Test', task: 'Gibt es nicht pp', purpose: '', steps: [], adapter: 'posten', script: '{plugin}/befehl.mjs', control: true, paths: { home: at('pnacht') } }));
  // (two agents that keep their files in their own way: one with a stop file, one whose posts are approved by its own module)
  const own = (id, paths) => writeFileSync(at('plug/agents', id + '.json'), JSON.stringify({ name: id, group: 'Test', task: 'Gibt es nicht ' + id, purpose: '', steps: [], adapter: `{plugin}/anzeige.mjs#${id}`, paths })); own('x', { stop: at('x/STOPP.txt') }); own('hp', { home: at('hp') });
  writeFileSync(at('plug/anzeige.mjs'), `import { appendFileSync, statSync, writeFileSync } from 'node:fs'; import { join } from 'node:path';
    export default ({ files: { exists, text }, Refused, lift }) => { const in_ = p => f => join(p.paths.home, f), key = p => text(in_(p)('01-reel.txt'));
      return { x: p => ({ halt: exists(p.paths.stop) ? { reason: text(p.paths.stop), resume: true } : null }), hp: { show: p => ({ posts: [{ id: '01-reel', title: 'R', state: 'wartet', key: key(p), channels: [], links: [], media: [] }] }), posts: p => ({
        approve(n, k) { if (k !== key(p)) throw new Refused('geändert'); writeFileSync(in_(p)('freigabe.json'), JSON.stringify({ [n]: k })); },
        clear(n, how) { const stop = in_(p)('angehalten.txt'); if (Date.now() - statSync(stop).mtimeMs < 1800000) throw new Refused('zu früh'); appendFileSync(in_(p)('gepostet.log'), 'x\\t' + n + '\\tvon-hand'); lift(stop); } }) } }; };`);
  writeFileSync(at('plug/befehl.mjs'), `import { appendFileSync } from 'node:fs'; import { join } from 'node:path'; export default ({ args, paths }) => { appendFileSync(join(paths.home, 'befehle'), args.join(' ') + '\\n'); if (args[0] === 'ablehnen') { console.error('Fehler: will nicht'); process.exitCode = 1; } };`);
  writeFileSync(at('einstellungen.json'), JSON.stringify({ ...JSON.parse(readFileSync(process.env.ZENTRALE_EINSTELLUNGEN, 'utf8')), plugins: [{ ordner: at('plug'), agenten: ['pp', 'x', 'hp'] }] }));
  writeFileSync(at('nacht/laeufe/20261227-050000-1.json'), JSON.stringify({ id: '20261227-050000-1', start: '2026-12-27T04:00:00Z', end: '2026-12-27T04:10:00Z', outcome: 'good', text: 'ok', steps: [{ step: 'a', round: 1, start: '2026-12-27T04:00:00Z', end: '2026-12-27T04:01:00Z', prompt: 'GEHEIMER PROMPT', cost: 1 }] }));
  writeFileSync(at('planner.py'), `import sys\nif sys.argv[1] == 'list': print("Planner-Aufgaben (2 offen):\\n[Nächste]\\n- -a_1 Eins\\n- b2 Zwei")\nelif sys.argv[1] in ('done', 'move', 'add'): open(r'${at('planner.log')}', 'a').write(' '.join(sys.argv[1:]) + '\\n')\nelif sys.argv[1] == 'sync': pass\ndef resolve(i): return {'id': i, '@odata.etag': 'e'}\ndef buckets(): return {}\ndef bucket_id(name, by): return name\ndef graph(method, path, body, etag): open(r'${at('planner.log')}', 'a', encoding='utf-8').write(f"{method} {path} {body['percentComplete']} {body['bucketId']}\\n")\n`);
  const today = new Date().toLocaleDateString('sv-SE'), f = key => ({ key, task: null, title: key, due: null, why: '' }); writeFileSync(at('daten/heute.json'), JSON.stringify({ day: today, made: 1, before: today, projects: [], skipped: [], focus: ['p', 'q', 'r', 's'].map(f), small: { ...f('h'), task: 'b2', help: { kind: 'mail', who: 'Chris', label: 'E-Mail' } } }));
  server = spawn(process.execPath, ['server/index.mjs'], { cwd: join(import.meta.dirname, '..'), env: { ...process.env, PORT: String(PORT), ZENTRALE_AGENTEN: at('agenten'), ZENTRALE_DATEN: at('daten'), ZENTRALE_EINSTELLUNGEN: at('einstellungen.json'), ZENTRALE_PLANNER: at('planner.py'), ZENTRALE_DEVOPS: 'aus', ZENTRALE_OLLAMA: 'http://127.0.0.1:9', CLAUDE_EXE: at('gibtesnicht.exe'), CLAUDE_CONFIG_DIR: at('claude') } });
  for (let i = 0; i < 60 && !key; i++) { try { key = (await state()).key; } catch { await new Promise(r => setTimeout(r, 200)); } }
});
// (the sorting in the background may still have the memory open)
after(() => { server.kill(); rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); });

test('only the page itself may change something', async () => {
  const lift = { do: 'lift', agent: 'x' };
  assert.equal((await post(lift, { Origin: 'http://evil.example' })).status, 403); assert.equal((await post(lift, { Origin: 'http://localhost:5173' })).status, 403);
  assert.equal((await post(lift, { 'X-Zentrale': 'falsch' })).status, 403); assert.equal((await post(lift, { 'Content-Type': 'text/plain' })).status, 403);
  assert.equal((await post(lift, { Host: 'evil.example', Origin: 'http://evil.example' })).status, 403); assert.ok(existsSync(at('x/STOPP.txt')));
});
test('unknown actions and agents are refused', async () => { for (const b of [{ do: 'constructor', agent: 'x' }, { do: 'lift', agent: '../x' }, { do: 'start', agent: 'x' }, { do: 'remove', agent: 'x' }]) assert.equal((await post(b)).status, 409, b.do); });
test('lifting a stop keeps the file and writes it down', async () => {
  assert.equal((await post({ do: 'lift', agent: 'x' })).status, 200); assert.ok(!existsSync(at('x/STOPP.txt'))); assert.equal(readdirSync(at('daten/archiv')).length, 1);
  const s = await state(); assert.match(s.news.find(n => n.outcome === 'you').text, /Stopp aufgehoben/); assert.equal(s.agents.find(a => a.id === 'x').idle, false);
});
test('a reel is approved only as it was seen', async () => {
  const seen = (await state()).agents.find(a => a.id === 'hp').posts[0]; assert.equal(seen.state, 'wartet'); writeFileSync(at('hp/01-reel.txt'), 'zwei!');
  assert.equal((await post({ do: 'approve', agent: 'hp', post: '01-reel', key: seen.key })).status, 409); assert.ok(!existsSync(at('hp/freigabe.json')));
  const now = (await state()).agents.find(a => a.id === 'hp').posts[0]; assert.equal((await post({ do: 'approve', agent: 'hp', post: '01-reel', key: now.key })).status, 200); assert.equal(JSON.parse(readFileSync(at('hp/freigabe.json'), 'utf8'))['01-reel'], now.key);
});
test('a half-posted reel is cleared, but not while it may still be going out', async () => {
  const stop = at('hp/angehalten.txt'), b = { do: 'clear', agent: 'hp', post: '01-reel', how: 'online' }; writeFileSync(stop, '01-reel, begonnen 1.1.'); assert.equal((await post(b)).status, 409);
  const old = Date.now() / 1000 - 3600; utimesSync(stop, old, old); assert.equal((await post(b)).status, 200); assert.ok(!existsSync(stop)); assert.match(readFileSync(at('hp/gepostet.log'), 'utf8'), /\t01-reel\tvon-hand/);
});
test('agents with a command line decide themselves', async () => { assert.equal((await post({ do: 'approve', agent: 'hn', post: 'b1', key: 'k' })).status, 200); const r = await post({ do: 'reject', agent: 'hn', post: 'b1' }); assert.equal(r.status, 409); assert.equal(r.text, 'geht nicht'); });
test('agents with a command in a plugin are asked through the starter', async () => {
  assert.equal((await post({ do: 'approve', agent: 'pp', post: 'p1', key: 'pk' })).status, 200); const r = await post({ do: 'reject', agent: 'pp', post: 'p1' }); assert.deepEqual([r.status, r.text], [409, 'will nicht']);
  assert.equal((await post({ do: 'approve', agent: 'pp', post: 'fremd', key: 'pk' })).status, 409); assert.equal(readFileSync(at('pnacht/befehle'), 'utf8'), 'freigeben p1 pk\nablehnen p1\n');
});
test('Planner tasks: only known ones, only known columns', async () => {
  for (const b of [{ do: 'done', task: 'weg' }, { do: 'done' }, { do: 'move', task: 'b2', bucket: 'Erledigt' }, { do: 'move', task: 'b2' }, { do: 'taskOpen', task: 'b2' }, { do: 'taskOpen' }, { do: 'taskAdd', title: 'Neu' }, { do: 'setup', agent: 'hn' }, { do: 'setup', agent: 'fremd' }]) assert.equal((await post(b)).status, 409); assert.ok(!existsSync(at('planner.log')));
  assert.equal((await post({ do: 'move', task: 'b2', bucket: 'Wartet' })).status, 200); assert.equal((await post({ do: 'done', task: '-a_1' })).status, 200); assert.deepEqual(readFileSync(at('planner.log'), 'utf8').trim().split(/\r?\n/), ['move --bucket Wartet -- b2', 'done -- -a_1']);
  assert.deepEqual((await (await get('/api/heute')).json()).planner.tasks, [{ id: 'b2', title: 'Zwei', due: null, bucket: 'Wartet' }]);
});
test('a proposal put aside makes room for the next', async () => { assert.equal((await post({ do: 'skip', key: 'fremd' })).status, 409); assert.equal((await post({ do: 'skip', key: 'q' })).status, 200); const { plan } = await (await get('/api/heute')).json(); assert.deepEqual([plan.focus.map(f => f.key), plan.spare], [['p', 'r', 's'], 0]); });
test('an entry is ticked off and taken back; a finished task goes back to its column', async () => {
  const day = async () => (await get('/api/heute')).json(); for (const b of [{ do: 'dayDone', key: 'fremd' }, { do: 'dayDone', key: 'h' }, { do: 'dayDone' }, { do: 'notDone', key: 'p' }, { do: 'notDone' }]) assert.equal((await post(b)).status, 409);
  assert.equal((await post({ do: 'dayDone', key: 'p' })).status, 200); let d = await day(); assert.deepEqual([d.plan.focus.map(f => f.key), d.ticked.map(x => x.key)], [['r', 's'], ['p']]); assert.equal((await post({ do: 'notDone', key: 'p' })).status, 200); d = await day(); assert.deepEqual([d.plan.focus.map(f => f.key), d.ticked], [['p', 'r', 's'], []]);
  const { DatabaseSync } = await import('node:sqlite'), db = new DatabaseSync(at('daten/wissen.db'), { timeout: 5000 }); db.prepare("INSERT INTO finished (key, task, bucket, title, t, made) VALUES ('-z9', '-z9', 'Wartet', 'Drei', 1, ?)").run(Date.now()); db.close();
  assert.equal((await post({ do: 'notDone', key: '-z9' })).status, 200); assert.match(readFileSync(at('planner.log'), 'utf8'), /PATCH \/planner\/tasks\/-z9 0 Wartet/); assert.deepEqual((await day()).ticked, []);
});
test('a draft: only for an entry that offers one, and a failure says so', async () => {
  for (const b of [{ key: 'fremd' }, { key: 'p' }, { key: 'h', wish: 'x'.repeat(501) }]) assert.equal((await post({ do: 'help', ...b })).status, 409); assert.ok(!existsSync(at('daten/zentrale-morgenbericht')));
  const r = await post({ do: 'help', key: 'h' }); assert.equal(r.status, 409); assert.match(r.text, /nicht entstanden/); assert.equal((await (await get('/api/heute')).json()).plan.small.draft, undefined);
});
test('a question: not empty, not endless, and a failure says so', async () => {
  for (const question of [undefined, ' ', 'x'.repeat(501)]) assert.equal((await post({ do: 'question', question })).status, 409); assert.ok(!existsSync(at('daten/zentrale-fragen')));
  const r = await post({ do: 'question', question: 'Was ist offen?' }); assert.equal(r.status, 409); assert.match(r.text, /keine Antwort/); assert.deepEqual((await (await get('/api/heute')).json()).answers, []);
});
test('a thought is kept even when Claude is not there, becomes a task once, and leaves no trace when it is deleted', async () => {
  const jotted = async () => (await (await get('/api/heute')).json()).jotted.list; for (const text of [undefined, ' ', 'x'.repeat(10001)]) assert.equal((await post({ do: 'jot', text })).status, 409); assert.equal((await post({ do: 'jot', text: '-Rabatt für Vereine' })).status, 200);
  const [i] = await jotted(); assert.deepEqual([i.text, i.sorted, i.state, i.key], ['-Rabatt für Vereine', false, 'offen', undefined]); assert.equal((await post({ do: 'jotSort', id: i.id, place: 'fremd', art: 'idee' })).status, 409); assert.equal((await post({ do: 'jotSort', id: i.id, place: 'Ohne Projekt', art: 'idee' })).status, 200);
  assert.equal((await post({ do: 'jotTask', id: 999 })).status, 409); assert.deepEqual((await Promise.all([1, 2].map(() => post({ do: 'jotTask', id: i.id })))).map(r => r.status).sort(), [200, 409]); const log = readFileSync(at('planner.log'), 'utf8'); assert.equal(log.match(/add --bucket=Backlog/g).length, 1); assert.match(log, /-- -Rabatt/); assert.equal((await jotted())[0].state, 'aufgabe');
  assert.equal((await post({ do: 'jotErase', id: i.id })).status, 200); assert.equal((await jotted()).length, 0); assert.ok(!readFileSync(at('daten/verlauf.jsonl'), 'utf8').includes('Rabatt'));
});
test('a recording is taken only from the page, and without a listener it says so', async () => {
  const speak = (headers = {}) => fetch(base + '/api/diktat', { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/octet-stream', 'X-Zentrale': key, ...headers }, body: Buffer.alloc(4) });
  for (const h of [{ Origin: 'http://fremd.de' }, { 'X-Zentrale': 'falsch' }, { 'Content-Type': 'text/plain' }]) assert.equal((await speak(h)).status, 403); const r = await speak(); assert.equal(r.status, 409); assert.match(await r.text(), /keine Spracherkennung/); assert.equal((await state()).hears, false); assert.equal((await get('/api/diktat')).status, 404);
});
test('prompts come only with the single run', async () => { assert.ok(!(await (await get('/api/state')).text()).includes('GEHEIMER')); assert.match(await (await get('/api/run/hn/20261227-050000-1')).text(), /GEHEIMER/); assert.equal((await get('/api/run/hn/..%2F..%2Fbeitraege')).status, 404); });

const form = { name: 'Mein Agent', prompt: 'Such nach Neuigkeiten und berichte.', rights: 'web', model: 'sonnet', budget: 1, schedule: { kind: 'daily', time: '07:00' } };
test('the form is checked', () => {
  assert.equal(check(form).runner.folder, ''); assert.equal(check({ ...form, folder: 'C:\\Windows' }).runner.folder, '');
  for (const bad of [{ name: 'a" & calc' }, { name: '' }, { prompt: 'kurz' }, { rights: 'alles' }, { rights: 'constructor' }, { model: 'x' }, { budget: 'viel' }, { budget: 99 }, { schedule: { kind: 'daily', time: '25:00' } }, { schedule: { kind: 'weekly', time: '07:00', days: [] } }, { schedule: { kind: 'every', minutes: 1 } }, { schedule: {} }, { rights: 'read', folder: '' }, { rights: 'read', folder: 'D:\\' }, { rights: 'edit', folder: 'C:\\Windows\\Temp' }, { rights: 'read', folder: 'relativ' }, { rights: 'read', folder: join(process.env.USERPROFILE ?? 'C:\\Users\\x', '.claude') }]) assert.throws(() => check({ ...form, ...bad }), Invalid, JSON.stringify(bad));
});
test('recorded runs replace the guess from the log; a dead one is named', () => {
  assert.deepEqual(merged([{ start: 1000000, end: 2000000 }], [{ start: 1500000 }, { start: 9000000 }], 1e7).map(r => r.start), [1000000, 9000000]);
  writeFileSync(at('nacht/laeufe/20261228-050000-2.json'), JSON.stringify({ id: 'z', start: '2026-12-28T04:00:00Z', end: null, current: 'a', steps: [{ step: 'a', start: '2026-12-28T04:00:00Z', end: null }] }));
  assert.equal(recorded(at('nacht/laeufe'), () => false).at(-1).outcome, 'problem'); assert.equal(recorded(at('nacht/laeufe'), () => true).at(-1).current, 'a');
});
test('a run whose process is gone is over, even if its lock is still there', async () => {
  const p = spawn(process.execPath, ['-e', '']), gone = p.pid; await new Promise(r => p.on('close', r)); const dir = at('tote'); mkdirSync(dir);
  for (const [n, pid] of [[1, gone], [2, process.pid]]) writeFileSync(join(dir, `20261228-08000${n}-${pid}.json`), JSON.stringify({ id: `20261228-08000${n}-${pid}`, start: '2026-12-28T07:00:00Z', end: null, current: 'a', steps: [{ step: 'a', start: '2026-12-28T07:00:00Z', end: null }] }));
  const [dead, works] = recorded(dir, () => true); assert.equal(dead.outcome, 'problem'); assert.equal(dead.current, null); assert.equal(works.current, 'a'); assert.equal(works.end, null);
});
test('the monthly limit is raised only near it, and only from the limit that was seen', async () => {
  assert.equal((await post({ do: 'budget', limit: 1000 })).status, 409); const month = new Date().toLocaleDateString('sv-SE').slice(0, 7), t = new Date().toISOString();
  writeFileSync(at('nacht/laeufe/20990101-000000-3.json'), JSON.stringify({ id: 'teuer', start: t, end: t, outcome: 'good', steps: [{ step: 'a', start: t, end: t, cost: 999 }] }));
  assert.equal((await post({ do: 'budget', limit: 1300 })).status, 409); assert.equal((await post({ do: 'budget', limit: 1000 })).status, 200); assert.equal((await post({ do: 'budget', limit: 1000 })).status, 409);
  assert.equal(JSON.parse(readFileSync(at('daten/budget.json'), 'utf8'))[month], 300); assert.equal((await state()).costs.limit, 1300);
});
test('an idea of the watcher: only one that is shown, and the answer stays', async () => {
  mkdirSync(at('daten/zentrale-waechter'), { recursive: true }); writeFileSync(at('daten/zentrale-waechter/stand.json'), JSON.stringify({ seen: [], tries: {}, checks: [], week: null, proposals: [{ id: 'v1', t: 1, agent: 'x', titel: 'Kürzer', problem: '', vorschlag: '', nutzen: '', beleg: '', auftrag: 'Bitte kürzen' }] }));
  assert.equal((await state()).eye.open, 1); for (const b of [{ id: 'fremd', how: 'ja' }, { id: 'v1', how: 'weg' }, {}]) assert.equal((await post({ do: 'idea', ...b })).status, 409);
  assert.equal((await post({ do: 'idea', id: 'v1', how: 'ja' })).status, 200); const v = await (await get('/api/waechter')).json(); assert.deepEqual([v.open.length, v.accepted[0].auftrag], [0, 'Bitte kürzen']); assert.equal((await post({ do: 'handover', idea: 'fremd' })).status, 409); const { link } = JSON.parse((await post({ do: 'handover', idea: 'v1' })).text); assert.ok(link.startsWith('claude-cli://open?cwd=')); assert.ok(link.length < 2000); assert.match(readFileSync(at('daten/uebergaben/waechter-v1.md'), 'utf8'), /Bitte kürzen/); assert.equal((await state()).eye.open, 0);
});
test('an order of the watcher starts only for known folders, and nothing comes in without a finished change', async () => { for (const b of [{ do: 'build', id: 'v1' }, { do: 'build' }, { do: 'adopt', id: 'v1', key: 'x' }, { do: 'adopt' }, { do: 'discard', id: '../v1' }]) assert.equal((await post(b)).status, 409, JSON.stringify(b)); assert.ok(!existsSync(at('daten/waechter-umsetzer/wuensche'))); });
test('a conversation that is not open opens nothing', async () => { const r = await post({ do: 'chatOpen', id: 99999 }); assert.equal(r.status, 409); assert.match(r.text, /nicht mehr offen/); });
test('a ticket is handed over or started only if it is judged', async () => { for (const b of [{ do: 'handover', id: '1', made: 1 }, { do: 'handover' }, { do: 'implement', id: '1', made: 1 }]) assert.equal((await post(b)).status, 409); assert.ok(!existsSync(at('daten/ticket-umsetzer/wunsch.json'))); });
test('tickets are closed only if the checker offers them', async () => {
  for (const tickets of [undefined, [], [{ id: '1', made: 1 }]]) assert.equal((await post({ do: 'close', tickets })).status, 409);
});
