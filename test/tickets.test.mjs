import assert from 'node:assert/strict';
import test from 'node:test';
import { AGAIN, alone, aside, assessment, customer, doubtful, due, message, plain, secure, settle, stamp, unanswered, worth } from '../tickets/regeln.mjs';
import { described, guarded as guard, repoOf } from '../tickets/repos.mjs';
import { judged } from '../tickets/urteile.mjs';
import { dayView } from '../public/heute.js';
const T = o => ({ id: '1', group: 'Änderungen', tags: ['Produkt'], pulls: [], branches: [], changed: 5, ...o });
const A = o => ({ urteil: 'machbar', grund: 'Klar.', fragen: [], plan: ['a'], kriterien: ['b'], dateien: ['web/src/App.tsx'], bereiche: ['oberflaeche'], aufwand: 'klein', ...o }), there = f => ['web/src/App.tsx', 'api/src/lib/auth.ts', 'infra/main.bicep'].includes(f);

test('HTML becomes text, and nothing is unescaped twice', () => { assert.equal(plain('<p><strong>Fehler:</strong> A&nbsp;&amp; B</p><ul><li>eins</li><li>zwei</li></ul>'), 'Fehler: A & B\n- eins\n- zwei'); assert.equal(plain('&amp;lt;b&gt;'), '&lt;b>'); assert.equal(plain(null), ''); });
test('what is never looked at', () => {
  assert.equal(aside(T()), null); assert.ok(secure(T({ group: 'Sicherheit' }))); assert.ok(secure(T({ tags: ['Security'] }))); assert.ok(!secure(T())); assert.ok(aside(T({ group: 'Epics' }))); assert.ok(aside(T({ group: 'In Arbeit' })));
  assert.match(aside(T({ pulls: [{ id: '9', status: 'active' }] })), /9 ist offen/); assert.match(aside(T({ branches: ['1.Feature.X'] })), /1\.Feature\.X/); assert.equal(aside(T({ branches: ['1.Feature.X'], pulls: [{ id: '9', status: 'abandoned' }] })), null);
});
test('judged again only when the ticket or a pull request changed', () => { const p = s => T({ pulls: [{ id: '9', status: s }] }); assert.equal(stamp(p('active')), stamp(p('active'))); assert.notEqual(stamp(p('active')), stamp(p('completed'))); assert.notEqual(stamp(T()), stamp(T({ changed: 6 }))); const was = { stamp: stamp(T()), made: 0 }; assert.equal(due(T(), was, 1000), false); assert.equal(due(T({ changed: 6 }), was, 1000), true); assert.equal(due(T(), was, AGAIN + 1), true); assert.equal(due(T(), undefined, 0), true); });
test('a better text only for work that is still open', () => { assert.equal(settle(A({ fassung: ' Neu ' }), there).draft, 'Neu'); assert.equal(settle(A({ urteil: 'fertig', fassung: 'x' }), there).draft, ''); assert.equal(settle(A({ urteil: 'ueberholt', fassung: 'x' }), there).verdict, 'ueberholt'); });
test('the rules win over Claude', () => {
  assert.equal(settle(A(), there).verdict, 'machbar'); assert.match(settle(A(), there, undefined, true).held, /Sicherheit/);
  for (const [o, why] of [[{ bereiche: ['texte', 'rechte'] }, /Rechte/], [{ dateien: ['web/src/App.tsx', 'api/src/lib/auth.ts'] }, /auth\.ts/], [{ aufwand: 'gross' }, /groß/], [{ dateien: ['web/src/Erfunden.tsx'] }, /Keine der/], [{ kriterien: [] }, /prüft/]]) { const r = settle(A(o), there, f => guard('produkt', f)); assert.equal(r.verdict, 'mensch'); assert.match(r.held, why); }
  assert.equal(settle(A({ urteil: 'fertig', dateien: [] }), there).verdict, 'rueckfrage'); assert.equal(settle(A({ urteil: 'fertig' }), there).verdict, 'fertig'); assert.equal(settle(A({ urteil: 'constructor' }), there).verdict, 'mensch'); assert.equal(settle(A({ urteil: 'rueckfrage' }), there).questions.length, 1);
});
test('advice to close comes with a comment and is never carried out alone', () => {
  assert.equal(settle(A({ urteil: 'unnoetig' }), there).verdict, 'mensch'); const was = settle(A({ urteil: 'rueckfrage', fassung: 'x' }), there), use = { punkte: [1, 2].map(nummer => ({ nummer, stand: 'geklaert', beleg: 'web/src/App.tsx' })), teile: [{ teil: 'A', stand: 'doppelt' }, { teil: 'B', stand: 'fehlt' }], empfehlung: 'schliessen', grund: 'G', kommentar: ' Erfüllt durch #2. ' }, v = worth(was, use); assert.equal(v.verdict, 'unnoetig'); assert.equal(v.suggest, 'Erfüllt durch #2.'); assert.equal(v.draft, ''); assert.equal(v.questions.length, 1); assert.deepEqual(v.lost, ['B']); assert.equal(worth(was, { ...use, empfehlung: 'umsetzen', teile: [...use.teile, { teil: 'C', stand: 'erfuellt' }] }).verdict, 'unnoetig');
  for (const o of [{ empfehlung: 'umsetzen' }, { empfehlung: 'ausnahme' }, { kommentar: '' }, { teile: [] }, { teile: [{ stand: 'fehlt' }] }]) assert.equal(worth(was, { ...use, ...o }).verdict, 'rueckfrage'); assert.ok(doubtful(was)); for (const o of [{ secure: true }, { customer: true }, { kind: 'Fehler' }, { title: 'Bug.Alpha - X' }, { verdict: 'fertig' }]) assert.ok(!doubtful({ ...was, ...o })); assert.ok(!alone({ ...v, second: { ok: true } }));
  const [a] = judged([{ id: '#1', changed: 5 }], { 1: { ...v, changed: 5, made: 1 } }); assert.equal(a.check.suggest, 'Erfüllt durch #2.'); assert.equal(a.check.comment, null); assert.match(message([{ id: '1', title: 'T', ...v }], [v], 0), /Empfehlung: schließen/);
});
test('no advice to close while a point of the first look is open', () => {
  const gap = 'Ein Aktionspunkt geht aber nur mit, wenn man über einen Mail-Link kam.', was = settle(A({ urteil: 'rueckfrage', grund: gap, fragen: ['Soll er immer mitgehen?'] }), there), P = (nummer, o) => ({ nummer, antwort: 'Ja.', beleg: 'web/src/App.tsx', stand: 'geklaert', ...o });
  const use = punkte => ({ punkte, teile: [{ teil: 'A', stand: 'erfuellt' }], empfehlung: 'schliessen', grund: 'G', kommentar: 'Erfüllt.' });
  const told = assessment(was); assert.match(told, /^BEWERTUNG: Rückfrage nötig\n1\. Begründung: Ein Aktionspunkt.*\n2\. Frage: Soll er immer mitgehen\?\nGeplante Schritte:\n- a$/);
  for (const punkte of [undefined, [], [P(1)], [P(2)], [P(1, { stand: 'offen' }), P(2)], [P(1, { beleg: ' ' }), P(2)], [P(1), P(2), P(2, { stand: 'offen' })], [P(1), P(3)]]) {
    const v = worth(was, use(punkte)); assert.deepEqual(v, { ...was, worth: true }, JSON.stringify(punkte)); assert.match(message([{ id: '1', title: 'T', ...v }], [v], 0), /Braucht eine Antwort von dir \(1\)\n• #1 T/);
  }
  assert.deepEqual(unanswered(was, use([P(1, { stand: 'offen' }), P(2)])), [`Begründung: ${gap}`]);
  assert.equal(worth(was, use([P(1), P(2, { stand: 'entfaellt' })])).verdict, 'unnoetig'); assert.equal(worth({ ...was, why: '', questions: [] }, use([])).verdict, 'unnoetig');
});
test('files stay inside the code',() => { const seen = []; const r = settle(A({ dateien: ['../../.env', 'C:\\x', './web/src/App.tsx:12', 'web\\src\\App.tsx'] }), f => { seen.push(f); return there(f); }); assert.deepEqual(r.files, ['web/src/App.tsx']); assert.deepEqual([...new Set(seen)], ['web/src/App.tsx']); });
test('guarded files: the basic ones everywhere, those of the description, and everything in an unknown repository', () => { for (const f of ['infra/main.bicep', 'azure-pipelines.yml', 'api/src/lib/auth.ts', 'api/package.json', 'CLAUDE.md', '.env.local', 'a/.env']) assert.ok(guard('produkt', f), f); for (const f of ['web/a.tsx', 'docs/konzept.md']) assert.ok(!guard('produkt', f), f); assert.ok(guard('fremd', 'web/a.tsx')); assert.ok(guard('constructor', 'web/a.tsx')); });
test('the repository of a ticket', () => { assert.equal(repoOf(T()), 'produkt'); assert.equal(repoOf(T({ tags: ['x'] })), 'Dienst Zwei'); assert.equal(repoOf(T({ pulls: [{ repo: 'fremd' }, { repo: 'Dienst Zwei' }] })), 'Dienst Zwei'); assert.equal(repoOf(T({ tags: ['x'] }), {}), null); });
test('a careless description is refused as a whole', () => {
  const ok = { name: 'a', base: 'main', about: 'A', app: 'A', tags: [], guarded: null, kinds: () => [] }; assert.match(described([ok]).a.main, /\/a$/);
  for (const [bad, why] of [[{ guarded: undefined }, /guarded/], [{ guarded: '^x' }, /guarded/], [{ guarded: /x/g }, /guarded/], [{ kinds: undefined }, /kinds/], [{ name: '../a' }, /Name/], [{ base: '--upload-pack=x' }, /base/], [{ tags: 'x' }, /tags/], [{ app: undefined }, /app/]]) assert.throws(() => described([{ ...ok, ...bad }]), why, JSON.stringify(bad));
  assert.throws(() => described([ok, ok]), /zweimal/); assert.throws(() => described([ok], { a: {} }), /zweimal/); assert.throws(() => described([{ ...ok, standard: true }, { ...ok, name: 'b', standard: true }]), /standard/); assert.throws(() => described(undefined), /Liste/);
});
test('alone it closes only what was confirmed twice, never security or customers', () => { const v = { verdict: 'fertig', second: { ok: true } }; assert.ok(alone(v)); for (const o of [{ second: undefined }, { second: { ok: false } }, { secure: true }, { customer: true }, { verdict: 'mensch' }]) assert.ok(!alone({ ...v, ...o })); assert.ok(customer(T({ title: '[Kunde] X', tags: [] }))); assert.ok(customer(T({ title: 'X', tags: ['Support'] }))); assert.ok(!customer(T({ title: 'Bug.Alpha - X' }))); });
test('the message and the page', () => {
  const v = { ...settle(A(), there), title: 'Titel', changed: 5, made: 1 }; const m = message([{ id: '1', ...v }], [v], 1); assert.match(m, /#1 Titel/); assert.match(m, /1 bereit/); assert.doesNotMatch(message([{ id: '1', ...v, secure: true }], [v], 0), /Titel/); assert.match(m, /1 Ticket ließ/);
  const [a, b, c] = judged([{ id: '#1', changed: 5 }, { id: '#2', changed: 5 }, { id: '#1', changed: 6 }], { 1: v }); assert.equal(a.check.label, 'Bereit zur Umsetzung'); assert.equal(a.check.old, false); assert.equal(b.check, undefined); assert.equal(c.check.old, true);
});

// Closing: only against a stand-in, never against Azure DevOps.
import { closeTickets, html } from '../tickets/schliessen.mjs';
const V = o => ({ verdict: 'fertig', why: 'Steht im Code.', files: ['web/src/App.tsx'], changed: Date.parse('2026-12-28T10:00:00Z'), made: 7, code: 'abc123', ...o });
const stand = (verdicts, item = {}) => { const log = []; return { log, verdicts: () => verdicts, login: async () => 't', read: async (_, id) => ({ id, rev: 4, fields: { 'System.State': 'open', 'System.ChangedDate': '2026-12-28T10:00:00Z', ...item[id] } }), close: async (...a) => { log.push(a); }, forget: id => log.push(['weg', id]) }; };
test('closes what the user saw, with the comment', async () => {
  const s = stand({ 1: V() }), r = await closeTickets([{ id: '1', made: 7 }, { id: '1', made: 7 }], s); assert.deepEqual(r, { closed: ['1'], failed: [] }); assert.equal(s.log[0][1].rev, 4); assert.match(s.log[0][2], /im Hauptzweig umgesetzt.*Steht im Code.*App\.tsx.*Stand abc123/); assert.deepEqual(s.log[1], ['weg', '1']); assert.equal(s.log.length, 2);
});
test('never closes anything else, and one refusal stops nobody', async () => {
  const s = stand({ 1: V(), 2: V({ verdict: 'mensch' }), 3: V(), 4: V(), 5: V({ verdict: 'ueberholt' }) }, { 3: { 'System.ChangedDate': '2026-12-29T10:00:00Z' }, 4: { 'System.State': 'Closed' } });
  const r = await closeTickets([{ id: '1', made: 6 }, { id: '2', made: 7 }, { id: '3', made: 7 }, { id: '4', made: 7 }, { id: '9', made: 7 }, { id: 'constructor', made: 7 }, { id: '5', made: 7 }], s);
  assert.deepEqual(r.closed, ['5']); assert.deepEqual(r.failed.map(f => f.id), ['1', '2', '3', '4', '9', 'constructor']); assert.equal(s.log.filter(l => l[0] === 't').length, 1); await assert.rejects(closeTickets([], s)); await assert.rejects(closeTickets('1', s)); assert.match((await closeTickets([{ id: '1', made: 7 }], s, true)).failed[0].why, /nicht allein/);
});
test('done, but something is left for a person: the agent leaves it open and names it', async () => {
  const judge = o => ({ ...settle(A({ urteil: 'fertig', ...o }), there), title: 'Titel', changed: V().changed, made: 7, second: { ok: true } }), rest = ['Rechtliche Prüfung vor dem Einschalten.'], all = { 1: judge({ rest }), 2: judge({ rest: [] }), 3: judge({ rest: [' '] }), 4: judge(), 5: judge({ urteil: 'ueberholt', rest }) };
  assert.deepEqual(all[1].rest, rest); assert.deepEqual(Object.values(all).map(alone), [false, true, true, true, false]); assert.deepEqual(settle(A({ rest }), there).rest, []);
  const s = stand(all), r = await closeTickets(Object.keys(all).map(id => ({ id, made: 7 })), s, true); assert.deepEqual(r.closed, ['2', '3', '4']); assert.deepEqual(r.failed.map(f => f.id), ['1', '5']); assert.deepEqual(s.log.filter(l => l[0] === 't').map(l => l[1].id), ['2', '3', '4']);
  assert.deepEqual((await closeTickets([{ id: '1', made: 7 }], stand(all))).closed, ['1']); // (the user still may)
  const m = message([{ id: '1', ...all[1] }, { id: '2', ...all[2] }], [all[1], all[2]], 0); assert.match(m, /Code fertig, noch bei dir \(1\)\n• #1 Titel: Rechtliche Prüfung/); assert.match(m, /Vermutlich schon umgesetzt, nicht sicher genug zum Schließen \(1\)\n• #2 Titel\n/); assert.match(m, /davon 1 mit Restpunkt/);
  assert.doesNotMatch(message([{ id: '1', ...all[1], secure: true }], [all[1]], 0), /Titel|Rechtliche/); assert.doesNotMatch(message([{ id: '2', ...all[2] }], [all[2]], 0), /noch bei dir|Restpunkt/);
  const { rest: _, ...before } = all[2], [a, b] = judged([{ id: '#1', changed: 5 }, { id: '#2', changed: 5 }], { 1: all[1], 2: before }); assert.deepEqual(a.check.rest, rest); assert.deepEqual(b.check.rest, []);
});
test('the page lists what is left for a person apart, and works with a server that does not know the field yet', () => {
  const h = (_, __, ...kids) => ({ kids }), text = x => (Array.isArray(x) ? x.map(text).join(' ') : x?.kids ? text(x.kids) : typeof x === 'string' ? x : ''), page = dayView({ h, when: () => 'heute', now: () => V().changed });
  const draw = tickets => text(page({ plan: null, planner: { tasks: [] }, columns: [], devops: { tickets, pulls: [], groups: ['Änderungen'], agent: { work: [], closed: [], now: null } } }, null, [], 'tickets'));
  const [a, b] = judged(['#1', '#2'].map(id => ({ id, title: 'Titel', url: 'x', group: 'Änderungen', state: 'open', changed: V().changed })), { 1: V({ questions: [], plan: [], done: [], rest: ['Vertrag klären.'] }), 2: V({ questions: [], plan: [], done: [] }) });
  const seen = draw([a, b]); assert.match(seen, /Code fertig, noch bei dir \(1\).*#1 Titel.*Vertrag klären\..*Vielleicht erledigt \(1\).*#2 Titel/s);
  const { rest: _, ...before } = a.check, old = draw([{ ...a, check: before }, b]); assert.match(old, /Vielleicht erledigt \(2\)/); assert.doesNotMatch(old, /noch bei dir/i);
});
test('with a reason of their own the user closes any judged ticket, the agent never does', async () => {
  const s = stand({ 1: V({ verdict: 'rueckfrage' }), 2: V({ verdict: 'mensch' }) }, { 2: { 'System.ChangedDate': '2026-12-29T10:00:00Z' } }); assert.deepEqual((await closeTickets([{ id: '1', made: 7, text: ' ' }], s)).closed, []); assert.deepEqual((await closeTickets([{ id: '1', made: 7, text: 'Egal' }], s, true)).closed, []);
  const r = await closeTickets([{ id: '1', made: 7, text: 'Brauchen wir <nicht> mehr.' }, { id: '2', made: 7, text: 'x' }, { id: '3', made: 7, text: 'x' }], s); assert.deepEqual(r.closed, ['1']); assert.deepEqual(r.failed.map(f => f.id), ['2', '3']); assert.match(s.log[0][2], /Geschlossen von Kim Muster.*Brauchen wir &lt;nicht&gt; mehr/); assert.doesNotMatch(s.log[0][2], /Hauptzweig/);
});
test('text from tickets never becomes markup in the comment', () => assert.equal(html('a <b>&"\n'), '<div>a &lt;b&gt;&amp;&quot;</div><div><br></div>'));
test('new and finished tickets per week, and the numbers above the list', async () => {
  const { flow, past } = await import('../server/devops.mjs'), at = s => new Date(s).getTime(), now = at('2026-12-30T10:00:00'), P = (state, made, shut) => past({ fields: { 'System.State': state, 'System.CreatedDate': made, 'Microsoft.VSTS.Common.ClosedDate': shut } });
  const f = flow([P('Closed', '2026-12-21T08:00:00', '2026-12-29T08:00:00'), P('Doing', '2026-12-28T00:30:00'), P('To Do', '2026-12-27T23:30:00', '2026-12-28T09:00:00'), P('Closed', '2020-01-01T08:00:00', '2026-10-13T08:00:00'), P('Closed', '2020-01-01T08:00:00', '2020-01-02T08:00:00')], now);
  assert.equal(f.weeks.length, 12); assert.deepEqual(f.weeks.at(-1), { w: '2026-12-28', made: 1, shut: 1 }); assert.deepEqual(f.weeks.at(-2), { w: '2026-12-21', made: 2, shut: 0 }); assert.deepEqual(f.weeks[0], { w: '2026-10-12', made: 0, shut: 1 }); assert.equal(Math.round(f.days), 2477); assert.equal(flow([], now).days, null);
  const h = (_, __, ...kids) => ({ kids }), text = x => (Array.isArray(x) ? x.map(text).join(' ') : x?.kids ? text(x.kids) : typeof x === 'string' ? x : ''), page = dayView({ h, when: () => 'heute', now: () => now });
  const draw = more => text(page({ plan: null, planner: { tasks: [] }, columns: [], devops: { tickets: judged([{ id: '#1', title: 'T', url: 'x', group: 'Fehler', state: 'open', changed: V().changed, made: now - 10 * 86400000 }, { id: '#2', title: 'U', url: 'x', group: 'In Arbeit', state: 'Doing', changed: 1, made: now - 400 * 86400000 }], { 1: V({ questions: [], plan: [], done: [] }) }), pulls: [], groups: ['Fehler', 'In Arbeit'], agent: { work: [], closed: [], now: null }, ...more } }, null, [], 'tickets'));
  const seen = draw({ flow: f }); assert.match(seen, /Offen 2 1 in Arbeit.*Sicherheit und Fehler 1.*Zur Disposition 1.*Geschlossen in 4 Wochen 1 3 neu.*Offen seit 400 Tage.*Durchlaufzeit 2477 Tage.*Neu und geschlossen je Woche.*Nicht bewertet +1.*bis 1 Monat +1.*über 1 Jahr +1/s);
  assert.doesNotMatch(draw({}), /je Woche|Durchlaufzeit/);
});
