import assert from 'node:assert/strict';
import test from 'node:test';
import { report } from '../morgen/regeln.mjs';
import { ticket } from '../server/devops.mjs';
import { chosen, dayBefore, draftPrompt, keep, prompt, settle, subjects } from '../server/heute.mjs';
import { tasks } from '../server/planner.mjs';
// (this test writes a plan: started without the stand-ins it would hit the real one)
if (!process.env.ZENTRALE_EINSTELLUNGEN) throw new Error('Bitte mit „npm test“ starten.');
const NOW = new Date('2027-01-01T07:00:00').getTime(), item = (id, type, state, title = 'T') => ticket({ fields: { 'System.Id': id, 'System.Title': title, 'System.State': state, 'System.WorkItemType': type, 'System.TeamProject': 'Mein Projekt', 'System.ChangedDate': '2026-12-20T10:00:00Z' } });

test('the Planner list with columns, overdue ones too', () => assert.deepEqual(tasks('Planner-Aufgaben (3 offen):\n[Nächste]\n- Cz4_a A: b – fällig 2026-12-30\n- -x_1 C – D – fällig 2026-12-01 ÜBERFÄLLIG\n[Wartet]\n- z E\n\nIds sind die ersten 8 Zeichen'),
  [{ id: 'Cz4_a', title: 'A: b', due: '2026-12-30', bucket: 'Nächste' }, { id: '-x_1', title: 'C – D', due: '2026-12-01', bucket: 'Nächste' }, { id: 'z', title: 'E', due: null, bucket: 'Wartet' }]));
test('only the subjects of that day, each once', () => { assert.deepEqual(subjects('2026-12-31\ta\n2026-12-31\tb\n2026-12-31\ta\n2027-01-01\tc\n', '2026-12-31'), ['a', 'b']); assert.equal(dayBefore(NOW), '2026-12-31'); });
test('tickets are grouped, what is in work first', () => { assert.deepEqual([item(1, 'SecurityEvent', 'To do'), item(2, 'SecurityEvent', 'Doing'), item(3, 'Issue', 'open'), item(4, 'CR', 'open'), item(5, 'Epic', 'open')].map(t => t.group), ['Sicherheit', 'In Arbeit', 'Fehler', 'Änderungen', 'Epics']); assert.equal(item(1, 'CR', 'open').url, 'https://dev.azure.com/beispiel/Mein%20Projekt/_workitems/edit/1'); });

