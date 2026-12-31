// "Frag mich" on the page "Gedächtnis": node fragen/lauf.mjs [--probe], the question comes as JSON on stdin: { "question": "…" }.
// Claude names what to look for, this program gathers what fits (Planner, tickets, sessions and the memory in wissen/), Claude answers from that. Claude has no tools, no files and no web.
// Changes nothing anywhere; the answer goes to daten/fragen.json. --probe: prints instead.
import { readFileSync } from 'node:fs';
import { begin } from '../runner/bericht.mjs';
import { keepAnswer } from '../server/fragen.mjs';
import { MAIL_READ } from '../server/ort.mjs';
import { readAll } from '../server/aufgaben.mjs';
import { fitting } from '../wissen/fakten.mjs';
import { conversations } from '../wissen/quellen.mjs';
import { numbers } from '../wissen/speicher.mjs';
import { search, unanswered } from '../wissen/suche.mjs';
import { ofQuestions } from '../wissen/vektoren.mjs';
import { ANSWER, answerPrompt, clean, LONGEST, material, settle, span, WORDS, wordsPrompt } from './regeln.mjs';
import { tr } from '../server/worte.mjs';

const probe = process.argv.includes('--probe'), question = String(JSON.parse(readFileSync(0, 'utf8')).question ?? '').trim(), { now, run, step, ask, finish, go } = begin('zentrale-fragen', probe); if (!question || question.length > LONGEST) { console.error(tr`Fehler: Keine Frage.`); process.exit(1); }
const get = async path => { const r = await fetch(`http://127.0.0.1:${process.env.ZENTRALE_PORT ?? process.env.PORT ?? 4820}/api/${path}`, { signal: AbortSignal.timeout(120000) }).catch(() => null); return r?.ok ? r.json() : null; };
run.title = `${probe ? tr`Probelauf: ` : ''}${question}`.slice(0, 120);
await go(tr`Frag mich`, async () => {
  const wrong = [], t0 = now.getTime();
  // (both take a while and do not need each other)
  const [tasks] = await Promise.all([
    step('aufgaben', async x => { const l = await readAll(); if (!l) wrong.push(tr`die Aufgabenliste`); x.text = l ? tr`${l.filter(t => !t.done).length} offene und ${l.filter(t => t.done).length} erledigte Aufgaben gelesen.` : tr`Die Aufgaben waren nicht erreichbar.`; return l ?? []; }),
    step('gespraeche', async x => { const n = await conversations(), all = numbers().places.filter(p => p.kind === 'gespraech').reduce((a, p) => a + p.n, 0); x.text = tr`${all} Gespräche im Gedächtnis, ${n} davon gerade ergänzt.`; }),
  ]);
  const { words: chosen, claude, kind, phrases, from, to } = await step('suchwoerter', async s => { const a = ask(s, wordsPrompt(question, tasks, t0), WORDS, { model: 'haiku', budget: 0.2, minutes: 2 }); s.text = a.words.join(', ') || tr`Keine bestimmten Wörter.`; return a; }), words = clean(chosen), when = span(from, to);
  const { all, left } = await step('sammeln', async x => {
    const meaning = ofQuestions([question, ...phrases.map(p => p.slice(0, 300))]).catch(e => { console.error(e.message); wrong.push(tr`die Suche nach Bedeutung`); return []; });
    const [day, open, state, vectors] = await Promise.all([get('heute'), get('claude'), get('state'), meaning]); if (!day || day.devops.error) wrong.push('Azure DevOps');
    const tickets = (day?.devops.tickets ?? []).map(t => ({ ...t, questions: t.check?.verdict === 'rueckfrage' && !t.check.old && !t.check.answered ? t.check.questions : [] })), wanting = (state?.agents ?? []).flatMap(a => a.posts.filter(p => p.state === 'wartet').map(p => ({ title: p.title, href: '#/beitraege', where: tr`Beitrag wartet auf Freigabe, ${a.group}` })));
    if (state?.eye.open) wanting.push({ title: tr`${state.eye.open} Vorschläge des Wächters`, href: '#/waechter', where: tr`Wächter` });
    // (a task that is still in the Planner comes from there, it is newer; an earlier question about the same would only repeat itself)
    // (mail never goes to Claude: without the company's own models it stays out)
    const live = new Set(tasks.map(t => `aufgabe:${t.id}`)), { hits, all: n } = search({ words, vectors, when, state: kind === 'stand', now: t0, skip: p => live.has(p.key) || (!MAIL_READ && ['mail', 'eingang'].includes(p.kind)) });
    const found = material({ tasks, tickets, points: fitting({ words, vectors, most: 14 }), hits, asked: claude ? unanswered(t0) : [], sessions: open?.sessions ?? [], wanting }, words, claude, kind); run.used = [...new Set(found.map(f => f.doc).filter(Boolean))]; x.text = tr`${found.length} Stellen gefunden${n > hits.length ? tr`, ${n - hits.length} weniger passende ausgelassen` : ''}.`; return { all: found, left: n - hits.length };
  });
  const answer = await step('antwort', async s => settle(ask(s, answerPrompt(question, all, t0, left, kind), ANSWER, { model: 'sonnet', budget: 2, minutes: 5 }), all));
  const result = { question, t: Date.now(), kind, ...answer, wrong, used: run.used };
  if (probe) console.log(JSON.stringify(result, null, 1)); else keepAnswer(result); finish('good', answer.short || tr`Beantwortet.`);
}, { quiet: true });
