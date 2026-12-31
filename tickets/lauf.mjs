// Tidies up the open tickets at night: node --env-file=<.env with the Telegram access> tickets/lauf.mjs [--probe] [--nur=<number>]
// Claude only reads: Read, Grep and Glob in an own copy of each repository, no web. This script closes a ticket only if a second Claude confirms that nothing is left.
// --probe: nothing is closed, the message is printed instead of sent. --nur: this one ticket, even if nothing changed. A verdict is renewed after two weeks.
import { keepAsked, questions, readAsked } from './telefon.mjs';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ask } from '../runner/claude.mjs';
import { begin, obj, saveJson } from '../runner/bericht.mjs';
import { refused } from '../runner/nacht.mjs';
import { repo } from '../runner/repo.mjs';
import { FIRST, named, TELEGRAM } from '../server/ort.mjs';
import { login, closeWorkItem, forget, readWorkItem } from '../server/devops.mjs';
import { readTickets } from './devops.mjs';
import { alone, AREAS, aside, assessment, CLOSABLE, customer, doubtful, due, message, secure, settle, stamp, unanswered, VERDICTS, worth } from './regeln.mjs';
import { any, guarded, REPOS, slug } from './repos.mjs';
import { closeTickets } from './schliessen.mjs';
import { FILE, readClosed, readVerdicts, saveClosed } from './urteile.mjs';
import { known, prompt, tr } from '../server/worte.mjs';

const AT_ONCE = 4, MOST = 60, LONGEST = 45 * 60000, EACH = 2.5, NIGHT = 40, CLOSE = 25;
const probe = process.argv.includes('--probe'), only = /^--nur=(\d+)$/.exec(process.argv.find(a => a.startsWith('--nur')) ?? '')?.[1], { now, home, run, step, say, finish, go } = begin('tickets', probe), here = f => named(prompt(import.meta.dirname, f));
const S = { type: 'string' }, pick = e => ({ type: 'string', enum: e }), list = (items, maxItems) => ({ type: 'array', maxItems, items });
const FORM = obj({ urteil: pick(Object.keys(VERDICTS).filter(v => v !== 'unnoetig')), grund: S, fragen: list(S, 4), plan: list(S, 6), kriterien: list(S, 6), rest: list(S, 3), dateien: list(S, 15), fassung: S, bereiche: list(pick(AREAS), AREAS.length), aufwand: pick(['klein', 'mittel', 'gross']) }), USE = obj({ punkte: list(obj({ nummer: { type: 'integer' }, antwort: S, beleg: S, stand: pick(['geklaert', 'entfaellt', 'offen']) }), 5), teile: list(obj({ teil: S, heute: S, stand: pick(['erfuellt', 'doppelt', 'widerspruch', 'fehlt']) }), 12), empfehlung: pick(['schliessen', 'umsetzen', 'ausnahme']), grund: S, kommentar: S }), SECOND = obj({ bestaetigt: { type: 'boolean' }, grund: S });
const STATUS = { completed: tr`zusammengeführt`, abandoned: 'aufgegeben', active: 'offen' };
const material = (t, others) => tr`REPOSITORY: ${t.repo} (${REPOS[t.repo].about})\n\nTICKET #${t.id} (${t.kind}): ${t.title}\n\n${t.text || tr`(ohne Beschreibung)`}\n\nKOMMENTARE\n${t.comments.join('\n---\n') || tr`Keine.`}\n\nVERKNÜPFTE PULL REQUESTS\n${t.pulls.map(p => `${p.id}, ${STATUS[p.status] ?? p.status}${p.closed ? tr` am ${p.closed}` : ''}: ${p.title}\n${p.text}`).join('\n---\n') || tr`Keine.`}\n\nANDERE OFFENE TICKETS VON ${FIRST.toUpperCase()}\n${others.filter(o => o.id !== t.id).map(o => `#${o.id} ${o.title}`).join('\n') || tr`Keine.`}`;

