// node --test: the watcher, without Claude and without the real agents.
import assert from 'node:assert/strict'; import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import test, { after } from 'node:test';
const root = mkdtempSync(join(tmpdir(), 'waechter-')); process.env.ZENTRALE_DATEN = root; after(() => rmSync(root, { recursive: true, force: true }));
const Q = await import('../waechter/auftraege.mjs');
const { facts, material, pick, settle, weekly, weekMaterial } = await import('../waechter/regeln.mjs'), W = await import('../server/waechter.mjs');

const NOW = Date.parse('2027-01-06T12:00:00Z'), MIN = 60000, at = m => new Date(NOW - m * MIN).toISOString(), agent = { id: 'a', name: 'A', group: 'G', purpose: 'Macht Texte', steps: [{ id: 'text', name: 'Text schreiben' }] };
const run = (id, ago, more = {}) => ({ id, start: at(ago), end: at(ago - 10), outcome: 'good', title: id, text: 'fertig', steps: [{ step: 'text', round: 1, start: at(ago), end: at(ago - 10), ok: true, text: 'Text', cost: 1, prompt: 'P', answer: 'A' }], ...more });
const stand = (more = {}) => ({ seen: [], tries: {}, checks: [], proposals: [], week: null, begun: NOW - 5 * 86400000, ...more }), keys = (runs, s = stand(), who = agent) => pick([{ agent: who, runs }], s, NOW).map(x => x.run.id);

