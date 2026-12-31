// Where the memory reads: conversations with Claude Code, Claude's notes, the user's repositories, the Planner and the reports of the agents. Reads only; passwords are made unreadable on the way in.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { read } from '../fragen/gespraeche.mjs';
import { hide } from '../server/claude.mjs';
import { PLACE } from '../server/aufgaben.mjs';
import { DATA, profiles, REPOS as CLONES, runDir, SETTINGS } from '../server/ort.mjs';
import { closed, digest, drop, find, grow, keys, open, put } from './speicher.mjs';
import { sent, signedIn } from './post.mjs';
import { tr } from '../server/worte.mjs';

const HOME = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), REPOS = process.env.ZENTRALE_REPOS ?? CLONES;
/** the repositories it reads, and under which project a folder of Claude Code is filed: both from the settings ("gedaechtnis"). null: not set, then it must not read, because excluded projects are known by these names */
const MEMORY = SETTINGS.memory, limit = now => now - SETTINGS.months * 30 * 86400000, simple = s => s.replace(/[^a-z0-9]/gi, '-').toLowerCase();
export const READS = MEMORY?.repos ?? [];
export function ready() { if (!MEMORY) throw new Error(tr`In einstellungen.json fehlt „gedaechtnis“, oder es stimmt nicht. Ohne die Namen der Projekte liest das Gedächtnis nichts, sonst könnte Ausgeschlossenes hineinkommen.`); }
/** the folder names of Claude Code → the project. Working copies of a ticket ("Shop-wt-*") belong to their repository; "*" as project: what follows the beginning */
export function place(folder) {
  const s = folder.replace(/^[a-z]--(Repos-)?/i, ''), low = s.toLowerCase();
  for (const [k, project] of MEMORY?.folders ?? []) { const head = k.replace(/\*$/, ''); if (k.endsWith('*') ? low.startsWith(head.toLowerCase()) : low === k.toLowerCase()) return project === '*' ? s.slice(head.length) : project; }
  return READS.find(r => simple(r) === low) ?? (/^Users-/i.test(s) ? 'Allgemein' : s);
}
const list = (dir, fits = () => true) => { try { return readdirSync(dir).filter(fits); } catch { return []; } };
/** how Claude Code names the folder of a path */
const named = path => path.replace(/[^a-z0-9]/gi, '-').toLowerCase(), WORK = named(DATA);
const folders = home => list(join(home, 'projects'), d => !/-Temp-|-daten-/i.test(d) && !d.toLowerCase().startsWith(WORK)); // (Temp and the folders the agents work in are none of the user's)

