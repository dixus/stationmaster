// The repositories tickets belong to, and which files no agent may change there. The core knows none: a plugin describes its own (plugin.json, "repos": "repos.mjs").
// What is not described counts as protected. If a list is broken, there is no list at all, and the agents stop.
import { pathToFileURL } from 'node:url';
import { gather, REPOS as FOLDER } from '../server/ort.mjs';
import { tr } from '../server/worte.mjs';

const AZURE = ['.claude/', '.github/', '.githooks/', 'infra/', 'azure-pipelines', 'CLAUDE.md', 'AGENTS.md', '.mcp.json'], NODE = /(^|\/)(package(-lock)?\.json|pnpm-(lock|workspace)\.yaml|\.npmrc|staticwebapp\.config\.json|host\.json|\.env[^/]*)$/i;
const plain = s => typeof s === 'string' && s.trim() !== '';
/** the entries of a list, made safe: a careless one is refused as a whole. guarded has to be there, even if it is null: nobody forgets it by accident */
export function described(list, known = {}) {
  if (!Array.isArray(list)) throw new Error(tr`Es fehlt eine Liste (export default).`); const out = {};
  for (const r of list) {
    const no = what => { throw new Error(`${r?.name ?? tr`Ein Eintrag`}: ${what}`); };
    if (!plain(r?.name) || /[\\/:*?"<>|]|^\.|^__/.test(r.name)) no(tr`Der Name fehlt oder geht nicht.`); if (Object.hasOwn(out, r.name) || Object.hasOwn(known, r.name)) no(tr`Das Repository steht zweimal da.`);
    if (!/^[A-Za-z0-9][\w./-]*$/.test(r.base ?? '')) no(tr`„base“ fehlt.`); if (!plain(r.about)) no(tr`„about“ fehlt.`); if (!Array.isArray(r.tags) || !r.tags.every(plain)) no(tr`„tags“ fehlt.`);
    if (r.guarded !== null && !(r.guarded instanceof RegExp && !/[gy]/.test(r.guarded.flags))) no(tr`„guarded“ fehlt: ein Muster ohne g und y, oder null.`); if (typeof r.kinds !== 'function') no(tr`„kinds“ fehlt.`);
    if (!plain(r.app) && typeof r.app !== 'function') no(tr`„app“ fehlt.`); if (r.standard && Object.values({ ...known, ...out }).some(x => x.standard)) no(tr`„standard“ gibt es schon.`);
    out[r.name] = { ...r, main: `${FOLDER}/${r.name}` };
  }
  return out;
}
export const REPOS = {}; let wrong = '';
try {
  const { repos, wrong: odd } = process.env.ZENTRALE_REPOLISTE ? { repos: [process.env.ZENTRALE_REPOLISTE], wrong: [] } : gather(); if (!repos.length) wrong = odd.join(' ');
  for (const f of repos) Object.assign(REPOS, described((await import(pathToFileURL(f).href)).default, REPOS));
} catch (e) { for (const k of Object.keys(REPOS)) delete REPOS[k]; wrong = tr`Die Beschreibung der Repositorys ist nicht lesbar. ${e.message}`; }
/** is there anything to work on? throws if there should be */
export function any() { if (wrong) throw new Error(wrong); return Object.keys(REPOS).length > 0; }

export const guarded = (repo, file) => AZURE.some(p => file.startsWith(p)) || NODE.test(file) || !Object.hasOwn(REPOS, repo) || !!REPOS[repo].guarded?.test(file);
/** what has to be checked for these files */
export function kinds(repo, files) { if (!Object.hasOwn(REPOS, repo)) throw new Error(tr`Das Repository ${repo} ist nicht beschrieben.`); return REPOS[repo].kinds(files); }
/** where the work of a ticket belongs: where a pull request already was, else by its tags; null: nowhere */
export function repoOf(t, repos = REPOS) {
  const known = t.pulls.map(p => p.repo).find(r => Object.hasOwn(repos, r)); if (known) return known; const all = Object.values(repos);
  return (all.find(r => r.tags.some(x => t.tags.includes(x))) ?? all.find(r => r.standard))?.name ?? null;
}
export const slug = repo => repo.toLowerCase().replace(/[^a-z0-9]+/g, '-');
