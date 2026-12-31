// Received mail: node posteingang/lauf.mjs [--probe]   reads what is new in the inbox and says what waits for an answer. Every ten minutes as "Zentrale Posteingang".
//                node posteingang/lauf.mjs antwort     writes one answer, asked for on the page "Heute"; which one comes as JSON on stdin: { "id": 1, "again": null }
// Only with "post.eingang" in the settings. The texts go to the company's own models (azure.ki) and then never to Claude; without own models to Claude, if "post.claude" allows it. The model has no tools, no files and no web, and nothing is sent from here.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { begin, saveJson } from '../runner/bericht.mjs';
import { refused } from '../runner/nacht.mjs';
import { AI, MAIL, MAIL_READ } from '../server/ort.mjs';
import { limit } from '../wissen/alt.mjs';
import { listed, readable } from '../wissen/anhang.mjs';
import { bulk, clear, judge, keepDraft, keepFiles, keepGists, keepLater, letter, oldest, one, secret, take, unjudged, unlisted, waitingFull } from '../wissen/eingang.mjs';
import { fitting } from '../wissen/fakten.mjs';
import { answered, attachment, attachments, present, received, signedIn, since } from '../wissen/post.mjs';
import { close, open } from '../wissen/speicher.mjs';
import { search, telling } from '../wissen/suche.mjs';
import { ofQuestions } from '../wissen/vektoren.mjs';
import { ANSWER, answerPrompt, gistPrompt, GISTS, LATER, laterPrompt, LOOK, lookPrompt, portions, proofs, settleAnswer, settleGists, settleLater, settleLook, unread } from './regeln.mjs';
import { tr } from '../server/worte.mjs';

