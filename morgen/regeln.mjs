// What the morning report and the alarm say, worked out from the state of Stationmaster, the Planner list and the plan for the day. Nothing is read here: easy to test.
import { chosen } from '../server/heute.mjs';
import { LOCALE, money, tr } from '../server/worte.mjs';

export const HOUR = 3600000, DAY = 24 * HOUR;
const OWN = 'zentrale-morgenbericht'; // (the report does not speak of itself)
const full = a => (a.group ? `${a.name} (${a.group})` : a.name), short = (s, n) => { const x = String(s ?? '').replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n - 1) + '…' : x; };
const day = t => new Date(t).toLocaleDateString('sv-SE'), clock = t => new Date(t).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
const middle = l => { const s = [...l].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };

/** what is out of order: messages of Stationmaster and steps that hang. key: the same trouble has the same key */
export function troubles(state, own = 'zentrale-alarm') {
  const out = state.issues.filter(i => ['halt', 'warn'].includes(i.level) && !/^(Beitrag|\d+ Beiträge) geändert$/.test(i.title) && i.agent !== own).map(i => ({ key: `${i.agent ?? 'windows'}|${i.title}`, text: `${i.agent ? full(i) + ': ' : ''}${i.title}. ${short(i.text, 260)}`, ...(i.once ? { once: true } : {}) }));
  for (const a of state.agents) {
    const run = a.runs.findLast(r => r.running && r.current), s = run?.steps?.findLast(x => x.step === run.current && x.done === false); if (!s || s.step === 'warten') continue; // (waiting for the other agent is no trouble)
    const usual = middle(a.runs.flatMap(r => r.steps ?? []).filter(x => x.step === s.step && x.done !== false && x.start).map(x => x.t - x.start)), took = state.now - s.start;
    if (usual != null && took > Math.max(3 * usual, 0.75 * HOUR)) out.push({ key: `${a.id}|hängt|${s.step}`, text: tr`${full(a)}: hängt vielleicht. „${a.steps.find(x => x.id === s.step)?.name ?? s.step}“ läuft seit ${Math.round(took / 60000)} Minuten, sonst etwa ${Math.max(1, Math.round(usual / 60000))}.` });
  }
  return out;
}

/** conversations that the usage limit stopped and that can go on now. Only the projects are named: the message leaves the house */
export function freed(sessions) {
  const by = Object.groupBy(sessions.filter(s => s.limit?.free), s => s.limit.until);
  return Object.entries(by).map(([until, l]) => ({ key: `claude|limit|${until}`, once: true, text: tr`Das Nutzungslimit ist zurückgesetzt. ${l.length === 1 ? tr`Ein Gespräch kann` : tr`${l.length} Gespräche können`} weitergehen (${[...new Set(l.map(s => s.project))].slice(0, 5).join(', ')}).` }));
}

/** which troubles are worth a message now: those that stayed for a while and were not told in the last day. seen: { key: { first, told } } */
export function decide(seen, list, now, { quiet = false, stay = 10 * 60000 } = {}) {
  const next = {}, send = [];
  for (const t of list) { const was = seen[t.key] ?? { first: now, told: null }; if (!quiet && now - was.first >= stay && (!was.told || (!t.once && now - was.told >= DAY))) { send.push(t); was.told = now; } next[t.key] = { ...was }; }
  // (gone and back within the hour is the same trouble: an agent that starts anew looks healthy for a moment)
  for (const [key, was] of Object.entries(seen)) if (!next[key] && was.told && now - (was.gone ?? now) < HOUR) next[key] = { ...was, gone: was.gone ?? now };
  for (const t of list) delete next[t.key].gone;
  return { next, send };
}
/** what the morning report has told, the alarm does not repeat */
export const told = (seen, list, now) => ({ ...seen, ...Object.fromEntries(list.map(t => [t.key, { first: seen[t.key]?.first ?? now, told: now }])) });

