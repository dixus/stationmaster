// The gist of all views in one small answer: what the dashboard shows, on this computer and on a paired telephone.
// Only names, counts and short lines: no prompts, no paths, no keys, no titles of tickets.
import { tr, LOCALE } from '../public/sprache.js';
const DAY = 86400000, short = (s, n = 120) => { const x = String(s ?? '').replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n - 1) + '…' : x; };
const share = (x, all) => (x == null || !all ? null : Math.round((100 * x) / all)), dayOf = t => new Date(t).toLocaleDateString('sv-SE');
const dollars = c => tr`${Math.round(c).toLocaleString(LOCALE)} $`, count = (n, one, more) => `${n} ${n === 1 ? one : more}`;
const waits = p => p.state === 'wartet' || (p.state === 'freigegeben' && !!p.changed);
/** a session counts as working while it, a helper or a command of its own is busy; a dev server in the background does not */
const works = s => s.status === 'busy' || (s.status === 'idle' && (s.agents.length > 0 || (s.jobs ?? []).some(j => !j.server)));

function machine(load) {
  const s = load?.latest; if (!s) return null; const card = s.gpu ?? null;
  return { cpu: s.cpu, ram: share(s.ram, s.ramAll), ramUsed: s.ram, ramAll: s.ramAll, gpu: card && { name: card.name.replace(/^NVIDIA (GeForce )?/, ''), load: card.load, mem: share(card.used, card.total), temp: card.temp, watt: card.watt },
    from: load.from, to: load.to, points: load.points.map(p => ({ t: p.t, cpu: p.cpu, ram: share(p.ram, p.ramAll), gpu: p.gpu?.load ?? null })) };
}
function sessions(talk, agents) {
  if (!talk) return null; const all = talk.sessions, shown = all.filter(s => works(s) || s.status === 'waiting');
  return { found: talk.found, helpers: all.reduce((n, s) => n + s.agents.length, 0), jobs: all.reduce((n, s) => n + (s.jobs ?? []).filter(j => !j.server).length, 0), working: all.filter(works).length, waiting: all.filter(s => s.status === 'waiting').length, quiet: all.filter(s => s.status === 'idle' && !works(s)).length,
    list: shown.map(s => { const wait = s.status === 'waiting', own = s.status !== 'idle', mine = s.agent && agents.find(a => a.id === s.agent.id);
      return { id: s.id, name: short(mine?.name ?? s.name, 60), project: short(mine ? mine.group : s.project, 40), waits: wait, kind: wait ? 'ask' : own ? s.doing?.kind ?? 'think' : s.agents.length ? 'agent' : 'shell', since: own ? s.since : (s.agents[0] ?? (s.jobs ?? []).find(j => !j.server))?.since ?? null, helpers: s.agents.length, jobs: (s.jobs ?? []).filter(j => !j.server).length,
        text: short(wait ? (s.doing?.kind === 'ask' ? s.doing.text : s.permission ? tr`Wartet auf deine Freigabe` : tr`Wartet auf deine Antwort`) : own ? s.doing?.text ?? tr`Denkt nach` : s.agents.length ? tr`Unteragenten arbeiten` : tr`Ein Befehl läuft`, 80) }; }).sort((a, b) => b.waits - a.waits),
    limits: (talk.limits?.rows ?? []).map(l => ({ name: l.name, used: l.over ? 0 : l.used, reset: l.reset, tight: !l.over && (l.used >= 90 || !!l.out) })), old: !!talk.limits?.old };
}

/** when each agent ran in the last 24 hours: the minutes of every hour by the clock, and the hours in which a run went wrong */
function heat(agents, now, hours = 24) {
  const HOUR = 3600000, from = new Date(now).setMinutes(60, 0, 0) - hours * HOUR;
  return { from, hours, rows: agents.map(a => { const min = Array(hours).fill(0), bad = new Set(), often = a.next[1] - a.next[0] < HOUR;
    for (const r of a.runs) { const start = r.start, end = r.running ? now : r.end ?? r.start; if (start == null || end < from) continue; const first = Math.max(0, Math.floor((start - from) / HOUR));
      for (let i = first; i < hours && (i === first || from + i * HOUR < end); i++) min[i] = Math.min(60, min[i] + Math.max(1, Math.ceil((Math.min(end, from + (i + 1) * HOUR) - Math.max(start, from + i * HOUR)) / 60000)));
      if (r.outcome === 'problem' && start >= from) bad.add(first); }
    return { id: a.id, name: a.name, group: a.group, kind: a.lamp.kind, text: a.lamp.text, min, bad: [...bad], next: a.next[0] && !a.idle && !often ? a.next[0] : null }; }) };
}
/** the posts that go out next, the ones that wait for a yes first: a short title, the day, and the picture the page may fetch (/media, which a telephone is not served) */
const soon = posts => posts.filter(p => waits(p) || (p.state === 'freigegeben' && p.planned)).sort((a, b) => waits(b) - waits(a) || (a.planned ?? 0) - (b.planned ?? 0)).slice(0, 8)
  .map(p => ({ title: short(p.title, 50), format: p.format ?? '', group: p.group, t: p.planned ?? null, waits: waits(p), cover: p.cover ?? p.media?.find(m => m.kind === 'image')?.url ?? null }));

/** the newest messages; the same one several times in a row is told once, with how often */
function lately(news, most = 6) {
  const out = [];
  for (const n of news) { const x = { t: n.t, who: short([n.name, n.group].filter(Boolean).join(', '), 60), text: short(n.text, 140), outcome: n.outcome, n: 1 }, was = out.at(-1); if (was && was.who === x.who && was.text === x.text && was.outcome === x.outcome) was.n++; else if (out.length < most) out.push(x); else break; }
  return out;
}