const back = [{ project: 'AlphaPilot', done: ['x token=geheim123'], open: ['y'], sessions: [] }], list = [{ id: 'a', title: 'Echt', due: '2027-01-08', bucket: 'Nächste' }, { id: 'b', title: 'Zwei', due: null, bucket: 'Nächste' }, item(7, 'SecurityEvent', 'To do', 'Lücke im Login')];
const f = (task, title = '') => ({ task, title, why: 'Darum' }), answer = { projects: [{ project: 'AlphaPilot', done: 'Fertig.', open: '', brief: 'Kurz' }, { project: 'Erfunden', done: 'x', open: '', brief: '' }], focus: [f('a', 'umbenannt'), f('a'), f('gibtesnicht', 'Erfunden'), f('', 'Von gestern'), f('#7'), f('b')], small: f('b') };
test('Claude can only choose what there is', () => {
  const p = settle(answer, back, list, NOW); assert.deepEqual(p.projects.map(x => [x.project, x.commits]), [['AlphaPilot', 2]]); assert.deepEqual(p.focus.map(x => x.title), ['Echt', 'Von gestern', '#7 Lücke im Login', 'Zwei']); assert.equal(p.focus[2].task, null); assert.equal(p.small, null);
  p.skipped = ['a']; assert.deepEqual(chosen(p).map(x => x.key), ['Von gestern', '#7', 'b']); const none = settle(null, back, list, NOW); assert.deepEqual([none.focus, none.small, none.projects[0].commits], [[], null, 2]);
});
test('Claude offers only the help there is, and a new plan keeps what is written', () => {
  const plan = help => settle({ projects: [], focus: [{ ...f('a'), help }], small: null }, [], list, NOW), a = plan({ kind: 'mail', who: 'Chris' }); assert.equal(a.focus[0].help.label, 'E-Mail an Chris formulieren'); assert.equal(plan({ kind: 'mail', who: '' }).focus[0].help.label, 'E-Mail formulieren');
  for (const kind of ['none', 'constructor', 'senden']) assert.equal(plan({ kind, who: '' }).focus[0].help, undefined);
  a.focus[0].draft = { text: 'T' }; a.skipped = ['b']; const next = keep(plan({ kind: 'call', who: '' }), a); assert.equal(next.focus[0].draft.text, 'T'); assert.equal(next.focus[0].help.kind, 'mail'); assert.deepEqual(next.skipped, ['b']);
  assert.equal(keep(plan({ kind: 'call', who: '' }), { ...a, day: '2026-12-31' }).focus[0].draft, undefined);
  const t = draftPrompt(a.focus[0], 'Notiz token=geheim123', NOW, { text: 'Alt', wish: 'kürzer' }); assert.match(t, /Es geht an: Chris/); assert.match(t, /BISHERIGER ENTWURF\nAlt/); assert.match(t, /kürzer/); assert.doesNotMatch(t, /geheim123/);
});
test('an order names a known ticket and leaves no gap for an unknown one', () => {
  const ask = (kind, title = 'Tempo-Commits prüfen') => draftPrompt({ title, why: 'w', help: { kind, who: '' } }, null, NOW), t = ask('code');
  assert.doesNotMatch(t, /\(Ticketnummer nennen\)/); assert.match(t, /Steht im Material eine Ticketnummer, nenne sie\. Sonst schreib, dass die Sitzung selbst nach einem passenden Ticket suchen soll/); assert.match(t, /nicht für eine fehlende Ticketnummer: dafür kein Platzhalter und kein Hinweis in check/);
  const p = settle({ projects: [], focus: [{ ...f('#7'), help: { kind: 'code', who: '' } }], small: null }, [], list, NOW); assert.match(draftPrompt(p.focus[0], null, NOW), /AUFGABE\n#7 Lücke im Login/);
  for (const kind of ['mail', 'chat', 'call', 'post', 'steps', 'code']) assert.match(ask(kind), /Fehlt etwas Nötiges, setz einen Platzhalter in eckigen Klammern\./, kind); assert.doesNotMatch(ask('mail'), /Ticketnummer/);
});
test('the prompt holds the material, without secrets', () => { const t = prompt(back, list, NOW); assert.match(t, /a \| Nächste \| 2027-01-08 \| Echt/); assert.match(t, /#7 \| Sicherheit/); assert.doesNotMatch(t, /geheim123/); });
test('the message names a security ticket only by number', () => {
  const s = { now: NOW, agents: [], issues: [] }, t = report(s, list.slice(0, 2), NOW, settle(answer, back, list, NOW)); assert.match(t, /1\. Echt \(bis 8\.1\.\)\n {3}Darum/); assert.match(t, /Sicherheits-Ticket #7/); assert.doesNotMatch(t, /Lücke/); assert.match(t, /AlphaPilot: Kurz/);
});

test('an order for Claude Code goes only to a known repository that is there', async () => {
  const { mkdirSync, mkdtempSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path'), { order, placeFor, places, savePlan, dayOf } = await import('../server/heute.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'orte-')), rules = { ordner: dir, einzeln: ['Firma'], repos: [{ name: 'eins', bereich: 'Pilot' }, { name: 'zwei', neu: 'Zweite Seite', bereich: 'Firma' }, { name: 'fehlt', bereich: 'Firma' }] }; mkdirSync(join(dir, 'eins', '.git'), { recursive: true }); mkdirSync(join(dir, 'zwei', '.git'), { recursive: true });
  assert.deepEqual(places(rules), ['eins', 'zwei']); assert.equal(placeFor({ title: 'Pilot: etwas bauen' }, null, rules), 'eins'); assert.equal(placeFor({ title: 'Die zweite Seite ändern' }, null, rules), 'zwei'); assert.equal(placeFor({ title: 'Firma' }, null, rules), null); assert.equal(placeFor({ title: 'x' }, 'zwei', rules), 'zwei'); assert.equal(placeFor({ title: 'x' }, 'fehlt', rules), null); assert.equal(placeFor({ title: 'Pilot', draft: { repo: 'zwei' } }, null, rules), 'zwei'); assert.equal(placeFor({ title: 'x', draft: { repo: 'zwei' } }, 'eins', rules), 'eins');
  const { draftPrompt, repoList } = await import('../server/heute.mjs'), list = repoList({ eins: 'Die App' }, rules); assert.deepEqual(list, [{ name: 'eins', project: 'Pilot', about: 'Die App' }, { name: 'zwei', project: 'Firma, Zweite Seite', about: '' }]);
  const ask = kind => draftPrompt({ title: 'T', why: 'w', help: { kind, who: '' } }, null, NOW, null, list); assert.match(ask('code'), /REPOSITORYS[^\n]*\neins \| Pilot \| Die App\nzwei \| Firma, Zweite Seite \| –/); assert.doesNotMatch(ask('mail'), /REPOSITORYS \(/); assert.match(ask('mail'), /repo: bleibt leer/);
  const code = { kind: 'code', who: '', label: 'l' }; savePlan({ day: dayOf(NOW), made: NOW, before: '', skipped: [], projects: [], small: null, focus: [{ key: '#7', title: 'Ticket', why: '', help: code, draft: { subject: '', text: 'Der Auftrag', check: '', made: NOW } }, { key: 'a', title: 'Mail', why: '', help: { kind: 'mail', who: '', label: 'l' }, draft: { subject: '', text: 'x', check: '', made: NOW } }, { key: 'b', title: 'Ohne', why: '', help: code }] });
  const o = order('#7', 'eins', null, NOW, rules); assert.equal(o.folder, join(dir, 'eins').replaceAll('\\', '/')); assert.equal(o.text, 'Der Auftrag\n'); assert.equal(order('#7', 'zwei', ' Geändert ', NOW, rules).text, 'Geändert\n');
  for (const [key, repo] of [['#7', 'fehlt'], ['#7', '../eins'], ['#7', ''], ['a', 'eins'], ['b', 'eins'], ['weg', 'eins']]) assert.throws(() => order(key, repo, null, NOW, rules)); assert.throws(() => order('#7', 'eins', 'x'.repeat(10001), NOW, rules)); assert.throws(() => order('#7', 'eins', null, NOW + 2 * 86400000, rules));
});
