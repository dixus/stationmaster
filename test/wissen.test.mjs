import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { after } from 'node:test';
const root = mkdtempSync(join(tmpdir(), 'wissen-')), home = join(root, 'home'); process.env.ZENTRALE_DATEN = root; process.env.ZENTRALE_SICHERUNG_FIRMA = 'gibtesnicht'; process.env.ZENTRALE_SICHERUNG = join(root, 'cloud');
// a stand-in for Ollama: the meaning is whether it is about money
const ollama = createServer(async (q, r) => { let s = ''; for await (const c of q) s += c; r.end(JSON.stringify({ embeddings: JSON.parse(s).input.map(x => Array.from({ length: 768 }, (_, i) => (i === (/Geld|Kosten|teuer/.test(x) ? 0 : 1) ? 1 : 0.01))) })); });
await new Promise(ok => ollama.listen(0, '127.0.0.1', ok)); process.env.ZENTRALE_OLLAMA = `http://127.0.0.1:${ollama.address().port}`;
const m = await import('../wissen/speicher.mjs'), { conversations, DULL, notes, place, repository, tasks } = await import('../wissen/quellen.mjs'), { join: fuse, query, search, unanswered } = await import('../wissen/suche.mjs'), { near, ofQuestions, ofTexts, pack } = await import('../wissen/vektoren.mjs'), { forgetAnswers, keepAnswer, readAnswers } = await import('../server/fragen.mjs');
after(() => { m.close(); ollama.close(); rmSync(root, { recursive: true, force: true }); });

const NOW = Date.parse('2026-12-29T12:00:00Z'), dir = join(home, 'projects/d--Repos-produkt'), file = join(dir, 'a.jsonl'), at = d => `2026-12-${d}T10:00:00Z`, line = r => JSON.stringify(r) + '\n';
const me = (text, d) => line({ type: 'user', origin: { kind: 'human' }, timestamp: at(d), message: { content: text } }), claude = (text, d) => line({ type: 'assistant', timestamp: at(d), message: { content: [{ type: 'text', text }] } });
const said = () => m.open().prepare("SELECT p.text FROM piece p JOIN doc d ON d.id = p.doc WHERE d.kind = 'gespraech' ORDER BY p.id").all().map(x => x.text), raw = s => ['wissen.db', 'wissen.db-wal'].some(f => existsSync(join(root, f)) && readFileSync(join(root, f)).includes(s));
mkdirSync(dir, { recursive: true });

