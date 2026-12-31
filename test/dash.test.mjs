// What the dashboard is told: counts and short lines from all views, and nothing that a telephone must not see.
import assert from 'node:assert/strict';
import test from 'node:test';
import { essence } from '../server/dash.mjs';

const now = new Date('2026-12-30T12:00:00').getTime(), HOUR = 3600000;
const agent = (id, more = {}) => ({ id, name: id, group: 'Test', lamp: { kind: 'ready', text: 'Bereit' }, runs: [], posts: [], next: [], steps: [{ id: 'a', name: 'Schreiben' }, { id: 'b', name: 'Prüfen' }], ...more });
const state = (agents, more = {}) => ({ now, agents, issues: [], news: [], costs: { used: 55.4, limit: 1000, state: 'ok' }, gpu: { holder: null, waiting: [] }, eye: { about: null, open: 0 }, ...more });
const session = (more = {}) => ({ id: 's', name: 'Sitzung', project: 'p', folder: 'D:/geheim/p', status: 'busy', since: now - 1000, doing: { kind: 'read', text: 'Liest eine Datei', detail: 'D:/geheim/p/.env' }, say: 'GEHEIMER SATZ', agents: [], jobs: [], ...more });

test('a calm computer says so', () => {
  const d = essence({ state: state([agent('a')]) }, now); assert.equal(d.headline, 'Alles ruhig.'); assert.equal(d.level, 'calm'); assert.equal(d.machine, null); assert.equal(d.claude, null); assert.equal(d.tiles.length, 8); assert.equal(d.tiles.find(t => t.key === 'heute').value, '–');
});
test('what runs is told with its step, and what waits for the user comes first', () => {
  const run = { id: 'r', running: true, start: now - 60000, current: 'b', steps: [{ step: 'a', start: now - 60000, t: now - 30000 }, { step: 'b', start: now - 30000, done: false }], live: { text: 'prüft  den\nText' } };
  const busy = essence({ state: state([agent('a', { runs: [run] }), agent('u', { unknown: true })]), talk: { found: true, sessions: [session()], limits: { old: false, rows: [{ name: 'Woche', used: 93, reset: now + HOUR, over: false, out: null }] } } }, now);
  assert.equal(busy.headline, 'Alles läuft: 1 Agent und 1 Sitzung bei der Arbeit.'); assert.deepEqual(busy.agents.running.map(r => [r.step, r.at, r.of, r.text]), [['Prüfen', 2, 2, 'prüft den Text']]); assert.equal(busy.agents.all, 1); assert.equal(busy.claude.limits[0].tight, true);
  const posts = [{ id: 'p', title: 'Beitrag', state: 'wartet' }, { id: 'q', title: 'Geplant', state: 'freigegeben', planned: now + HOUR }];
  const mine = essence({ state: state([agent('a', { posts })], { eye: { about: null, open: 2 } }), talk: { found: true, sessions: [session({ status: 'waiting', permission: true, doing: null })], limits: null } }, now);
  assert.equal(mine.headline, '4 Sachen warten auf dich.'); assert.equal(mine.level, 'you'); assert.equal(mine.claude.list[0].text, 'Wartet auf deine Freigabe'); assert.deepEqual(mine.tiles.filter(t => t.alert).map(t => t.key), ['beitraege', 'claude', 'waechter']); assert.deepEqual(mine.posts.map(p => [p.title, p.waits, p.t]), [['Beitrag', true, null], ['Geplant', false, now + HOUR]]);
  const halt = essence({ state: state([agent('a')], { issues: [{ level: 'halt', name: 'Posten', title: 'Angehalten' }, { level: 'healed' }] }) }, now); assert.equal(halt.headline, 'Posten steht.'); assert.equal(halt.level, 'halt'); assert.equal(halt.tiles.find(t => t.key === 'log').value, 1);
});
test('Planner and tickets come in when they are read', () => {
  const d = essence({ state: state([]), slow: { tasks: [{ due: '2026-12-29' }, { due: '2026-12-30' }, { due: null }], tickets: 45, pulls: 1, talks: 1200, review: 7 } }, now), tile = k => d.tiles.find(t => t.key === k);
  assert.deepEqual([tile('heute').value, tile('heute').alert, tile('heute').note], [1, true, '1 Aufgabe heute fällig, 3 offen']); assert.equal(tile('tickets').note, '1 Pull Request offen'); assert.equal(tile('gedaechtnis').note, '1.200 Gespräche gemerkt');
});
test('agents that start every few minutes name no next start, and a repeated message is told once', () => {
  const news = [1, 2, 3].map(i => ({ t: now - i * 1000, name: 'Posten', group: 'Test', text: 'Lauf wurde beendet', outcome: 'problem' }));
  const d = essence({ state: state([agent('oft', { next: [now + 60000, now + 360000] }), agent('nachts', { next: [now + HOUR, now + 25 * HOUR] })], { news }) }, now);
  assert.deepEqual(d.agents.heat.rows.map(r => r.next), [null, now + HOUR]); assert.deepEqual(d.news.map(n => [n.who, n.n]), [['Posten, Test', 3]]);
});
test('no path, no detail of a tool and no sentence of Claude leaves the computer', () => {
  const text = JSON.stringify(essence({ state: state([agent('a')], { key: 'SCHLUESSEL' }), talk: { found: true, sessions: [session()], limits: null }, load: { from: now - 300000, to: now, latest: { t: now, cpu: 10, ram: 8, ramAll: 16, gpu: null }, points: [{ t: now, cpu: 10, ram: 8, ramAll: 16, gpu: null }] } }, now));
  for (const secret of ['geheim', 'GEHEIM', '.env', 'SCHLUESSEL']) assert.equal(text.includes(secret), false, secret); assert.match(text, /"ram":50/);
});
test('the heatmap counts the minutes of every hour, marks the hour of a failure, and a post brings its picture', () => {
  const runs = [{ start: now - 26 * HOUR, end: now - 25 * HOUR, outcome: 'good' }, { start: now - 90 * 60000, end: now - 45 * 60000, outcome: 'good' }, { start: now - 3 * HOUR, end: now - 3 * HOUR, outcome: 'problem' }, { start: now - 10 * 60000, running: true }];
  const d = essence({ state: state([agent('a', { runs, posts: [{ title: 'Bild', format: 'Reel', state: 'freigegeben', planned: now + HOUR, cover: '/media/abc' }, { title: 'Alt', state: 'gepostet', posted: now - HOUR }] })]) }, now), row = d.agents.heat.rows[0];
  assert.equal(d.agents.heat.from, now - 23 * HOUR); assert.equal(row.min.length, 24); assert.deepEqual(row.min.slice(-4), [1, 30, 25, 0]); assert.deepEqual(row.bad, [20]); assert.equal(row.min.slice(0, 20).every(m => m === 0), true);
  assert.deepEqual(d.posts, [{ title: 'Bild', format: 'Reel', group: 'Test', t: now + HOUR, waits: false, cover: '/media/abc' }]);
});
test('helpers and commands of the sessions are counted', () => {
  const c = essence({ state: state([]), talk: { found: true, sessions: [session({ agents: [{ since: now }, { since: now }], jobs: [{ since: now }, { server: true }] }), session({ id: 't', status: 'idle' })], limits: null } }, now).claude;
  assert.deepEqual([c.helpers, c.jobs, c.working, c.quiet, c.list[0].helpers, c.list[0].jobs], [2, 1, 1, 1, 2, 1]);
});
