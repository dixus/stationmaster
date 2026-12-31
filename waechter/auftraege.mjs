// Accepted proposals that Claude implements without a window: the queue, the results, and taking a result over. The user's folder changes only in adopt(), after a click.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { saveJson } from '../runner/bericht.mjs';
import { DATA, gather, ROOT } from '../server/ort.mjs';
import { tr } from '../server/worte.mjs';

export const ID = 'waechter-umsetzer', HOME = join(DATA, ID);
const WISHES = join(HOME, 'wuensche'), RESULTS = join(HOME, 'ergebnisse'), LOST = 2 * 60000, NAME = /^v[a-z0-9]{1,30}$/;
const NODE = { image: 'node:24', compare: 'node' }, HARD = /(^|\/)(plugin\.json|package(-lock)?\.json|\.npmrc|\.env[^/]*|\.git[^/]*|CLAUDE\.md|AGENTS\.md|\.mcp\.json)$|^\.(claude|github|githooks)\/|\.(ps1|cmd|bat|vbs)$/i;
/** the folders it may work for: how to test there, and what no change may touch. Where approvals, rights and this very mechanism are decided, the user has to sit next to it */
const low = s => String(s).replaceAll('\\', '/').toLowerCase();
export function places(plugins = gather().places) {
  const out = { [low(ROOT)]: { kind: { ...NODE, key: 'zentrale', install: 'true', check: 'npm test' }, only: ['.'], guarded: /^(server\/(aktionen|adapter|index|neu|files|uebergabe|ort|feldnamen)\.mjs|tickets\/(container|repos)\.mjs|runner\/(repo|bericht|nacht|plugin|claude)\.mjs|waechter\/|daten\/|einstellungen|settings)/ } };
  // (a plugin says in its plugin.json which folder that is; everything beside it stays untouched)
  for (const p of plugins) out[low(p.root)] ??= { kind: { ...NODE, key: `plugin-${p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, install: p.install, check: p.check }, under: p.under, only: p.only, guarded: { test: f => f.split('/').includes('..') || !f.startsWith(`${p.under}/`) || !!p.more?.test(f) } };
  return out;
}
/** file: the first one of the agent's profile. In a repository of many agents it says whether this one may be changed */
export const place = (folder, file = '', all = places()) => { const k = low(folder), p = Object.hasOwn(all, k) ? all[k] : null; return p?.under && !`${low(file)}/`.startsWith(`${k}/${p.under.toLowerCase()}/`) ? null : p; };
export const forbidden = (p, file) => HARD.test(file) || p.guarded.test(file);

const read = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } }, alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } }, checked = id => { if (!NAME.test(id)) throw new Error(tr`Diesen Auftrag gibt es nicht mehr.`); return id; };
/** what it is at: { id, step }, or null */
export function busy() {
  const lock = join(DATA, 'sperren', ID), dir = join(HOME, 'laeufe'); if (!existsSync(lock) || !alive(Number(readFileSync(lock, 'utf8'))) || !existsSync(dir)) return null;
  const f = readdirSync(dir).filter(f => f.endsWith('.json')).sort().at(-1), r = f && read(join(dir, f)); return r && !r.end ? { id: r.idea ?? null, step: r.current ?? 'start' } : null;
}
/** the orders that wait, the oldest first */
export const queue = () => (existsSync(WISHES) ? readdirSync(WISHES).filter(f => NAME.test(f)).map(id => ({ id, t: statSync(join(WISHES, id)).mtimeMs })).sort((a, b) => a.t - b.t) : []);
export function wish(id) { mkdirSync(WISHES, { recursive: true }); saveJson(join(WISHES, checked(id)), {}); }
export const forget = id => rmSync(join(WISHES, checked(id)), { force: true });
export const result = id => (NAME.test(id) ? read(join(RESULTS, `${id}.json`)) : null);
export function keep(id, r) { mkdirSync(RESULTS, { recursive: true }); saveJson(join(RESULTS, `${checked(id)}.json`), { t: Date.now(), ...r }); }
/** the implementer changed nothing because the code already does it: such an order leaves the page. Every other reason to stop stays there */
/** the record of the run a proposal is about: the one the watcher looked at, or one that the order names. null: none there */
/** the agents of Stationmaster read conversations, mail and tasks: their records, and quotes from them, never go to Claude */
export const inside = p => String(p.agent ?? '').startsWith('zentrale-');
export const quote = p => (inside(p) ? tr`(weggelassen: Protokolle dieses Agenten können private Texte enthalten)` : `„${p.beleg}“`);
export function evidence(dir, p) { if (!dir || inside(p)) return null; for (const id of [p.run, ...(`${p.auftrag ?? ''} ${p.problem ?? ''}`.match(/\b\d{8}-\d{6}-\d+\b/g) ?? [])]) { const f = typeof id === 'string' && /^[\w-]+$/.test(id) ? join(dir, `${id}.json`) : null; if (f && existsSync(f)) return f; } return null; }
export const alreadyFixed = (r, changed) => !r.geschafft && r.schon_behoben === true && !!r.grund?.trim() && !changed.length;
export const drop = id => rmSync(join(RESULTS, `${checked(id)}.json`), { force: true });
/** for the page: waiting, running, ready with the change, or failed. An order that nobody picked up does not wait for ever */
export function progress(id, now = Date.now(), at = busy()) {
  if (at?.id === id) return { state: 'laeuft', step: at.step }; const w = queue().find(w => w.id === id); if (w && (at || now - w.t < LOST)) return { state: 'wartet' }; return result(id);
}

const ENV = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1' };
export function git(cwd, args, { input, fine = [0], raw = false } = {}) { const r = spawnSync('git', args, { cwd, env: ENV, input, encoding: 'utf8', maxBuffer: 1e8, windowsHide: true, timeout: 120000 }); if (!fine.includes(r.status)) throw new Error(`git ${args[0]}: ${(r.stderr || r.stdout || '').trim().slice(-300)}`); return raw ? r : r.stdout.trim(); }
/** an own working copy of the state the user committed last; what is not committed yet is not in it */
export function copy(main, dir = join(HOME, 'code', basename(main))) {
  const at = (args, more) => git(dir, args, more), all = work => { at(['add', '-A']); try { return work(); } finally { at(['reset', '-q']); } };
  return {
    dir,
    fresh() { const base = git(main, ['rev-parse', 'HEAD']); if (!existsSync(dir)) git(main, ['worktree', 'add', '--detach', dir, base]); at(['checkout', '--detach', '--force', base]); at(['clean', '-fd']); return base; },
    changed: () => all(() => at(['-c', 'core.quotepath=false', 'diff', '--cached', '--name-only', '--no-renames'])).split('\n').filter(Boolean),
    diff: () => all(() => at(['-c', 'core.quotepath=false', 'diff', '--cached', '--no-ext-diff', '--no-renames'])),
    tar: (tree, only) => spawn('git', ['archive', tree, ...only], { cwd: dir, env: ENV, windowsHide: true }).stdout,
    tree: () => all(() => at(['write-tree'])),
    /** a commit on no branch; the name keeps git from throwing it away */
    commit(id, base, message) { const c = at(['commit-tree', this.tree(), '-p', base, '-F', '-'], { input: message }); at(['update-ref', `refs/waechter/${checked(id)}`, c]); return c; },
  };
}
const clash = (main, key) => git(main, ['merge-tree', '--write-tree', `--merge-base=${key}^`, 'HEAD', key], { fine: [0, 1], raw: true }).status === 1, fits = new Map();
/** a finished change that no longer fits, because the code went on in the same places. Asked by the page every few seconds, so Git only once in a while. Not to be found out: then it counts as fitting, and adopt() decides */
export function outdated(main, id, now = Date.now(), fresh = 20000) {
  const r = result(id); if (r?.state !== 'bereit') return false; const was = fits.get(id); if (was?.key === r.commit && now - was.at < fresh) return was.old;
  let old = false; try { const head = git(main, ['rev-parse', 'HEAD']); old = was?.key === r.commit && was.head === head ? was.old : clash(main, r.commit); fits.set(id, { key: r.commit, head, old, at: now }); } catch { /* the folder is gone, or Git is busy */ } return old;
}
/** puts the change that the user saw (key) into their folder as a commit. Refuses instead of leaving a conflict, and never touches what is not committed */
export function adopt(main, id, key) {
  const r = result(id); if (r?.state !== 'bereit') throw new Error(tr`Dazu gibt es keine fertige Änderung.`); if (r.commit !== key) throw new Error(tr`Die Änderung ist inzwischen eine andere, bitte neu ansehen.`);
  const files = git(main, ['-c', 'core.quotepath=false', 'diff', '--name-only', '--no-renames', `${key}^`, key]).split('\n').filter(Boolean), open = git(main, ['-c', 'core.quotepath=false', 'status', '--porcelain', '--untracked-files=all', '--no-renames', '--', ...files.map(f => `:(literal)${f}`)]);
  if (git(main, ['diff', '--cached', '--quiet'], { fine: [0, 1], raw: true }).status) throw new Error(tr`Im Ordner liegt etwas zum Committen bereit. Bitte erst das abschließen.`);
  if (open) throw new Error(tr`Daran wird im Ordner gerade gearbeitet, noch nicht committet: ${open.split('\n').map(l => l.trim().replace(/^\S+\s+/, '')).slice(0, 4).join(', ')}. Danach noch einmal.`);
  if (clash(main, key)) throw new Error(tr`Der Code hat sich an derselben Stelle weiterentwickelt. Bitte neu umsetzen lassen.`);
  git(main, ['cherry-pick', key]); const commit = git(main, ['rev-parse', '--short', 'HEAD']); keep(id, { ...r, state: 'uebernommen', adopted: commit }); return { commit, files };
}
