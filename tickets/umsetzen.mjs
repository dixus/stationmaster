// Implements ready tickets at night: node --env-file=<.env with the Telegram access> tickets/umsetzen.mjs [--probe] [--nur=<number>]
// Claude edits files in an own working copy, without web and without running anything. This script checks limits, builds and tests in Docker without network, lets a second Claude review, and opens a draft pull request. Nothing here can merge.
// If somebody asked for one ticket on the page (wunsch.json), it does only that one, whatever else is waiting.
// --probe: everything up to the pull request; the diff stays in daten/ticket-umsetzer/probe-<number>.diff. --nur: this ticket, if it is ready.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ask } from '../runner/claude.mjs';
import { begin, obj, saveJson } from '../runner/bericht.mjs';
import { refused } from '../runner/nacht.mjs';
import { pull, repo } from '../runner/repo.mjs';
import { DATA, FIRST, named } from '../server/ort.mjs';
import { changelog, description, grave, MOST_OPEN, names, next, outside, PER_NIGHT, reading, reviewed, TYPES } from './auftraege.mjs';
import { ready, room } from './container.mjs';
import { readTickets } from './devops.mjs';
import { any, kinds, REPOS, slug } from './repos.mjs';
import { takeWish } from './uebergabe.mjs';
import { BOOK, readBook, readVerdicts } from './urteile.mjs';
import { prompt, tr } from '../server/worte.mjs';

const ROUNDS = 4, LONGEST = 150 * 60000, NIGHT = 40, EACH = 6;
const probe = process.argv.includes('--probe'), only = /^--nur=(\d+)$/.exec(process.argv.find(a => a.startsWith('--nur')) ?? '')?.[1], { now, home, run, step, say, finish, go } = begin('ticket-umsetzer', probe), here = f => named(prompt(import.meta.dirname, f));
const S = { type: 'string' }, list = (items, maxItems) => ({ type: 'array', maxItems, items }), WORK = obj({ geschafft: { type: 'boolean' }, grund: S, typ: { type: 'string', enum: TYPES }, bereich: S, betreff: S, zusammenfassung: S, pruefen: list(S, 4), entschieden: list(obj({ frage: S, wahl: S, zurueck: S }), 5) }), REVIEW = obj({ maengel: list(obj({ stufe: { type: 'string', enum: ['schwer', 'leicht'] }, text: S }), 12) });
const bullets = l => l.map(x => `- ${x}`).join('\n') || '-', working = () => { try { const pid = Number(readFileSync(join(DATA, 'sperren', 'tickets'), 'utf8')); process.kill(pid, 0); return true; } catch { return false; } };