test('looked at is what ended, is new, and had Claude in it or failed', () => {
  const quiet = { steps: [{ step: 'x', start: at(30), end: at(29), ok: true, text: '' }] };
  assert.deepEqual(keys([run('alt', 9000), run('gesehen', 60), run('eins', 50), run('leer', 40, quiet), run('kaputt', 39, { ...quiet, outcome: 'problem' }), run('p', 30, { title: 'Probelauf: x' }), run(`laeuft-${process.pid}`, 5, { end: null })], stand({ seen: ['a/gesehen'] })), ['eins', 'kaputt']);
  assert.deepEqual(keys([run('eins', 50)], stand(), { ...agent, id: 'zentrale-waechter' }), []); assert.deepEqual(keys([run('vorher', 60 * 40), run('eins', 50)], stand({ begun: undefined })), ['eins']);
});
test('the figures say what is unusual', () => {
  const before = [1, 2, 3].map(i => run('v' + i, 1000 + i)), one = facts({ run: run('x', 50), before }); assert.equal(one.odd, false); assert.match(one.text, /Kosten 1,00 \$ \(sonst 1,00 \$\)/);
  const bad = i => ({ step: 'text', round: i, start: at(50), end: at(49), ok: false, text: 'zu lang', cost: 1 }), two = facts({ run: run('y', 50, { steps: [bad(1), bad(2), bad(3)] }), before }); assert.equal(two.odd, true); assert.match(two.text, /text 3-mal/);
});
test('a long record is cut, but every step stays', () => { const s = Array.from({ length: 40 }, (_, i) => ({ step: 'text', round: i + 1, start: at(50), end: at(49), ok: true, text: 't'.repeat(9000), prompt: 'p'.repeat(90000), answer: 'a'.repeat(90000), cost: 1 })), m = material({ agent, run: run('x', 50, { steps: s }), before: [] }); assert.ok(m.length < 60000, m.length); assert.match(m, /--- 40\. Text schreiben/); });
test('the week: after Sunday evening, once', () => {
  assert.equal(weekly(stand(), NOW), true); assert.equal(weekly(stand({ week: { t: NOW - 86400000 } }), NOW), false); assert.equal(weekly(stand({ begun: NOW }), NOW), false); assert.equal(weekly(stand({ begun: undefined }), NOW), false);
  const m = weekMaterial([{ agent, runs: [run('neu', 50), run('uralt', 20000)] }], [{ t: NOW, agent: 'a', text: 'gut' }], NOW); assert.match(m, /LAUF neu/); assert.ok(!m.includes('uralt'));
});
const idea = (more = {}) => ({ agent: 'a', titel: 'Länge schon im Prompt vorgeben', problem: 'p', vorschlag: 'v', nutzen: 'n', beleg: 'der Text ist zu lang', auftrag: 'Bitte ändern', ...more }), TEXT = 'Prüfer:  der Text\nist zu lang, bitte kürzen';
test('a proposal needs a proof, a known agent, and must be new', () => {
  assert.equal(settle([idea()], TEXT, [], ['a'], 1).length, 1); for (const x of [{ beleg: 'steht nirgends im Protokoll' }, { beleg: 'zu lang' }, { agent: 'b' }, { auftrag: ' ' }]) assert.equal(settle([idea(x)], TEXT, [], ['a'], 1).length, 0);
  assert.equal(settle([idea({ titel: 'Die Länge im Prompt schon vorgeben' })], TEXT, [{ ...idea(), state: 'abgelehnt' }], ['a'], 1).length, 0); assert.equal(settle([idea()], TEXT, Array.from({ length: 9 }, () => ({ agent: 'z', titel: 'x', state: 'offen' })), ['a'], 1).length, 0);
});
test('three at a time; an answer moves the next one up and stays', () => {
  mkdirSync(W.HOME, { recursive: true }); writeFileSync(join(W.HOME, 'stand.json'), JSON.stringify(stand({ proposals: ['1', '2', '3', '4'].map(id => ({ ...idea({ titel: 'T' + id }), id, t: 1 })) })));
  assert.deepEqual(W.view().open.map(p => p.id), ['1', '2', '3']); assert.equal(W.view().more, 1); assert.deepEqual(W.eye(), { about: null, open: 3 });
  for (const [id, how] of [['4', 'ja'], ['weg', 'ja'], ['1', 'egal'], ['1', 'erledigt'], ['__proto__', 'ja']]) assert.throws(() => W.decide(id, how), /nicht mehr|Ja oder nein/);
  W.decide('1', 'ja'); W.decide('2', 'nein'); assert.deepEqual(W.view().open.map(p => p.id), ['3', '4']); assert.deepEqual(W.view().accepted.map(p => p.id), ['1']); assert.throws(() => W.decide('2', 'ja'));
  W.decide('1', 'erledigt'); assert.equal(W.view().accepted.length, 0); assert.equal(JSON.parse(readFileSync(join(W.HOME, 'antworten.json'), 'utf8'))['1'].state, 'erledigt');
});
test('an order that the code already fulfils leaves the page, a failed one stays', () => {
  mkdirSync(W.HOME, { recursive: true }); writeFileSync(join(W.HOME, 'stand.json'), JSON.stringify(stand({ proposals: ['v1', 'v2', 'v3'].map(id => ({ ...idea({ titel: 'T' + id }), id, t: 1 })) }))); writeFileSync(join(W.HOME, 'antworten.json'), '{}');
  W.decide('v1', 'ja'); W.decide('v2', 'ja'); Q.keep('v1', { state: 'behoben', why: 'steht schon im Code' }); Q.keep('v2', { state: 'gescheitert', why: 'ging nicht' }); Q.keep('v3', { state: 'behoben', why: 'nie angenommen' });
  const v = W.view(); assert.deepEqual(v.accepted.map(p => p.id), ['v2']); assert.deepEqual(v.fixed.map(p => [p.id, p.why]), [['v1', 'steht schon im Code']]); assert.deepEqual(v.open.map(p => p.id), ['v3']); assert.throws(() => W.decide('v1', 'erledigt'));
});
test('already fixed counts only when Claude says so with a reason and changed nothing', () => {
  const r = { geschafft: false, schon_behoben: true, grund: 'steht in x.mjs' }; assert.equal(Q.alreadyFixed(r, []), true);
  for (const [x, files] of [[{ ...r, geschafft: true }, []], [{ ...r, schon_behoben: false }, []], [{ ...r, grund: ' ' }, []], [r, ['a.mjs']]]) assert.equal(Q.alreadyFixed(x, files), false);
});
