// What the watcher works out without Claude: which runs are worth a look, what is unusual about them, and which proposals count.
import { works } from '../server/adapters/aufgezeichnet.mjs';
import { money, tr } from '../server/worte.mjs';

export const HOUR = 3600000, DAY = 24 * HOUR, LIMIT = 20, AT_ONCE = 6, RESERVE = 9;
const SKIP = ['zentrale-waechter', 'waechter-umsetzer', 'zentrale-alarm', 'zentrale-abgleich', 'zentrale-fragen', 'zentrale-posteingang', 'zentrale-antwort'], KEEP = 45000;
const cost = r => (r.steps ?? []).reduce((n, s) => n + (s.cost ?? 0), 0), begun = r => Date.parse(r.start), ended = r => Date.parse(r.end ?? r.steps?.at(-1)?.end ?? r.steps?.at(-1)?.start ?? r.start);
const rounds = r => Math.max(1, ...Object.values(Object.groupBy((r.steps ?? []).filter(s => s.ok === false), s => s.step)).map(l => l.length + 1)), middle = l => { const s = [...l].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
const over = r => !!r.end || !works(r.id), probe = r => /^Probelauf/.test(r.title ?? ''), outcome = r => (r.end ? r.outcome : 'abgebrochen');
const minutes = ms => `${Math.max(1, Math.round(ms / 60000))} min`;

/** runs that are over, not seen yet, and in which Claude worked or something went wrong. all: [{ agent, runs }], newest work last */
export function pick(all, stand, now) {
  const seen = new Set(stand.seen), out = [], from = Math.max(now - 3 * DAY, (stand.begun ?? now) - DAY); // (nothing from long before the watcher came)
  for (const { agent, runs } of all) if (!SKIP.includes(agent.id)) for (const r of runs) {
    const key = `${agent.id}/${r.id}`; if (seen.has(key) || !over(r) || probe(r) || ended(r) < from) continue;
    if (cost(r) > 0 || ['problem', 'abgebrochen'].includes(outcome(r))) out.push({ key, agent, run: r, before: runs.filter(x => x !== r && over(x) && !probe(x) && begun(x) < begun(r) && cost(x) > 0).slice(-10) });
  }
  return out.sort((a, b) => ended(a.run) - ended(b.run)).slice(0, AT_ONCE);
}
/** the look at the whole week is due once after Sunday, 18:00 */
export function weekly(stand, now) { const d = new Date(now); d.setHours(18, 0, 0, 0); d.setDate(d.getDate() - d.getDay()); if (+d > now) d.setDate(d.getDate() - 7); return +d > (stand.week?.t ?? stand.begun ?? now); }

/** the bare figures, compared with the runs before */
export function facts({ run: r, before }) {
  const c = cost(r), t = ended(r) - begun(r), usualCost = middle(before.map(cost)), usualTime = middle(before.map(x => ended(x) - begun(x))), back = rounds(r) - 1, out = [tr`Ergebnis: ${outcome(r) ?? tr`offen`}`, tr`Kosten ${money(c)}${usualCost != null ? tr` (sonst ${money(usualCost)})` : ''}`, tr`Dauer ${minutes(t)}${usualTime != null ? tr` (sonst ${minutes(usualTime)})` : ''}`];
  if (back) out.push(tr`zurückgeschickt: ${Object.entries(Object.groupBy(r.steps.filter(s => s.ok === false), s => s.step)).map(([k, l]) => tr`${k} ${l.length}-mal`).join(', ')}`);
  return { text: out.join(', '), odd: ['problem', 'none', 'abgebrochen'].includes(outcome(r)) || back >= 2 || (before.length >= 3 && (c > 1.8 * usualCost || t > 2 * usualTime)) };
}
const trim = (s, n) => { const x = String(s ?? '').trim(); return x.length <= n ? x : tr`${x.slice(0, Math.ceil(n * 0.75))}\n[… ${x.length - n} Zeichen ausgelassen …]\n${x.slice(-Math.floor(n * 0.25))}`; };
/** a run as text, short enough for one question */
export function material({ agent, run, before }) {
  const steps = run.steps ?? [], each = Math.floor(KEEP / Math.max(steps.length, 4)), name = id => agent.steps?.find(s => s.id === id)?.name ?? id;
  return tr`AGENT ${agent.id}: ${agent.name} (${agent.group ?? ''})\nZWECK: ${agent.purpose ?? ''}\nLAUF ${run.id}: ${run.title || tr`ohne Titel`}\nZAHLEN: ${facts({ run, before }).text}\nMELDUNG: ${trim(run.text, 600)}\n\n${steps.map((s, i) => tr`--- ${i + 1}. ${name(s.step)}, Durchgang ${s.round ?? 1}, ${s.end ? (s.ok === false ? tr`BEANSTANDET ODER FEHLER` : 'ok') : tr`nicht beendet`}${s.end ? `, ${minutes(Date.parse(s.end) - Date.parse(s.start))}` : ''}${s.cost != null ? `, ${money(s.cost)}` : ''}\n${trim(s.text, each * 0.3)}${s.prompt ? `\nPROMPT: ${trim(s.prompt, each * 0.25)}` : ''}${s.answer ? tr`\nANTWORT: ${trim(s.answer, each * 0.45)}` : ''}`).join('\n')}`;
}
/** a week of all agents: figures of each run, and what was sent back */
export function weekMaterial(all, checks, now) {
  const from = now - 7 * DAY, parts = [];
  for (const { agent, runs } of all) {
    if (SKIP.includes(agent.id)) continue; const list = runs.filter(r => over(r) && !probe(r) && begun(r) >= from && (cost(r) > 0 || outcome(r) === 'problem')); if (!list.length) continue;
    const budget = Math.floor(12000 / list.length); parts.push(tr`=== AGENT ${agent.id}: ${agent.name} (${agent.group ?? ''})\nZWECK: ${agent.purpose ?? ''}\n${list.map(r => tr`LAUF ${r.id}: ${r.title || tr`ohne Titel`}. ${facts({ run: r, before: runs.filter(x => begun(x) < begun(r) && over(x) && !probe(x) && cost(x) > 0).slice(-10) }).text}\n${trim(r.steps.filter(s => s.ok === false).map(s => tr`  ${s.step}, Durchgang ${s.round ?? 1}: ${s.text}`).join('\n'), budget)}`).join('\n')}`);
  }
  return tr`${parts.join('\n\n')}\n\n=== DEINE NOTIZEN ZU DEN EINZELNEN LÄUFEN\n${checks.filter(c => c.t >= from).map(c => `${c.agent}: ${c.text}`).join('\n') || tr`Keine.`}`.slice(0, 150000);
}

const flat = s => String(s).replace(/\s+/g, ' ').replace(/[„“”"»«]/g, '"').trim().toLowerCase(), words = s => new Set(flat(s).match(/[\p{L}\d]{4,}/gu) ?? []);
const alike = (a, b) => { const x = words(a), y = words(b), both = [...x].filter(w => y.has(w)).length; return both / Math.max(1, Math.min(x.size, y.size)) >= 0.7; };
/** proposals that are proven by the record and really new. known: every earlier one, whatever the user said */
export function settle(list, text, known, ids, now) {
  const out = [], left = RESERVE - known.filter(p => p.state === 'offen').length, source = flat(text);
  for (const p of list) {
    if (out.length >= left || !ids.includes(p.agent) || flat(p.beleg).length < 15 || !source.includes(flat(p.beleg)) || !p.titel.trim() || !p.auftrag.trim()) continue;
    if ([...known, ...out].some(k => k.agent === p.agent && alike(k.titel, p.titel))) continue;
    out.push({ id: `v${now.toString(36)}${out.length}`, t: now, agent: p.agent, titel: p.titel.trim().slice(0, 140), problem: p.problem.slice(0, 700), vorschlag: p.vorschlag.slice(0, 700), nutzen: p.nutzen.slice(0, 300), beleg: p.beleg.slice(0, 400), auftrag: p.auftrag.slice(0, 4000) });
  }
  return out;
}