/** → how many conversations have something new */
export async function conversations(home = HOME) {
  const no = closed(); let n = 0;
  for (const d of folders(home)) for (const f of list(join(home, 'projects', d), f => f.endsWith('.jsonl'))) {
    const key = `${d}/${f}`, file = join(home, 'projects', d, f); if (no(key, place(d))) continue;
    try {
      const was = find(key), { size } = statSync(file), shorter = !!was && size < was.at, from = shorter ? 0 : (was?.at ?? 0); if (size === from) continue;
      const { rows, at } = await read(file, from), names = rows.filter(r => r.name), name = names.findLast(r => r.own) ?? names.at(-1), said = rows.filter(r => r.text);
      // (a transcript that became shorter was rewritten. What was said before is kept if nothing readable is left)
      if (shorter && !said.length) continue;
      if (at !== from && grow({ key, place: place(d), title: name?.name, own: !!name?.own, from, at, rows: said, fresh: shorter })) n++;
    } catch (e) { console.error(`${key}: ${e.message}`); }
  }
  return n;
}
/** what Claude has written down about the user's projects */
export function notes(home = HOME) {
  let n = 0;
  for (const d of folders(home)) { const dir = join(home, 'projects', d, 'memory'), here = new Set(), where = place(d);
    for (const f of list(dir, f => f.endsWith('.md') && f !== 'MEMORY.md')) { const key = `notiz:${d}/${f}`, file = join(dir, f), text = hide(readFileSync(file, 'utf8')); here.add(key); if (put({ kind: 'notiz', key, place: where, title: /^description:\s*(.+)$/m.exec(text)?.[1].replace(/^["']|["']$/g, '').slice(0, 160) ?? f.slice(0, -3), t: Math.round(statSync(file).mtimeMs), text: text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '') })) n++; }
    for (const k of keys('notiz', where)) if (k.startsWith(`notiz:${d}/`) && !here.has(k)) drop(k); }
  return n;
}
/** done and open tasks with their notes; they stay when they disappear from the Planner */
export const tasks = all => all.filter(t => put({ kind: 'aufgabe', key: `aufgabe:${t.id}`, place: PLACE, title: hide(t.title), t: t.closed ?? t.made, text: hide(`${t.done ? tr`Erledigt am ${new Date(t.closed).toLocaleDateString('sv-SE')}` : tr`Offen, Spalte ${t.bucket}`}: ${t.title}${t.note ? `\n${t.note}` : ''}`) })).length;

/** the mail the person sent, only the own text. The first time the last `first` days, then what is new. → how many, null: no mail here. `read` can be replaced for tests */
export async function mails(first = 90, read = sent, now = Date.now()) {
  if (read === sent && !signedIn()) return null; const no = closed(); if (no('', 'Post')) return 0;
  const last = open().prepare("SELECT max(t) AS t FROM doc WHERE kind = 'mail'").get().t; let n = 0;
  // (an hour back: a mail can turn up in the folder a little late)
  for (const m of (await read(last ? last - 3600000 : Math.max(now - first * 86400000, limit(now)))).reverse()) { const key = `mail:${m.id}`; if (!m.text || find(key) || no(key, 'Post')) continue; const to = [...m.to, ...m.cc].slice(0, 6).join(', '); if (put({ kind: 'mail', key, place: 'Post', title: hide(`${m.subject || tr`Ohne Betreff`}${to ? tr` (an ${to})` : ''}`).slice(0, 240), t: m.t, text: hide(m.text) })) n++; }
  return n;
}

const git = (dir, ...args) => execFileSync('git', ['-c', 'core.quotepath=false', '-C', dir, ...args], { encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true, timeout: 60000, stdio: ['ignore', 'pipe', 'ignore'] });
/** texts that tell nothing about the user's work: instructions for tools, foreign packages, the English copy of a German text */
export const DULL = /(^|\/)(node_modules|vendor|dist|\.claude\/(skills|agents|commands|plugins|worktrees)|\.github)\/|(^|\/)en\/|-en\.md$|(^|\/)(LICENSE|CODE_OF_CONDUCT)/i;
/** the documents (Markdown under Git) and the commit messages of a repository */
export function repository(name, root = REPOS) {
  const dir = join(root, name), no = closed(); if (no('', name)) return 0; let n = 0, all; try { all = git(dir, 'ls-files', '-z', '*.md').split('\0').filter(f => f && !DULL.test(f)); } catch { return 0; }
  // (the date of a file on disk only tells when it was checked out)
  let dates; const changed = f => { if (!dates) { dates = new Map(); let t = 0; try { for (const l of git(dir, 'log', '--format=%x1e%at', '--name-only', '--', '*.md').split('\n')) if (l[0] === '\x1e') t = Number(l.slice(1)) * 1000; else if (l && !dates.has(l)) dates.set(l, t); } catch { /* no commit yet */ } } return dates.get(f); };
  const here = new Set();
  for (const f of all) { const key = `dokument:${name}/${f}`; here.add(key); if (no(key, name)) continue; try { const file = join(dir, f), s = statSync(file); if (s.size > 400000) continue; const text = hide(readFileSync(file, 'utf8')); const title = `${/^#\s+(.+)$/m.exec(text)?.[1].trim().slice(0, 120) ?? basename(f)} (${f})`; if (text.trim() && find(key)?.hash !== digest(`${title}\n${text}`) && put({ kind: 'dokument', key, place: name, title, t: changed(f) ?? Math.round(s.mtimeMs), text })) n++; } catch { /* listed, but not there right now */ here.delete(key); } }
  for (const k of keys('dokument', name)) if (!here.has(k)) drop(k);
  const known = new Set(keys('commit', name)); let log = ''; try { log = git(dir, 'log', '--no-merges', '--format=%H%x1f%at%x1f%an%x1f%s%x1f%b%x1e'); } catch { /* no commit yet */ }
  for (const line of log.split('\x1e')) { const [id, at, who, subject, body] = line.trim().split('\x1f'); if (!subject) continue; const key = `commit:${name}/${id}`; if (known.has(key) || no(key, name)) continue; const more = body.replace(/^(Co-Authored-By|Signed-off-by|🤖 Generated).*$/gim, '').trim(); if (put({ kind: 'commit', key, place: name, title: `Commit ${id.slice(0, 8)}`, t: Number(at) * 1000, text: hide(`${who}: ${subject}${more ? `\n${more}` : ''}`) })) n++; }
  return n;
}
/** what the agents reported. Not "Frag mich" and the watchers: they only repeat what stands elsewhere */
export function reports(all = profiles()) {
  let n = 0;
  for (const p of all.filter(p => !/^zentrale-/.test(p.id))) { const dir = runDir(p); if (!dir) continue;
    // (two agents can share a folder: the key is the folder)
    for (const f of list(dir, f => f.endsWith('.json'))) try { const key = `bericht:${basename(dirname(dir))}/${f.slice(0, -5)}`; if (find(key)) continue; const r = JSON.parse(readFileSync(join(dir, f), 'utf8')); if (!r.end || r.outcome === 'empty') continue; const text = hide([r.title, r.text, typeof r.result === 'string' ? r.result : ''].filter(Boolean).join('\n')); if (text.length > 60 && !/^Probelauf/.test(r.title ?? '') && put({ kind: 'bericht', key, place: p.group, title: `${p.name}, ${p.group}`, t: Date.parse(r.start), text })) n++; } catch { /* being written */ } }
  return n;
}
