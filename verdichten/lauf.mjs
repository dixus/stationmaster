// Boils the conversations down: node verdichten/lauf.mjs [days, 2] [dollars at most, 5]
// Reads what is new in the memory, has Claude find decisions, promises and open questions, and then marks what no longer counts. Claude has no tools, no files and no web.
// Every portion is kept at once: stopped half way, the next run goes on from there.
import { begin } from '../runner/bericht.mjs';
import { refused } from '../runner/nacht.mjs';
import { conversations } from '../wissen/quellen.mjs';
import { facts, hinted, hintTasks, keep, pending, people, rename, replace, sort, taskHints, topics, unmatched, unread, unsorted, unweighed, weigh } from '../wissen/fakten.mjs';
import { projects } from '../wissen/ideen.mjs';
import { close } from '../wissen/speicher.mjs';
import { readAll } from '../server/aufgaben.mjs';
import { MAIL_READ } from '../server/ort.mjs';
import { found as form, findPrompt, mailPortions, mailPrompt, MATCHED, NAMES, namesPrompt, pairPortions, PAIRS, pairsPrompt, portions, settle, settleMatches, settleNames, settlePairs, settleTasks, settleTopics, settleWeights, SORTED, topicPrompt, WEIGHED, weighPrompt } from './regeln.mjs';
import { tr } from '../server/worte.mjs';

