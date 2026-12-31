// What is ticked off by itself, against an own folder; Claude and the Planner are not asked.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
const root = mkdtempSync(join(tmpdir(), 'abgleich-')); process.env.ZENTRALE_DATEN = root;
const m = await import('../wissen/speicher.mjs'), e = await import('../wissen/erledigt.mjs'), r = await import('../abgleich/regeln.mjs'), h = await import('../server/heute.mjs'), f = await import('../wissen/fakten.mjs');
after(() => { m.close(); rmSync(root, { recursive: true, force: true }); });
const NOW = Date.now(), T = NOW - 3600000, say = (me, text, t) => ({ me, text, t }), talk = (rows, from = 0, at = 1) => m.grow({ key: 'a', place: 'Alpha', title: 'Tempo', from, at, rows });
talk([say(true, 'Bitte prüfen.', T), say(false, 'Ich sehe nach.', T + 1), say(false, 'Geprüft.', T + 2)]);

test('only what is new is a source, what came before is there for the context', () => {
  const from = e.newest(); assert.deepEqual(e.heard(from, NOW), []); talk([say(true, 'Stell es live.', T + 3), say(false, 'Moment.', T + 4), say(false, 'Es ist live. token=geheim123', T + 5)], 1, 2);
  const list = e.heard(from, NOW); assert.deepEqual(list[0].list.map(x => [x.text.slice(0, 13), x.old]), [['Bitte prüfen.', true], ['Ich sehe nach', true], ['Geprüft.', true], ['Stell es live', false], ['Moment.', false], ['Es ist live. ', false]]);
  const { text, marks } = r.material(list, [{ repo: 'alpha', t: T, text: 'Schneller' }, { repo: 'alpha', t: T, text: 'Von heute früh', old: true }]); assert.deepEqual([...marks.keys()], ['G1.3', 'G1.4', 'G1.5', 'C1']); assert.doesNotMatch(text, /geheim123/); assert.match(text, /\[früher\] [^\n]*Von heute früh/); assert.equal(e.before(T + 3), from); assert.equal(e.before(NOW + 1), e.newest());
});
test('nothing is ticked off without a real point and a real source, or by something older than the task', () => {
  const points = r.mark([{ key: 'Tempo', title: 'Tempo' }, { key: 'x1', task: 'x1', title: 'Alt', made: T + 10 }, { key: 'x2', task: 'x2', title: 'Zwei', made: T - 10 }]), marks = new Map([['G1.5', { doc: 1, t: T + 5, place: 'Alpha', source: 'Gespräch „Tempo“' }]]), i = (point, sure = 'sicher', source = 'G1.5', why = 'Ist live.') => ({ point, sure, source, why }); assert.deepEqual([...points.keys()], ['E1', 'A1', 'A2']);
  assert.deepEqual(r.settle([i('[E1]'), i('E1', 'vermutlich'), i('A1'), i('A2', 'vermutlich'), i('A9')], points, marks).map(x => [x.key, x.sure]), [['Tempo', true], ['x2', false]]);
  for (const bad of [i('E1', 'offen'), i('E1', 'sicher', 'G1.4'), i('E1', 'sicher', 'früher'), i('E1', 'sicher', 'G1.5', ' ')]) assert.deepEqual(r.settle([bad], points, marks), []); assert.equal(r.settle([i('E1: Tempo, A2', 'sicher', 'C4, G1.5', 'Ist (G1.90, C4) live.')], points, marks)[0].why, 'Ist live.');
  const hits = r.named([{ point: 'E1 Tempo ist da', source: 'C1, C2' }, { point: 'A2', source: 'G1.5' }, { point: 'E7', source: 'G1.5' }], points, new Map([...marks, ['C1', { doc: null, place: 'Beta' }]])); assert.deepEqual(hits, [{ key: 'Tempo', doc: null, place: 'Beta' }, { key: 'x2', doc: 1, place: 'Alpha' }]);
  const t = (doc, place, n = 10) => ({ doc, place, list: [{ t: doc, text: 'x'.repeat(n) }] }); assert.deepEqual(r.worth([t(1, 'Alpha'), t(2, 'Gamma'), t(3, 'Beta'), t(4, 'Beta', 90000)], hits).map(x => x.doc), [1, 3]);
});
test('it is written down with its source, can be taken back, and goes when the conversation is forgotten', () => {
  const doc = m.find('a').id, x = { key: 'x2', task: 'x2', bucket: 'Wartet', title: 'Zwei', doc, place: 'Alpha', source: 'Gespräch „Tempo“', t: T, why: 'Ist live.' }; e.finished(x); assert.equal(e.finishedSince(T)[0].why, 'Ist live.'); assert.match(m.open().prepare("SELECT text FROM piece p JOIN doc d ON d.id = p.doc WHERE d.key = 'erledigt:x2'").get().text, /Erledigt am .*Zwei\nIst live\.\nBeleg: Gespräch „Tempo“/s);
  assert.equal(e.notFinished('x2').bucket, 'Wartet'); assert.throws(() => e.notFinished('x2')); assert.ok(e.refusedKeys().has('x2')); assert.equal(m.find('erledigt:x2'), undefined); assert.deepEqual(e.finishedSince(T), []);
  e.finished({ ...x, key: 'y' }); assert.equal(f.hintTasks([{ task: 'z', doc, t: T, title: 'Gespräch „Tempo“', why: 'w' }]), 1); assert.equal(f.taskHints().get('z').kind, 'gespraech'); e.forgetFinished([doc]); assert.equal(m.find('erledigt:y'), undefined); assert.equal(e.finishedSince(T)[0].why, '');
});
test('what is done leaves the day and the next one moves up', () => {
  const p = (key, more = {}) => ({ key, task: null, url: null, title: key, why: '', ...more }), plan = { day: h.dayOf(NOW), made: NOW, before: '', projects: [], skipped: ['weg'], small: p('klein', { task: 'k' }), focus: [p('frei'), p('a', { task: 'a' }), p('#7', { url: 'u' }), p('weg'), p('vier'), p('fünf')] }; h.savePlan(plan);
  assert.deepEqual(h.openEntries(NOW).map(x => x.key), ['frei', 'vier', 'fünf']); assert.throws(() => h.finishEntry('a')); assert.throws(() => h.finishEntry('fremd')); h.finishEntry('frei');
  const t = h.today(NOW, { tasks: new Set(['k']), tickets: new Set() }); assert.deepEqual([t.focus.map(x => x.key), t.spare, t.small.key, t.finished.map(x => x.key)], [['vier', 'fünf'], 0, 'klein', ['frei', 'a', '#7']]);
  // (a list that could not be read says nothing)
  assert.deepEqual(h.today(NOW).focus.map(x => x.key), ['a', '#7', 'vier']); assert.deepEqual(h.keep({ ...plan, skipped: [] }, h.readPlan()).done, ['frei']); h.reopenEntry('frei'); assert.equal(h.today(NOW).focus[0].key, 'frei'); assert.match(h.prompt([], [], NOW, ['Tempo']), /HEUTE SCHON ERLEDIGT[^\n]*\n- Tempo/);
});
