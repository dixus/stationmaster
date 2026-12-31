// What is jotted down, against an own folder; Claude and Ollama are not there.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
const root = mkdtempSync(join(tmpdir(), 'ideen-')); Object.assign(process.env, { ZENTRALE_DATEN: root, ZENTRALE_OLLAMA: 'http://127.0.0.1:9', CLAUDE_EXE: join(root, 'fehlt.exe') });
const i = await import('../wissen/ideen.mjs'), m = await import('../wissen/speicher.mjs'), { search, telling } = await import('../wissen/suche.mjs'), { reply, settle, sortPrompt, worthKeeping } = await import('../ideen/regeln.mjs');
after(() => { m.close(); rmSync(root, { recursive: true, force: true }); });
const NOW = Date.parse('2026-12-29T12:00:00Z'), find = w => search({ words: [w], now: NOW }).hits, run = (args, input, env = {}) => spawnSync(process.execPath, args, { input, encoding: 'utf8', env: { ...process.env, ...env } }), lines = r => r.stdout.split('\n').flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } });
m.put({ kind: 'dokument', key: 'dokument:Alpha/a.md', place: 'Alpha', title: 'Preisliste', t: 1000, text: 'Der Vereinsrabatt wurde verworfen, weil er sich nicht rechnet.' });

