// Ticks off what is done: node abgleich/lauf.mjs [--probe[=hours]]. Every five minutes as "Zentrale Abgleich".
// Fixed rules first (the conditions of Planner tasks). Claude is only asked when something new was said, sent or merged: a cheap look names candidates, a second one decides.
// Claude has no tools, no files and no web. What is sure is ticked off with its source and can be taken back on the page; what is likely becomes a hint. --probe: only says what it would do, =3 looks at the last three hours alone.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { begin, saveJson } from '../runner/bericht.mjs';
import { refused } from '../runner/nacht.mjs';
import { note } from '../server/aktionen.mjs';
import { dayBefore, dayOf, finishEntry, openEntries } from '../server/heute.mjs';
import { DATA } from '../server/ort.mjs';
import { finishTask, readAll, sync } from '../server/aufgaben.mjs';
import { RULES } from '../server/produktivitaet.mjs';
import { MAIL_READ } from '../server/ort.mjs';
import { before, finished, heard, newest, refusedKeys } from '../wissen/erledigt.mjs';
import { hintTasks } from '../wissen/fakten.mjs';
import { conversations } from '../wissen/quellen.mjs';
import { close } from '../wissen/speicher.mjs';
import { CHECK, checkPrompt, LOOK, lookPrompt, mark, material, named, portions, settle, worth } from './regeln.mjs';
import { tr } from '../server/worte.mjs';
/** what was said; sent mail only where a model may read mail */
const said = (...a) => heard(...a).filter(x => MAIL_READ || x.kind !== 'mail');

