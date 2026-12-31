// Switching modules on the page: the settings file of a server of its own. No Windows task is touched.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { planned, settings, switchModule } from '../server/ort.mjs';

const ROOT = join(import.meta.dirname, '..'), dir = mkdtempSync(join(tmpdir(), 'schalter-')), at = f => join(dir, f), read = f => JSON.parse(readFileSync(at(f), 'utf8')), PORT = 4967, URL_ = `http://127.0.0.1:${PORT}`; mkdirSync(at('home'));
const put = (f, j) => { writeFileSync(at(f), JSON.stringify(j)); return at(f); };
const owner = () => { const l = execFileSync('netstat.exe', ['-ano', '-p', 'TCP'], { encoding: 'utf8' }).split('\n').find(l => l.includes(`127.0.0.1:${PORT} `) && l.includes('0.0.0.0:0')); return l ? Number(l.trim().split(/\s+/).at(-1)) : null; };
after(async () => { const pid = owner(); if (pid) { process.kill(pid); await new Promise(r => setTimeout(r, 500)); } rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

test('off keeps what was entered, on brings it back', () => {
  const f = put('a.json', { name: 'A', devops: { organisation: 'org', projekt: 'P' }, eigenes: { x: 1 } }), was = readFileSync(f, 'utf8');
  assert.equal(switchModule('devops', false, {}, f, at('d')).devops, false); assert.deepEqual(read('a.json'), { name: 'A', devops: { organisation: 'org', projekt: 'P' }, eigenes: { x: 1 }, aus: ['devops'] });
  assert.equal(readFileSync(at('d/einstellungen.vorher.json'), 'utf8'), was); assert.deepEqual([settings(f).organisation, settings(f).project, planned(f).wanted.devops, planned(f).entered.devops], [null, null, false, true]);
  assert.equal(switchModule('devops', true, {}, f, at('d')).devops, true); assert.equal(read('a.json').aus, undefined);
});
test('what is typed is checked like the file, and a refusal changes nothing', () => {
  const f = put('b.json', { name: 'B' }), was = readFileSync(f, 'utf8');
  for (const [id, on, v] of [['devops', true, {}], ['devops', true, { 'devops.organisation': 'a b' }], ['devops', true, { 'devops.organisation': 'x/../y' }], ['devops', true, { 'devops.organisation': 5 }], ['planner', true, { 'aufgaben.planner': 'kurz' }], ['mail', true, { 'post.mandant': 'm' }], ['diktat', true, { 'diktat.python': 'C:/x.exe', 'diktat.modell': 'C:/m' }], ['telegram', true, { telegram: 'C:/x' }], ['ki', true, { 'azure.ki': {} }], ['eingang', true, { 'post.claude': true }], ['plugins', true, {}], ['__proto__', false, {}], ['devops', 'ja', {}]]) assert.throws(() => switchModule(id, on, v, f, at('d')), undefined, id);
  assert.equal(readFileSync(f, 'utf8'), was); assert.ok(!existsSync(f + '.neu')); assert.throws(() => switchModule('devops', false, {}, at('gibtesnicht.json'), at('d')));
  switchModule('devops', true, { 'devops.organisation': ' org ', 'devops.projekt': 'Mein Projekt', 'telegram': 'C:/x', 'post.claude': true }, f, at('d')); assert.deepEqual(read('b.json'), { name: 'B', devops: { organisation: 'org', projekt: 'Mein Projekt' } });
});
test('own models off: Claude reads mail only with the consent in the file', () => {
  const ki = { endpunkt: 'https://x.openai.azure.com', klein: { modell: 'k', ein: 1, aus: 1 }, gross: { modell: 'g', ein: 1, aus: 1 } }, post = { mandant: 'm', app: 'a', eingang: true };
  const on = switchModule('ki', false, {}, put('c.json', { azure: { ki }, post }), at('d')); assert.deepEqual([on.ki, on.mail, on.eingang], [false, true, false]); assert.throws(() => switchModule('eingang', true, {}, at('c.json'), at('d')));
  assert.equal(switchModule('mail', false, {}, put('c.json', { azure: { ki }, post }), at('d')).eingang, false);
  assert.equal(switchModule('eingang', true, {}, put('c.json', { azure: { ki }, post: { ...post, eingang: false } }), at('d')).eingang, true);
});
test('an odd "aus" is named', () => { for (const aus of ['mail', ['x'], [1]]) assert.equal(settings(put('e.json', { aus })).wrong.length, 1); });
test('on the page: switch, see that a restart is due, restart', { timeout: 90000 }, async () => {
  put('s.json', { sprache: 'de', daten: at('daten') }); const { ZENTRALE_DATEN: _, ...rest } = process.env, server = spawn(process.execPath, ['server/index.mjs'], { cwd: ROOT, stdio: 'ignore', env: { ...rest, PORT: String(PORT), ZENTRALE_TELEFON: String(PORT + 1), ZENTRALE_EINSTELLUNGEN: at('s.json'), ZENTRALE_OLLAMA: 'http://127.0.0.1:9', CLAUDE_CONFIG_DIR: at('claude'), USERPROFILE: at('home') } });
  const get = async p => (await fetch(URL_ + p)).json(), back = async not => { for (let i = 0; i < 150; i++) { try { const { key } = await get('/api/state'); if (key !== not) return key; } catch { /* not there */ } await new Promise(r => setTimeout(r, 200)); } assert.fail('the server does not answer'); };
  const key = await back(null), post = (b, k = key) => fetch(URL_ + '/api/act', { method: 'POST', headers: { origin: URL_, 'content-type': 'application/json', 'x-zentrale': k }, body: JSON.stringify(b) }), one = async () => { const m = await get('/api/module'); return [m.pending, m.list.find(x => x.id === 'planner')]; };
  let [pending, planner] = await one(); assert.deepEqual([pending, planner.on, planner.entered, planner.fields], [false, false, false, ['aufgaben.planner']]);
  assert.equal((await post({ do: 'module', id: 'planner', on: true, values: { 'aufgaben.planner': 'abc' } })).status, 409); assert.equal((await post({ do: 'module', id: 'planner', on: true, values: { 'aufgaben.planner': 'abcdefghij12' } })).status, 200);
  [pending, planner] = await one(); assert.deepEqual([pending, planner.on, planner.wanted], [true, false, true]); assert.equal((await post({ do: 'restart' }, 'falsch')).status, 403);
  const end = new Promise(r => server.on('exit', r)); assert.equal((await post({ do: 'restart' })).status, 200); assert.equal(await end, 0); await back(key);
  [pending, planner] = await one(); assert.deepEqual([pending, planner.on], [false, true]);
});
