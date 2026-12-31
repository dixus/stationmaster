// The morning report and the alarm: node --env-file=<.env with the Telegram access> morgen/lauf.mjs bericht|plan|entwurf|alarm [--probe]
// It asks the running Stationmaster, Git, DevOps and the Planner list and changes nothing there. Claude words the look back and proposes the day, without tools;
// without its answer the report goes out all the same. plan: only the page "Heute", no message.
// entwurf: one text for one entry of the day, asked for on that page; which one comes as JSON on stdin. The alarm has fixed rules.
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { begin, saveJson } from '../runner/bericht.mjs';
import { claude } from '../server/claude.mjs';
import { inReview, readDevops } from '../server/devops.mjs';
import { DRAFT, FORM, dayBefore, dayOf, draftPrompt, entry, keep, lookBack, prompt, readPlan, repoList, saveDraft, savePlan, settle } from '../server/heute.mjs';
import { REPOS } from '../tickets/repos.mjs';
import { DATA } from '../server/ort.mjs';
import { readNote, readTasks } from '../server/aufgaben.mjs';
import { DAY, decide, freed, report, told, troubles } from './regeln.mjs';
import { tr } from '../server/worte.mjs';

const what = process.argv[2], probe = process.argv.includes('--probe'); if (!['bericht', 'plan', 'entwurf', 'alarm'].includes(what)) { console.error('morgen/lauf.mjs bericht|plan|entwurf|alarm [--probe]'); process.exit(1); }
const id = what === 'alarm' ? 'zentrale-alarm' : 'zentrale-morgenbericht', { now, home, run, step, say, ask, finish, go } = begin(id, probe || ['plan', 'entwurf'].includes(what)), SEEN = join(DATA, 'alarm.json');
const seen = () => { try { return JSON.parse(readFileSync(SEEN, 'utf8')); } catch { return {}; } };
const state = async () => { const r = await fetch(`http://127.0.0.1:${process.env.ZENTRALE_PORT ?? 4820}/api/state`, { signal: AbortSignal.timeout(120000) }).catch(() => null); if (!r?.ok) throw new Error(tr`Stationmaster antwortet nicht. Bitte stationmaster.cmd starten.`); return r.json(); };
/** the plan for the day; a new one keeps what the user has already put aside today */
async function planDay() {
  let review = []; const list = await step('aufgaben', async x => { const l = await readTasks(); x.text = typeof l === 'string' ? l : tr`${l.length} offene Aufgaben gelesen.`; return l; }), open = typeof list === 'string' ? [] : [...list];
  await step('tickets', async x => { const d = await readDevops(); x.text = typeof d === 'string' ? d : tr`${d.tickets.length} offene Tickets gelesen.`; if (typeof d !== 'string') { open.push(...d.tickets.filter(t => !inReview(t))); review = d.pulls.filter(p => !p.draft).map(p => p.title); } });
  const back = await step('gestern', async x => { const b = await lookBack(dayBefore(now), (await claude()).sessions); x.text = b.map(p => tr`${p.project}: ${p.done.length} fertig, ${p.open.length} noch nicht zusammengeführt`).join('\n') || tr`Nichts erfasst.`; return b; });
  const was = readPlan(), over = was?.day === dayOf(now) ? (was.done ?? []) : []; let answer = null, wrong = null; try { answer = await step('vorschlag', async s => ask(s, prompt(back, open, now.getTime(), over, review), FORM)); } catch (e) { wrong = e.message; }
  const plan = keep(settle(answer, back, open, now.getTime()), was);
  if (!probe && (answer || was?.day !== plan.day)) savePlan(plan); return { list, plan, wrong };
}

if (what === 'plan') { run.title = tr`Tagesplan`; await go(tr`Tagesplan`, async () => { const { wrong } = await planDay(); if (wrong) throw new Error(wrong); finish('good', tr`Der Tag ist geplant.`); }); }
else if (what === 'entwurf') { run.title = tr`Entwurf`; await go(tr`Entwurf`, async () => {
  const { key, again } = JSON.parse(readFileSync(0, 'utf8')), { f } = entry(key); if (!f.help) throw new Error(tr`Dafür gibt es keinen Entwurf.`); run.title = `Entwurf: ${f.title}`.slice(0, 120);
  const note = f.task ? await step('aufgaben', async x => { const n = await readNote(f.task); x.text = n === null ? tr`Die Notiz ließ sich nicht lesen.` : n ? tr`Notiz der Aufgabe gelesen.` : tr`Die Aufgabe hat keine Notiz.`; return n; }) : null;
  const answer = await step('vorschlag', async s => ask(s, draftPrompt(f, note, now.getTime(), again, repoList(Object.fromEntries(Object.values(REPOS).map(r => [r.name, r.about])))), DRAFT)); if (!answer.text.trim()) throw new Error(tr`Claude hat keinen Text geliefert.`); saveDraft(key, answer); finish('good', tr`Der Entwurf steht auf der Seite „Heute“.`);
}); }
else if (what === 'bericht') await go(tr`Morgenbericht`, async () => {
  const s = await step('stand', async x => { const s = await state(); x.text = tr`${s.agents.length} Agenten gelesen.`; return s; });
  const { list, plan, wrong } = await planDay(), text = report(s, list, now.getTime(), plan) + (wrong ? tr`\n\nHeute ohne Tagesvorschlag: ${wrong}` : '');
  await step('bericht', async x => { await say(text); if (!probe) saveJson(SEEN, told(seen(), troubles(s), now.getTime())); x.text = probe ? tr`Probelauf, nicht verschickt.` : tr`An Telegram geschickt.`; });
  finish('good', wrong ? tr`Morgenbericht ohne Tagesvorschlag verschickt: ${wrong}` : tr`Morgenbericht verschickt.`);
});
else await go(tr`Alarm`, async () => {
  await step('pruefen', async x => {
    const h = now.getHours(), list = await state().then(s => troubles(s), e => [{ key: 'zentrale|aus', text: e.message }]); list.push(...await claude().then(c => freed(c.sessions), () => [])); const { next, send } = decide(seen(), list, now.getTime(), { quiet: h < 7 || h >= 22 });
    if (send.length) await say(tr`⚠️ Stationmaster\n\n${send.map(t => t.text).join('\n\n')}`); if (!probe) saveJson(SEEN, next); // (only after sending: a message that did not go out is tried again)
    x.text = send.length ? send.map(t => t.text).join('\n') : list.length ? tr`${list.length} bekannt oder noch zu frisch.` : tr`Alles in Ordnung.`; finish(send.length ? 'good' : 'empty', x.text);
  });
  const dir = join(home, 'laeufe'); if (existsSync(dir)) for (const f of readdirSync(dir)) if (Date.now() - statSync(join(dir, f)).mtimeMs > 2 * DAY) rmSync(join(dir, f));
});
