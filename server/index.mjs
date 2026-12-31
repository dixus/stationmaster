// Stationmaster: shows and controls all scheduled agents of this computer. Listens on 127.0.0.1 only.
// Changes go through POST /api/act alone, from this page alone: right origin, JSON, and the key that only this page can read.
import { execFile, spawn } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { heard } from '../runner/live.mjs';
import { act, Refused } from './aktionen.mjs';
import { claude } from './claude.mjs';
import { essence } from './dash.mjs';
import { dictate, HEARS, MOST, Unheard } from './diktat.mjs';
import { devops, inReview } from './devops.mjs';
import { offered } from './files.mjs';
import { readAnswers } from './fragen.mjs';
import { placeFor, places, readPlan, today } from './heute.mjs';
import { done, judged, readVerdicts } from '../tickets/urteile.mjs';
import { REPOS } from '../tickets/repos.mjs';
import { load, record } from './last.mjs';
import { Invalid } from './neu.mjs';
import { view as trial } from './probe.mjs';
import { COLUMNS, planner } from './aufgaben.mjs';
import { openDoor } from './telefon.mjs';
import { begun } from '../wissen/begonnen.mjs';
import { MAIL, ON } from './ort.mjs';
import { modules } from './module.mjs';
import { sending } from './senden.mjs';
import { settledSince, waiting } from '../wissen/eingang.mjs';
import { openChats } from '../wissen/offen.mjs';
import { finishedSince } from '../wissen/erledigt.mjs';
import { gather, productivity } from './produktivitaet.mjs';
import { buildState, profiles, promptsOf, runOf } from './state.mjs';
import { view } from './waechter.mjs';
import { ARTS, ideas, NOWHERE, projects } from '../wissen/ideen.mjs';
import { facts, KINDS, review, taskHints } from '../wissen/fakten.mjs';
import { numbers } from '../wissen/speicher.mjs';
import { LANG, tr } from '../public/sprache.js';

const PORT = Number(process.env.PORT ?? 4820), FRESH = 15000, KEEP = 8 * 86400000, root = import.meta.dirname, run = promisify(execFile), KEY = randomBytes(24).toString('hex');
// (agenten.localhost: the address before the project had its name)
const HOSTS = [`stationmaster.localhost:${PORT}`, `agenten.localhost:${PORT}`, `127.0.0.1:${PORT}`, `localhost:${PORT}`];
const win = { tasks: [], events: [], last: 0, at: 0, error: null, logError: null }; let reading = null;

/** asks Windows only while somebody is looking */
function refresh() {
  return reading ??= (async () => {
    try {
      const { stdout } = await run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(root, 'windows.ps1'), '-Names', profiles().map(p => p.task).join('|'), '-SinceRecord', String(win.last)], { windowsHide: true, maxBuffer: 1 << 27, timeout: 90000 });
      const r = JSON.parse(stdout);
      win.events = [...win.events, ...r.events.filter(Boolean)].filter(e => Date.parse(e.t) > Date.now() - KEEP);
      Object.assign(win, { tasks: r.tasks, last: r.last, logError: r.logError, error: null, at: Date.now() });
    } catch (e) { win.error = e.message.split('\n')[0]; console.error(e.message); } finally { reading = null; }
  })();
}

