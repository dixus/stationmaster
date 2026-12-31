// What the conversations come down to, against an own folder; Claude is not asked.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
const root = mkdtempSync(join(tmpdir(), 'verdichten-')); process.env.ZENTRALE_DATEN = root;
const m = await import('../wissen/speicher.mjs'), f = await import('../wissen/fakten.mjs'), r = await import('../verdichten/regeln.mjs');
after(() => { m.close(); rmSync(root, { recursive: true, force: true }); });
const T = 1000000, say = (me, text, t) => ({ me, text, t }), talk = (key, rows, from = 0, at = 1) => m.grow({ key, place: 'Alpha', title: key, from, at, rows });
talk('a', [say(true, 'Wie teuer?', T + 1), say(false, 'Ich rechne.', T + 2), say(false, 'Zehn Euro. Soll es so sein?', T + 3), say(true, 'Ja, zehn Euro.', T + 4), say(false, 'Gut.', T + 5)]); const a = m.find('a').id;
const found = (over = {}) => ({ doc: a, n: 3, t: T + 4, place: 'Alpha', art: 'entscheidung', text: 'Der Preis ist zehn Euro.', why: '', people: ['Eva'], who: '', due: '', ...over });

test('read is what the user said and the last answer before it, each once', () => {
  assert.deepEqual(f.unread(T)[0].list.map(x => x.text), ['Wie teuer?', 'Zehn Euro. Soll es so sein?', 'Ja, zehn Euro.', 'Gut.']); f.keep([], [{ doc: a, n: 4 }]); assert.equal(f.unread(T).length, 0);
  talk('a', [say(true, 'Doch zwölf.', T + 6)], 1, 2); assert.deepEqual(f.unread(T)[0].list.map(x => [x.text, x.old]), [['Gut.', true], ['Doch zwölf.', false]]); assert.equal(f.unread(T + 100).length, 0);
});
test('portions keep projects apart and lose no message', () => {
  const list = Array.from({ length: 9 }, (_, n) => ({ n, t: n, me: true, text: 'x'.repeat(300), old: false })), p = r.portions([{ doc: 1, place: 'A', list }, { doc: 2, place: 'B', list: list.slice(0, 1) }], 1000); assert.ok(p.every(x => new Set(x.map(t => t.place)).size === 1)); assert.deepEqual(p.flat().filter(t => t.doc === 1).flatMap(t => t.list.filter(x => !x.old).map(x => x.n)), [0, 1, 2, 3, 4, 5, 6, 7, 8]); assert.ok(p[1][0].list[0].old);
});
test('only what names a new message counts', () => {
  const P = [{ place: 'Alpha', about: ['x'] }, { place: 'Beta', about: [] }], { marks, prompt } = r.findPrompt([{ doc: a, place: 'Alpha', name: 'x', list: [{ n: 2, t: T, me: false, text: 'alt', old: true }, { n: 3, t: T, me: true, text: 'token=abc123 neu', old: false }] }], ['Eva'], P, T); assert.ok(!prompt.includes('abc123')); const i = o => ({ art: 'entscheidung', text: 'Der Preis ist zehn Euro.', why: '', who: '', due: 'bald', people: ['Eva', 'Claude', 'Eva'], place: 'Alpha', source: '1.3', ...o });
  const s = r.settle([i(), i(), i({ source: '1.2', text: 'Etwas ganz anderes gilt.' }), i({ source: '9.9', text: 'Noch etwas anderes gilt.' }), i({ place: 'Beta', text: 'Beta bekommt ein Logo.' }), i({ place: 'Fremd', text: 'Fremdes gehört zum Gespräch.' })], marks, P); assert.deepEqual(s.found.map(x => x.place), ['Alpha', 'Beta', 'Alpha']); assert.equal(s.dropped, 3); assert.deepEqual([s.found[0].doc, s.found[0].n, s.found[0].due, s.found[0].people], [a, 3, '', ['Eva']]);
});
test('a point about a token is kept whole and compared whole, a key in it is not', () => {
  const P = [{ place: 'Alpha', about: [] }], marks = new Map([['1.3', { doc: a, n: 3, t: T, place: 'Alpha' }]]), i = text => ({ art: 'frage', text, why: '', who: '', due: '', people: [], place: 'Alpha', source: '1.3' });
  const texts = ['Hat Kim den Token des AlphaPilot-Telegram-Bots bei BotFather erneuert und in der .env-Datei des AlphaPilot-Agenten ersetzt?', 'Der alte Token steht noch in der .env-Datei.'], { found: kept } = r.settle([...texts, 'Gilt der Token 123456:AAbbCC noch?'].map(i), marks, P); assert.deepEqual(kept.map(x => x.text), [...texts, 'Gilt der Token ••• noch?']);
  const prompt = r.pairsPrompt('Alpha', kept.map((x, id) => ({ ...x, id })), T); for (const t of texts) assert.ok(prompt.includes(t)); assert.ok(!prompt.includes('AAbbCC'));
});
test('an older point gives way to a newer one, never the other way round, and comes back when that was wrong', () => {
  const [x, y] = f.keep([found(), found({ n: 5, t: T + 6, text: 'Der Preis ist zwölf Euro.', people: ['Eva Muster'] })], []), all = f.facts('Alpha'); assert.deepEqual(r.settlePairs([{ old: `P${y}`, next: `P${x}`, how: 'ueberholt' }, { old: `P${x}`, next: 'P99', how: 'ueberholt' }], all), []);
  f.replace(r.settlePairs([{ old: `[P${x}]`, next: `P${y}`, how: 'ueberholt' }], all)); assert.equal(f.facts().find(z => z.id === x).state, 'ueberholt'); f.wrong(y); assert.deepEqual(f.facts().map(z => [z.id, z.state]), [[x, 'gilt']]); assert.throws(() => f.wrong(y));
});
test('one person, one name, and no circles', () => {
  f.keep([found({ text: 'Eva Muster prüft den Vertrag.', people: ['Eva Muster'], who: 'Eva' })], []); const who = f.people(), names = r.settleNames([{ from: 'Eva', to: 'Eva Muster' }, { from: 'Fremd', to: 'Eva' }], who); assert.deepEqual([...names], [['Eva', 'Eva Muster']]); f.rename(names); assert.deepEqual(f.people().map(p => [p.name, p.n]), [['Eva Muster', 2]]); assert.ok(f.facts().some(x => x.who === 'Eva Muster')); assert.equal(r.settleNames([{ from: 'A', to: 'B' }, { from: 'B', to: 'A' }], [{ name: 'A' }, { name: 'B' }]).size < 2, true);
});
test('a forgotten conversation takes its points along, and what they had replaced counts again', () => {
  talk('b', [say(true, 'Dreizehn.', T + 9)]); const b = m.find('b').id, [z] = f.keep([found({ doc: b, n: 0, t: T + 9, text: 'Der Preis ist dreizehn Euro.' })], [{ doc: b, n: 0 }]), old = f.facts().find(x => x.doc === a).id; f.replace([{ old, next: z, how: 'ueberholt' }]); m.forget(b); f.revive(); assert.ok(f.facts().every(x => x.doc === a && x.state === 'gilt')); assert.deepEqual(f.keep([found({ doc: b })], [{ doc: b, n: 3 }]), []);
});
test('a point carries its weight, older ones are weighed once, and only real ones', () => {
  const P = [{ place: 'Alpha', about: [] }], marks = new Map([['1.3', { doc: a, n: 3, t: T, place: 'Alpha' }]]), i = (text, weight) => ({ art: 'entscheidung', text, why: '', who: '', due: '', people: [], place: 'Alpha', source: '1.3', weight });
  assert.deepEqual(r.settle([i('Der Vertrag läuft drei Jahre.', 'wichtig'), i('Die Spalte heißt price_cents.', 'detail'), i('Etwas ohne klares Gewicht gilt.', 'riesig')], marks, P).found.map(x => x.weight), ['wichtig', 'detail', '']);
  const [x, y] = f.keep([found({ text: 'Die Spalte heißt price_cents.', weight: 'detail' }), found({ text: 'Der Vertrag läuft drei Jahre.' })], []), open = f.unweighed(); assert.ok(open.some(z => z.id === y) && !open.some(z => z.id === x));
  const w = r.settleWeights([{ id: `[P${y}]`, weight: 'detail' }, { id: `P${y}`, weight: 'wichtig' }, { id: 'P9999', weight: 'detail' }, { id: `P${x}`, weight: 'egal' }], open); assert.deepEqual([...w], [[y, 'detail']]); assert.equal(f.weigh(w), 1); assert.equal(f.weigh(new Map([[y, 'wichtig']])), 0);
  assert.match(r.weighPrompt(open), new RegExp(`\\[P${y}\\] Entscheidung \\(Alpha\\): Der Vertrag`));
});
test('a point gets a topic once, in the spelling that is known, and a topic can be renamed or laid onto another', () => {
  const [x, y, z] = f.keep([found({ text: 'Das Zertifikat läuft im Januar ab.' }), found({ text: 'Der Preis steigt um fünf Prozent.' }), found({ text: 'Die Domain zieht um.' })], []), open = f.unsorted(); assert.ok([x, y, z].every(id => open.some(o => o.id === id)));
  const known = [{ path: ['Betrieb', 'Zertifikate'], n: 3 }], t = r.settleTopics([{ id: `P${x}`, topic: ['betrieb', 'ZERTIFIKATE', 'beispiel.net', 'zu tief'] }, { id: `[P${y}]`, topic: ['Preise ›  und\nVerträge'] }, { id: `P${x}`, topic: ['Anderes'] }, { id: 'P99999', topic: ['Betrieb'] }, { id: `P${z}`, topic: [' ', ''] }], open, known);
  assert.deepEqual([...t], [[x, ['Betrieb', 'Zertifikate', 'beispiel.net']], [y, ['Preise und Verträge']]]); assert.equal(f.sort(t), 2); assert.equal(f.sort(new Map([[x, ['Nochmal']]])), 0); assert.ok(!f.unsorted().some(o => o.id === x) && f.unsorted().some(o => o.id === z));
  assert.match(r.topicPrompt(f.unsorted(), f.topics()), new RegExp(`VORHANDENE THEMEN\\n.*Betrieb › Zertifikate › beispiel\\.net \\(1\\).*MATERIAL\\n.*\\[P${z}\\] Entscheidung \\(Alpha\\): Die Domain`, 's'));
  f.sort(new Map([[z, ['Infrastruktur', 'Domains']]])); assert.equal(f.retopic(['Betrieb'], ['Infrastruktur']), 1); assert.deepEqual(f.facts().find(o => o.id === x).topic, ['Infrastruktur', 'Zertifikate', 'beispiel.net']); assert.deepEqual(f.facts().find(o => o.id === z).topic, ['Infrastruktur', 'Domains']);
  assert.equal(f.retopic(['Infrastruktur', 'Zertifikate'], ['Infrastruktur', 'Domains']), 1); assert.deepEqual(f.topics().map(o => [o.path.join('/'), o.n]).sort(), [['Infrastruktur/Domains', 1], ['Infrastruktur/Domains/beispiel.net', 1], ['Preise und Verträge', 1]]);
  assert.throws(() => f.retopic(['Gibt es nicht'], ['Neu']), /gibt es nicht mehr/); assert.throws(() => f.retopic(['Infrastruktur'], [' ']), /braucht einen Namen/);
});
test('the points that fit a question come with what replaced them, and an old open question is quiet', () => {
  const now = Date.now(), [x, y, z] = f.keep([found({ text: 'Das Logo wird blau.', t: now - 50 * 86400000 }), found({ text: 'Das Logo wird grün.', why: 'Blau war vergeben.', t: now - 86400000 }), found({ art: 'frage', text: 'Wer bezahlt das Logo?', who: 'Eva', t: now - 40 * 86400000 })], []); f.replace([{ old: x, next: y, how: 'ueberholt' }]);
  const hits = f.fitting({ words: ['Logo'] }); assert.deepEqual(hits.map(h => h.id), [y, z, x]); assert.equal(hits[2].by.text, 'Das Logo wird grün.'); assert.ok(hits[1].quiet && !hits[0].quiet); assert.ok(!('vec' in hits[0]));
  assert.match(f.line(hits[0]), /Entscheidung \(Alpha\), gilt: Das Logo wird grün\. Grund: Blau war vergeben\./); assert.match(f.line(hits[2]), /überholt: Das Logo wird blau\. → Ersetzt am \d{4}-\d\d-\d\d durch: Das Logo wird grün\./); assert.match(f.line(hits[1]), /offen, aber seit über 30 Tagen nicht mehr erwähnt: Wer bezahlt das Logo\? \(klärt: Eva\)/);
  assert.deepEqual(f.fitting({ words: ['Fahrrad'] }), []); f.wrong(y); assert.deepEqual(f.fitting({ words: ['Logo'] }).map(h => [h.id, h.state]), [[z, 'gilt'], [x, 'gilt']]);
});
test('the look through of the week: old questions and promises that matter, overdue first, each only once in two months', () => {
  const now = new Date(2027, 0, 13, 12).getTime(), D = 86400000, ids = f.keep([found({ art: 'frage', text: 'Wer prüft den Vertrag?', t: now - 20 * D, weight: 'wichtig' }), found({ art: 'zusage', text: 'Eva schickt das Angebot.', t: now - 2 * D, due: '2027-01-10', weight: 'wichtig' }), found({ art: 'frage', text: 'Frische Frage von gestern?', t: now - D, weight: 'wichtig' }), found({ art: 'frage', text: 'Heißt die Spalte so?', t: now - 20 * D, weight: 'detail' }), found({ art: 'entscheidung', text: 'Alte Entscheidung bleibt.', t: now - 20 * D, weight: 'wichtig' })], []), [q, p] = ids;
  const mine = () => f.review(now).ids.filter(i => ids.includes(i)), done = () => f.review(now).done; assert.deepEqual(mine(), [p, q]); const before = done();
  f.still(q, now); assert.deepEqual(mine(), [p]); assert.equal(done(), before + 1); assert.deepEqual(f.review(now + 61 * D).ids.filter(i => ids.includes(i)), [p, q, ids[2]]); assert.equal(f.review(now + 7 * D).done, 0);
  f.settled(p, now); assert.deepEqual(mine(), []); f.revive(); assert.equal(f.facts().find(x => x.id === p).state, 'erledigt'); assert.throws(() => f.settled(p, now)); assert.throws(() => f.still(p, now));
  f.undo(p); f.undo(q); assert.deepEqual(mine(), [p, q]); assert.equal(f.facts().find(x => x.id === p).state, 'gilt'); assert.throws(() => f.undo(q)); f.wrong(q, now); assert.equal(done(), before + 1); f.undo(q); assert.deepEqual(mine(), [p, q]);
});
test('a question that the user confirmed is not quiet', () => {
  const now = Date.now(), [x] = f.keep([found({ art: 'frage', text: 'Wer zahlt die Messe?', t: now - 50 * 86400000 })], []), is = () => f.facts().find(z => z.id === x).quiet; assert.ok(is()); f.still(x); assert.ok(!is());
});
test('in a project with more than 300 points a new one still replaces the oldest', () => {
  const at = (text, t) => found({ place: 'Gross', text, t, people: [], weight: 'detail' }), [oldest] = f.keep([at('Der Beitrag kostet hundert Euro.', T), ...Array.from({ length: 449 }, (_, i) => at(`Regel ${i} gilt weiter.`, T + 1 + i))], []), [fresh] = f.keep([at('Der Beitrag kostet zweihundert Euro.', T + 1000)], []);
  const all = f.facts('Gross'); assert.equal(all.length, 451); assert.ok(!all.slice(0, 300).some(x => x.id === oldest));
  // (in Claude's place: it names the pair only when both points are in front of it)
  const claude = prompt => ([oldest, fresh].every(id => prompt.includes(`[P${id}]`)) ? [{ old: `P${oldest}`, next: `P${fresh}`, how: 'ueberholt' }] : []), parts = r.pairPortions(all, new Set([fresh]));
  assert.equal(parts.length, 2); assert.equal(parts.reduce((n, p) => n + f.replace(r.settlePairs(claude(r.pairsPrompt('Gross', p, T)), p)), 0), 1); const x = f.facts('Gross').find(z => z.id === oldest); assert.deepEqual([x.state, x.next], ['ueberholt', fresh]);
});
test('every new point meets every other one, no portion is too large, and a small project stays one portion', () => {
  const all = Array.from({ length: 500 }, (_, i) => ({ id: 500 - i, t: 500 - i }));
  for (const share of [1, 6, 18, 25]) {
    const fresh = new Set(all.filter(x => x.id % 25 < share).map(x => x.id)), parts = r.pairPortions(all, fresh), met = new Set(); for (const p of parts) { assert.ok(p.length <= 300 && p.every((x, i) => !i || p[i - 1].t < x.t)); for (const x of p) if (fresh.has(x.id)) for (const y of p) met.add(x.id * 1000 + y.id); }
    assert.equal(met.size, fresh.size * all.length);
  }
  assert.deepEqual(r.pairPortions(all.slice(0, 300), new Set([500])), [all.slice(0, 300).reverse()]); assert.deepEqual(r.pairPortions(all, new Set()), []);
});
test('a sent mail is read once and only hints that a point is done', async () => {
  const q = await import('../wissen/quellen.mjs'), sentMail = (id, t, text) => ({ id, thread: id, t, subject: 'Angebot', to: ['Eva'], cc: [], text });
  const [z] = f.keep([found({ art: 'zusage', text: 'Das Angebot an Eva schicken.', t: T + 10 })], []), read = async () => [sentMail('m2', T + 90000000, 'Hallo Eva, anbei das Angebot.'), sentMail('m1', T - 90000000 * 3, 'Ganz alt.'), sentMail('m0', T, '')];
  assert.equal(await q.mails(90, read, T + 2e8), 2); assert.equal(await q.mails(90, read, T + 2e8), 0);
  const post = f.unmatched(), open = f.pending(); assert.deepEqual(post.map(x => x.text), ['Ganz alt.', 'Hallo Eva, anbei das Angebot.']); assert.match(post[1].title, /Angebot \(an Eva\)/); assert.ok(open.some(x => x.id === z));
  const prompt = r.mailPrompt(post, open, T + 2e8); assert.match(prompt, new RegExp(`\\[P${z}\\]`)); assert.match(prompt, /\[M2\] .*Angebot/);
  // (the old mail cannot settle a later promise, an unknown point or mail counts for nothing, a point only once)
  const hints = r.settleMatches([{ point: `P${z}`, mail: 'M1', why: 'zu alt' }, { point: `[P${z}]`, mail: 'M2', why: 'Das Angebot ging an Eva.' }, { point: `P${z}`, mail: 'M2', why: 'noch einmal' }, { point: 'P99999', mail: 'M2', why: 'x' }, { point: `P${z}`, mail: 'M9', why: 'x' }], post, open);
  assert.deepEqual(hints.map(x => [x.id, x.doc, x.why]), [[z, post[1].doc, 'Das Angebot ging an Eva.']]); assert.equal(f.hinted(hints, post), 1); assert.equal(f.unmatched().length, 0);
  const now = T + 2e8, one = f.facts().find(x => x.id === z); assert.equal(one.state, 'gilt'); assert.equal(one.hint.why, 'Das Angebot ging an Eva.'); assert.equal(f.review(now).ids[0], z); assert.ok(!f.pending().some(x => x.id === z));
  f.still(z, now); assert.equal(f.facts().find(x => x.id === z).hint, null);
});
test('a sent mail hints at a Planner task, and a "still open" holds until a later mail', async () => {
  const post = m.open().prepare("SELECT id AS doc, t, title FROM doc WHERE kind = 'mail' ORDER BY t").all().map(x => ({ ...x, text: 'x' })), tasks = [{ id: 'abc', title: 'Eva das Angebot schicken', note: '', bucket: 'Nächste', made: T }, { id: 'neu', title: 'Später angelegt', note: '', bucket: 'Wartet', made: post[1].t + 2 * 86400000 }];
  const prompt = r.mailPrompt(post, [], T, tasks); assert.match(prompt, /\[A1\] angelegt .*Spalte Nächste: Eva das Angebot schicken/); assert.match(prompt, /PUNKTE\n\(keine\)/);
  // (a mail from before the task, a task not shown and a second answer count for nothing; a point is no task)
  const hints = r.settleTasks([{ point: 'A1', mail: 'M1', why: 'zu alt' }, { point: '[A1]', mail: 'M2', why: 'Das Angebot ging raus.' }, { point: 'A1', mail: 'M2', why: 'doppelt' }, { point: 'A2', mail: 'M2', why: 'vor dem Anlegen' }, { point: 'A7', mail: 'M2', why: 'x' }, { point: 'P1', mail: 'M2', why: 'x' }], post, tasks);
  assert.deepEqual(hints.map(x => [x.task, x.doc, x.why]), [['abc', post[1].doc, 'Das Angebot ging raus.']]); assert.equal(f.hintTasks(hints), 1); assert.equal(f.taskHints().get('abc').why, 'Das Angebot ging raus.');
  f.taskOpen('abc'); assert.equal(f.taskHints().size, 0); assert.throws(() => f.taskOpen('abc')); assert.equal(f.hintTasks(hints), 0); assert.equal(f.hintTasks([{ ...hints[0], t: hints[0].t + 1 }]), 1); assert.equal(f.taskHints().size, 1);
});