await go(tr`Ticket-Agent`, async () => {
  if (!any()) return finish('empty', tr`Kein Plugin beschreibt Repositorys, deshalb gibt es hier nichts zu tun.`);
  const full = refused(); if (full) return finish('empty', full);
  const codes = {}, stands = {}, branches = {}; let failed = 0, spent = 0;
  await step('code', async s => {
    for (const [name, r] of Object.entries(REPOS)) {
      const c = codes[name] = repo({ main: r.main, base: r.base, name, dir: join(home, 'code', slug(name)) }); c.fresh(); stands[name] = c.git(['log', '-1', '--format=%h']);
      branches[name] = [...new Set(c.git(['for-each-ref', '--no-merged', 'HEAD', '--format=%(refname:lstrip=2)', 'refs/heads', 'refs/remotes/origin']).split('\n').map(b => b.replace(/^origin\//, '')).filter(Boolean))];
    } s.text = Object.entries(stands).map(([n, h]) => `${n} ${h}`).join(', ');
  });
  let tickets = []; const all = readVerdicts(), todo = await step('tickets', async s => {
    tickets = await readTickets(branches); const skip = tickets.map(t => [t, aside(t)]).filter(([, why]) => why), left = tickets.filter(t => !aside(t));
    for (const id of Object.keys(all)) if (!left.some(t => t.id === id)) delete all[id]; // (closed, or somebody is at it)
    const open = left.filter(t => (only ? t.id === only : due(t, all[t.id], +now))); s.text = tr`${tickets.length} offen, ${skip.length} ausgelassen, ${open.length} zu bewerten.${skip.length ? tr` Ausgelassen: ${skip.map(([t, why]) => `#${t.id} ${why}`).join(' ')}` : ''}`; return open.slice(0, MOST);
  });
  if (!only) saveJson(FILE, all);
  /** several at once, until time or money is used up. ask gives the step what it needs */
  const each = async (name, queue, work) => {
    const items = queue.map((x, i) => [x, i + 1]), one = async () => { for (let next; (next = items.shift());) { const [x, n] = next; if (Date.now() - now > LONGEST || spent >= NIGHT) { failed++; continue; } await step(name, async s => { try { await work(x, s); } finally { spent += s.cost ?? 0; } }, n).catch(e => { failed++; const s = run.steps.find(s => s.step === name && s.round === n); if (s) s.text = `#${x.id}: ${e.message}`; }); } };
    await Promise.all(Array.from({ length: AT_ONCE }, one));
  };
  const read = (s, t, prompt, form, budget) => ask(s, prompt, form, { rights: 'read', folder: codes[t.repo].at(), model: 'opus', budget, minutes: 10 }), fresh = [], order = here('auftrag.md'), doubt = here('gegenpruefung.md');
  await each('bewerten', todo, async (t, s) => {
    s.text = `#${t.id} ${t.title}`; const { data } = await read(s, t, `${order}\n${material(t, tickets)}`, FORM, EACH), exists = f => { const p = codes[t.repo].at(f); return existsSync(p) && statSync(p).isFile(); };
    const v = { ...settle(data, exists, f => guarded(t.repo, f), secure(t)), title: t.title, url: t.url, repo: t.repo, kind: t.group, secure: secure(t), customer: customer(t), changed: t.changed, stamp: stamp(t), code: stands[t.repo], made: Date.now() }; all[t.id] = v; fresh.push(t.id); saveJson(FILE, all); s.text = `#${t.id} ${VERDICTS[v.verdict]}. ${v.held ?? ''} ${v.why}`;
  });
  if (todo.length && !fresh.length) throw new Error(tr`Kein Ticket ließ sich bewerten.`);

  // (also those that were judged before, but never asked about)
  await each('nutzen', tickets.filter(t => all[t.id] && (!only || t.id === only) && doubtful(all[t.id]) && all[t.id].worth === undefined), async (t, s) => {
    s.text = `#${t.id} ${t.title}`; const { data } = await read(s, t, `${here('nutzen.md')}\n${assessment(all[t.id])}\n\n${material(t, tickets)}`, USE, 2), open = unanswered(all[t.id], data), v = all[t.id] = worth(all[t.id], data); saveJson(FILE, all); if (!v.worth && !fresh.includes(t.id)) fresh.push(t.id); s.text = `#${t.id} ${open.length ? tr`bleibt offen, ungeklärt aus der Bewertung: ${open.join(' ')} Zweite Prüfung:` : v.worth ? tr`lohnt sich noch.` : tr`besser schließen.`} ${data.grund}`;
  });
  // (also those that were judged before, but never looked at twice)
  const claims = tickets.filter(t => all[t.id] && (!only || t.id === only) && CLOSABLE.includes(all[t.id].verdict) && !all[t.id].second);
  await each('gegenpruefung', claims, async (t, s) => {
    const v = all[t.id]; s.text = `#${t.id} ${t.title}`; const { data } = await read(s, t, tr`${doubt}\nBEHAUPTUNG: ${known(VERDICTS[v.verdict])}. ${v.why}\n\n${material(t, tickets)}`, SECOND, 2);
    Object.assign(v, { second: { ok: data.bestaetigt, why: String(data.grund).replace(/\s+/g, ' ').trim().slice(0, 600) }, secure: secure(t), customer: customer(t), repo: t.repo, kind: t.group }); saveJson(FILE, all); s.text = `#${t.id} ${data.bestaetigt ? tr`bestätigt` : tr`nicht bestätigt`}. ${v.second.why}`;
  });

  const ready = Object.entries(all).filter(([id, v]) => alone(v) && (!only || id === only)).slice(0, CLOSE); let closed = [];
  if (ready.length) await step('schliessen', async s => {
    if (probe) { s.text = tr`Probelauf, nicht geschlossen: ${ready.map(([id]) => '#' + id).join(', ')}`; console.log(s.text); return; }
    const r = await closeTickets(ready.map(([id, v]) => ({ id, made: v.made })), { verdicts: () => all, login, read: readWorkItem, close: closeWorkItem, forget }, true);
    closed = r.closed.map(id => ({ id, title: all[id].title, url: all[id].url, why: all[id].why, t: Date.now() })); if (closed.length) saveClosed([...closed, ...readClosed()]); for (const { id } of closed) delete all[id]; saveJson(FILE, all);
    s.ok = !r.failed.length; s.text = tr`Geschlossen: ${r.closed.map(id => '#' + id).join(', ') || tr`keins`}.${r.failed.length ? tr` Offen geblieben: ${r.failed.map(f => `#${f.id} ${f.why}`).join('; ')}.` : ''}`;
  });
  const more = only || !TELEGRAM ? null : questions(all, readAsked()); if (more) await step('fragen', async s => { await say(more.text, null, true); if (!probe) keepAsked(more.asked); s.text = probe ? tr`Probelauf, nicht verschickt.` : tr`Rückfragen an Telegram geschickt.`; }).catch(() => { run.failedAt = null; }); // (not sent: they stay on the page and come again next night)
  if (!fresh.length && !closed.length && !claims.length) return finish('empty', tr`Kein Ticket ist neu, geändert oder länger nicht geprüft.`);
  run.result = message([...new Set([...fresh, ...claims.map(t => t.id)])].filter(id => all[id]).map(id => ({ id, ...all[id] })), Object.values(all), failed, closed); await step('bericht', async () => say(run.result, null, true));
  const n = v => Object.values(all).filter(x => x.verdict === v).length; finish('good', tr`${fresh.length} bewertet, ${closed.length} geschlossen. Offen: ${n('machbar')} bereit zur Umsetzung, ${n('rueckfrage')} mit Rückfrage, ${n('fertig') + n('ueberholt')} vielleicht erledigt, ${n('unnoetig')} zum Schließen empfohlen, ${n('mensch')} für dich.${failed ? tr` ${failed} nicht geschafft.` : ''}`);
});
