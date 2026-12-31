// Everything the page shows, put together from task scheduler, profiles and the agents' own files.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { json, lines, text } from './files.mjs';
import { queue } from '../runner/schlange.mjs';
import { costIssue, costs } from './kosten.mjs';
import { DATA, gather, OWN, profiles, runDir, SETTINGS } from './ort.mjs';
import { runsFrom } from './runs.mjs';
import { inWords, upcoming } from './schedule.mjs';
import { describe } from './neu.mjs';
import { eye } from './waechter.mjs';
import { adapter } from './adapter.mjs';
import { tr } from '../public/sprache.js';

const DAY = 86400000, PERIOD = 14 * DAY; // (as far ahead as the timetable shows)
export { profiles };
export const history = () => lines(join(DATA, 'verlauf.jsonl')).slice(-200).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);

/** Windows says it is over, the agent's own record does not: it was stopped half way */
export function stopped(ep, r) {
  const open = ep.steps?.findLast(s => s.done === false); if (open) Object.assign(open, { done: true, ok: false, t: r.end });
  Object.assign(ep, { outcome: 'problem', failedAt: ep.failedAt ?? ep.current ?? ep.reached ?? null, current: null, live: null, text: ep.text || tr`${r.problem && !/Fehlercode|error code/.test(r.problem) ? r.problem : tr`Lauf wurde abgebrochen`}, bevor er fertig war.` });
}
/** many posts with the same trouble are one message */
export function changedPosts(posts) {
  const list = posts.filter(p => p.changed).map(p => tr`„${p.title}“`); if (!list.length) return null;
  return list.length === 1 ? { title: tr`Beitrag geändert`, text: tr`${list[0]} wurde nach der Freigabe geändert und wird so nicht gepostet.` } : { title: tr`${list.length} Beiträge geändert`, text: tr`Nach der Freigabe geändert, werden so nicht gepostet: ${list.join(', ')}.` };
}

