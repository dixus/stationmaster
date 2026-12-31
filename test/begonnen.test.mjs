// What is already being worked on is not offered as an order again. Against an own folder.
if (!process.env.ZENTRALE_EINSTELLUNGEN) throw new Error('Bitte mit „npm test“ starten.');
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
const root = mkdtempSync(join(tmpdir(), 'begonnen-')); process.env.ZENTRALE_DATEN = join(root, 'daten');
const m = await import('../wissen/speicher.mjs'), { begun } = await import('../wissen/begonnen.mjs'), { inReview, withPulls } = await import('../server/devops.mjs'), h = await import('../server/heute.mjs'), { dayView } = await import('../public/heute.js'); after(() => { m.close(); rmSync(root, { recursive: true, force: true }); });
const T = Date.now(), say = (me, text, t) => ({ me, text, t }), talk = (key, rows) => m.grow({ key: `p/${key}.jsonl`, place: 'Alpha', title: key, from: 0, at: 1000, rows }), order = name => `Der ganze Auftrag steht in D:/x/uebergaben/${name}.md, lies ihn zuerst.`;

test('an order counts once a conversation begins with it, for two weeks after the last word', () => {
  talk('Eins', [say(true, order('ticket-7'), T - 20 * 86400000), say(false, 'Fertig.', T - 1000)]); talk('Zwei', [say(true, order('heute-2026-12-30-8'), T)]); talk('Drei', [say(true, order('heute-2026-12-30-Websitepflegen'), T)]); talk('Alt', [say(true, order('ticket-9'), T - 15 * 86400000)]); talk('Claude', [say(false, order('ticket-10'), T)]); talk('Erwähnt', [say(true, 'Was ist mit #11?', T)]);
  const at = begun(T); assert.deepEqual(at('#7'), { title: 'Eins', t: T - 1000 }); assert.equal(at('#8').title, 'Zwei'); assert.equal(at('Website pflegen').title, 'Drei'); for (const k of ['#9', '#10', '#11', '#1', '#77']) assert.equal(at(k), null, k);
});
test('a pull request belongs to the ticket its title names; a draft is not handed in', () => {
  const [a, b, c, d] = withPulls(['#7', '#71', '#8', '#9'].map(id => ({ id })), [{ id: '!1', title: 'fix #71', draft: false, url: 'u' }, { id: '!2', title: 'feat #8', draft: true, url: 'v' }, { id: '!3', title: 'a #9', draft: true, url: 'w' }, { id: '!4', title: 'b #9', draft: false, url: 'x' }]);
  assert.equal(a.pull, undefined); assert.deepEqual([a, b, c, d].map(inReview), [false, true, false, true]); assert.equal(d.pull.id, '!4');
});
test('what others review leaves the day but is named, and what is in work has no order button', () => {
  const code = { kind: 'code', who: '', label: 'Auftrag schreiben' }, e = key => ({ key, task: null, url: 'https://x', title: `${key} Titel`, due: null, why: 'w', help: code }), pull = { id: '!5', url: 'https://p', draft: false };
  h.savePlan({ day: h.dayOf(T), made: T, before: h.dayOf(T), skipped: [], projects: [], small: null, focus: [e('#1'), e('#2'), e('#3')] });
  const p = h.today(T, { tasks: null, tickets: null, waiting: new Map([['#1', pull]]) }); assert.deepEqual(p.focus.map(f => f.key), ['#2', '#3']); assert.deepEqual(p.waiting, [{ key: '#1', url: 'https://x', title: '#1 Titel', pull }]); assert.deepEqual(p.finished, []); assert.deepEqual(h.today(T).waiting, []);
  const el = (_, __, ...kids) => ({ kids }), text = x => (Array.isArray(x) ? x.map(text).join(' ') : x?.kids ? text(x.kids) : typeof x === 'string' ? x : ''), page = dayView({ h: el, when: () => 'heute', now: () => T, again: () => {}, fresh: async () => {} });
  p.focus[0].begun = { title: 'Zwei', t: T }; const seen = text(page({ plan: p, ticked: [], chats: [], planner: { tasks: [] }, columns: [], devops: { tickets: [], pulls: [], groups: [], agent: { work: [], closed: [], now: null } } }, null, []));
  assert.match(seen, /#2 Titel.*Schon in Arbeit in Claude Code: Gespräch „Zwei“/s); assert.equal(seen.match(/Auftrag schreiben/g).length, 1); assert.match(seen, /Wartet auf Review.*Pull Request 5/s);
  assert.match(h.prompt([], [], T, [], ['fix #1']), /WARTET AUF REVIEW[^\n]*\n- fix #1/); assert.doesNotMatch(h.prompt([], [], T), /WARTET AUF REVIEW/);
});