const days = Number(process.argv[2]) || 2, limit = Number(process.argv[3]) || 5, { now, run, step, ask, finish, go } = begin('zentrale-verdichten', false), t0 = now.getTime(); run.used = [];
const spent = () => run.steps.reduce((n, s) => n + (s.cost ?? 0), 0), room = most => spent() + most <= limit; // (a call may cost up to its own budget, so that much has to be left before it starts)
await go(tr`Verdichten`, async () => {
  const no = refused(); if (no) return finish('empty', no);
  const todo = await step('lesen', async x => { await conversations(); const talks = unread(t0 - days * 86400000), p = portions(talks); x.text = tr`${talks.length} Gespräche mit Neuem, in ${p.length} Portionen.`; return p; });
  let round = 0, n = 0, full = false; const touched = new Set(), fresh = new Set(), wrong = [], places = projects();
  for (const portion of todo) {
    if (!room(2)) { full = true; break; } // (one for this portion, one for comparing afterwards)
    round++; run.used.push(...portion.map(t => t.doc));
    try {
      await step('verdichten', async s => {
        const { prompt, marks } = findPrompt(portion, people().map(p => p.name), places, t0), { found, dropped } = settle(ask(s, prompt, form(places), { model: 'sonnet', budget: 1, minutes: 8 }).items, marks, places);
        for (const id of keep(found, portion.map(t => ({ doc: t.doc, n: t.list.at(-1).n })))) fresh.add(id); n += found.length; for (const f of found) touched.add(f.place); s.text = tr`${portion[0].place}: ${found.length} Punkte aus ${portion.length} Gesprächen${dropped ? tr`, ${dropped} ohne Beleg verworfen` : ''}.`;
      }, round);
    } catch (e) { wrong.push(e.message); if (wrong.length > 2) throw e; } // (one portion may fail and is read again next time; three mean that something is broken)
  }
  // (a large project takes several portions; the first one of every project comes before the second of any, so that none goes without when the money runs out)
  let gone = 0, i = 0, left = 0; const counts = place => facts(place).filter(f => f.state === 'gilt'), parts = [...touched].flatMap(place => pairPortions(counts(place), fresh).map((list, k, { length }) => ({ place, list, k, length }))).filter(p => p.list.length > 1).sort((a, b) => a.k - b.k);
  for (const { place, list, k: nr, length } of parts) {
    if (!room(1)) { left = parts.length - i; break; } i++;
    const still = new Set(counts(place).map(f => f.id)), all = list.filter(f => still.has(f.id)); if (all.length < 2) continue; run.used.push(...new Set(all.map(f => f.doc))); // (what an earlier portion replaced replaces nothing any more)
    await step('abgleichen', async s => { const k = replace(settlePairs(ask(s, pairsPrompt(place, all, t0), PAIRS, { model: 'sonnet', budget: 1, minutes: 5 }).pairs, all)); gone += k; s.text = tr`${place}${length > 1 ? tr` (Teil ${nr + 1} von ${length})` : ''}: ${k} von ${all.length} Punkten gelten nicht mehr oder waren doppelt.`; }, i);
  }
  // (what the user sent by mail since: it shows what is done. Only a hint, they decide in the weekly look)
  let hints = 0, m = 0; const post = MAIL_READ ? mailPortions(unmatched()) : [], board = post.length ? ((await readAll()) ?? []).filter(t => !t.done) : [];
  for (const part of post) {
    const open = pending(), had = taskHints(), tasks = board.filter(t => !had.has(t.id)); if (!open.length && !tasks.length) { hinted([], part); continue; } if (!room(1)) break; m++;
    await step('post', async s => { const { items } = ask(s, mailPrompt(part, open, t0, tasks), MATCHED, { model: 'sonnet', budget: 1, minutes: 6 }), a = hintTasks(settleTasks(items, part, tasks)), k = hinted(settleMatches(items, part, open), part); hints += k + a; s.text = tr`${part.length} gesendete Mails gelesen: Danach sind vermutlich ${k} offene Punkte und ${a} Aufgaben erledigt.`; }, m);
  }
  const who = people(); if (n && who.length > 1 && room(0.5)) await step('namen', async s => { const names = settleNames(ask(s, namesPrompt(who), NAMES, { model: 'sonnet', budget: 0.5, minutes: 3 }).same, who); rename(names); s.text = names.size ? [...names].map(([a, b]) => `${a} → ${b}`).join(', ') : tr`Keine doppelten Namen.`; });
  // (points from before there were weights; a batch that Claude leaves out counts as weighed, so that this ends)
  for (let all, k = 0; (all = unweighed()).length && room(0.5) && k < 12; ) { k++; await step('gewichten', async s => { const w = settleWeights(ask(s, weighPrompt(all), WEIGHED, { model: 'sonnet', budget: 0.5, minutes: 5 }).items, all); for (const f of all) if (!w.has(f.id)) w.set(f.id, 'wichtig'); weigh(w); s.text = tr`${all.length} ältere Punkte gewichtet, ${[...w.values()].filter(x => x === 'detail').length} davon Einzelheiten.`; }, k); }
  // (what each point is about, for the cloud of topics: the new ones, and everything from before there were topics. What Claude leaves out goes to „Sonstiges“, so that this ends)
  let sorted = 0; for (let all, k = 0; (all = unsorted()).length && room(0.5) && k < 16; ) { k++; await step('einordnen', async s => { const t = settleTopics(ask(s, topicPrompt(all, topics()), SORTED, { model: 'sonnet', budget: 0.5, minutes: 6 }).items, all, topics()); for (const f of all) if (!t.has(f.id)) t.set(f.id, ['Sonstiges']); sorted += sort(t); s.text = tr`${all.length} Punkte in Themen eingeordnet, ${new Set([...t.values()].map(p => p[0])).size} Sachgebiete.`; }, k); }
  run.used = [...new Set(run.used)]; run.title = n ? tr`${n} Punkte festgehalten` : hints ? tr`${hints} vermutlich erledigt` : tr`Nichts Neues`;
  if (wrong.length) throw new Error(tr`${wrong.length} von ${round} Portionen scheiterten und werden nächstes Mal wieder gelesen: ${wrong[0]}`);
  finish(n || hints ? 'good' : 'empty', tr`${n} Punkte festgehalten, ${gone} als überholt, erledigt oder doppelt markiert.${hints ? tr` ${hints} Punkte und Aufgaben sind laut gesendeten Mails vermutlich erledigt, du entscheidest in der Durchsicht und auf „Heute“.` : ''}${full ? tr` Wegen der Grenze von ${limit} $ aufgehört, der Rest kommt beim nächsten Lauf.` : ''}${left ? tr` Der Abgleich blieb wegen der Grenze von ${limit} $ unvollständig: ${left} von ${parts.length} Portionen fehlen.` : ''}`);
}, { quiet: true });
close();