function agentState(p, task, events, now) {
  const from = now, to = now + PERIOD, next = task ? upcoming(task.triggers, from, to).slice(0, 400) : [], active = task && task.state !== 'Disabled';
  if (active && !next.length && task.next && Date.parse(task.next) > now) next.push(Date.parse(task.next));
  let a = {}, broken = null;
  try { a = adapter(p).show(p, now, task ? upcoming(task.triggers, from, now + 60 * DAY) : []) ?? {}; } catch (e) { broken = tr`Die Daten dieses Agenten ließen sich nicht lesen: ${e.message}`; }
  const runs = runsFrom(events, task?.state === 'Running').map(r => {
    const until = (r.end ?? now) + 3000, inside = t => t >= r.start - 1000 && t <= until, ep = a.episodes?.find(e => inside(e.start));
    if (ep) { ep.taken = true; const over = !!(r.end ?? ep.end); if (over && !ep.end) stopped(ep, r); return { ...r, ...ep, id: r.id, start: r.start, end: r.end ?? ep.end, running: !over, outcome: !over ? 'running' : ep.outcome ?? 'problem' }; }
    const entries = (a.entries ?? []).filter(e => inside(e.t)), s = a.summarise?.(entries, r.running) ?? { outcome: 'good', text: tr`Ohne Fehler beendet.` };
    return { ...r, ...s, ...(r.problem ? { outcome: 'problem', text: r.problem + (entries.length ? `. ${s.text}` : '') } : {}), ...(r.running && s.outcome !== 'problem' ? { outcome: 'running' } : {}), entries: entries.slice(-60), hidden: Math.max(0, entries.length - 60) };
  });
  for (const e of a.episodes ?? []) if (!e.taken && e.start > now - 30 * DAY) runs.push({ ...e, id: 'hand-' + (e.rid ?? e.start), running: !e.end, outcome: e.outcome ?? 'running', manual: true });
  runs.sort((x, y) => x.start - y.start);

  const last = runs.at(-1), done = runs.findLast(r => !r.running), running = runs.some(r => r.running);
  // (an agent of the core that was never set up is not a fault; one that has run and lost its task is)
  const fresh = !task && !!p.setup && !p.plugin && !runs.length;
  const lamp = !task ? { kind: p.onDemand ? 'ready' : 'off', text: p.onDemand ? tr`Auf Knopfdruck` : fresh ? tr`Nicht eingerichtet` : tr`Aufgabe fehlt in Windows` } : !active ? { kind: 'off', text: tr`Pausiert` } : a.halt ? { kind: 'halt', text: tr`Angehalten` } : broken ? { kind: 'warn', text: tr`Daten nicht lesbar` }
    : last?.outcome === 'problem' ? { kind: 'warn', text: running ? tr`Läuft mit Fehlern` : tr`Letzter Lauf mit Fehler` } : running ? { kind: 'run', text: tr`Läuft gerade` } : { kind: 'ready', text: tr`Bereit` };
  const issues = [], me = { agent: p.id, name: p.name, group: p.group };
  if (!task && !p.onDemand && !fresh) issues.push({ ...me, level: 'warn', title: tr`Aufgabe fehlt`, text: tr`In der Windows-Aufgabenplanung gibt es „${p.task}“ nicht.` });
  if (a.halt) issues.push({ ...me, level: 'halt', title: tr`Angehalten`, since: a.halt.since, text: a.halt.reason, resume: !!a.halt.resume, post: a.halt.post, postTitle: a.posts?.find(x => x.id === a.halt.post)?.title, picture: a.halt.picture });
  if (broken) issues.push({ ...me, level: 'warn', title: tr`Daten nicht lesbar`, text: broken });
  if (!a.halt) {
    const bad = runs.filter(r => r.outcome === 'problem' && !r.manual && r.start > now - DAY);
    if (bad.length) { const healed = done && done.outcome !== 'problem' && last.outcome !== 'problem'; issues.push({ ...me, level: healed ? 'healed' : 'warn', title: healed ? tr`Wieder in Ordnung` : tr`Fehler§Meldung`, since: bad[0].start, run: bad.at(-1).id, text: tr`${bad.length === 1 ? tr`Ein Lauf` : tr`${bad.length} Läufe`} mit Fehlern, zuletzt: ${bad.at(-1).text}` }); }
  }
  const changed = changedPosts(a.posts ?? []); if (changed) issues.push({ ...me, level: 'warn', ...changed });
  for (const x of a.posts ?? []) {
    if (x.state === 'unklar') issues.push({ ...me, level: 'warn', title: tr`Beitrag unklar`, text: tr`Bei „${x.title}“ ging nicht jeder Kanal.` });
  }
  return {
    id: p.id, name: p.name, group: p.group, order: p.order ?? 50, quiet: !!p.quiet, purpose: p.purpose, taskName: p.task, taskPath: task ? task.path.slice(0, -task.name.length) : '', schedule: task ? inWords(task.triggers) : tr`kein Zeitplan`, action: task?.action ?? '', lamp, idle: !!a.halt, unknown: !!p.unknown,
    next: active ? next : [], runs: runs.map(({ taken, result, ...r }) => ({ ...r, hasResult: !!result })), posts: a.posts ?? [], ahead: a.ahead ?? [], stats: a.stats ?? [], chart: a.chart ?? null, news: a.news ?? [], own: p.own ? { runner: p.runner, prompt: text(join(OWN, p.id + '.md')), versions: lines(join(DATA, 'versionen', p.id + '.jsonl')).slice(-20).map(l => JSON.parse(l)).reverse() } : null, startNote: p.startNote ?? '', wholePlan: p.wholePlan === true, paused: task?.state === 'Disabled', hasTask: !!task, setup: !task && p.setup && !p.plugin ? describe(p.setup.schedule) : null, plan: a.plan ?? null, steps: (p.steps ?? []).map(({ prompts, ...s }) => ({ ...s, prompts: prompts?.map(x => x.title) })), files: p.files ?? [], issues,
  };
}

