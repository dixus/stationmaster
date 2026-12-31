// The watcher: node waechter/lauf.mjs [--probe] [--woche]. Looks at runs that have ended and proposes how agents could get better. It changes nothing and starts nothing.
// Claude has no tools: it gets the records of the runs as text. Without a new run this ends at once and writes nothing down.
// --woche: the look at the whole week now, not on Sunday evening. --probe: prints, remembers nothing.
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { begin, obj, saveJson } from '../runner/bericht.mjs';
import { costs, monthOf } from '../server/kosten.mjs';
import { named, profiles, runDir } from '../server/ort.mjs';
import { HOME, ID, proposals, readStand } from '../server/waechter.mjs';
import { facts, LIMIT, material, pick, settle, weekly, weekMaterial } from './regeln.mjs';
import { LOCALE, prompt, tr } from '../server/worte.mjs';

const probe = process.argv.includes('--probe'), start = Date.now(), stand = readStand(), here = f => named(prompt(import.meta.dirname, f));
const done = new Set(), all = []; // (the agent that posts shares the folder of the one that makes)
for (const agent of profiles().sort((a, b) => (a.order ?? 50) - (b.order ?? 50))) {
  const dir = runDir(agent); if (!dir || !existsSync(dir) || done.has(dir)) continue; done.add(dir);
  all.push({ agent, runs: readdirSync(dir).filter(f => /^[\w-]+\.json$/.test(f)).sort().slice(-80).map(f => { try { return JSON.parse(readFileSync(join(dir, f), 'utf8')); } catch { return null; } }).filter(r => r?.start && Array.isArray(r.steps)) });
}
const todo = pick(all, stand, start), week = process.argv.includes('--woche') || weekly(stand, start), c = costs(), spent = c.agents.find(a => a.id === ID)?.months[monthOf(start)] ?? 0, dry = c.state === 'full' || spent >= LIMIT;
// (without money the runs wait; after three days they are too old to matter)
if (dry || (!todo.length && !week)) process.exit(0);

mkdirSync(HOME, { recursive: true }); const { run, step, ask, finish, go } = begin(ID, probe), S = { type: 'string' }, ids = all.map(a => a.agent.id), IDEA = { titel: S, problem: S, vorschlag: S, nutzen: S, beleg: S, auftrag: S };
const LOOK = obj({ urteil: { type: 'string', enum: ['gut', 'auffaellig'] }, notiz: S, vorschlaege: { type: 'array', maxItems: 1, items: obj(IDEA) } }), WEEK = obj({ lage: S, vorschlaege: { type: 'array', maxItems: 3, items: obj({ agent: { type: 'string', enum: ids }, ...IDEA }) } });
const known = () => [...proposals(stand)], told = (list, id) => list.filter(p => !id || p.agent === id).slice(-40).map(p => `- ${p.agent}, ${p.state}${p.decided ? tr` am ${new Date(p.decided).toLocaleDateString(LOCALE)}` : ''}: ${p.titel}`).join('\n') || tr`Keine.`;
const keep = () => { if (probe) return; stand.seen = stand.seen.slice(-600); stand.checks = stand.checks.slice(-200); stand.proposals = stand.proposals.slice(-200); saveJson(join(HOME, 'stand.json'), stand); };
stand.begun ??= start; run.title = probe ? tr`Probelauf` : '';

// (no message to the phone when this fails: nobody has to do anything about it. The page and the alarm show it)
await go(tr`Wächter`, async () => {
  let looked = 0, fresh = 0, money = spent; const wrong = [];
  for (const [i, x] of todo.entries()) {
    if (money >= LIMIT) break; const { agent, key } = x;
    try {
      await step('ansehen', async s => {
        s.text = `${agent.name}${agent.group ? ` (${agent.group})` : ''}`; const text = material(x), r = ask(s, tr`${here('auftrag.md')}\nFRÜHERE VORSCHLÄGE ZU DIESEM AGENTEN\n${told(known(), agent.id)}\n\nPROTOKOLL\n${text}`, LOOK, { model: 'sonnet', budget: 1, minutes: 5 }); money += s.cost ?? 0;
        const ideas = settle(r.vorschlaege.map(p => ({ ...p, agent: agent.id })), text, known(), ids, Date.now() + i).map(p => ({ ...p, run: x.run.id })); stand.proposals.push(...ideas); fresh += ideas.length; looked++;
        const odd = r.urteil !== 'gut' || facts(x).odd; stand.checks.push({ t: Date.now(), agent: agent.id, run: x.run.id, title: x.run.title ?? '', odd, text: r.notiz.replace(/\s+/g, ' ').slice(0, 400) }); s.text += `: ${r.notiz}${ideas.length ? tr` Vorschlag: ${ideas[0].titel}` : ''}`; if (probe) console.log(tr`\n## ${key} ${odd ? tr`AUFFÄLLIG` : 'gut'}\n${facts(x).text}\n${r.notiz}\nVorgeschlagen: ${JSON.stringify(r.vorschlaege, null, 1)}\nDavon übernommen: ${ideas.length}`);
      }, i + 1); stand.seen.push(key); delete stand.tries[key];
    } catch (e) { wrong.push(`${agent.name}: ${e.message}`); if ((stand.tries[key] = (stand.tries[key] ?? 0) + 1) >= 3) { stand.seen.push(key); delete stand.tries[key]; } }
    keep();
  }
  if (week && money < LIMIT) await step('woche', async s => {
    s.text = tr`alle Agenten der Woche`; const text = weekMaterial(all, stand.checks, start), r = ask(s, tr`${here('woche.md')}\nFRÜHERE VORSCHLÄGE\n${told(known())}\n\nWOCHE\n${text}`, WEEK, { model: 'opus', budget: 3, minutes: 10 });
    const ideas = settle(r.vorschlaege, text, known(), ids, Date.now()); stand.proposals.push(...ideas); fresh += ideas.length; stand.week = { t: Date.now(), text: r.lage.slice(0, 1500) }; keep(); s.text = r.lage; if (probe) console.log(tr`\n## WOCHE\n${r.lage}\n${JSON.stringify(r.vorschlaege, null, 1)}\nDavon übernommen: ${ideas.length}`);
  });
  if (wrong.length && !looked) throw new Error(wrong[0]);
  finish(fresh ? 'good' : 'empty', tr`${looked} ${looked === 1 ? tr`Lauf` : tr`Läufe§gezählt`} angesehen, ${fresh ? tr`${fresh} neue${fresh === 1 ? tr`r Vorschlag` : tr` Vorschläge`}` : tr`nichts zu verbessern`}.${wrong.length ? tr` Nicht geklappt: ${wrong.join('; ')}` : ''}`);
}, { quiet: true });