const asked = process.argv.map(a => /^--probe(?:=(\d+))?$/.exec(a)).find(Boolean), probe = !!asked, hours = Number(asked?.[1]) || 0, FILE = join(DATA, 'abgleich.json'), DAY = 86400000, { now, home, run, step, ask, finish, go } = begin('zentrale-abgleich', probe), t0 = now.getTime(), today = dayOf(t0);
const known = (() => { try { return JSON.parse(readFileSync(FILE, 'utf8')); } catch { return {}; } })(), git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', windowsHide: true, timeout: 30000, maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
/** the main branch of every project → { name: commit } */
function heads() {
  const out = {}; for (const { name } of RULES.repos) { const dir = join(RULES.ordner, name); if (!existsSync(join(dir, '.git'))) continue; for (const ref of ['refs/remotes/origin/HEAD', 'refs/heads/main', 'refs/heads/master']) try { out[name] = git(dir, 'rev-parse', '-q', '--verify', `${ref}^{commit}`); break; } catch { /* the next one */ } } return out;
}
/** what reached the main branches since the first run of the day, not since the last one: a point can need several changes. old: a run before has seen it, so it does not start a new check */
function arrivals(base, last, heads) {
  return Object.entries(heads).flatMap(([name, head]) => { if (base[name] === head) return []; const dir = join(RULES.ordner, name), what = base[name] ? [`${base[name]}..${head}`] : [head, `--since=${dayBefore(t0)}T00:00:00`], seen = new Set(); try { if (last[name]) for (const id of git(dir, 'rev-list', '--max-count=5000', last[name]).split('\n')) seen.add(id); return git(dir, 'log', ...what, '--no-merges', `--author=${RULES.autor}`, '--max-count=40', '--format=%H%x09%ct%x09%s', '--').split('\n').filter(Boolean).map(l => { const [id, t, ...text] = l.split('\t'); return { repo: name, t: Number(t) * 1000, text: text.join(' '), old: seen.has(id) }; }); } catch { return []; } });
}
const says = [];
/** ticked off first, then written down: a record without the deed would be a lie */
async function tick(x) {
  says.push(tr`„${x.title}“ erledigt: ${x.why} (${x.source})`); if (probe) return;
  if (x.task && !x.told) await finishTask(x.task); else if (!x.task) finishEntry(x.key);
  finished(x); note({ agent: null, name: tr`Abgleich`, text: tr`„${x.title}“ automatisch erledigt: ${x.why} (${x.source})`, ok: true });
}
await go(tr`Abgleich`, async () => {
  let n = 0, likely = 0;
  if (!probe) await step('bedingungen', async x => { const met = await sync(); for (const m of met ?? []) { await tick({ ...m, key: m.task, told: true, source: 'Azure DevOps', t: t0 }); n++; } x.text = met ? tr`${met.length} Bedingungen erfüllt.` : tr`Die Aufgaben waren nicht erreichbar.`; });
  // (the first run of a day goes back to yesterday morning: what the short looks missed gets a second chance)
  const fresh = await step('neues', async x => {
    await conversations(); const first = known.day !== today, main = heads(), next = { day: today, piece: newest(), heads: main, base: first ? (known.heads ?? {}) : known.base }, from = hours ? before(t0 - hours * 3600000) : first ? before(new Date(`${dayBefore(t0)}T00:00`).getTime()) : known.piece;
    const talks = said(from, t0), commits = arrivals(next.base ?? {}, first ? {} : (known.heads ?? {}), main); x.text = tr`${talks.length} Gespräche und Mails mit Neuem, ${commits.filter(c => !c.old).length} neue Änderungen im Hauptzweig.`; return { from, next, talks, commits, moved: commits.some(c => !c.old) };
  });
  const no = refused(); if (no) return finish(n ? 'good' : 'empty', no);
  if (fresh.talks.length || fresh.moved) {
    const board = await readAll(); if (!board) return finish(n ? 'good' : 'empty', tr`Die Aufgaben waren nicht erreichbar. Was neu ist, wird beim nächsten Mal geprüft.`);
    const kept = refusedKeys(), day = openEntries(t0).map(f => ({ key: f.key, title: f.title, about: f.why })), tasks = board.filter(t => !t.done).map(t => ({ key: t.id, task: t.id, title: t.title, note: t.note, bucket: t.bucket, made: t.made })), points = mark([...day, ...tasks]), hits = []; let round = 0;
    for (const part of points.size ? (fresh.talks.length ? portions(fresh.talks) : [[]]) : []) {
      round++; (run.used ??= []).push(...part.map(t => t.doc));
      // (every portion sees the changes too: often only both together show it)
      await step('suchen', async s => { const { text, marks } = material(part, fresh.commits), r = named(ask(s, lookPrompt(points, text, t0), LOOK, { model: 'haiku', budget: 0.3, minutes: 3 }).items, points, marks); hits.push(...r); s.text = tr`${new Set(r.map(x => x.key)).size} von ${points.size} Punkten könnten erledigt sein.`; }, round);
    }
    // (one second look over everything that was named, because a point can be done in several conversations)
    if (hits.length) {
      const some = new Map([...points].filter(([, p]) => hits.some(h => h.key === p.key)));
      const done = await step('pruefen', async s => { const { text, marks } = material(worth(said(fresh.from, t0, { back: 10, long: true }), hits), fresh.commits.map(c => ({ ...c, old: false }))), r = settle(ask(s, checkPrompt(some, text, t0), CHECK, { model: 'sonnet', budget: 1, minutes: 4 }).items, some, marks); s.text = r.map(x => `${x.sure ? tr`sicher` : tr`vermutlich`}: ${x.title}. ${x.why}`).join('\n') || tr`Nichts davon ist erledigt (${some.size} geprüft).`; return r; });
      for (const x of done) {
        if (x.sure && !kept.has(x.key)) { await tick(x); n++; }
        else if (x.task && x.doc) { likely++; if (probe) says.push(tr`„${x.title}“ vermutlich erledigt: ${x.why} (${x.source})`); else hintTasks([{ task: x.task, doc: x.doc, t: x.t, title: x.source, why: x.why }]); }
      }
    }
  }
  if (!probe) saveJson(FILE, fresh.next); // (only now: what went wrong is looked at again)
  if (probe) console.log(says.join('\n') || tr`Nichts gefunden.`);
  run.title = n ? tr`${n} abgehakt` : likely ? tr`${likely} vermutlich erledigt` : tr`Nichts Neues`; finish(n || likely ? 'good' : 'empty', says.join('\n') || (likely ? tr`${likely} Aufgaben sind vermutlich erledigt, du entscheidest auf „Heute“.` : tr`Nichts ist neu erledigt.`));
}, { quiet: true });
// (a run every five minutes: without Claude it is gone after two days. The others keep their costs, but after a week not what was read)
const dir = join(home, 'laeufe'); for (const f of readdirSync(dir)) try { const file = join(dir, f), age = t0 - statSync(file).mtimeMs; if (age < 2 * DAY) continue; const r = JSON.parse(readFileSync(file, 'utf8')); if (!r.steps.some(s => s.cost)) rmSync(file); else if (r.end && t0 - Date.parse(r.start) > 7 * DAY && r.steps.some(s => s.prompt)) { for (const s of r.steps) { delete s.prompt; delete s.answer; } saveJson(file, r); } } catch { /* the next run */ }
close();
