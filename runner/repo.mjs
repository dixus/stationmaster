// A repository an agent works in: an own working copy under daten/, git with the az login, and pull requests. Nothing here can merge or reach main.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DEVOPS, SETTINGS } from '../server/ort.mjs';
import { az } from './bericht.mjs';
import { tr } from '../server/worte.mjs';

const ADO = `${DEVOPS}/${encodeURIComponent(SETTINGS.project)}/_`;
export const pull = name => `${ADO}git/${encodeURIComponent(name)}/pullrequest/`;

/** main: the user's own clone, only used to fetch · dir: the agent's working copy · name: the repository in Azure DevOps · base: its main branch */
export function repo({ main, dir, name, base = 'main' }) {
  if (!DEVOPS || !SETTINGS.project) throw new Error(tr`Azure DevOps ist nicht eingerichtet (devops in einstellungen.json).`);
  let token; const at = (...p) => join(dir, ...p);
  const bearer = () => (token ??= az('account get-access-token --resource 499b84ac-1321-427f-aa17-267ca6975798 --query accessToken -o tsv'));
  function git(args, { cwd = dir, auth = false, input } = {}) {
    const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', ...(auth ? { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: `http.https://${SETTINGS.organisation}@dev.azure.com/.extraheader`, GIT_CONFIG_VALUE_0: `Authorization: Bearer ${bearer()}` } : {}) };
    const r = spawnSync('git', args, { cwd, env, input, encoding: 'utf8', maxBuffer: 1e8, windowsHide: true, timeout: 180000 }); if (r.status !== 0) throw new Error(`git ${args[0]}: ${(r.stderr || r.stdout || '').trim().slice(-300)}`); return r.stdout.trim();
  }
  async function api(path, body) {
    const r = await fetch(`${ADO}apis/git/repositories/${encodeURIComponent(name)}/${path}${path.includes('?') ? '&' : '?'}api-version=7.1`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${bearer()}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(`Azure DevOps: HTTP ${r.status}`); return r.json();
  }
  return {
    at, git,
    /** the working copy, exactly as main is now */
    fresh() {
      if (!existsSync(dir)) { git(['fetch', 'origin', base], { cwd: main, auth: true }); git(['worktree', 'add', '--detach', dir, `origin/${base}`], { cwd: main }); }
      git(['fetch', 'origin', base], { auth: true }); git(['checkout', '--detach', '--force', `origin/${base}`]); git(['clean', '-fd']);
    },
    /** what differs from main, by file; compared by content, because scripts write other line ends than git does on Windows */
    changed() { git(['add', '-A']); const out = git(['-c', 'core.quotepath=false', 'diff', '--cached', '--name-only', '--no-renames']); git(['reset', '-q']); return out.split('\n').filter(Boolean); },
    /** fixed commands only: they go through cmd.exe */
    npm(args, folder = '.', minutes = 5) { const r = spawnSync('cmd.exe', ['/d', '/c', 'npm ' + args], { cwd: at(folder), encoding: 'utf8', maxBuffer: 1e8, windowsHide: true, timeout: minutes * 60000 }); if (r.status !== 0) throw new Error(`npm ${args}: ${(r.stderr || r.stdout || '').trim().slice(-400)}`); return r.stdout; },
    /** branch, commit, push, pull request; → its number */
    async propose({ branch, files, message, title, description, ticket, draft = false }) {
      git(['checkout', '-B', branch]); git(['add', '--', ...files]); git(['commit', '-F', '-'], { input: `${message}\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n` });
      git(['push', '--force', 'origin', `HEAD:refs/heads/${branch}`], { auth: true }); git(['checkout', '--detach']); git(['branch', '-D', branch]);
      return (await api('pullrequests', { sourceRefName: `refs/heads/${branch}`, targetRefName: `refs/heads/${base}`, isDraft: draft, title, description: description.slice(0, 3900), workItemRefs: ticket ? [{ id: String(ticket) }] : [] })).pullRequestId;
    },
    /** active, completed or abandoned, and the day it was closed */
    async state(id) { const p = await api(`pullrequests/${id}`); return { status: p.status, closed: p.closedDate ? new Date(p.closedDate).toLocaleDateString('sv-SE') : null }; },
  };
}