await go(tr`Ticket-Umsetzer`, async () => {
  const asked = probe || only ? null : takeWish();
  if (!any()) return finish('empty', tr`Kein Plugin beschreibt Repositorys, deshalb gibt es hier nichts zu tun.`);
  const full = refused(); if (full) return finish('empty', full);
  const book = readBook(), keep = () => { if (!probe) saveJson(BOOK, book.slice(-300)); }, codes = {}, code = name => (codes[name] ??= repo({ main: REPOS[name].main, base: REPOS[name].base, name, dir: join(home, 'code', slug(name)) }));
  const picked = await step('auswahl', async s => {
    for (let i = 0; working() && i < 60; i++) await new Promise(r => setTimeout(r, 60000)); // (the checker may still be at it)
    for (const b of book.filter(b => b.state === 'offen' && Object.hasOwn(REPOS, b.repo))) { const p = await code(b.repo).state(b.pr); if (p.status === 'completed') b.state = 'gemergt'; else if (p.status === 'abandoned') b.state = 'abgelehnt'; } keep();
    const open = book.filter(b => b.state === 'offen').length, tickets = await readTickets(), can = next(tickets, readVerdicts(), book, asked).filter(t => !only || t.id === only), room = asked ? 1 : Math.max(0, Math.min(PER_NIGHT, MOST_OPEN - open));
    if (asked) { s.text = can.length ? tr`#${asked} auf Wunsch von ${FIRST}.` : tr`#${asked} ist nicht mehr bereit: geändert, geschlossen oder schon als Pull Request da.`; return can; }
    s.text = tr`${can.length} bereit, ${open} Pull Requests warten auf ${FIRST}.${can.length && !room ? tr` Erst wenn einer davon erledigt ist, geht es weiter.` : ''}`; return can.slice(0, room);
  });
  if (!picked.length) return finish('empty', run.steps.at(-1).text);
  if (!ready()) throw new Error(tr`Docker läuft nicht. Ohne Docker kann ich nicht abgeschottet testen, deshalb setze ich nichts um.`);

  const made = [], given = []; let spent = 0, n = 0;
  for (const t of picked) {
    run.ticket = t.id; if (Date.now() - now > LONGEST || spent >= NIGHT) break; const v = readVerdicts()[t.id], c = code(t.repo), rooms = new Map(), about = tr`REPOSITORY: ${t.repo} (${REPOS[t.repo].about})\n\nTICKET #${t.id}: ${t.title}\n\n${t.text}\n\nKOMMENTARE\n${t.comments.join('\n---\n') || tr`Keine.`}\n\nVORSCHLAG FÜR DEN WEG\n${bullets(v.plan)}\n\nFERTIG, WENN\n${bullets(v.done)}`;
    const claude = async (s, prompt, form, rights, budget, minutes) => { try { return (await ask(s, prompt, form, { rights, folder: c.at(), model: 'opus', budget, minutes })).data; } finally { spent += s.cost ?? 0; } }, tree = () => { c.git(['add', '-A']); const id = c.git(['write-tree']); c.git(['reset', '-q']); return spawn('git', ['archive', id], { cwd: c.at(), windowsHide: true }).stdout; };
    const diff = () => { c.git(['add', '-A']); const d = c.git(['diff', '--cached', '--no-ext-diff', '--no-renames']); c.git(['reset', '-q']); return d; };
    try {
      c.fresh(); const start = c.git(['rev-parse', 'HEAD']); let a, wrong = '', left = [], checks = [];
      for (let round = 1; ; round++) {
        if (round > ROUNDS) throw new Error(tr`Nach ${ROUNDS} Anläufen noch nicht in Ordnung: ${wrong.slice(0, 400)}`); if (spent >= NIGHT || Date.now() - now > LONGEST) throw new Error(tr`Zeit oder Geld für diese Nacht sind aufgebraucht.`); n++;
        a = await step('umsetzen', async s => { s.text = `#${t.id} ${t.title}`; const r = await claude(s, `${here('umsetzung.md')}\n${about}${wrong ? tr`\n\nDEINE ÄNDERUNG BISHER liegt schon im Arbeitsordner. Behebe daran, was hier steht, und lass den Rest:\n${wrong}` : ''}`, WORK, 'edit', EACH, 25); s.text = `#${t.id} ${r.geschafft ? r.betreff : r.grund}`; return r; }, n);
        if (!a.geschafft) throw new Error(a.grund || tr`Claude hat ohne Grund abgebrochen.`);
        const files = c.changed(), d = diff(), bad = outside(t.repo, files, d); if (bad) { if (grave(t.repo, files, d)) throw new Error(bad); wrong = bad; continue; }
        wrong = await step('testen', async s => {
          const need = kinds(t.repo, files); checks = need.map(k => k.key); for (const k of need) {
            if (!rooms.has(k.key)) rooms.set(k.key, await room(k, spawn('git', ['archive', start], { cwd: c.at(), windowsHide: true }).stdout));
            const w = await rooms.get(k.key).check(tree()); if (w) { s.ok = false; s.text = `#${t.id} ${k.key}: ${w.slice(0, 1200)}`; return w; } }
          s.text = need.length ? tr`#${t.id} Bau und Tests in Ordnung (${checks.join(', ')}), ohne Netz.` : tr`#${t.id} Für diese Dateien gibt es keinen Bau und keine Tests.`; return '';
        }, n); if (wrong) continue;
        const found = await step('durchsicht', async s => { const r = await claude(s, reading(here('durchsicht.md'), about, a, diff()), REVIEW, 'read', 3, 12); s.ok = !r.maengel.some(m => m.stufe === 'schwer'); s.text = `#${t.id} ${r.maengel.map(m => `${m.stufe}: ${m.text}`).join(' ').slice(0, 1500) || tr`Ohne Mängel.`}`; return r.maengel; }, n);
        ({ wrong, left } = reviewed(found)); if (!wrong) break;
      }
      const { branch, message } = names(t, a); if (REPOS[t.repo].changelog === true) { const f = c.at('changelog', branch + '.md'); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, changelog(t, branch, a)); }
      if (probe) { const f = join(home, `probe-${t.id}.diff`); writeFileSync(f, diff()); console.log(message, '\n' + description(t, v, a, checks.join(', '), left), '\n' + f); made.push({ id: t.id, title: t.title, url: f }); continue; }
      const files = c.changed(), pr = await step('pr', async s => { const id = await c.propose({ branch, files, message, title: message, ticket: t.id, draft: true, description: description(t, v, a, checks.length ? tr`Bau und Tests (${checks.join(', ')}) in einem Container ohne Netz` : tr`für diese Dateien gibt es keine automatischen Tests`, left) }); s.text = `#${t.id} Pull Request ${id}`; return id; }, n);
      const b = { id: t.id, title: t.title, repo: t.repo, pr, url: pull(t.repo) + pr, state: 'offen', stamp: v.stamp, t: Date.now() }; book.push(b); keep(); made.push(b);
    } catch (e) { const why = e.message.slice(0, 600); given.push({ id: t.id, title: t.title, why }); book.push({ id: t.id, title: t.title, repo: t.repo, state: 'gescheitert', why, stamp: v.stamp, t: Date.now() }); keep(); }
    finally { for (const r of rooms.values()) r.gone(); if (existsSync(c.at())) try { c.fresh(); } catch { /* next night starts fresh anyway */ } }
  }
  run.result = [tr`🛠️ Ticket-Umsetzer: ${made.length} ${made.length === 1 ? tr`Pull Request` : tr`Pull Requests`} für dich`, ...made.map(m => `\n#${m.id} ${m.title}\n${m.url}`), ...(given.length ? [tr`\nNicht geschafft:`, ...given.map(g => `• #${g.id} ${g.why}`)] : [])].join('\n');
  await step('bericht', async () => say(run.result, null, !asked)); finish(made.length || given.length ? 'good' : 'empty', tr`${made.length} umgesetzt${given.length ? tr`, ${given.length} nicht geschafft: ${given.map(g => '#' + g.id).join(', ')}` : ''}.`);
});
