import assert from 'node:assert/strict';
import test from 'node:test';
import { freed, DAY, HOUR, decide, report, told, troubles } from '../morgen/regeln.mjs';
const NOW = new Date('2026-12-29T07:00:00').getTime(), MIN = 60000;
const agent = (more = {}) => ({ id: 'a', name: 'Nachtagent', group: 'AlphaPilot', quiet: false, steps: [{ id: 'film', name: 'Film' }, { id: 'warten', name: 'Rechner frei?' }], runs: [], posts: [], ...more }), state = (agents, issues = []) => ({ now: NOW, agents, issues });
const running = (step, since) => ({ start: NOW - since, running: true, current: step, outcome: 'running', title: 'Reel', steps: [{ step, start: NOW - since, t: NOW - since, done: false }] }), past = (step, took) => ({ start: NOW - 20 * HOUR, outcome: 'good', title: 'Alt', steps: [{ step, start: NOW - 20 * HOUR, t: NOW - 20 * HOUR + took, done: true, cost: 0.5 }] });

test('a step that hangs is noticed, waiting and a slow night are not', () => {
  assert.match(troubles(state([agent({ runs: [past('film', 20 * MIN), running('film', 70 * MIN)] })]))[0].text, /„Film“ läuft seit 70 Minuten, sonst etwa 20/);
  assert.deepEqual(troubles(state([agent({ runs: [past('film', 20 * MIN), running('film', 50 * MIN)] })])), []); assert.deepEqual(troubles(state([agent({ runs: [past('warten', MIN), running('warten', 5 * HOUR)] })])), []);
});
test('messages count, changed posts and healed ones do not', () => {
  const i = (title, level = 'warn', id = 'a') => ({ agent: id, name: 'N', group: 'G', title, level, text: 'x' });
  assert.deepEqual(troubles(state([], [i('Fehler'), i('Angehalten', 'halt'), i('11 Beiträge geändert'), i('Beitrag geändert'), i('Wieder in Ordnung', 'healed'), i('Fehler', 'warn', 'zentrale-alarm')])).map(t => t.key), ['a|Fehler', 'a|Angehalten']);
});
test('told once a day, only if it stays, not at night', () => {
  const t = [{ key: 'k', text: 'x' }]; let r = decide({}, t, NOW); assert.equal(r.send.length, 0); r = decide(r.next, t, NOW + 15 * MIN, { quiet: true }); assert.equal(r.send.length, 0); r = decide(r.next, t, NOW + 30 * MIN); assert.equal(r.send.length, 1);
  r = decide(r.next, t, NOW + 45 * MIN); assert.equal(r.send.length, 0); r = decide(r.next, [], NOW + 60 * MIN); r = decide(r.next, t, NOW + 75 * MIN); assert.equal(r.send.length, 0); assert.equal(decide(r.next, t, NOW + 31 * MIN + DAY).send.length, 1);
  r = decide(r.next, [], NOW + 90 * MIN); r = decide(r.next, [], NOW + 90 * MIN + HOUR); assert.deepEqual(r.next, {});
});
test('what the morning report told the alarm keeps to itself', () => { const t = [{ key: 'k', text: 'x' }]; assert.equal(decide(told({}, t, NOW), t, NOW + 20 * MIN).send.length, 0); });
test('the report: what ran, what waits, what goes out, what is due', () => {
  const posts = [{ title: 'Eins', state: 'wartet' }, { title: 'Zwei', state: 'freigegeben', planned: NOW + 2 * HOUR }, { title: 'Drei', state: 'freigegeben', planned: NOW + 30 * HOUR }];
  const text = report(state([agent({ runs: [past('film', MIN)], posts }), agent({ id: 'zentrale-morgenbericht', name: 'Selbst', runs: [past('regie', MIN)] }), agent({ name: 'Still', quiet: true, runs: [past('film', MIN)] })], [{ agent: 'a', name: 'N', group: 'G', title: 'Fehler', level: 'warn', text: '' }]), [{ title: 'Alt', due: '2026-12-20' }, { title: 'Bald', due: '2026-12-30' }, { title: 'Fern', due: '2027-02-01' }, { title: 'Ohne', due: null }]);
  for (const x of [/✅ Nachtagent \(AlphaPilot\): Alt/, /Freigabe\n• AlphaPilot: Eins/, /09:00 AlphaPilot: Zwei/, /Überfällig: Alt/, /Mi\.?, 30\.12\.?: Bald/, /N \(G\): Fehler/, /1,50 \$/]) assert.match(text, x); for (const x of [/Drei/, /Fern/, /Ohne/, /Still/, /Selbst/]) assert.doesNotMatch(text, x);
  assert.match(report(state([]), 'Planner nicht lesbar.'), /Planner nicht lesbar/);
});
test('the limit is over: told once, with the projects and without the names', () => {
  const s = (name, project, limit) => ({ name, project, limit }), [a, ...more] = freed([s('Geheim', 'x', { until: 5, free: true }), s('Zwei', 'x', { until: 5, free: true }), s('Drei', 'y', { until: 9, free: false }), s('Vier', 'z', null)]);
  assert.equal(more.length, 0); assert.match(a.text, /2 Gespräche können weitergehen \(x\)/); assert.doesNotMatch(a.text, /Geheim/); assert.equal(a.once, true);
});
