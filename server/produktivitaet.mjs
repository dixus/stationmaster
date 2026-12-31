// What the user gets done, as numbers that last: merged work from Git and their own hours from the messages they write to Claude Code.
// Kept are only days, times, projects and line counts, never a text. The rules and the assumptions behind them are in messung.json.
// Whose work it is and which projects there are belongs to the person: daten/messung.json (autor, seit, einzeln, repos) and daten/zuordnung.json, both may be missing.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { DATA, NAME, REPOS } from './ort.mjs';

const run = promisify(execFile), DAY = 86400000, FILE = join(DATA, 'produktivitaet.json'), HOME = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), VERSION = 5;
const own = f => { try { return JSON.parse(readFileSync(join(DATA, f), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') console.error(`${f}: ${e.message}`); return {}; } };
export const RULES = { autor: NAME, seit: '2026-01-01', ordner: REPOS, einzeln: [], repos: [], ...JSON.parse(readFileSync(join(import.meta.dirname, 'messung.json'), 'utf8')), ...own('messung.json') };
// commits that are the user's although another name is on them: an automation merged their pull requests for a while
const OTHERS = own('zuordnung.json');
const dayOf = t => new Date(t).toLocaleDateString('sv-SE');

/** which trade a file belongs to; null: made by a program, does not count */
export function tradeOf(path, repo, rules = RULES) {
  if (new RegExp(rules.ausgelassen).test(path)) return null;
  // (what is a test stays a test, whatever folder it is in)
  const [tests, ...rest] = rules.allgemein; return [tests, ...(repo.regeln ?? []), ...rest].find(([re]) => new RegExp(re).test(path))[1];
}
/** the working time a piece of work stands for: grows with the root, so that ten times the lines are not ten times the work */
export const daysFor = (lines, rules = RULES) => Math.min(rules.hoechstensTageJePaket, Math.sqrt(lines / rules.zeilenJePersonentag));

/** the new path of a moved file */
const pathOf = name => name.replace(/\{.*? => (.*?)\}/, '$1').replace(/^.* => /, '').replace('//', '/');
/** git log --numstat to pieces of work: one per day and trade */
export function pieces(log, repo, rules = RULES) {
  const by = new Map(), commits = {}; let day = null;
  for (const l of log.split('\n')) {
    if (l[0] === '@') { day = l.slice(1, 11); commits[day] = (commits[day] ?? 0) + 1; continue; }
    const [a, r, name] = l.split('\t'); if (!day || !name || a === '-') continue;
    const trade = tradeOf(pathOf(name), repo, rules); if (!trade) continue;
    const n = Math.min(rules.hoechstensZeilenJeDatei, Number(a) + Number(r)); if (n) by.set(`${day}|${trade}`, (by.get(`${day}|${trade}`) ?? 0) + n);
  }
  return { work: [...by].map(([k, lines]) => { const [d, g] = k.split('|'); return { d, g, lines }; }), commits };
}
/** finished code: no tests, no texts, nothing copied from the Claude setup */
function codeOf(repo, rules) {
  const { code, ohne, extra } = rules.neubau, isCode = new RegExp(code), out = new RegExp(ohne);
  return path => { if (!isCode.test(path) || out.test(path)) return false; const trade = tradeOf(path, repo, rules); return !!trade && trade !== 'test' && !extra.includes(trade); };
}
/** git grep --count to the code of a new project */
export function stock(counts, repo, rules = RULES) {
  const counted = codeOf(repo, rules); let n = 0; for (const l of counts.split('\n')) { const m = /^[^:]+:(.*):(\d+)$/.exec(l); if (m && counted(m[1])) n += Number(m[2]); } return n;
}
/** git log --numstat to the user's own part of a project that others wrote too: added minus deleted, less the usual share of comments and empty lines */
export function ownPart(log, repo, rules = RULES) {
  const counted = codeOf(repo, rules); let n = 0;
  for (const l of log.split('\n')) { const [a, r, name] = l.split('\t'); if (l[0] !== '@' && name && a !== '-' && counted(pathOf(name))) n += Number(a) - Number(r); }
  return Math.max(0, Math.round(n * rules.neubau.codeJeZeile));
}
/** what a new project would have taken one person by hand, in days; texts and videos come on top, a year of development has none */
export const byHand = (code, work, rules = RULES) => (code * rules.neubau.noetigerAnteil * rules.neubau.tageJePersonenjahr) / rules.neubau.zeilenJePersonenjahr + work.filter(w => rules.neubau.extra.includes(w.g)).reduce((n, w) => n + daysFor(w.lines, rules), 0);
async function fromGit(repo, old) {
  const dir = join(RULES.ordner, repo.name); if (!existsSync(join(dir, '.git'))) return old ?? null;
  const git = async (...a) => (await run('git', ['-C', dir, ...a], { windowsHide: true, maxBuffer: 1 << 28, timeout: 120000 })).stdout.trim();
  const branch = await git('symbolic-ref', '-q', '--short', 'refs/remotes/origin/HEAD').catch(() => git('branch', '--show-current')), stamp = `${await git('rev-parse', branch)} ${createHash('sha256').update(JSON.stringify([VERSION, repo, OTHERS[repo.name], RULES.autor, RULES.allgemein, RULES.ausgelassen, RULES.seit, RULES.hoechstensZeilenJeDatei, RULES.neubau])).digest('hex').slice(0, 12)}`;
  if (old?.stamp === stamp) return old;
  const numbers = ['--numstat', '--format=@%ad', '--date=format:%Y-%m-%d'], who = [`--author=${RULES.autor}`, `--since=${RULES.seit}`], others = OTHERS[repo.name] ?? [];
  const log = [await git('log', branch, '--no-merges', ...who, ...numbers), others.length ? await git('log', '--no-walk', '--first-parent', '-m', ...numbers, ...others) : ''].join('\n');
  // (their time shows on the branches: in the main branch a pull request is one commit)
  const times = [...new Set((await git('log', '--all', '--no-merges', ...who, '--format=%at')).split('\n').filter(Boolean).map(Number))].sort((a, b) => a - b);
  // (lines that are empty or only a comment do not count)
  const code = repo.neu ? stock(await git('grep', '-I', '-c', '-v', '-E', '^[[:space:]]*(//|/?\\*|<!--|#|$)', branch, '--'), repo) : repo.anteil ? ownPart(log, repo) : null;
  return { stamp, code, times, ...pieces(log, repo) };
}

/** when the user wrote a message themselves; reads on from where it stopped */
export async function messages(file, from = 0) {
  const out = []; let rest = Buffer.alloc(0), at = from;
  for await (const chunk of createReadStream(file, { start: from, highWaterMark: 1 << 22 })) {
    const b = rest.length ? Buffer.concat([rest, chunk]) : chunk, end = b.lastIndexOf(10); if (end < 0) { rest = b; continue; }
    for (let i = b.indexOf('"origin":{"kind":"human"}'); i >= 0 && i < end;) {
      const a = b.lastIndexOf(10, i) + 1, e = b.indexOf(10, i); try { const r = JSON.parse(b.toString('utf8', a, e)), t = Date.parse(r.timestamp); if (r.type === 'user' && !r.isSidechain && !r.isMeta && /^claude-(vscode|desktop)$|^cli$/.test(r.entrypoint ?? '') && t) out.push(t); } catch { /* not a line of ours */ }
      i = b.indexOf('"origin":{"kind":"human"}', e);
    }
    at += end + 1; rest = Buffer.from(b.subarray(end + 1));
  }
  return { times: out, at };
}
async function fromClaude(old, home) {
  const root = join(home, 'projects'), files = { ...old.files }, seen = new Map(old.times.map(x => [x[0], x])), repos = RULES.repos.map(r => [new RegExp(r.sitzung, 'i'), r.bereich]); let dirs = []; try { dirs = readdirSync(root); } catch { /* no Claude Code here */ }
  for (const d of dirs) {
    if (/-Temp-/i.test(d)) continue; const area = repos.find(([re]) => re.test(d))?.[1] ?? 'Sonstiges';
    for (const f of readdirSync(join(root, d)).filter(f => f.endsWith('.jsonl'))) {
      const key = `${d}/${f}`, path = join(root, d, f); let size; try { size = statSync(path).size; } catch { continue; } const was = files[key] ?? 0; if (size === was) continue;
      try { const { times, at } = await messages(path, size < was ? 0 : was); files[key] = at; for (const t of times) if (!seen.has(t)) seen.set(t, [t, area]); } catch (e) { console.error(`${key}: ${e.message}`); }
    }
  }
  return { files, times: [...seen.values()].sort((a, b) => a[0] - b[0]) };
}
/** hours at work: messages close together are one stretch, a single one counts a little */
export function hours(times, rules = RULES) {
  const by = {}; let before = 0;
  for (const [t, area] of times) { const gap = (t - before) / 60000, d = dayOf(t); (by[d] ??= {})[area] = (by[d][area] ?? 0) + (gap < rules.pauseMinuten ? gap : rules.einzelnMinuten) / 60; before = t; }
  return Object.entries(by).flatMap(([d, areas]) => Object.entries(areas).map(([b, h]) => ({ d, b, h: Math.round(h * 100) / 100 })));
}

let store = null, busy = null, at = 0;
const load = () => (store ??= (() => { try { return JSON.parse(readFileSync(FILE, 'utf8')); } catch { return { repos: {}, files: {}, times: [], from: null }; } })());
export function collect(home = HOME) {
  return busy ??= (async () => {
    const old = load(), repos = {};
    try {
      for (const r of RULES.repos) try { repos[r.name] = await fromGit(r, old.repos[r.name]); } catch (e) { repos[r.name] = old.repos[r.name] ?? null; console.error(`${r.name}: ${e.message.split('\n')[0]}`); }
      // (Claude Code deletes transcripts after 30 days, so everything before the first look has holes)
      store = { repos, ...(await fromClaude(old, home)), from: old.from ?? dayOf(Date.now() - 28 * DAY) }; at = Date.now();
      mkdirSync(DATA, { recursive: true }); writeFileSync(FILE + '.neu', JSON.stringify(store)); renameSync(FILE + '.neu', FILE);
    } finally { busy = null; }
  })();
}
export async function productivity() {
  const s = load(), first = !Object.keys(s.repos).length; if (first) await collect(); else if (Date.now() - at > 600000) collect().catch(e => console.error(e));
  const { repos, times, from } = load(), known = RULES.repos.filter(r => repos[r.name]);
  return { at: at || statSync(FILE).mtimeMs, since: RULES.seit, from, trades: RULES.gebiete, areas: [...new Set(RULES.repos.map(r => r.bereich))], rules: { day: RULES.zeilenJePersonentag, cap: RULES.hoechstensTageJePaket, span: RULES.spanne, pause: RULES.pauseMinuten, year: RULES.neubau.tageJePersonenjahr, lines: RULES.neubau.zeilenJePersonenjahr, needed: RULES.neubau.noetigerAnteil, gap: RULES.neubau.pauseMinuten, start: RULES.neubau.anlaufMinuten, share: RULES.neubau.codeJeZeile },
    built: known.filter(r => (r.neu || r.anteil) && repos[r.name].code).map(r => ({ name: r.neu ?? r.anteil, part: !r.neu, b: r.bereich, code: repos[r.name].code, hand: Math.round(byHand(repos[r.name].code, repos[r.name].work) * 10) / 10, times: repos[r.name].times })),
    work: known.flatMap(r => repos[r.name].work.map(w => ({ d: w.d, b: r.bereich, g: w.g, n: Math.round(daysFor(w.lines) * 1000) / 1000 }))), commits: known.flatMap(r => Object.entries(repos[r.name].commits).map(([d, n]) => ({ d, b: r.bereich, n }))), hours: hours(times), repos: known.length };
}
/** once an hour, so that nothing is lost when Claude Code tidies up */
export function gather() { const go = () => collect().catch(e => console.error(e)); setTimeout(go, 20000).unref(); setInterval(go, 3600000).unref(); }