test('kept word for word, twice is one, and passwords are made unreadable', () => {
  const id = i.jot('Rabatt für Vereine\nzwanzig Prozent', 'zentrale', NOW); assert.equal(i.jot('Rabatt für Vereine\nzwanzig Prozent', 'telegram', NOW + 1000), id); assert.deepEqual([i.idea(id).title, i.idea(id).text, i.idea(id).sorted], ['Rabatt für Vereine', 'Rabatt für Vereine\nzwanzig Prozent', false]); assert.throws(() => i.jot(' x ', 'zentrale')); assert.throws(() => i.jot('x'.repeat(10001), 'zentrale'));
  const s = i.jot('password: geheim99', 'zentrale', NOW); assert.ok(!i.idea(s).text.includes('geheim99')); i.erase(s);
});
test('Claude sorts, but a choice by hand stays; a rejected idea says why when it is searched', () => {
  const [x] = i.unsorted(), hint = { text: 'Gab es.', sources: [{ doc: m.find('dokument:Alpha/a.md').id, title: 'Preisliste', where: 'Dokument', t: 1000 }] }; assert.equal(i.arrange(x.id, { title: 'Vereinsrabatt', place: 'Alpha', art: 'idee', hint }).place, 'Alpha'); assert.equal(m.find(x.key).place, 'Alpha'); assert.equal(i.arrange(x.id, { title: 'Anders', place: 'Alpha', art: 'notiz', hint: null }).title, 'Vereinsrabatt');
  assert.throws(() => i.correct(x.id, { place: 'Fremd', art: 'idee' })); i.reject(x.id, 'zu teuer', NOW); assert.throws(() => i.reject(x.id, 'nochmal')); assert.match(find('zwanzig')[0].text, /^Idee: [^]*Verworfen am 2026-12-29, weil: zu teuer/); i.reopen(x.id); assert.doesNotMatch(find('zwanzig')[0].text, /Verworfen/);
});
test('a task counts only when the Planner took it', async () => { const [x] = i.ideas(); await assert.rejects(i.toTask(x.id, async () => { throw new Error('weg'); })); assert.equal(i.idea(x.id).state, 'offen'); let got; await i.toTask(x.id, async (...a) => { got = a; }, NOW); assert.equal(got[0], 'Vereinsrabatt'); assert.match(got[1], /zwanzig Prozent\n\nQuelle: Idee vom 2026-12-29/); assert.equal(i.idea(x.id).state, 'aufgabe'); });
test('what is forgotten disappears from hints, what is deleted is gone from the file', () => {
  const [x] = i.ideas(); assert.ok(x.hint); i.forgetHints([999]); assert.ok(i.idea(x.id).hint); i.forgetHints([x.hint.sources[0].doc]); assert.equal(i.idea(x.id).hint, null);
  i.erase(x.id); assert.equal(i.ideas().length, 0); for (const f of ['wissen.db', 'wissen.db-wal']) if (existsSync(join(root, f))) assert.ok(!readFileSync(join(root, f)).includes('zwanzig')); assert.equal(m.numbers().shut.length, 0);
});
test('a hint needs a real source', () => {
  const hits = [{ doc: 7, kind: 'gespraech', name: 'Preise', place: 'Alpha', t: NOW, text: 'x', me: true, reply: '' }], a = (before, sources) => settle({ title: 'T', place: 'Alpha', art: 'idee', before, sources }, hits).hint; assert.equal(a('Gab es', ['S9']), null); assert.equal(a('Gab es', []), null); assert.equal(a('', ['S1']), null); assert.deepEqual(a('Gab es', ['S1', '[S1]']).sources.map(s => s.doc), [7]);
  assert.match(sortPrompt('Text', [{ place: 'Alpha', about: ['Eins'] }], hits, NOW), /\[S1\] 2026-12-29/); assert.match(reply({ title: 'T', place: 'Alpha', art: 'idee', hint: { text: 'Damals.' } }), /Idee zu Alpha: T\n\n.*Damals/);
});
test('greetings and short answers are nothing to keep', () => { for (const s of ['Stand', 'stand?', 'ja', '/start', 'Danke!', '', undefined]) assert.equal(worthKeeping(s), false, s); assert.ok(worthKeeping('Standort auf der Website zeigen')); });
test('the telling words', () => { const w = telling('Warum haben wir damals den KI-Agenten für AlphaPilot im Ticket 7333 wieder eigentlich gestoppt?'); assert.deepEqual(w.slice(0, 2).sort(), ['7333', 'AlphaPilot']); for (const x of ['Warum', 'haben', 'wieder', 'eigentlich']) assert.ok(!w.includes(x), x); assert.ok(w.includes('KI')); });
test('from the phone: saved before Claude is asked, also while another run is at work', () => {
  assert.deepEqual(lines(run(['ideen/lauf.mjs', 'telegram'], JSON.stringify({ text: 'Stand' }))), [null]); assert.equal(i.ideas().length, 0);
  assert.match(lines(run(['ideen/lauf.mjs', 'telegram'], JSON.stringify({ text: 'Erster Gedanke unterwegs' }))).at(-1).note, /^Gemerkt/); mkdirSync(join(root, 'sperren'), { recursive: true }); writeFileSync(join(root, 'sperren/zentrale-ideen'), String(process.pid));
  assert.match(lines(run(['ideen/lauf.mjs', 'telegram'], JSON.stringify({ text: 'Zweiter Gedanke unterwegs' }))).at(-1).note, /^Gemerkt/); assert.deepEqual(i.ideas().map(x => [x.via, x.sorted]), [['telegram', false], ['telegram', false]]);
});
test('looking up from a session: by words alone if need be, without the session itself', () => {
  m.grow({ key: 'p/ich.jsonl', place: 'Alpha', title: 'Diese Sitzung', from: 0, at: 1, rows: [{ t: NOW, me: true, text: 'Vereinsrabatt gerade jetzt besprochen' }] }); const r = run(['wissen/nachschlagen.mjs', 'Was war mit dem Vereinsrabatt?'], '', { CLAUDE_CODE_SESSION_ID: 'ich' }); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /nicht rechnet/); assert.match(r.stdout, /nur nach Wörtern/); assert.doesNotMatch(r.stdout, /gerade jetzt besprochen/);
  assert.match(run(['wissen/nachschlagen.mjs', 'Quantenverschränkung'], '').stdout, /steht dazu nichts/); assert.equal(run(['wissen/nachschlagen.mjs'], '').status, 1);
});
