#!/usr/bin/env node
// PreToolUse hook of Claude Code (Bash, PowerShell): guards a folder that several open conversations share.
// Staging everything is refused, because it takes along what the others have not finished; throwing changes away is left to the user.
// A guard against accidents, not a sandbox: what it does not understand (variables, aliases, scripts) passes. Another worktree is another folder. Prints nothing and changes nothing if all is well.
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** a shell line as simple commands, each a list of words. Texts of commit messages (here-documents, here-strings) are no commands */
export function commands(line) {
  const s = String(line).replace(/@(['"])\r?\n[\s\S]*?\r?\n\1@/g, ' TEXT ').replace(/(?<!<)<<(?!<)-?\s*(['"]?)([\w-]+)\1([^\n]*)\n[\s\S]*?(?:\n\s*\2(?=\s|$)|$)/g, ' $3\n'), all = []; let words = [], word = null, quote = '';
  const cut = () => { if (word !== null) words.push(word); word = null; }, end = () => { cut(); if (words.length) all.push(words); words = []; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) { if (c === quote) quote = ''; else if (c === '\\' && quote === '"' && /["\\$`]/.test(s[i + 1] ?? '')) word += s[++i]; else word += c; }
    else if (c === '"' || c === "'") { quote = c; word ??= ''; }
    else if (c === '\\' && s[i + 1] === '\n') i++;
    else if (/[;&|\n(){}]/.test(c)) end();
    else if (/\s/.test(c)) cut();
    else if (c === '#' && word === null) { while (i + 1 < s.length && s[i + 1] !== '\n') i++; }
    else word = (word ?? '') + c;
  }
  end(); return all;
}
/** D:\x for /d/x, as Git Bash writes it */
const native = p => (process.platform === 'win32' ? p.replace(/^\/([a-z])(?=\/|$)/i, (_, d) => d + ':/') : p).replace(/^~(?=[\\/]|$)/, homedir());

/** what a git command would do to the others: { how: 'deny' | 'ask', what }, or null */
export function danger(args) {
  const [verb, ...rest] = args, cut = rest.indexOf('--'), before = cut < 0 ? rest : rest.slice(0, cut), short = x => before.some(a => new RegExp(`^-[a-zA-Z]*${x}`).test(a)), long = (...n) => before.some(a => n.includes(a)), ask = what => ({ how: 'ask', what }), deny = what => ({ how: 'deny', what });
  if (long('--help', '--dry-run') || before.includes('-h')) return null;
  switch (verb) {
    case 'reset': return long('--hard', '--merge', '--keep') ? ask('git reset --hard') : null;
    case 'clean': return (short('f') || long('--force')) && !short('n') ? ask('git clean') : null;
    case 'checkout': return cut >= 0 || short('f') || long('--force', '.') ? ask('git checkout über Dateien') : null;
    case 'switch': return short('f') || long('--force', '--discard-changes') ? ask('git switch --force') : null;
    case 'restore': return !(long('--staged') || short('S')) || long('--worktree') || short('W') ? ask('git restore') : null;
    case 'stash': return !rest.length || /^-/.test(rest[0]) || ['push', 'save', 'pop', 'drop', 'clear'].includes(rest[0]) ? ask(`git stash ${rest[0] ?? ''}`.trim()) : null;
    case 'add': return !short('n') && (short('A') || short('u') || long('--all', '--update') || rest.some(a => /^(\.[\\/]?|:[\\/]|\*)$/.test(a))) ? deny('git add für alles') : null;
    case 'commit': return long('--all') || before.some(a => /^-[a-zA-Z]*a/.test(a) && !/^-[a-zA-Z]*[mFCct]/.test(a.slice(0, a.indexOf('a')))) ? deny('git commit -a') : null;
  }
  return null;
}
/** the working copy a folder belongs to: the nearest one with .git in it */
export function root(folder) {
  let d; try { d = realpathSync.native(folder); } catch { return null; }
  for (;;) { if (existsSync(join(d, '.git'))) return process.platform === 'win32' ? d.toLowerCase() : d; const up = dirname(d); if (up === d) return null; d = up; }
}
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/** the names of other open conversations in this working copy */
export function others(top, me, home = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), there = alive) {
  let files; try { files = readdirSync(join(home, 'sessions')).filter(f => /^\d+\.json$/.test(f)); } catch { return []; } const found = new Map();
  for (const f of files) try { const s = JSON.parse(readFileSync(join(home, 'sessions', f), 'utf8')); if (s.sessionId && s.sessionId !== me && typeof s.cwd === 'string' && there(s.pid) && root(s.cwd) === top) found.set(s.sessionId, String(s.name || 'ohne Namen').replace(/\s+/g, ' ').slice(0, 60)); } catch { /* being written */ }
  return [...found.values()];
}
/** what Claude Code is told, or null: go on as usual */
export function judge(input, look = others) {
  const line = input?.tool_input?.command; if (typeof line !== 'string' || !/\bgit\b/.test(line)) return null; let at = input.cwd ?? process.cwd(), worst = null;
  for (const words of commands(line)) {
    while (words.length && (/^\w+=/.test(words[0]) || ['env', 'command', 'time', 'then', 'do', 'else', '!'].includes(words[0]))) words.shift();
    if (['cd', 'pushd', 'Set-Location'].includes(words[0])) { const to = words.slice(1).find(w => !w.startsWith('-')); at = at && to && !to.includes('$') ? resolve(at, native(to)) : null; continue; }
    if (!/^(.*[\\/])?git(\.exe)?$/i.test(words[0] ?? '')) continue; let i = 1, where = at;
    for (; i < words.length && words[i].startsWith('-'); i++) if (['-C', '-c', '--git-dir', '--work-tree'].includes(words[i])) { const v = words[++i] ?? ''; if (words[i - 1] === '-C') where = where && !v.includes('$') ? resolve(where, native(v)) : null; }
    const d = danger(words.slice(i)); if (!d || !where || worst?.how === 'deny') continue; const top = root(where), names = top ? look(top, input.session_id) : []; if (names.length) worst = { ...d, names };
  }
  if (!worst) return null; const list = worst.names.slice(0, 3).map(n => `„${n}“`).join(', ') + (worst.names.length > 3 ? ` und ${worst.names.length - 3} weitere` : '');
  return { how: worst.how, why: worst.how === 'deny' ? `${worst.what}: In diesem Ordner sind noch andere Gespräche offen (${list}). Nimm nur deine eigenen Dateien: git add -- <Datei> …, dann git commit --only <Datei> …` : `${worst.what} kann Änderungen anderer Gespräche verwerfen oder wegräumen. Offen in diesem Ordner: ${list}.` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  let r = null; try { r = judge(JSON.parse(readFileSync(0, 'utf8'))); } catch { /* not understood: no opinion */ }
  if (r) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: r.how, permissionDecisionReason: r.why } }));
}
