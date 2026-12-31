// Implements accepted proposals of the watcher: node --env-file=<.env with the Telegram access> waechter/umsetzen.mjs [--probe=<proposal>]
// Claude edits files in an own working copy, without web and without running anything. This script checks limits, tests in Docker without network and lets a second Claude review. The change then waits on the page; only the user's click puts it into their folder.
// --probe: this accepted or open proposal, without a message; the result does not appear on the page.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ask } from '../runner/claude.mjs';
import { begin, obj } from '../runner/bericht.mjs';
import { refused } from '../runner/nacht.mjs';
import { hide } from '../server/claude.mjs';
import { named, runDir } from '../server/ort.mjs';
import { profiles } from '../server/state.mjs';
import { repository } from '../server/uebergabe.mjs';
import { proposals } from '../server/waechter.mjs';
import { grave, heading, outside, TYPES } from '../tickets/auftraege.mjs';
import { ready, room } from '../tickets/container.mjs';
import { alreadyFixed, copy, evidence, forbidden, forget, ID, keep, place, queue, quote } from './auftraege.mjs';
import { prompt, tr } from '../server/worte.mjs';

const ROUNDS = 4, EACH = 6, MOST = 20, probe = /^--probe=(v[a-z0-9]+)$/.exec(process.argv[2] ?? '')?.[1];
const { home, run, step, say, finish, go } = begin(ID, !!probe), here = f => named(prompt(import.meta.dirname, f)), bullets = l => l.map(x => `- ${x}`).join('\n');
const S = { type: 'string' }, list = (items, maxItems) => ({ type: 'array', maxItems, items }), WORK = obj({ geschafft: { type: 'boolean' }, schon_behoben: { type: 'boolean' }, grund: S, typ: { type: 'string', enum: TYPES }, bereich: S, betreff: S, zusammenfassung: S, pruefen: list(S, 4) }), REVIEW = obj({ maengel: list(obj({ stufe: { type: 'string', enum: ['schwer', 'leicht'] }, text: S }), 12) });