const PAGE = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/sprache.js': ['sprache.js', 'text/javascript'], '/sprachen/en.js': ['sprachen/en.js', 'text/javascript'], '/dash.js': ['dash.js', 'text/javascript'], '/claude.js': ['claude.js', 'text/javascript'], '/auge.js': ['auge.js', 'text/javascript'], '/heute.js': ['heute.js', 'text/javascript'], '/karte.js': ['karte.js', 'text/javascript'], '/diktat.js': ['diktat.js', 'text/javascript'], '/module.js': ['module.js', 'text/javascript'], '/neu.js': ['neu.js', 'text/javascript'], '/produktiv.js': ['produktiv.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'], '/icon.svg': ['icon.svg', 'image/svg+xml'], '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'] };
/** a file of the page; the HTML is told the language */
const asset = ([name, type]) => { const body = readFileSync(join(root, '../public', name)); return type === 'text/html' ? body.toString('utf8').replace('<html lang="de">', `<html lang="${LANG}">`) : body; };
const HEAD = { 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'" };
const send = (res, code, type, body) => { res.writeHead(code, { ...HEAD, 'Content-Type': type + '; charset=utf-8' }); res.end(body); };

/** the dashboard: the computer is measured anew each time, the rest every few seconds, Planner, tickets and memory every five minutes and never waited for */
const SLOW = 5 * 60000, QUICK = 3000, kept = (ms, make) => { let at = 0, value = null, making = null; return () => (Date.now() - at < ms && value ? value : making ??= Promise.resolve().then(make).then(v => { value = v; at = Date.now(); return v; }).finally(() => { making = null; })); };
let slow = { at: 0, data: {} }, slowing = null;
function slowly() {
  if (Date.now() - slow.at > SLOW) slowing ??= Promise.all([planner(), devops()]).then(([p, d]) => { const talks = numbers().places.filter(x => x.kind === 'gespraech').reduce((t, x) => t + x.n, 0); slow = { at: Date.now(), data: { tasks: p.error && !p.tasks.length ? null : p.tasks, tickets: d.error && !d.at ? null : d.tickets.length, pulls: d.error && !d.at ? null : d.pulls.length, talks, review: review().ids.length } }; }).catch(e => { console.error(e.message); slow = { ...slow, at: Date.now() }; }).finally(() => { slowing = null; });
  return slow.data;
}
const shown = kept(QUICK, async () => { if (Date.now() - win.at > FRESH) { const p = refresh(); if (!win.at) await p; } return buildState(win); }), talking = kept(QUICK, () => claude({ live: heard }).catch(() => null));
async function dash() { const [state, last, talk] = await Promise.all([shown(), load('live'), talking()]); return essence({ on: ON, state, load: last, talk, slow: slowly() }, Date.now()); }
/** what a paired telephone may see: the dashboard, its numbers, nothing else */
const PHONE = { '/': ['telefon.html', 'text/html'], '/telefon.js': ['telefon.js', 'text/javascript'], '/sprache.js': PAGE['/sprache.js'], '/sprachen/en.js': PAGE['/sprachen/en.js'], '/dash.js': ['dash.js', 'text/javascript'], '/claude.js': ['claude.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'], '/icon.svg': ['icon.svg', 'image/svg+xml'], '/manifest.webmanifest': PAGE['/manifest.webmanifest'] };
const door = openDoor({ port: Number(process.env.ZENTRALE_TELEFON ?? PORT + 1), serve: async path => (PHONE[path] ? { type: PHONE[path][1], body: asset(PHONE[path]) } : path === '/api/dash' ? { type: 'application/json', body: JSON.stringify(await dash()) } : null) });

function media(req, res, file) {
  const size = statSync(file).size, type = file.endsWith('.mp4') ? 'video/mp4' : file.endsWith('.png') ? 'image/png' : 'image/jpeg', m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
  const start = m ? Number(m[1]) : 0, end = m?.[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
  res.writeHead(m ? 206 : 200, { ...HEAD, 'Cache-Control': 'private, max-age=60', 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, ...(m ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}) });
  const s = createReadStream(file, { start, end }); s.on('error', () => res.destroy()); res.on('close', () => s.destroy()); s.pipe(res);
}

/** these change nothing that Windows knows about */
/** a task that a sent mail probably settles carries the hint */
/** every order for Claude Code with the repository it most likely goes to */
const placed = (plan, begun) => { if (!plan) return plan; const v = readVerdicts(), at = f => (f?.help?.kind === 'code' ? { ...taken(f, f.key, begun), place: placeFor(f, f.url ? v[f.key.slice(1)]?.repo : null) ?? (f.url ? Object.values(REPOS).find(r => r.standard)?.name ?? null : null) } : f); return { ...plan, focus: plan.focus.map(at), small: at(plan.small) }; };
const hintedTasks = p => { const hints = taskHints(); return hints.size ? { ...p, tasks: p.tasks.map(t => (hints.has(t.id) ? { ...t, hint: hints.get(t.id) } : t)) } : p; };
/** what is open right now, as far as it was read after the plan was made */
const openNow = (p, d, made = readPlan()?.made ?? 0) => ({ tasks: !p.error && p.at > made ? new Set(p.tasks.map(t => t.id)) : null, tickets: !d.error && d.at > made ? new Set(d.tickets.map(t => t.id)) : null, waiting: new Map(d.tickets.filter(inReview).map(t => [t.id, t.pull])) });
/** the conversation that already works on a ticket or an order of the day */
const taken = (x, key, at) => { const b = x && at(key); return b ? { ...x, begun: b } : x; };
const QUIET = ['restart', 'folder', 'try', 'tryStop', 'mailWrite', 'mailTask', 'mailDone', 'mailOpen', 'mailNever', 'mailSend', 'send', 'people', 'dayDone', 'notDone', 'chatDone', 'chatOpen', 'taskAdd', 'taskOpen', 'factWrong', 'factStill', 'factDone', 'factUndo', 'jot', 'jotAgain', 'jotSort', 'jotTask', 'jotReject', 'jotReopen', 'jotErase', 'draft', 'done', 'move', 'skip', 'plan', 'help', 'question', 'close', 'answer', 'idea', 'forget', 'exclude', 'admit', 'phonePair', 'phoneDrop'];
const sameKey = k => { const a = Buffer.from(String(k ?? '')), b = Buffer.from(KEY); return a.length === b.length && timingSafeEqual(a, b); };
const ours = (req, type) => req.headers.origin === `http://${req.headers.host}` && (req.headers['content-type'] ?? '').split(';')[0].trim() === type && sameKey(req.headers['x-zentrale']);
/** a recording comes in, words go out; nothing is kept */
async function spoken(req, res) {
  if (!ours(req, 'application/octet-stream')) return send(res, 403, 'text/plain', tr`Nur von der Seite von Stationmaster aus. Bitte neu laden.`);
  let size = 0; const parts = []; for await (const c of req) { size += c.length; if (size > MOST) return send(res, 413, 'text/plain', tr`Die Aufnahme ist zu lang.`); parts.push(c); }
  try { send(res, 200, 'application/json', JSON.stringify({ text: await dictate(Buffer.concat(parts)) })); } catch (e) { if (!(e instanceof Unheard)) throw e; send(res, 409, 'text/plain', e.message); }
}
/** a helper waits until this process is gone and starts the server anew */
function restart() { const p = spawn(process.execPath, [join(root, 'neustart.mjs'), String(process.pid)], { detached: true, windowsHide: true, stdio: 'ignore' }); p.on('error', e => console.error(e.message)); p.on('spawn', () => { p.unref(); setTimeout(() => process.exit(0), 300); }); }
async function change(req, res) {
  if (!ours(req, 'application/json')) return send(res, 403, 'text/plain', tr`Nur von der Seite von Stationmaster aus. Bitte neu laden.`);
  let size = 0; const parts = []; for await (const c of req) { size += c.length; if (size > 100000) return send(res, 413, 'text/plain', tr`Zu groß.`); parts.push(c); }
  let b; try { b = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { return send(res, 400, 'text/plain', tr`Nicht lesbar.`); }
  if (!win.at) await refresh();
  try { const out = await act(b ?? {}, buildState(win)); if (!QUIET.includes(b.do)) { await reading; await refresh(); } send(res, 200, 'application/json', JSON.stringify(out)); if (out.restart) restart(); }
  catch (e) { if (!(e instanceof Refused || e instanceof Invalid)) console.error(e); send(res, e instanceof Refused || e instanceof Invalid ? 409 : 500, 'text/plain', e.message); }
}

createServer(async (req, res) => {
  try {
    // (a foreign page must not reach this through a name that points to 127.0.0.1)
    if (!HOSTS.includes(req.headers.host)) return send(res, 403, 'text/plain', tr`Nur lokal.`);
    const { pathname, searchParams } = new URL(req.url, 'http://localhost');
    if (req.method === 'POST' && pathname === '/api/act') return await change(req, res);
    if (req.method === 'POST' && pathname === '/api/diktat') return await spoken(req, res);
    if (req.method !== 'GET') return send(res, 405, 'text/plain', tr`Das geht hier nicht.`);
    if (PAGE[pathname]) return send(res, 200, PAGE[pathname][1], asset(PAGE[pathname]));
    if (pathname === '/api/state') { const old = Date.now() - win.at > FRESH; if (old) { const p = refresh(); if (!win.at) await p; } return send(res, 200, 'application/json', JSON.stringify({ ...buildState(win), key: KEY, hears: HEARS, on: ON })); }
    if (pathname === '/api/dash') return send(res, 200, 'application/json', JSON.stringify(await dash()));
    if (pathname === '/api/module') return send(res, 200, 'application/json', JSON.stringify(await modules(sending().ready)));
    if (pathname === '/api/telefon') return send(res, 200, 'application/json', JSON.stringify(door.view()));
    if (pathname === '/api/last') return send(res, 200, 'application/json', JSON.stringify(await load(searchParams.get('zeit'))));
    if (pathname === '/api/heute') { const [p, d] = await Promise.all([planner(), devops()]), work = begun(); return send(res, 200, 'application/json', JSON.stringify({ plan: placed(today(Date.now(), openNow(p, d)), work), ticked: finishedSince(new Date().setHours(0, 0, 0, 0)), places: places(), sending: sending(), mails: MAIL?.inbox ? waiting() : null, mailsDone: MAIL?.inbox ? settledSince(Date.now() - 7 * 86400000) : [], answers: readAnswers(), jotted: { list: ideas().map(({ key, ...i }) => i), arts: ARTS, places: [NOWHERE, ...projects().map(p => p.place)] }, planner: hintedTasks(p), chats: openChats(), columns: COLUMNS, on: ON, devops: { ...d, tickets: judged(d.tickets).map(t => taken(t, t.id, work)), agent: done() }, review: (({ ids, done }) => ({ left: ids.length, done }))(review()) })); }
    if (pathname === '/api/fakten') return send(res, 200, 'application/json', JSON.stringify({ kinds: KINDS, list: facts(), review: review() }));
    if (pathname === '/api/wissen') return send(res, 200, 'application/json', JSON.stringify(numbers()));
    if (pathname === '/api/probe') return send(res, 200, 'application/json', JSON.stringify(trial()));
    if (pathname === '/api/waechter') return send(res, 200, 'application/json', JSON.stringify(view()));
    if (pathname === '/api/claude') return send(res, 200, 'application/json', JSON.stringify(await claude({ live: heard })));
    if (pathname === '/api/produktivitaet') return send(res, 200, 'application/json', JSON.stringify(await productivity()));
    const prompt = /^\/api\/prompts\/([\w-]+)\/([\w-]+)$/.exec(pathname), file = /^\/media\/([0-9a-f]{24})$/.exec(pathname);
    const past = /^\/api\/run\/([\w-]+)\/([\w-]+)$/.exec(pathname); if (past) { const r = runOf(past[1], past[2]); return r ? send(res, 200, 'application/json', JSON.stringify(r)) : send(res, 404, 'text/plain', tr`Diesen Lauf gibt es nicht mehr.`); }
    if (prompt) { const p = promptsOf(prompt[1], prompt[2]); return p ? send(res, 200, 'application/json', JSON.stringify(p)) : send(res, 404, 'text/plain', tr`Kein Prompt.`); }
    if (file && offered(file[1])) return media(req, res, offered(file[1]));
    send(res, 404, 'text/plain', tr`Nicht gefunden.`);
  } catch (e) { console.error(e); if (!res.headersSent) send(res, 500, 'text/plain', e.message); else res.destroy(); }
}).on('error', e => { console.error(e.code === 'EADDRINUSE' ? tr`Port ${PORT} ist belegt, vermutlich läuft Stationmaster schon.` : e.message); process.exit(1); })
  .listen(PORT, '127.0.0.1', () => { console.log(`Stationmaster: http://stationmaster.localhost:${PORT}`); record(); gather(); door.start(); });
