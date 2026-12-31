// What Claude Code is doing in all open sessions, from its own bookkeeping. Only reads; the .key files beside the sessions are never touched.
// The format is not documented: what is not understood shows as unknown instead of as a guess.
import { execFile } from 'node:child_process';
import { closeSync, existsSync, openSync, readdirSync, readSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { json } from './files.mjs';
import { tr } from '../public/sprache.js';

const HOME = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), USAGE = process.env.CLAUDE_USAGE_OVERLAY_DIR ?? join(process.env.LOCALAPPDATA ?? homedir(), 'ClaudeUsageOverlay');
const HOUR = 3600000, SILENCE = HOUR / 2, UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, run = promisify(execFile);
const STATES = { busy: 'busy', idle: 'idle', waiting: 'waiting' };
const safe = (make, none) => { try { return make() ?? none; } catch { return none; } };
const time = t => { const n = typeof t === 'number' ? t : Date.parse(t); return Number.isFinite(n) ? n : null; };

/** words that go on with a sentence ("den Token des Bots"). A fixed list on purpose: a password can look like any other word, so what is not in here is hidden */
const GOES_ON = 'der|die|das|des|dem|den|ein|eine|einen|einem|einer|eines|und|oder|aber|als|wie|wenn|weil|dass|damit|ob|nicht|noch|nur|auch|schon|jetzt|neu|von|vom|zu|zum|zur|für|mit|ohne|in|im|ins|an|am|auf|aus|bei|beim|nach|vor|über|unter|durch|per|ist|sind|war|waren|wird|werden|wurde|wurden|steht|stehen|liegt|liegen|kommt|läuft|gilt|gelten|fehlt|fehlen|gehört|gehören|braucht|bleibt|hat|haben|kann|können|muss|müssen|soll|sollen|darf|abgelaufen|erneuern|erneuert|ersetzen|ersetzt|ändern|geändert|eintragen|eingetragen|the|and|or|of|for|from|with|is|are|was|to|on|by|not|has|must|can';
const KEY = '(?:token|secret|passwor[dt]|api[-_]?key)\\w*';
// (after a flag like --password, "=" or ":" comes a value, whatever it looks like)
const SECRET = new RegExp(`((?!(?<!(?:^|[\\s"'\`(=])-[\\w-]*)${KEY}\\s+(?:${GOES_ON})[.,;!?)“]*(?:\\s|$))${KEY}["']?\\s*[=:\\s]\\s*|bearer\\s+)["']?[^\\s"']+`, 'gi');
/** commands may carry a password; the page need not show it */
export const hide = s => String(s ?? '').replace(SECRET, '$1•••').replace(/(:\/\/[^\s/:@]*:)[^\s/@]+@/g, '$1•••@');
const short = (s, n = 160) => { const x = hide(s).replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n - 1) + '…' : x; };
/** an answer in one line, without the marks of Markdown */
const plain = s => String(s ?? '').replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1').replace(/^\s*(#{1,6}|[-*])\s+/gm, '').replace(/\*\*|`/g, '');
const file = p => basename(String(p ?? '').replaceAll('\\', '/'));
const host = u => safe(() => new URL(u).host, '');

/** a tool call in plain words */
export function inWords(name, input) {
  const i = input ?? {}, say = (kind, text, detail = '') => ({ kind, text: short(text), detail: short(detail) });
  switch (name) {
    case 'Bash': case 'PowerShell': return say('shell', i.description || tr`Führt einen Befehl aus`, i.command);
    case 'Read': return say('read', tr`Liest ${file(i.file_path)}`);
    case 'Edit': case 'Write': case 'NotebookEdit': return say('write', `${name === 'Write' ? tr`Schreibt` : tr`Ändert`} ${file(i.file_path ?? i.notebook_path)}`);
    case 'Grep': case 'Glob': return say('read', tr`Durchsucht Dateien`, i.pattern);
    case 'WebSearch': return say('web', tr`Sucht im Internet`, i.query);
    case 'WebFetch': return say('web', tr`Liest ${host(i.url) || tr`eine Webseite`}`);
    case 'Agent': case 'Task': return say('agent', tr`Wartet auf einen Unteragenten`, i.description);
    case 'AskUserQuestion': return say('ask', tr`Fragt dich etwas`, i.questions?.[0]?.question);
    case 'StructuredOutput': return say('write', tr`Fasst das Ergebnis zusammen`);
    case 'ExitPlanMode': return say('ask', tr`Legt dir einen Plan vor`);
    case 'Skill': return say('think', tr`Nutzt den Skill ${i.skill ?? ''}`);
  }
  const mcp = /^mcp__(.+?)__(.+)$/.exec(name); return say('web', mcp ? tr`Nutzt ${mcp[1].replaceAll('_', ' ')}: ${mcp[2].replaceAll('_', ' ')}` : tr`Nutzt ${name}`);
}

