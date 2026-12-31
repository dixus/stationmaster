// Fills the memory: node wissen/lauf.mjs [minutes]. Every half hour as "Zentrale Gedaechtnis": reads what is new, makes the backup of the day, then vectors for at most that many minutes (8). What is left waits for the next time.
import { begin } from '../runner/bericht.mjs';
import { readAll } from '../server/aufgaben.mjs';
import { conversations, mails, notes, READS, ready, reports, repository, tasks } from './quellen.mjs';
import { fade, outdate } from './alt.mjs';
import { backup, due, without } from './sichern.mjs';
import { bare as barePoints, keepVectors as keepPoints } from './fakten.mjs';
import { bare, close, keepVectors, numbers } from './speicher.mjs';
import { ofTexts, ready as meaning } from './vektoren.mjs';
import { LOCALE, tr } from '../server/worte.mjs';

const minutes = Number(process.argv[2]) || 8, { run, step, finish, go } = begin('zentrale-gedaechtnis', false), many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
await go(tr`Gedächtnis`, async () => {
  const fresh = await step('lesen', async x => {
    ready();
    let post = null, postWrong = ''; try { post = await mails(); } catch (e) { postWrong = ` ${e.message}`; }
    const planner = await readAll(), n = { mails: post ?? 0, talks: await conversations(), notes: notes(), tasks: planner ? tasks(planner) : 0, repos: READS.reduce((a, r) => a + repository(r), 0), reports: reports() };
    x.text = tr`Neu oder geändert: ${many(n.talks, tr`Gespräch§gezählt`, tr`Gespräche§gezählt`)}, ${many(n.notes, tr`Notiz`, tr`Notizen`)}, ${many(n.tasks, tr`Aufgabe`, tr`Aufgaben§gezählt`)}, ${many(n.repos, tr`Dokument oder Commit`, tr`Dokumente und Commits`)}, ${many(n.reports, tr`Bericht§gezählt`, tr`Berichte`)}${post == null ? '' : `, ${many(n.mails, tr`gesendete Mail`, tr`gesendete Mails`)}`}.${postWrong}${planner ? '' : tr` Die Aufgaben waren nicht erreichbar.`}`; return Object.values(n).reduce((a, b) => a + b, 0);
  });
  // (before the copy is made, so that it does not hold them either)
  await step('ausmisten', async x => { const n = outdate(), m = fade(); x.text = n || m ? tr`${many(n, tr`alte Mail`, tr`alte Mails`)} aus dem Gedächtnis entfernt, Texte aus ${many(m, tr`altem Protokoll`, tr`alten Protokollen`)} gelöscht.` : tr`Nichts ist zu alt.`; });
  // (once a day, before the long part. If it fails the rest still runs, and the run ends as a fault so that the user hears of it)
  let fault = null; try { if (!without() && due()) await step('sichern', async x => { const r = backup(); x.text = tr`Verschlüsselt gesichert und gegengelesen: ${r.map(r => tr`${r.docs.toLocaleString(LOCALE)} Einträge ${r.where} (${r.mb.toFixed(0)} MB)`).join(', ')}.`; }); } catch (e) { fault = e; }
  const made = await step('vektoren', async x => {
    // (never had a vector and nobody makes them: the module is off, words are enough. Whoever had them hears that Ollama is gone)
    const all = numbers(); if (!all.vectors && !(await meaning())) { x.text = tr`Die Suche nach Bedeutung ist nicht eingerichtet, gesucht wird nach Wörtern.`; return 0; }
    const end = Date.now() + minutes * 60000; let n = 0;
    // (the points from the conversations first: they are few and are asked for most)
    for (let list; Date.now() < end && (list = barePoints()).length; ) keepPoints((await ofTexts(list)).map((vec, k) => ({ id: list[k].id, vec })));
    // (similar lengths together: the longest text of a group sets the pace)
    for (let list; Date.now() < end && (list = bare(128)).length; ) { list.sort((a, b) => a.text.length - b.text.length); for (let i = 0; i < list.length && Date.now() < end; i += 16) { const part = list.slice(i, i + 16), v = await ofTexts(part); keepVectors(part.map((p, k) => ({ id: p.id, vec: v[k] }))); n += part.length; } }
    x.text = tr`${n.toLocaleString(LOCALE)} Textstücke eingeordnet, ${numbers().left.toLocaleString(LOCALE)} warten noch.`; return n;
  });
  const { left } = numbers(); run.title = fresh || made ? tr`Neues gemerkt` : tr`Nichts Neues`; finish(fresh || made ? 'good' : 'empty', tr`${fresh.toLocaleString(LOCALE)} Einträge neu oder geändert, ${left && numbers().vectors ? tr`${left.toLocaleString(LOCALE)} Textstücke warten noch auf ihre Einordnung.` : left ? tr`durchsuchbar nach Wörtern.` : tr`alles eingeordnet.`}`); close(); if (fault) throw fault;
}, { quiet: true });