/** the message. planner: list of tasks, or a text that says why there is none; plan: look back and proposal, or null */
export function report(state, planner, now = state.now, plan = null) {
  const today = day(now), soon = day(now + 3 * DAY), out = [], part = (title, lines) => { if (lines.length) out.push(`${title}\n${lines.join('\n')}`); };
  out.push(tr`Guten Morgen! ${new Date(now).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' })}`);
  const picks = plan ? chosen(plan) : [], until = d => (d ? tr` (bis ${new Date(d + 'T12:00').toLocaleDateString(LOCALE, { day: 'numeric', month: 'numeric' })})` : '');
  const name = f => (f.security ? tr`Sicherheits-Ticket ${f.key}, mehr dazu in Stationmaster` : short(f.title, 150)); // (what is still open to attack does not belong in a chat)
  part(tr`🎯 Dein Tag`, [...picks.map((f, i) => `${i + 1}. ${name(f)}${until(f.due)}${f.security ? '' : `\n   ${short(f.why, 200)}`}`), ...(plan?.small ? [tr`Zwischendurch: ${name(plan.small)}`] : [])]);
  part(tr`📆 Gestern`, (plan?.projects ?? []).map(p => `• ${p.project}: ${p.brief || `${p.commits} ${p.commits === 1 ? tr`Änderung` : tr`Änderungen`}`}`));
  const runs = state.agents.filter(a => !a.quiet && a.id !== OWN).flatMap(a => { const l = a.runs.filter(r => r.start > now - DAY && r.steps?.length && r.outcome !== 'empty'), r = l.at(-1); return r ? [{ a, r }] : []; });
  part(tr`🌙 Letzte 24 Stunden`, runs.map(({ a, r }) => `${{ good: '✅', running: '⏳', none: '➖' }[r.outcome] ?? '⚠️'} ${full(a)}: ${r.outcome === 'running' ? tr`läuft seit ${clock(r.start)}` : r.outcome === 'none' ? tr`kein Beitrag, nichts war gut genug` : ''}${r.outcome === 'good' || r.outcome === 'problem' ? short(r.outcome === 'good' ? r.title || r.text : r.text || r.title, 140) : r.title ? `, ${short(r.title, 80)}` : ''}`));
  const posts = state.agents.flatMap(a => a.posts.map(p => ({ ...p, group: a.group })));
  part(tr`👉 Wartet auf deine Freigabe`, posts.filter(p => p.state === 'wartet').map(p => `• ${p.group}: ${p.title}`));
  part(tr`📣 Geht heute online`, posts.filter(p => p.planned && day(p.planned) === today && !p.changed).sort((a, b) => a.planned - b.planned).map(p => `• ${clock(p.planned)} ${p.group}: ${p.title}`));
  if (typeof planner === 'string') part(tr`🗓️ Aufgaben`, [planner]);
  else { const due = planner.filter(t => t.due && t.due <= soon && !picks.some(f => f.task === t.id)).sort((a, b) => a.due.localeCompare(b.due)); part(tr`🗓️ Aufgaben`, due.map(t => `• ${t.due < today ? tr`Überfällig` : t.due === today ? tr`Heute` : new Date(t.due + 'T12:00').toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'numeric' })}: ${short(t.title, 150)}`)); }
  const issues = state.issues.filter(i => i.level !== 'healed'); part(tr`🔧 Offene Meldungen`, issues.map(i => `• ${i.agent ? full(i) + ': ' : ''}${i.title}`));
  const cost = state.agents.flatMap(a => a.runs.flatMap(r => r.steps ?? [])).filter(s => s.cost != null && s.t > now - DAY).reduce((n, s) => n + s.cost, 0); const m = state.costs; if (cost || m?.used) out.push(tr`Claude in 24 Stunden: ${money(cost)} Listenpreis${m ? tr`, im Monat ${money(m.used)} von ${m.limit} $` : ''}`);
  return out.join('\n\n');
}