/** the last calls and words of a conversation */
export function follow(rows) {
  const open = new Map(); let say = '', last = null, spoke = false, limit = null;
  for (const r of rows) {
    const t = time(r.timestamp); if (t && ['assistant', 'user'].includes(r.type)) last = t;
    if (r.type === 'call-started' && r.toolUseId) { open.set(r.toolUseId, { name: r.name, input: r.input, t }); continue; }
    const c = r.message?.content, blocks = Array.isArray(c) ? c : typeof c === 'string' ? [{ type: 'text', text: c }] : [];
    if (r.type === 'user') { const back = blocks.filter(b => b.type === 'tool_result'); for (const b of back) open.delete(b.tool_use_id); if (!back.length && !r.isMeta) { open.clear(); say = ''; limit = null; } spoke = true; }
    // (stopped by the usage limit: an answer of Claude Code itself, with the time from which it goes on)
    if (r.type === 'assistant') limit = r.apiError === 'usage_limit_reached' ? { t, until: time((r.apiErrorParams?.rate_limit_info?.resetsAt ?? NaN) * 1000) } : null;
    if (r.type === 'assistant') { spoke = true; for (const b of blocks) if (b.type === 'text' && b.text?.trim()) say = b.text; else if (b.type === 'tool_use' && !open.has(b.id)) open.set(b.id, { name: b.name, input: b.input, t }); }
  }
  const calls = [...open.values()], call = calls.at(-1);
  return { spoke, limit, say: short(plain(say), 260), last, doing: call ? { ...inWords(String(call.name), call.input), since: call.t, more: calls.length - 1 } : null };
}

const tails = new Map();
function ending(path, size, bytes) {
  const n = Math.min(size, bytes), b = Buffer.alloc(n), fd = openSync(path, 'r'); let got; try { got = readSync(fd, b, 0, n, size - n); } finally { closeSync(fd); }
  const list = b.toString('utf8', 0, got).split('\n'); if (n < size) list.shift(); // (begins in the middle of a line)
  return follow(list.map(l => safe(() => JSON.parse(l), null)).filter(r => r && typeof r === 'object'));
}
/** transcripts grow to hundreds of megabytes: only the end is read, and only when it changed */
function tail(path) {
  const s = statSync(path), stamp = `${s.mtimeMs}-${s.size}`, hit = tails.get(path); if (hit?.stamp === stamp) return hit.value;
  let value = ending(path, s.size, 1 << 19); if (!value.spoke && s.size > 1 << 19) value = ending(path, s.size, 1 << 22);
  tails.set(path, { stamp, value }); return value;
}

