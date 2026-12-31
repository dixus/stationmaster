import assert from 'node:assert/strict';
import test from 'node:test';
import { duration, inWords, occurrences } from '../server/schedule.mjs';
import { runsFrom } from '../server/runs.mjs';
import { nothingYet } from '../server/adapters/aufgezeichnet.mjs';
import { changedPosts, cut, stopped } from '../server/state.mjs';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const T = s => Date.parse(s), MIN = 60000, HOUR = 60 * MIN;
const daily = { kind: 'MSFT_TaskDailyTrigger', days: 1, start: '2026-12-27T00:05:00+01:00' };

test('durations', () => { assert.equal(duration('PT15M'), 15 * MIN); assert.equal(duration('P1D'), 24 * HOUR); assert.equal(duration(''), null); assert.equal(duration(null), null); });
test('every 15 minutes, across midnight, without gaps or doubles', () => {
  const list = occurrences({ ...daily, every: 'PT15M', during: 'P1D' }, T('2026-12-28T23:00:00+01:00'), T('2026-12-29T01:00:00+01:00'));
  assert.equal(list[0], T('2026-12-28T23:05:00+01:00')); assert.equal(list.length, 8); assert.ok(list.every((t, i) => !i || t - list[i - 1] === 15 * MIN));
});
test('daily once', () => assert.deepEqual(occurrences({ ...daily, start: '2026-12-25T12:00:00+01:00' }, T('2026-12-27T12:00:01+01:00'), T('2026-12-29T12:00:01+01:00')), [T('2026-12-28T12:00:00+01:00'), T('2026-12-29T12:00:00+01:00')]));
test('hourly without an end', () => assert.equal(occurrences({ kind: 'MSFT_TaskTimeTrigger', start: '2026-12-19T14:30:53+01:00', every: 'PT1H' }, T('2026-12-27T18:00:00+01:00'), T('2026-12-27T19:00:00+01:00'))[0], T('2026-12-27T18:30:53+01:00')));
test('weekly on chosen days', () => {
  const list = occurrences({ kind: 'MSFT_TaskWeeklyTrigger', start: '2026-12-21T08:00:00', weekdays: 2 + 16, weeks: 1 }, new Date('2026-12-27T00:00:00').getTime(), new Date('2027-01-03T00:00:00').getTime());
  assert.deepEqual(list.map(t => new Date(t).getDay()), [1, 4]);
});
test('a switched-off trigger never fires', () => assert.deepEqual(occurrences({ ...daily, enabled: false }, 0, T('2027-01-01')), []));
test('the plan in words', () => assert.equal(inWords([{ kind: 'MSFT_TaskTimeTrigger', start: '2026-12-19T14:30:53', every: 'PT1H' }, { kind: 'MSFT_TaskLogonTrigger' }]), 'stündlich und nach der Anmeldung'));

test('events become runs', () => {
  const e = (id, run, t, code) => ({ id, run, t: `2026-12-27T10:${t}:00Z`, code });
  const runs = runsFrom([e(201, 'x', '00', 0), e(100, 'a', '01'), e(201, 'a', '02', 0), e(102, 'a', '02'), e(100, 'b', '03'), e(201, 'b', '04', 1), e(102, 'b', '04'), e(100, 'c', '05'), e(100, 'd', '06')], true);
  assert.deepEqual(runs.map(r => r.id), ['a', 'b', 'c', 'd']); assert.equal(runs[0].problem, null); assert.match(runs[1].problem, /Fehlercode 1/); assert.match(runs[2].problem, /Rechner/); assert.equal(runs[3].running, true);
});

test('a prompt is cut out of the source', () => { assert.equal(cut('export const a = o => ask(`Hallo ${o.x ? `ja` : ``}!`,\r\n  obj({}))', 'export const a'), 'Hallo ${o.x ? `ja` : ``}!'); assert.match(cut('', 'x'), /nicht gefunden/); });
test('a run that Windows ended is not shown as still working', () => {
  const ep = { outcome: null, text: '', current: 'produktion', reached: 'produktion', failedAt: null, live: { text: 'x' }, steps: [{ step: 'regie', done: true, ok: true }, { step: 'produktion', done: false, ok: true }] }; stopped(ep, { end: 5, problem: 'Beendet mit Fehlercode 4294967295' });
  assert.equal(ep.outcome, 'problem'); assert.equal(ep.current, null); assert.equal(ep.live, null); assert.equal(ep.failedAt, 'produktion'); assert.deepEqual(ep.steps[1], { step: 'produktion', done: true, ok: false, t: 5 }); assert.match(ep.text, /abgebrochen/);
});
test('many changed posts are one message', () => { assert.equal(changedPosts([{ title: 'A' }]), null); assert.equal(changedPosts([{ title: 'A', changed: true }]).title, 'Beitrag geändert'); const two = changedPosts([{ title: 'A', changed: true }, { title: 'B', changed: true }]); assert.equal(two.title, '2 Beiträge geändert'); assert.match(two.text, /„A“, „B“/); });
test('a posting agent without news says whether the user has to act', () => {
  const some = (...states) => states.map(state => ({ state }));
  assert.equal(nothingYet(some('freigegeben', 'freigegeben', 'gepostet'), true, true), 'Hört auf Telegram. Kein Beitrag wartet auf dich, 2 sind freigegeben.');
  assert.equal(nothingYet(some('wartet', 'freigegeben'), true, true), 'Hört auf Telegram. 1 Beitrag wartet auf dich, 1 ist freigegeben.');
  assert.equal(nothingYet([], true, false), 'Prüft, was dran ist. Kein Beitrag wartet auf dich, keiner ist freigegeben.');
  assert.equal(nothingYet(some('wartet'), false, true), 'Nichts gepostet, keine neue Antwort von dir.');
});

test('open topics of the editorial plan show with their day, done and undated ones do not', async () => {
  const { topics } = await import('../server/adapters/beitraege.mjs'), dir = mkdtempSync(join(tmpdir(), 'plan-'));
  try {
    writeFileSync(join(dir, 'plan.json'), JSON.stringify([{ nr: 1, title: 'A', state: 'gemacht', planned: null }, { nr: 2, title: 'B', angle: 'Blick', state: 'offen', planned: '2027-01-02' }, { nr: 3, title: 'C', state: 'offen', planned: null }, { nr: 4, title: 'D', state: 'offen', planned: 'bald' }]));
    assert.deepEqual(topics(dir), [{ id: 'thema2', title: 'B', part: '', note: 'Blick', planned: new Date(2027, 0, 2, 9).getTime() }]); assert.deepEqual(topics(join(dir, 'fehlt')), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
