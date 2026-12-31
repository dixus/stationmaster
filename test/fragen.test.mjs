import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
const root = mkdtempSync(join(tmpdir(), 'fragen-')); process.env.ZENTRALE_DATEN = root; after(() => rmSync(root, { recursive: true, force: true }));
const { finder, row } = await import('../fragen/gespraeche.mjs'), { answerPrompt, clean, material, PLACE, settle, span } = await import('../fragen/regeln.mjs'), { keepAnswer, readAnswers } = await import('../server/fragen.mjs');

const NOW = Date.parse('2026-12-29T12:00:00Z'), at = d => `2026-12-${d}T10:00:00Z`;
const me = (text, d, more = {}) => ({ type: 'user', origin: { kind: 'human' }, timestamp: at(d), message: { content: [{ type: 'text', text }] }, ...more }), claude = (text, d) => ({ type: 'assistant', timestamp: at(d), message: { content: [{ type: 'text', text }, { type: 'tool_use', name: 'Bash', input: { command: 'geheim' } }] } });

test('only what the user and Claude wrote counts, without secrets and additions of the editor', () => {
  assert.equal(row(me('<ide_opened_file>x</ide_opened_file> Chris fragen, token=abc123 <pasted_content id="1">Mail von Chris</pasted_content>', 20)).text, 'Chris fragen, token=••• Mail von Chris'); assert.equal(row(claude('Gut.', 20)).text, 'Gut.');
  for (const r of [me('x', 20, { isMeta: true }), me('x', 20, { isSidechain: true }), me('x', 20, { origin: { kind: 'task-notification' } }), { type: 'user', timestamp: at(20), message: { content: 'x' } }, me('  ', 20)]) assert.equal(row(r), null);
});
test('words are found at their beginning, and odd ones do no harm', () => {
  const has = (w, s) => finder([w]).test(s); assert.ok(has('Chris', 'mit Christina')); assert.ok(!has('Chris', 'Mchris')); assert.ok(has('C++ (neu)', 'das C++ (neu) da')); assert.equal(finder([]), null); assert.deepEqual(clean(['Chris', 'Chris', ' a', '']), ['Chris']);
});
const talk = [{ kind: 'gespraech', doc: 7, place: 'f', name: 'T', t: NOW - 9000, me: true, text: 'Chris hat zugesagt', reply: '' }, { kind: 'gespraech', doc: 7, place: 'f', name: 'T', t: NOW - 5000, me: false, text: 'Darf Chris das sehen?', reply: 'Ja, passt so.' }];
const tasks = [{ id: 'a', title: 'Christina fragen', due: null, bucket: 'Nächste', done: false, made: NOW, closed: null, note: 'n' }, { id: 'b', title: 'Mit Chris geklärt', due: null, bucket: 'Erledigt', done: true, made: NOW, closed: NOW, note: '' }, { id: 'c', title: 'Fremdes', due: null, bucket: 'Erledigt', done: true, made: NOW, closed: NOW, note: '' }];
const ticket = { id: '#1', title: 'Login', state: 'open', url: 'https://dev.azure.com/x', changed: NOW, questions: ['Welche Farbe?'] }, base = { tasks, tickets: [ticket], hits: talk, asked: [], sessions: [{ name: 'S', project: 'p', status: 'waiting', say: 'Darf ich?', last: NOW }], wanting: [{ title: 'Reel', where: 'Beitrag', href: '#/beitraege' }] };
test('the material fits the question', () => {
  assert.deepEqual(material(base, ['Chris'], false).map(x => x.id), ['A1', 'E1', 'G1', 'G2']); assert.deepEqual(material(base, [], true).map(x => x.id), ['A1', 'E1', 'E2', 'T1', 'S1', 'W1', 'G1', 'G2']);
  const p = answerPrompt('Was ist offen?', material(base, ['Chris'], true), NOW, 3); assert.match(p, /\[A1\] offen/); assert.match(p, /KIM antwortet darauf: Ja, passt so/); assert.match(p, /3 weitere/); assert.match(p, /Welche Farbe/); assert.match(p, /WARTET IN STATIONMASTER AUF KIM\n/); assert.doesNotMatch(p, /\$\{/);
});
test('what was distilled comes before the places it was distilled from', () => {
  const point = { id: 4, doc: 1, t: NOW, place: 'f', art: 'entscheidung', state: 'gilt', text: 'Der Preis ist zehn Euro.', why: '', who: '', due: '', people: [], name: 'Preise', by: null }, m = material({ ...base, points: [point] }, ['Chris'], false); assert.deepEqual(m.filter(x => x.id[0] === 'F').map(x => [x.id, x.kind, x.quote]), [['F1', 'punkt', 'Der Preis ist zehn Euro.']]);
  const p = answerPrompt('Was kostet es?', m, NOW, 0, 'wissen'); assert.match(p, /\[F1\] \d{4}-\d\d-\d\d, Entscheidung \(f\), gilt: Der Preis ist zehn Euro\./); assert.ok(p.indexOf('[F1]') < p.indexOf('[G1]'));
});
test('every kind the memory knows reaches the answer, mail too', () => {
  const m = material({ ...base, hits: Object.keys(PLACE).map((kind, i) => ({ kind, doc: i, place: 'f', name: 'T', t: NOW - i, me: false, text: `Stelle ${kind}`, reply: '' })) }, ['Chris'], false), p = answerPrompt('Was ist offen?', m, NOW);
  for (const [kind, [letter]] of Object.entries(PLACE)) assert.match(p, new RegExp(`\\[${letter}1\\] .*Stelle ${kind}\\n`), kind);
});
test('a quote is shown without the marks of Markdown', () => assert.equal(material({ ...base, hits: [{ t: NOW, me: true, name: 'T', kind: 'gespraech', doc: 1, place: 'f', text: '**Chris** [hier](https://x.y) `z`', reply: '' }] }, ['Chris'], false).at(-1).quote, 'Chris hier z'));
test('a point needs a real source, and only the task that is the point can be ticked off', () => {
  const list = material(base, ['Chris'], false), i = (sources, state = 'offen') => ({ state, text: 'T', sources }), r = settle({ short: 'S', gap: '', items: [i(['A1', '[G1]']), i(['G1', 'A1']), i(['A99']), i([]), i(['A1'], 'constructor')] }, list);
  assert.equal(r.items.length, 2); assert.equal(r.dropped, 3); assert.equal(r.items[0].task.id, 'a'); assert.equal(r.items[0].sources.length, 2); assert.equal(r.items[1].task, null);
});
test('the same question replaces its old answer', () => { for (const [q, t] of [['Was ist offen?', 1], ['Anderes?', 2], ['was ist offen', 3]]) keepAnswer({ question: q, t }); assert.deepEqual(readAnswers().map(a => a.t), [3, 2]); });
test('a question about knowledge gets only what fits, and other sources have their own letters', () => {
  const hits = [...talk, { kind: 'commit', doc: 8, place: 'f', name: 'Commit 1', t: NOW, me: false, text: 'x', reply: '' }, { kind: 'notiz', doc: 9, place: 'f', name: 'N', t: NOW, me: false, text: 'y', reply: '' }], list = material({ ...base, tasks: [...tasks, { ...tasks[0], id: 'd', title: 'Ganz anderes', note: '' }], hits }, ['Chris'], false, 'wissen');
  assert.deepEqual(list.map(x => x.id), ['A1', 'E1', 'G1', 'G2', 'C1', 'N1']); assert.match(answerPrompt('Warum?', list, NOW, 0, 'wissen'), /zwei bis sechs Sätzen[\s\S]*COMMITS\n\[C1\]/);
  const { items } = settle({ short: 'S', gap: '', items: [{ state: 'wissen', text: 'T', sources: ['G1', 'C1'] }] }, list); assert.deepEqual(items[0].sources.map(s => s.doc), [7, undefined]);
});
test('days become a span, nonsense becomes none', () => { const s = span('2026-10-01', '2026-10-31'); assert.equal(new Date(s.to).getDate(), 1); assert.ok(s.from < s.to); assert.deepEqual(span('', 'bald'), { from: 0, to: 0 }); assert.deepEqual(span('2026-12-02', '2026-12-01'), { from: 0, to: 0 }); });