const DAY = 86400000, writing = process.argv[2] === 'antwort', probe = process.argv.includes('--probe');
if (!MAIL?.inbox || !MAIL_READ || !signedIn()) { console.error(tr`Fehler: Der Posteingang ist nicht eingerichtet (post.eingang sowie azure.ki oder post.claude in einstellungen.json).`); process.exit(1); }
const { now, home, run, step, ask, finish, go } = begin(writing ? 'zentrale-antwort' : 'zentrale-posteingang', probe), t0 = now.getTime(), ODD = /Inhaltsfilter|zu lang|lehnt ab|brauchbare/;
/** the contents of what came with a mail → [{ f, name, kind, text?, cut?, part? }]; what cannot be read keeps the reason */
async function contents(m) { const out = []; for (const f of m.files.filter(f => !f.why)) try { out.push({ f, name: f.name, kind: f.kind, ...readable(f, await attachment(m.mid, f.id, f.kind === 'E-Mail')) }); } catch (e) { f.why = e.message.slice(0, 160); } return out; }
const partsOf = list => list.filter(x => x.part).map(x => x.part);
/** says in a few sentences what stands in the attachments and keeps that. The files themselves are never saved */
async function digest(m, list, round = 1) {
  await step('anhaenge', async s => {
    // (Claude is asked without tools and files, so it gets what is text, but no PDF and no picture)
    if (!AI) for (const x of list) if (x.part) x.f.why = tr`PDF und Bilder liest nur ein Modell im eigenen Azure.`; list = list.filter(x => !x.f.why);
    const open = list.filter(x => !x.f.gist); if (open.length) try { settleGists(ask(s, gistPrompt(m, open), GISTS, { model: 'sonnet', budget: 0.5, minutes: 4, parts: partsOf(open) }).items, open).forEach((r, i) => Object.assign(open[i].f, r)); } catch (e) { if (!ODD.test(e.message)) throw e; for (const x of open) x.f.why = tr`Das Modell konnte ihn nicht lesen.`; }
    keepGists(m.doc, m.files); s.text = tr`${m.files.filter(f => f.gist).length} von ${m.files.length} Anhängen gelesen.`;
  }, round);
}
/** what happened after a mail, from the conversation, the sent mail and the memory */
async function after(m) {
  const thread = (await since(m.thread, m.t)).slice(-8), words = telling(`${m.subject} ${m.want} ${m.name}`, 14), vectors = await ofQuestions([m.want, `${m.subject}\n${m.text.slice(0, 800)}`]).catch(() => []);
  const sent = open().prepare("SELECT d.id AS doc, d.title AS name, d.t, (SELECT group_concat(text, char(10)) FROM (SELECT text FROM piece WHERE doc = d.id ORDER BY n, id)) AS text FROM doc d WHERE d.kind = 'mail' AND d.t > ? AND instr(d.title, ?) > 0 ORDER BY d.t DESC LIMIT 25").all(m.t, m.name);
  const known = new Set([m.doc, ...sent.map(x => x.doc)]), hits = search({ words, vectors, when: { from: m.t + 1000 }, now: t0, room: 16000, perDoc: 2, skip: p => known.has(p.doc) }).hits, points = fitting({ words, vectors, most: 12 }).filter(f => f.t > m.t);
  return { list: proofs({ thread, sent, points, hits }), docs: [...sent, ...hits].map(x => x.doc) };
}
if (writing) await go(tr`Antwort`, async () => {
  const { id, again } = JSON.parse(readFileSync(0, 'utf8')), m = one(id); run.title = tr`Antwort auf eine E-Mail`;
  if (m.files.length === 0) m.files = listed(await attachments(m.mid)); const list = await contents(m); if (m.files.length) await digest(m, list); const seen = list.filter(x => !x.f.why);
  const { points, hits } = await step('suchen', async x => {
    const words = telling(`${m.subject} ${m.name} ${m.text.slice(0, 3000)}`, 14), vectors = await ofQuestions([`${m.subject}\n${m.text.slice(0, 1500)}`]).catch(() => []);
    // (what others wrote stays out, except from the same sender: an answer to one must not tell of another)
    const same = p => p.kind !== 'eingang' || p.name.endsWith(tr`(von ${m.name})`), r = { points: fitting({ words, vectors, most: 8 }), hits: search({ words, vectors, now: t0, room: 22000, perDoc: 3, skip: p => p.doc === m.doc || !same(p) }).hits }; x.text = tr`${r.points.length + r.hits.length} Stellen im Gedächtnis gefunden.`; run.used = [m.doc, ...new Set(r.hits.map(h => h.doc))]; return r;
  });
  keepDraft(id, await step('schreiben', async s => settleAnswer(ask(s, answerPrompt(m, points, hits, t0, again, seen), ANSWER, { model: 'sonnet', budget: 0.5, minutes: 4, parts: partsOf(seen) }), points, hits, Date.now()))); finish('good', tr`Der Entwurf steht auf der Seite „Heute“.`);
}, { quiet: true });
else await go(tr`Posteingang`, async () => {
  let moved = new Map();
  const fresh = await step('lesen', async x => {
    // (the first time the whole inbox: knowledge does not grow old. An hour back later on: a mail can turn up a little late)
    const file = join(home, 'stand.json'), last = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).last : null, { me } = await answered(t0 - 60 * DAY), all = await received(last ? last - 3600000 : limit(t0)), good = all.filter(m => !bulk(m) && !secret(m)).map(m => letter(m, me)).filter(m => !me.includes(m.address));
    const n = take(good, t0), from = oldest(t0) - 60000, over = clear((await answered(from)).threads, await present(from)); for (const m of all) moved.set(m.conversationId, Math.max(moved.get(m.conversationId) ?? 0, Date.parse(m.receivedDateTime))); if (!probe) saveJson(file, { last: t0 });
    for (const m of unlisted()) try { keepFiles(m.doc, listed(await attachments(m.mid))); } catch { /* the next run */ }
    x.text = tr`${n} neue E-Mails gemerkt, ${all.length - good.length} automatische, vertrauliche oder eigene ausgelassen, ${over} haben sich erledigt.`; return n;
  });
  const no = refused(); if (no) return finish(fresh ? 'good' : 'empty', no);
  let wants = 0, round = 0; const todo = unjudged(); run.used = todo.map(m => m.doc);
  for (const part of portions(todo)) {
    // (one text the content filter refuses must not hold up the others)
    const look = async list => { round++; try { return await step('einschaetzen', async s => { const r = settleLook(ask(s, lookPrompt(list, t0), LOOK, { model: 'sonnet', budget: 0.5, minutes: 4 }).items, list); s.text = tr`${r.filter(x => x.wants).length} von ${list.length} warten auf dich.`; return r; }, round); } catch (e) { if (!ODD.test(e.message)) throw e; run.failedAt = null; if (list.length === 1) return settleLook([], list); const out = []; for (const m of list) out.push(...await look([m])); return out; } };
    for (let x of await look(part)) {
      // (only where the mail cannot be understood without them)
      if (x.more) { const m = part.find(p => p.doc === x.doc), list = await contents(m); if (list.length) await digest(m, list, ++round); else keepFiles(m.doc, m.files); [x] = await look([m]); }
      if (!probe) judge(x.doc, x); if (x.wants) wants++;
    }
  }
  // (is it still open? At once when it is new or somebody wrote in the conversation, else every six hours if the memory knows something new)
  let settled = 0;
  for (const m of waitingFull()) {
    const l = m.later; if (l?.kept || (l && (moved.get(m.thread) ?? 0) <= l.at && t0 - l.at < 6 * 3600000)) continue;
    const { list, docs } = await after(m), seen = createHash('sha1').update(list.map(r => `${r.t} ${r.text}`).join('\n')).digest('hex'); if (l?.seen === seen) { keepLater(m.doc, { ...l, at: t0 }); continue; }
    if (!list.length) { keepLater(m.doc, { state: 'offen', why: '', source: '', at: t0, seen }); continue; }
    try { await step('gegenpruefen', async s => { run.used.push(m.doc, ...docs); const { rest, ...r } = settleLater(ask(s, laterPrompt(m, list, t0), LATER, { model: 'sonnet', budget: 0.3, minutes: 3 }), list); keepLater(m.doc, { ...r, at: t0, seen }, rest); if (r.state === 'erledigt') settled++; s.text = { offen: tr`Noch offen.`, vermutlich: tr`Vermutlich geklärt.`, erledigt: tr`Geklärt.` }[r.state]; }, ++round); }
    catch (e) { if (!ODD.test(e.message)) throw e; run.failedAt = null; keepLater(m.doc, { state: 'offen', why: '', source: '', at: t0, seen }); }
  }
  run.used = [...new Set(run.used)];
  run.title = wants ? `${wants} ${wants === 1 ? tr`E-Mail wartet` : tr`E-Mails warten`}` : tr`Nichts Neues`; finish(fresh || todo.length || settled ? 'good' : 'empty', tr`${fresh} neue E-Mails, ${wants} davon warten auf dich.${settled ? tr` ${settled} ältere ${settled === 1 ? tr`ist` : tr`sind`} inzwischen geklärt.` : ''}`);
}, { quiet: true });
// (the records hold the texts of others: what was read is gone after two days, the costs stay)
const dir = join(home, 'laeufe'); for (const f of readdirSync(dir)) try { const file = join(dir, f); if (t0 - statSync(file).mtimeMs < 2 * DAY) continue; const r = JSON.parse(readFileSync(file, 'utf8')); if (!r.steps.some(s => s.cost)) rmSync(file); else if (r.steps.some(s => s.prompt)) { for (const s of r.steps) { delete s.prompt; delete s.answer; } saveJson(file, r); } } catch { /* the next run */ }
close();