const SERVER = /\b(vite|run dev|run start|http\.server|serve|swa start|func start|tsx watch|--watch)\b|scripts\/demo/i, books = new Map(), FIRST = 1 << 26, PIECE = 1 << 23;
/** what the rows say about commands in the background: begun, ended by themselves (a notice) or stopped by Claude */
export function note(book, r) {
  const t = time(r.timestamp), c = r.message?.content;
  if (r.type === 'assistant') { for (const b of Array.isArray(c) ? c : []) if (b.type === 'tool_use' && b.input?.command) { book.calls.set(b.id, b); if (book.calls.size > 200) book.calls.delete(book.calls.keys().next().value); } return; }
  const begun = r.type === 'user' && r.toolUseResult?.backgroundTaskId;
  if (begun) { const call = book.calls.get((Array.isArray(c) ? c : []).find(b => b.type === 'tool_result')?.tool_use_id), i = call?.input ?? {}; book.open.set(begun, { id: begun, text: short(i.description || tr`Führt einen Befehl aus`), detail: short(i.command), since: t, server: SERVER.test(i.command ?? '') }); }
  if (r.type === 'user' && r.toolUseResult?.task_id && /success/i.test(r.toolUseResult.message ?? '')) book.open.delete(r.toolUseResult.task_id);
  const notice = r.type === 'queue-operation' ? r.content : r.origin?.kind === 'task-notification' ? (typeof c === 'string' ? c : JSON.stringify(c)) : null;
  if (typeof notice === 'string' && /<status>/.test(notice)) for (const m of notice.matchAll(/<task-id>([\w-]+)/g)) book.open.delete(m[1]);
}
/** commands that run on in the background. The transcript only grows, so only what is new is read; of a huge one at first only the last 64 MB */
function background(path, from) {
  const { size } = statSync(path); let book = books.get(path); if (!book || size < book.at) books.set(path, book = { at: Math.max(0, size - FIRST), open: new Map(), calls: new Map() });
  if (size > book.at) {
    const fd = openSync(path, 'r'); let rest = Buffer.alloc(0);
    try {
      while (book.at + rest.length < size) {
        const b = Buffer.alloc(Math.min(PIECE, size - book.at - rest.length)), got = readSync(fd, b, 0, b.length, book.at + rest.length); if (!got) break;
        const all = Buffer.concat([rest, b.subarray(0, got)]), end = all.lastIndexOf(10); if (end < 0) { rest = all; continue; }
        for (const l of all.toString('utf8', 0, end).split('\n')) if (!l.startsWith('{"type":"api-request') && /"backgroundTaskId"|<task-id>|"task_id"|"name":"(Bash|PowerShell)"/.test(l)) { const r = safe(() => JSON.parse(l), null); if (r) note(book, r); }
        book.at += end + 1; rest = all.subarray(end + 1);
      }
    } finally { closeSync(fd); }
  }
  return [...book.open.values()].filter(j => (j.since ?? 0) >= from); // (older ones ended with the earlier run of the session)
}

const places = new Map();
function transcript(home, id) {
  const known = places.get(id); if (known && existsSync(known)) return known;
  const root = join(home, 'projects'), found = safe(() => readdirSync(root), []).map(d => join(root, d, id + '.jsonl')).filter(existsSync).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
  if (found) places.set(id, found); return found ?? null;
}

function subagents(path, from, now) {
  const dir = path.slice(0, -'.jsonl'.length) + '/subagents';
  return safe(() => readdirSync(dir, { recursive: true }), []).filter(f => f.endsWith('.meta.json')).map(f => safe(() => {
    const meta = join(dir, f), s = statSync(meta); if (s.mtimeMs < from) return null; // (left over from before the session was resumed)
    const m = json(meta, null), log = meta.slice(0, -'.meta.json'.length) + '.jsonl', has = existsSync(log); if (!m || m.finished) return null;
    if (now - Math.max(s.mtimeMs, has ? statSync(log).mtimeMs : 0) > SILENCE) return null; // (an aborted one is never marked as finished)
    const { doing, say } = has ? tail(log) : { doing: null, say: '' };
    return { id: basename(f, '.meta.json'), type: short(m.agentType || tr`Unteragent§Name`, 40), task: short(m.description), model: short(m.model, 40), since: s.birthtimeMs || s.mtimeMs, doing, say };
  }, null)).filter(Boolean).sort((a, b) => a.since - b.since);
}

/** Windows gives process ids away again, so the start time has to match too. Asked once per session. */
const checked = new Map();
async function running(list) {
  const there = p => { try { process.kill(p, 0); return true; } catch (e) { return e.code === 'EPERM'; } }, key = s => `${s.pid}-${s.procStart}`, up = list.filter(s => there(s.pid)), fresh = up.filter(s => !checked.has(key(s)));
  for (const k of checked.keys()) if (!up.some(s => key(s) === k)) checked.delete(k);
  if (fresh.length && process.platform === 'win32') {
    let started = null;
    try { const { stdout } = await run('powershell.exe', ['-NoProfile', '-Command', `Get-Process -Id ${fresh.map(s => s.pid).join(',')} -ErrorAction SilentlyContinue | ForEach-Object { '{0} {1}' -f $_.Id, $_.StartTime.ToFileTime() }`], { windowsHide: true, timeout: 20000 }); started = new Map(stdout.trim().split(/\r?\n/).map(l => l.split(' '))); } catch { /* then the id has to do */ }
    for (const s of fresh) { const t = started?.get(String(s.pid)); checked.set(key(s), !t || !s.procStart || Math.abs(Number(t) - Number(s.procStart)) < 1e7); }
  }
  return up.filter(s => checked.get(key(s)) !== false);
}