/** state: what /api/state tells, load: the last minutes of the computer, talk: the sessions of Claude Code or null, slow: what is asked only now and then ({ tasks, tickets, pulls, talks, review }) */
export function essence({ on = {}, state, load = null, talk = null, slow = {} }, now = state.now) {
  const agents = state.agents.filter(a => !a.unknown), posts = state.agents.flatMap(a => a.posts.map(p => ({ ...p, group: a.group }))), waiting = posts.filter(waits).length, open = state.issues.filter(i => i.level !== 'healed'), halts = open.filter(i => i.level === 'halt');
  const running = agents.flatMap(a => { const r = a.runs.findLast(r => r.running); if (!r) return []; const at = a.steps.findIndex(x => x.id === r.current), c = r.steps?.findLast(x => x.step === r.current);
    return [{ id: a.id, name: a.name, group: a.group, since: r.start, step: at >= 0 ? a.steps[at].name : null, at: at >= 0 ? at + 1 : null, of: a.steps.length, stepSince: c?.start ?? null, text: short(r.live?.text ?? r.title ?? r.text) }]; });
  const claude = sessions(talk, agents), holder = state.gpu?.holder && agents.find(a => a.id === state.gpu.holder.agent), today = dayOf(now), tasks = slow.tasks ?? null, late = tasks?.filter(t => t.due && t.due < today).length, due = tasks?.filter(t => t.due === today).length;
  const from = new Date(now).setHours(0, 0, 0, 0), spent = state.agents.flatMap(a => a.runs).flatMap(r => r.steps ?? []).filter(s => s.cost != null && s.t >= from).reduce((t, s) => t + s.cost, 0), c = state.costs;
  const tiles = [
    { key: 'heute', name: tr`Heute`, value: late ?? '–', label: tr`überfällig`, note: tasks ? tr`${count(due, tr`Aufgabe`, tr`Aufgaben§klein`)} heute fällig, ${tasks.length} offen` : tr`Aufgaben noch nicht gelesen`, href: '#/', alert: late > 0 },
    { key: 'beitraege', name: tr`Beiträge`, value: waiting, label: waiting === 1 ? tr`wartet auf dich` : tr`warten auf dich`, note: count(posts.filter(p => p.planned && !p.changed).length, tr`geplant`, tr`geplant`), href: '#/beitraege', alert: waiting > 0 },
    { key: 'claude', name: 'Claude Code', value: claude ? claude.waiting : '–', label: claude?.waiting === 1 ? tr`wartet auf dich` : tr`warten auf dich`, note: claude ? tr`${claude.working} am Arbeiten, ${claude.quiet} ruhig` : tr`Sitzungen nicht lesbar`, href: '#/claude', alert: claude?.waiting > 0 },
    { key: 'tickets', name: 'Tickets', value: slow.tickets ?? '–', label: tr`offen§klein`, note: slow.pulls == null ? tr`Azure DevOps noch nicht gelesen` : count(slow.pulls, tr`Pull Request offen`, tr`Pull Requests offen`), href: '#/tickets', alert: false },
    { key: 'gedaechtnis', name: tr`Gedächtnis`, value: slow.review ?? '–', label: tr`zur Durchsicht`, note: slow.talks == null ? tr`noch nicht gelesen` : tr`${slow.talks.toLocaleString(LOCALE)} Gespräche gemerkt`, href: '#/gedaechtnis', alert: false },
    { key: 'log', name: tr`Meldungen`, value: open.length, label: tr`offen§klein`, note: halts.length ? count(halts.length, tr`Agent steht`, tr`Agenten stehen`) : tr`kein Agent steht`, href: '#/log', alert: open.length > 0 },
    { key: 'waechter', name: tr`Wächter`, value: state.eye?.open ?? 0, label: state.eye?.open === 1 ? tr`Vorschlag` : tr`Vorschläge`, note: state.eye?.about ? tr`sieht sich an: ${short(state.eye.about, 40)}` : tr`ruhig§Wächter`, href: '#/waechter', alert: state.eye?.open > 0 },
    { key: 'kosten', name: tr`Kosten`, value: dollars(c.used), label: tr`von ${dollars(c.limit)}`, note: tr`heute ${dollars(spent)}, Listenpreis`, href: '#/kosten', alert: c.state !== 'ok', part: Math.min(100, Math.round((100 * c.used) / c.limit)) },
  ].filter(t => t.key !== 'tickets' || on.devops !== false);
  const mine = waiting + (claude?.waiting ?? 0) + halts.length + (state.eye?.open ?? 0), busy = running.length + (claude?.working ?? 0);
  const headline = halts.length ? `${halts.map(i => i.name).filter(Boolean).join(tr` und `) || tr`Ein Agent`} ${halts.length === 1 ? tr`steht` : tr`stehen`}.` : mine ? tr`${mine === 1 ? tr`Eine Sache wartet` : tr`${mine} Sachen warten`} auf dich.` : busy ? tr`Alles läuft: ${[running.length && count(running.length, tr`Agent§klein`, tr`Agenten§klein`), claude?.working && count(claude.working, tr`Sitzung`, tr`Sitzungen`)].filter(Boolean).join(tr` und `)} bei der Arbeit.` : tr`Alles ruhig.`;
  return { now, headline, level: halts.length ? 'halt' : mine ? 'you' : busy ? 'busy' : 'calm', machine: machine(load),
    agents: { all: agents.length, running, card: holder?.name ?? null, heat: heat(agents, now) },
    claude, tiles, posts: soon(posts),
    news: lately(state.news.filter(n => now - n.t < 3 * DAY)) };
}