test('conversations are read on from where they stopped, and stay when Claude Code deletes them', async () => {
  mkdirSync(join(home, 'projects/C--Temp-x'), { recursive: true }); writeFileSync(join(home, 'projects/C--Temp-x/b.jsonl'), me('fremd', 20)); const half = claude('Das ist zu teuer, sagt Christina. Soll ich es lassen?', 21);
  writeFileSync(file, me('Eins', 20) + line({ type: 'ai-title', aiTitle: 'Titel' }) + '{"type":"assistant", kaputt\n' + half.slice(0, 40)); assert.equal(await conversations(home), 1); assert.deepEqual(said(), ['Eins']);
  appendFileSync(file, half.slice(40) + me('Ja, lass es.', 21) + line({ type: 'custom-title', customTitle: 'Meiner' }) + line({ type: 'ai-title', aiTitle: 'Neu' })); await conversations(home); assert.equal(await conversations(home), 0);
  assert.equal(said().length, 3); assert.equal(m.find('d--Repos-produkt/a.jsonl').title, 'Meiner'); const text = readFileSync(file); rmSync(file); await conversations(home); assert.equal(said().length, 3); writeFileSync(file, text);
});
test('found by word with the reply, and by meaning in other words', async () => {
  const list = m.bare(50); m.keepVectors((await ofTexts(list)).map((vec, i) => ({ id: list[i].id, vec }))); assert.equal(m.numbers().left, 0);
  const { hits } = search({ words: ['Chris'], now: NOW }); assert.equal(hits.length, 1); assert.equal(hits[0].reply, 'Ja, lass es.'); assert.equal(hits[0].name, 'Meiner');
  assert.match(search({ words: ['Budget'], vectors: await ofQuestions(['Was sind die Kosten?']), now: NOW }).hits[0].text, /teuer/); assert.equal(search({ words: ['Budget'], now: NOW }).all, 0);
  assert.equal(search({ words: ['Chris'], when: { from: Date.parse(at(22)) }, now: NOW }).all, 0); assert.equal(search({ words: ['Chris'], now: NOW, skip: () => true }).all, 0);
});
test('odd words are no commands', () => { assert.equal(query(['C++ (neu)', '" OR x', '***']), '"C neu"* OR "OR x"*'); assert.doesNotThrow(() => search({ words: ['NEAR(', 'a"b', 'text:x'], now: NOW })); });
test('high in both lists wins', () => { const s = fuse([{ ids: [1, 2], weight: 1 }, { ids: [3, 2], weight: 1 }]); assert.equal([...s].sort((a, b) => b[1] - a[1])[0][0], 2); });
test('a packed vector keeps its direction', () => { assert.ok(near(pack([0.1, 0.2, -0.3]), pack([0.2, 0.4, -0.6])) > 0.999); assert.ok(near(pack([1, 0]), pack([0, 1])) < 0.01); assert.equal(near(pack([1, 0]), pack([1])), -1); });
test('long texts are cut between paragraphs and lose nothing', () => { const t = Array.from({ length: 40 }, (_, i) => `Absatz ${i} ${'x'.repeat(90)}`).join('\n\n'), p = m.parts(t); assert.ok(p.every(x => x.length <= m.LONGEST)); assert.equal(p.join('\n\n'), t); assert.equal(m.parts('y'.repeat(3000)).join('').length, 3000); });
test('a changed text keeps the vectors of the parts that stayed', () => {
  const a = 'A'.repeat(700), b = 'B'.repeat(700), doc = text => ({ kind: 'notiz', key: 'notiz:x', place: 'p', title: 'T', t: 1, text }); assert.ok(m.put(doc(`${a}\n\n${b}`))); assert.ok(!m.put(doc(`${a}\n\n${b}`)));
  m.keepVectors(m.bare(9).map(x => ({ id: x.id, vec: pack([1]) }))); m.put(doc(`${a}\n\nneu ${b}`)); assert.equal(m.bare(9).length, 1); assert.equal(m.drop('notiz:x'), 1);
});
test('notes and documents go with their file, commits and tasks stay', () => {
  mkdirSync(join(dir, 'memory'), { recursive: true }); const n = join(dir, 'memory/n.md'); writeFileSync(n, '---\nname: n\ndescription: Alle Marken\n---\nInhalt token=abc123'); writeFileSync(join(dir, 'memory/MEMORY.md'), 'x'); assert.equal(notes(home), 1); assert.equal(m.find('notiz:d--Repos-produkt/n.md').title, 'Alle Marken'); assert.ok(!raw('abc123')); rmSync(n); notes(home); assert.equal(m.find('notiz:d--Repos-produkt/n.md'), undefined);
  const repo = join(root, 'r'), git = (...a) => execFileSync('git', ['-C', repo, '-c', 'user.name=H', '-c', 'user.email=h@x', '-c', 'core.hooksPath=', ...a], { stdio: 'pipe' }); mkdirSync(join(repo, 'en'), { recursive: true }); git('init', '-q'); writeFileSync(join(repo, 'a.md'), '# Plan\nText'); writeFileSync(join(repo, 'en/a.md'), 'x'); writeFileSync(join(repo, '.env'), 'x'); git('add', 'a.md', 'en'); git('commit', '-qm', 'Erster'); assert.equal(repository('r', root), 2); assert.equal(repository('r', root), 0); git('rm', '-q', 'a.md'); repository('r', root); assert.deepEqual([m.keys('dokument', 'r').length, m.keys('commit', 'r').length], [0, 1]);
  const t = { id: 'x', title: 'T', note: '', done: true, closed: NOW, made: 1, bucket: 'Erledigt' }; assert.equal(tasks([t]), 1); assert.equal(tasks([t]), 0); assert.equal(repository('gibtesnicht', root), 0);
});
test('folders become projects, dull files stay out', () => { assert.equal(place('D--Repos-DZ-wt-6799'), 'Dienst Zwei'); assert.equal(place('d--Repos-Dienst-Zwei'), 'Dienst Zwei'); assert.equal(place('C--Users-x'), 'Allgemein'); assert.equal(place('d--Repos-altname'), 'produkt'); assert.equal(place('d--Repos-Rahmen-Eins'), 'Eins'); assert.equal(place('d--Repos-Fremd'), 'Fremd'); for (const f of ['.claude/skills/x.md', 'a/en/b.md', 'guide-en.md']) assert.ok(DULL.test(f)); assert.ok(!DULL.test('.claude/context/lessons/a.md')); });
test('unanswered: Claude asked last', async () => { assert.equal(unanswered(NOW, 30).length, 0); appendFileSync(file, claude('Soll ich?', 28)); await conversations(home); assert.equal(unanswered(NOW).length, 1); });
test('what is forgotten is gone from the file and from the answers, and does not come back until it is let in', async () => {
  const { id } = m.find('d--Repos-produkt/a.jsonl'), runs = join(root, 'zentrale-fragen/laeufe'); mkdirSync(runs, { recursive: true }); writeFileSync(join(runs, '1.json'), JSON.stringify({ used: [id] })); writeFileSync(join(runs, '2.json'), JSON.stringify({ used: [999] })); keepAnswer({ question: 'a', t: 1, used: [id] }); keepAnswer({ question: 'b', t: 2 }); assert.ok(raw('Christina'));
  const r = m.forget(id); forgetAnswers(r.docs); assert.equal(r.title, 'Meiner'); assert.ok(!raw('Christina')); assert.equal(search({ words: ['Chris'], now: NOW }).all, 0); assert.deepEqual(readAnswers().map(a => a.question), ['b']); assert.ok(!existsSync(join(runs, '1.json')) && existsSync(join(runs, '2.json')));
  assert.equal(await conversations(home), 0); assert.throws(() => m.forget(id), /nicht mehr/); m.admit('key:d--Repos-produkt/a.jsonl'); assert.equal(await conversations(home), 1); assert.notEqual(m.find('d--Repos-produkt/a.jsonl').id, id);
  assert.throws(() => m.exclude('nix')); m.exclude('produkt'); assert.equal(await conversations(home), 0); assert.throws(() => m.admit('nix'));
});
test('the backup is unreadable without the key, comes back whole, and the last seven stay', async () => {
  const { backup, due, restore, unlock } = await import('../wissen/sichern.mjs'), dir = join(root, 'cloud/Backups/Stationmaster'); assert.throws(() => due(), /OneDrive/); mkdirSync(dir, { recursive: true });
  m.put({ kind: 'notiz', key: 'notiz:s', place: 'p', title: 'T', t: 1, text: 'Sehr geheimes Wort' }); for (let i = 1; i < 9; i++) writeFileSync(join(dir, `gedaechtnis-2020-01-0${i}.sicherung`), 'x'); writeFileSync(join(dir, 'fremd.txt'), 'x');
  assert.throws(() => backup(), /Schlüssel fehlt/); for (let i = 1; i < 9; i++) rmSync(join(dir, `gedaechtnis-2020-01-0${i}.sicherung`)); assert.ok(due()); const [r] = backup(); assert.ok(!due()); assert.ok(r.docs > 0);
  const b = readFileSync(r.file); assert.ok(!b.includes('geheimes')); const back = join(root, 'zurueck.db'); assert.equal(restore(r.file, back).pieces, r.pieces); assert.ok(readFileSync(back).includes('Sehr geheimes Wort')); assert.throws(() => restore(r.file, back), /nicht überschrieben/);
  assert.throws(() => unlock(b, Buffer.alloc(32)), /anderen Schlüssel/); b[b.length - 1] ^= 1; assert.throws(() => unlock(b, Buffer.from(readFileSync(join(root, 'sicherung.schluessel'), 'utf8'), 'base64')), /beschädigt/);
  for (let i = 1; i < 9; i++) writeFileSync(join(dir, `gedaechtnis-2020-01-0${i}.sicherung`), 'x'); backup(); assert.equal(readdirSync(dir).filter(f => f.endsWith('.sicherung')).length, 7); assert.ok(existsSync(join(dir, 'fremd.txt'))); assert.ok(!existsSync(join(root, 'sicherung.tmp.db')) && !existsSync(join(root, 'sicherung.probe.db')));
});
test('divided: the private projects go one way, everything else the other, and both together are whole again', async () => {
  const { add, backup, due, restore } = await import('../wissen/sichern.mjs'), { FILE } = m, d = m.open(), firm = join(root, 'firma'), own = ['Buch'];
  m.put({ kind: 'notiz', key: 'notiz:buch', place: 'Buch', title: 'B', t: 1, text: 'Privatwort Kapitel' }); m.put({ kind: 'mail', key: 'mail:geheim', place: 'Post', title: 'Angebot', t: NOW, text: 'Firmenwort Angebot' }); m.put({ kind: 'notiz', key: 'notiz:frei', place: 'Unbekannt', title: 'U', t: 1, text: 'Freiwort' });
  d.prepare("INSERT INTO fact (doc, n, t, place, art, text, made, hint) VALUES (?, 0, 1, 'Buch', 'zusage', 'Kapitel schicken', 1, ?)").run(m.find('notiz:buch').id, JSON.stringify({ doc: m.find('mail:geheim').id, t: 1, title: 'Hinweiswort', why: 'x' })); d.prepare("INSERT OR REPLACE INTO shut VALUES ('key:von:absenderwort@x', 'E-Mails von absenderwort@x', 1)").run();
  process.env.ZENTRALE_SICHERUNG_FIRMA = join(root, 'gibtesnicht'); assert.throws(() => due(own), /Firmen-OneDrive/); assert.throws(() => backup(own), e => /Firmen-OneDrive/.test(e.message) && e.good.length === 1 && e.good[0].id === 'privat');
  mkdirSync(firm); process.env.ZENTRALE_SICHERUNG_FIRMA = firm; assert.ok(due(own)); const [f, p] = backup(own); assert.ok(!due(own)); assert.deepEqual([f.id, p.id], ['firma', 'privat']); assert.ok(f.file.startsWith(firm) && !p.file.startsWith(firm)); assert.notEqual(readFileSync(join(root, 'sicherung.schluessel'), 'utf8'), readFileSync(join(root, 'sicherung-firma.schluessel'), 'utf8'));
  const a = join(root, 'a.db'), b = join(root, 'b.db'); restore(f.file, a); restore(p.file, b); const inA = readFileSync(a), inB = readFileSync(b);
  for (const w of ['Firmenwort', 'Freiwort', 'absenderwort']) assert.ok(inA.includes(w) && !inB.includes(w), w); assert.ok(inB.includes('Privatwort') && !inA.includes('Privatwort')); for (const w of ['Hinweiswort', 'Angebot']) assert.ok(!inB.includes(w), w); for (const w of ['firmenwort', 'freiwort']) assert.ok(!inB.includes(w), w); assert.ok(!inA.includes('privatwort'));
  const n = d.prepare('SELECT count(*) AS n FROM doc').get().n; assert.equal(f.docs + p.docs, n); assert.throws(() => add(p.file, FILE), /in Gebrauch/); assert.throws(() => add(p.file, join(root, 'nix.db')), /gibt es nicht/); assert.equal(add(p.file, a).docs, n); assert.equal(add(p.file, a).docs, n);
  const w = new DatabaseSync(a); assert.equal(w.prepare("SELECT count(*) AS n FROM words WHERE words MATCH 'Privatwort'").get().n, 1); assert.equal(w.prepare("SELECT count(*) AS n FROM fact WHERE text = 'Kapitel schicken'").get().n, 1); w.close();
  assert.equal(backup([]).length, 1); d.exec("DELETE FROM shut WHERE what = 'key:von:absenderwort@x'"); for (const k of ['notiz:buch', 'mail:geheim', 'notiz:frei']) m.drop(k);
});
test('mail grows old, with everything made from it; what still waits and all else stays', async () => {
  const { fade, limit, outdate } = await import('../wissen/alt.mjs'), box = await import('../wissen/eingang.mjs'), d = m.open(), old = Date.parse('2025-11-01T10:00:00Z'), now = Date.parse('2026-12-31T10:00:00Z'); assert.equal(new Date(limit(Date.parse('2027-03-31T10:00:00Z'), 1)).getMonth(), 1);
  const mail = (mid, t) => ({ mid, thread: mid, t, name: 'Eva', address: 'eva@x.y', reply: 'eva@x.y', subject: 'S', link: '', direct: true, text: 'Inhalt ' + mid }); assert.equal(box.take([mail('alt', old), mail('wartet', old + 1), mail('neu', now)], now), 3); d.exec("UPDATE inbox SET state = 'wartet' WHERE mid = 'wartet'");
  m.put({ kind: 'mail', key: 'mail:a', place: 'Post', title: 'T', t: old, text: 'Altwort' }); m.put({ kind: 'notiz', key: 'notiz:alt', place: 'p', title: 'T', t: old, text: 'Notiz' }); const id = m.find('mail:a').id; d.prepare("INSERT INTO fact (doc, n, t, place, art, text, made, hint) VALUES (?, 0, 1, 'p', 'zusage', 'Alte Zusage', 1, ?)").run(m.find('notiz:alt').id, JSON.stringify({ doc: id }));
  const runs = join(root, 'zentrale-verdichten/laeufe'); mkdirSync(runs, { recursive: true }); writeFileSync(join(runs, 'a.json'), JSON.stringify({ used: [id] })); writeFileSync(join(runs, 'b.json'), JSON.stringify({ steps: [{ step: 'post', text: 'bleibt', prompt: 'x', answer: 'y' }] }));
  assert.equal(outdate(now, 12), 2); assert.equal(m.find('mail:a'), undefined); assert.ok(m.find('eingang:wartet') && m.find('eingang:neu') && m.find('notiz:alt')); assert.ok(!raw('Altwort')); assert.equal(d.prepare("SELECT hint FROM fact WHERE text = 'Alte Zusage'").get().hint, null); assert.ok(!existsSync(join(runs, 'a.json'))); assert.equal(outdate(now, 12), 0);
  assert.equal(fade(Date.now()), 0); assert.ok(fade(Date.now() + 40 * 86400000) >= 1); assert.deepEqual(JSON.parse(readFileSync(join(runs, 'b.json'), 'utf8')).steps, [{ step: 'post', text: 'bleibt' }]);
});