const WEEK = 168 * HOUR;
/** would the limit hold if it went on like the average of this window so far? */
export function pace(used, reset, length, at) {
  const from = reset - length, gone = at - from; if (!(used >= 1) || gone < length * 0.05) return null;
  return { out: used >= 100 ? at : from + (gone * 100) / used };
}
function limits(dir, now) {
  const u = json(join(dir, 'usage.json'), null), at = time(u?.fetched_at); if (!u || !at) return null;
  const row = (name, l, length) => { const reset = time(l?.resets_at), used = l?.used_pct; if (typeof used !== 'number' || !reset) return null; const seen = time(l.fetched_at) ?? at, p = pace(used, reset, length, seen); return { name, used, reset, over: reset <= now, out: p && p.out < reset ? p.out : null, sure: !!p }; };
  return { at, old: now - at > HOUR / 4, rows: [row(tr`5 Stunden`, u.five_hour, 5 * HOUR), row(tr`Woche`, u.seven_day, WEEK), ...(Array.isArray(u.scoped) ? u.scoped : []).map(s => row(tr`Woche, ${short(s?.label, 30)}`, s, WEEK))].filter(Boolean) };
}

export async function claude({ home = HOME, usage = USAGE, now = Date.now(), alive = running, live = () => null } = {}) {
  const dir = join(home, 'sessions'), names = safe(() => readdirSync(dir), null), read = (names ?? []).filter(f => /^\d+\.json$/.test(f)).map(f => safe(() => json(join(dir, f), null), null)).filter(s => s && Number.isInteger(s.pid) && s.pid > 0);
  // (a conversation resumed in a second terminal is two processes on one transcript: the one that moved last is the one in use)
  const moved = s => time(s.statusUpdatedAt) ?? time(s.startedAt) ?? 0, one = new Map();
  for (const s of await alive(read)) { const k = UUID.test(s.sessionId ?? '') ? s.sessionId : s.pid, was = one.get(k); if (!was || moved(s) > moved(was)) one.set(k, { ...s, twice: (was?.twice ?? 0) + (was ? 1 : 0) }); else was.twice = (was.twice ?? 0) + 1; }
  const sessions = [...one.values()].map(s => {
    const id = UUID.test(s.sessionId ?? '') ? s.sessionId : null, path = id && transcript(home, id), from = time(s.startedAt) ?? 0, status = STATES[s.status] ?? 'unknown', t = (path && safe(() => tail(path), null)) || { say: '', last: null, doing: null }, l = path ? null : live(s.pid, from); // (started by an agent: no transcript, but the agent tells)
    const agents = path ? subagents(path, from, now) : [], jobs = path ? safe(() => background(path, from), []) : [];
    return { id: id ?? String(s.pid), name: short(s.name || tr`Ohne Namen`, 90), project: file(s.cwd) || '?', folder: short(s.cwd, 200), background: s.kind != null && s.kind !== 'interactive', twice: s.twice > 0, status, permission: s.waitingFor === 'permission prompt', since: time(s.statusUpdatedAt), last: Math.max(t.last ?? 0, time(s.statusUpdatedAt) ?? 0) || from || null, doing: status === 'idle' ? null : (l ?? t).doing, say: (l ?? t).say, limit: status === 'idle' && t.limit ? { until: t.limit.until, free: t.limit.until != null && t.limit.until <= now } : null, agents, jobs, agent: l && { id: l.agent, step: l.step, round: l.round, text: short(l.text), recent: l.recent, calls: l.calls, changed: l.changed } };
  }).sort((a, b) => (b.last ?? 0) - (a.last ?? 0));
  return { now, found: names !== null, sessions, limits: safe(() => limits(usage, now), null) };
}