async function implement(p, n) {
  const a = profiles().find(a => a.id === p.agent), main = repository(a?.files?.[0] ?? ''), where = place(main, a?.files?.[0]); if (!where) throw new Error(tr`Für diesen Agenten geht das nur in Claude Code.`);
  // (the order often asks to confirm the cause in the run itself: its record comes along for each step of Claude's and is gone before the change is read)
  const proof = evidence(runDir(a), p), LOG = '.waechter-lauf.json';
  const about = tr`AGENT: ${a.name} (${a.group}), Kennung ${a.id}\nSEINE DATEIEN: ${a.files.join(', ')} (im Arbeitsordner unter demselben Pfad ab ${main})\n\nAUFTRAG: ${p.titel}\n${p.auftrag}\n\nBEOBACHTET\n${p.problem}\n\nVORSCHLAG\n${p.vorschlag}\n\nBELEG AUS DEM PROTOKOLL\n${quote(p)}${proof ? tr`\n\nDAS GANZE PROTOKOLL des Laufs liegt als ${LOG} im Arbeitsordner, nur zum Lesen. Es ist nach deinem Schritt wieder weg und gehört nicht in die Änderung. Braucht ein Test Daten daraus, leg den nötigen Ausschnitt als kleine Musterdatei bei den Tests ab.` : ''}`, c = copy(main), base = c.fresh(); let r, box, spent = 0, wrong = '', left = [];
  const claude = async (s, prompt, form, rights, budget, minutes) => { try { if (proof) writeFileSync(join(c.dir, LOG), hide(readFileSync(proof, 'utf8'))); return (await ask(s, prompt, form, { rights, folder: c.dir, model: 'opus', budget, minutes })).data; } finally { spent += s.cost ?? 0; rmSync(join(c.dir, LOG), { force: true }); } };
  try {
    for (let round = 1; ; round++) {
      if (round > ROUNDS) throw new Error(tr`Nach ${ROUNDS} Anläufen noch nicht in Ordnung: ${wrong.slice(0, 400)}`); if (spent >= MOST) throw new Error(tr`Die Kostengrenze von ${MOST} $ war erreicht.`);
      r = await step('umsetzen', async s => { s.text = p.titel; const r = await claude(s, `${here('umsetzung.md')}\n${about}${wrong ? tr`\n\nDEINE ÄNDERUNG BISHER liegt schon im Arbeitsordner. Behebe daran, was hier steht, und lass den Rest:\n${wrong}` : ''}`, WORK, 'edit', EACH, 25); s.text = r.geschafft ? r.betreff : r.grund; return r; }, ++n.n);
      if (!r.geschafft) throw Object.assign(new Error(r.grund || tr`Claude hat ohne Grund abgebrochen.`), { fixed: alreadyFixed(r, c.changed()) });
      const files = c.changed(), d = c.diff(), no = f => forbidden(where, f), bad = outside(null, files, d, no); if (bad) { if (grave(null, files, d, no)) throw new Error(tr`${bad} Das geht nur zusammen mit dir in Claude Code.`); wrong = bad; continue; }
      wrong = await step('testen', async s => { box ??= await room(where.kind, c.tar(base, where.only)); const w = await box.check(c.tar(c.tree(), where.only)); s.ok = !w; s.text = w ? w.slice(0, 1200) : tr`Tests in Ordnung, ohne Netz.`; return w ?? ''; }, n.n); if (wrong) continue;
      const found = await step('durchsicht', async s => { const { maengel: m } = await claude(s, tr`${here('durchsicht.md')}\n${about}\n\nDIFF\n${c.diff().slice(0, 120000)}`, REVIEW, 'read', 3, 12); s.ok = !m.some(m => m.stufe === 'schwer'); s.text = m.map(m => `${m.stufe}: ${m.text}`).join(' ').slice(0, 1500) || tr`Ohne Mängel.`; return m; }, n.n);
      const hard = found.filter(m => m.stufe === 'schwer'); left = found.filter(m => m.stufe !== 'schwer').map(m => m.text); if (!hard.length) break; wrong = tr`Bei der Durchsicht gefunden:\n${bullets(hard.map(m => m.text))}`;
    }
    const diff = c.diff(), message = heading(r), files = c.changed(); if (probe) { const f = join(home, `probe-${p.id}.diff`); writeFileSync(f, diff); console.log(`${message}\n${r.zusammenfassung}\n${bullets([...left, ...r.pruefen])}\n${f}`); return; }
    keep(p.id, { state: 'bereit', commit: c.commit(p.id, base, `${message}\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n`), message, summary: r.zusammenfassung, left, look: r.pruefen, files, diff, cost: spent });
  } finally { box?.gone(); if (existsSync(c.dir)) try { c.fresh(); } catch { /* the next order starts fresh anyway */ } }
}

await go(tr`Wächter-Umsetzer`, async () => {
  const n = { n: 0 }, good = [], bad = [], fixed = []; let next; const take = () => (probe ? (n.n ? null : probe) : queue()[0]?.id);
  while ((next = take())) {
    const id = next, p = proposals().find(p => p.id === id && (probe || p.state === 'angenommen')); run.idea = id; if (p) run.title = p.titel; await step('auswahl', async s => { s.text = p?.titel ?? tr`Diesen Auftrag gibt es nicht mehr.`; }, n.n + 1); if (!probe) forget(id); if (!p) { if (probe) break; continue; }
    try { const full = refused(); if (full) throw new Error(full); if (!ready()) throw new Error(tr`Docker läuft nicht. Ohne Docker kann ich nicht abgeschottet testen.`); await implement(p, n); good.push(p); await say(tr`🛠️ Vorschlag umgesetzt: ${p.titel}\n\nDie Änderung liegt beim Wächter in Stationmaster (Auge oben rechts). Übernommen wird sie erst mit deinem Klick.`).catch(() => {}); }
    catch (e) { const why = e.message.slice(0, 600); (e.fixed ? fixed : bad).push(p); if (!probe) keep(id, { state: e.fixed ? 'behoben' : 'gescheitert', why }); else console.error(why); await say(`${e.fixed ? tr`✅ Schon behoben, nichts zu tun` : tr`⚠️ Vorschlag nicht umgesetzt`}: ${p.titel}\n\n${why}`).catch(() => {}); if (probe) break; }
    if (probe) break;
  }
  const any = good.length + bad.length + fixed.length; finish(any ? 'good' : 'empty', any ? tr`${good.length} umgesetzt${fixed.length ? tr`, ${fixed.length} schon behoben` : ''}${bad.length ? tr`, ${bad.length} nicht geschafft: ${bad.map(p => p.titel).join('; ')}` : ''}.` : tr`Kein Auftrag wartet.`);
});