export function buildState({ tasks, events, logError, at, error }, now = Date.now()) {
  const { list: known, wrong } = gather(), extra = tasks.filter(t => !['Stationmaster', 'Agent-Zentrale'].includes(t.name) && !known.some(p => p.task === t.name)).map(t => ({ id: 'aufgabe-' + Buffer.from(t.path).toString('hex'), name: t.name, group: tr`Ohne Steckbrief`, task: t.name, purpose: tr`Diese Aufgabe hat noch keinen Steckbrief.`, unknown: true }));
  const agents = [...known, ...extra].map(p => { const task = tasks.find(t => t.name === p.task); return agentState(p, task, events.filter(e => e.path === task?.path), now); });
  const order = SETTINGS.groups, rank = g => (g === tr`Ohne Steckbrief` ? 99 : order.indexOf(g) < 0 ? 50 : order.indexOf(g));
  agents.sort((a, b) => rank(a.group) - rank(b.group) || a.group.localeCompare(b.group, 'de') || a.order - b.order);
  const level = { halt: 0, warn: 1, healed: 2 }, issues = agents.flatMap(a => a.issues).sort((a, b) => level[a.level] - level[b.level]);
  const claude = costs(now, known), dear = costIssue(claude); if (dear) issues.unshift(dear);
  for (const text of [...SETTINGS.wrong, ...wrong]) issues.unshift({ level: 'warn', title: tr`Einstellungen`, text });
  if (error || logError) issues.unshift({ level: 'warn', title: tr`Windows-Aufgabenplanung`, text: tr`Der Stand ist nicht aktuell: ${error ?? logError}` });
  const news = [...agents.flatMap(a => [...a.runs.filter(r => !r.running && r.outcome !== 'empty' && !((a.quiet || a.news.length) && r.outcome === 'good')).map(r => ({ t: r.end ?? r.start, run: r.id, text: r.title ? `${r.title}. ${r.text}` : r.text, outcome: r.outcome })), ...a.news].map(n => ({ ...n, agent: a.id, name: a.name, group: a.group }))), ...history().map(e => ({ t: e.t, text: e.text, outcome: e.ok ? 'you' : 'problem', agent: agents.some(a => a.id === e.agent) ? e.agent : null, name: e.name, group: '' }))].sort((a, b) => b.t - a.t).slice(0, 200);
  return { now, at, agents: agents.map(({ issues, news, ...a }) => a), issues, news, costs: claude, gpu: queue(), eye: eye() };
}

/** a recorded run with everything in it */
export function runOf(agentId, rid) {
  const p = profiles().find(x => x.id === agentId), dir = p && runDir(p), file = dir && join(dir, rid + '.json');
  return file && existsSync(file) ? json(file, null) : null;
}

/** the prompt templates behind a step, cut out of the agent's source */
export function promptsOf(agentId, stepId) {
  const p = profiles().find(x => x.id === agentId), step = p?.steps?.find(s => s.id === stepId); if (!step?.prompts) return null;
  const out = step.prompts.map(({ title, from, file = p.promptSource }) => ({ title, file, text: cut(text(file), from) }));
  if (p.promptBase) out.push({ title: p.promptBase.title, file: p.promptBase.file, text: text(p.promptBase.file) });
  return out;
}
/** where the template literal that begins at i ends, with everything nested in its ${…} */
function closing(src, i) {
  for (let k = i + 1; k < src.length; k++) {
    if (src[k] === '\\') k++; else if (src[k] === '`') return k;
    else if (src[k] === '$' && src[k + 1] === '{') { let depth = 1; k += 2; for (; k < src.length && depth; k++) { const c = src[k]; if (c === '{') depth++; else if (c === '}') depth--; else if (c === '`') { k = closing(src, k); if (k < 0) return -1; } else if (c === "'" || c === '"') { for (k++; k < src.length && src[k] !== c; k++) if (src[k] === '\\') k++; } } k--; }
  }
  return -1;
}
export function cut(source, from) {
  const src = source.replaceAll('\r\n', '\n'), a = src.indexOf(from), call = a < 0 ? -1 : src.indexOf('ask(', a), b = call < 0 ? -1 : src.indexOf('`', call), c = b < 0 ? -1 : closing(src, b);
  return c < 0 ? tr`Der Prompt wurde im Quelltext nicht gefunden. Bitte den Steckbrief anpassen.` : src.slice(b + 1, c).replaceAll('\\n', '\n');
}
