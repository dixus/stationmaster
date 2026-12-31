import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { description, names, next, outside, reading, reviewed } from '../tickets/auftraege.mjs';
import { answer } from '../tickets/antworten.mjs';
import { broken, outcome } from '../tickets/container.mjs';
import { kinds } from '../tickets/repos.mjs';
import { stamp } from '../tickets/regeln.mjs';
import { handover, link, order } from '../tickets/uebergabe.mjs';
import { repository } from '../server/uebergabe.mjs';
const T = (id, o) => ({ id, title: 'T', group: 'Änderungen', tags: [], pulls: [], branches: [], changed: 5, repo: 'produkt', ...o }), V = (t, o) => ({ verdict: 'machbar', size: 'klein', stamp: stamp(t), done: ['a'], ...o });

test('which ticket is next', () => {
  const a = T('3'), bug = T('4', { group: 'Fehler' }), mid = T('1'), sec = T('5'), old = T('6'), no = T('7'), v = { 3: V(a), 4: V(bug, { size: 'mittel' }), 1: V(mid, { size: 'mittel' }), 5: V(sec, { secure: true }), 6: V(old, { stamp: 'x' }), 7: V(no, { verdict: 'rueckfrage' }) }, all = [a, bug, mid, sec, old, no, T('8')];
  assert.deepEqual(next(all, v, []).map(t => t.id), ['4', '3', '1']); assert.deepEqual(next(all, v, [{ id: '4', state: 'offen' }, { id: '3', state: 'abgelehnt', stamp: 'früher' }, { id: '1', state: 'gescheitert', stamp: stamp(mid) }]), []); assert.equal(next(all, v, [{ id: '1', state: 'gescheitert', stamp: 'früher' }]).length, 3);
});
test('what never becomes a pull request', () => {
  const ok = '--- a/x\n+++ b/x\n+eins\n-zwei'; assert.equal(outside('produkt', ['web/src/App.tsx'], ok), null); assert.match(outside('produkt', [], ''), /nichts/); assert.match(outside('produkt', ['web/src/App.tsx', 'api/src/lib/auth.ts'], ok), /geschützte/); assert.match(outside('Dienst Zwei', ['azure-pipelines.yml'], ok), /geschützte/);
  assert.match(outside('produkt', Array.from({ length: 26 }, (_, i) => `web/${i}.ts`), ok), /26 Dateien/); assert.match(outside('produkt', ['web/a.ts'], '+x\n'.repeat(901)), /901 Zeilen/); assert.match(outside('produkt', ['web/a.png'], 'Binary files a and b differ'), /Binär/); assert.match(outside('produkt', ['web/a.ts'], '+const apiKey = "abcdefghijklmnop";'), /Zugangsdaten/);
});
test('branch and commit follow the rules of the repositories', () => {
  const n = names(T('7285', { group: 'Fehler' }), { typ: 'fix', bereich: 'PD', betreff: 'Show plain hints in the setup instead of names of internal settings' }); assert.equal(n.branch, '7285.Bug.Pd.ShowPlainHintsInThe'); assert.match(n.message, /^🐛 fix\(pd\): Show plain hints .* #7285$/); assert.ok(n.message.length < 72); assert.match(n.branch, /^(\d+)\.(Bug|Improvement|Feature)\.([^.]+)\.(.+)$/);
  const m = names(T('9', { repo: 'Dienst Zwei', tags: ['Shop', 'Feature'] }), { typ: 'böse', bereich: '../x', betreff: '"; rm -rf / #12' }); assert.equal(m.branch, '9.Feature.Shop.RmRf12'); assert.match(m.message, /^🔧 chore\(x\): .* #9$/); assert.doesNotMatch(m.message, /#12/);
  assert.match(description(T('1'), V(T('1')), { zusammenfassung: 'Z', pruefen: ['p'] }, 'Bau', ['k']), /ohne dass ein Mensch dabei war/);
});
test('a promise that fails on a normal way goes back once, small things do not', () => {
  // the review of #7334: the page is lost when starting without an address and in the menu item Check-in
  const lost = 'Start ohne Adresse und Menüpunkt Check-in: Der Bezug fehlt.', reviews = [[{ stufe: 'schwer', text: lost }, { stufe: 'leicht', text: 'Randfall' }], [{ stufe: 'leicht', text: 'Randfall' }]].map(reviewed);
  assert.deepEqual(reviews, [{ wrong: `Bei der Durchsicht gefunden:\n- ${lost}`, left: ['Randfall'] }, { wrong: '', left: ['Randfall'] }]); assert.deepEqual(reviewed([]), { wrong: '', left: [] });
});
test('the reviewer knows what was promised and when a broken promise is serious', () => {
  const task = readFileSync(new URL('../tickets/durchsicht.md', import.meta.url), 'utf8'), text = reading(task, 'REPOSITORY: x', { zusammenfassung: 'Der Check-in nennt die Initiative.' }, 'd'.repeat(130000));
  assert.match(text, /`schwer`: Etwas Zugesagtes wirkt auf einem normalen Bedienweg nicht/); assert.match(text, /Seltene Randfälle bleiben `leicht`/); assert.match(text, /REPOSITORY: x\n\nZUSAMMENFASSUNG[^\n]*\nDer Check-in nennt die Initiative\.\n\nDIFF\nd{120000}$/);
});
test('what the implementer decided alone stands in the pull request, and the reviewer sees it', () => {
  const a = { zusammenfassung: 'Z', pruefen: [], entschieden: [{ frage: 'Name der\nFunktion?', wahl: 'binde, wie nebenan.', zurueck: 'umbenennen.' }, { frage: '', wahl: 'x', zurueck: '' }] }, line = '- Name der Funktion? binde, wie nebenan. Anders machen: umbenennen.';
  assert.ok(reading('t', 'r', a, 'd').includes(`SELBST ENTSCHIEDEN (vom Umsetzer)\n${line}\n\nDIFF`)); const text = description({}, { done: ['a'] }, a, 'x', []); assert.ok(text.includes(`**Selbst entschieden**\n${line}\n`)); assert.doesNotMatch(description({}, { done: ['a'] }, { ...a, entschieden: [] }, 'x', []), /Selbst entschieden/);
});
test('only new failures count where the main branch has some itself', () => {
  const out = (names, n) => `${names.map(x => `  Failed ${x} [3 ms]`).join('\n')}\nFailed!  - Failed:     2, Passed:   ${n}, Skipped:     0, Total: 9 - A.dll`, before = outcome('dotnet', 1, out(['A.x', 'A.y(p: "1")'], 500)); assert.equal(before.passed, 500); assert.equal(before.failed.size, 2);
  assert.equal(broken('dotnet', before, 1, out(['A.x'], 501)), null); assert.match(broken('dotnet', before, 1, out(['A.x', 'A.neu'], 500)), /A\.neu/); assert.match(broken('dotnet', before, 1, out([], 300)), /300 statt 500/); assert.match(broken('dotnet', before, 90, 'a.cs(1,2): error CS1002: ; expected'), /CS1002/);
  assert.equal(broken(undefined, before, 0, ''), null); assert.match(broken(undefined, before, 1, 'kaputt'), /kaputt/); const v = outcome('vitest', 1, ' \x1b[31mFAIL\x1b[0m  src/a.test.ts > x\n      Tests  1 failed | 1254 passed (1255)'); assert.equal(v.passed, 1254); assert.deepEqual([...v.failed], ['src/a.test.ts > x']);
});
test('what is built for which files', () => {
  assert.deepEqual(kinds('Dienst Zwei', ['a', 'b']).map(x => x.key), ['a', 'b']); assert.throws(() => kinds('fremd', ['a']), /nicht beschrieben/);
});
test('an answer goes to the ticket whose questions the user saw', async () => {
  const log = [], by = { verdicts: () => ({ 1: { made: 7, questions: ['A?'] }, 2: { made: 7, questions: [] } }), login: async () => 't', comment: async (...a) => log.push(a), save: (...a) => log.push(a) };
  await answer({ id: '1', made: 7, text: 'Ja <b>' }, by); assert.match(log[0][2], /1\. A\?.*Antwort von Kim Muster.*Ja &lt;b&gt;/); assert.equal(log[1][0], '1'); for (const b of [{ id: '1', made: 6, text: 'Ja' }, { id: '2', made: 7, text: 'Ja' }, { id: '1', made: 7, text: ' ' }, { id: 'constructor', made: 7, text: 'Ja' }]) await assert.rejects(answer(b, by)); assert.equal(log.length, 2);
});
test('the user may ask for one ticket: what went wrong before does not count, an open pull request does', () => {
  const a = T('3'), b = T('4'), v = { 3: V(a), 4: V(b) }; assert.deepEqual(next([a, b], v, [{ id: '3', state: 'gescheitert', stamp: stamp(a) }], '3').map(t => t.id), ['3']); assert.deepEqual(next([a, b], v, [{ id: '3', state: 'offen' }], '3'), []); assert.deepEqual(next([a, b], { ...v, 3: V(a, { stamp: 'alt' }) }, [], '3'), []);
  const saved = [], by = (o = {}) => ({ verdicts: { 3: { ...v[3], made: 7 }, 5: { verdict: 'mensch', made: 7 }, 6: { ...v[3], secure: true, made: 7 } }, book: [], at: () => null, save: w => saved.push(w.id), ...o }); assert.equal(order({ id: '3', made: 7 }, by()), '3');
  for (const x of [{ id: '3', made: 6 }, { id: '5', made: 7 }, { id: '6', made: 7 }, { id: '../x', made: 7 }, { id: 'constructor', made: 7 }, {}]) assert.throws(() => order(x, by())); assert.throws(() => order({ id: '3', made: 7 }, by({ book: [{ id: '3', state: 'offen' }] })), /schon/); assert.throws(() => order({ id: '3', made: 7 }, by({ at: () => ({ id: '9' }) })), /gerade/); assert.deepEqual(saved, ['3']);
});
test('the handover: questions first, and a link that names only what is known here', () => {
  const v = { verdict: 'rueckfrage', title: 'Titel & mehr', url: 'https://x', why: 'Darum.', questions: ['Rot?'], plan: [], done: ['b'], files: [], made: 7, repo: 'produkt' }, text = handover('3', v); assert.match(text, /#3 um: Titel & mehr/); assert.match(text, /Kläre zuerst[^]*1\. Rot\?/); assert.doesNotMatch(handover('3', { ...v, verdict: 'machbar' }), /Kläre zuerst/); assert.doesNotMatch(text, /undefined|Vorschlag für den Weg/);
  const open = (...a) => a; assert.deepEqual(link({ id: '3', made: 7 }, { 3: v }, open, () => ({ id: '4' })).slice(0, 2), ['D:/Repos/produkt', 'ticket-3']); assert.throws(() => link({ id: '3', made: 7 }, { 3: v }, open, () => ({ id: '3' })), /arbeitet gerade/); for (const [b, x] of [[{ id: '3', made: 1 }, v], [{ id: '4', made: 7 }, v], [{ id: '3', made: 7 }, { ...v, repo: '../x' }]]) assert.throws(() => link(b, { 3: x }, open));
  const root = import.meta.dirname.replaceAll('\\', '/').replace(/\/test$/, ''); assert.equal(repository(import.meta.filename), root); assert.equal(repository(''), root);
});
