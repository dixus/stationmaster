// The hook that guards a shared folder: judged on commands only, no Git runs.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { judge, others, root } from '../haken/git-schutz.mjs';
const top = mkdtempSync(join(tmpdir(), 'schutz-')); after(() => rmSync(top, { recursive: true, force: true }));
const a = join(top, 'a'), b = join(top, 'b'); for (const d of ['a/.git', 'a/src', 'b/.git', 'sessions']) mkdirSync(join(top, d), { recursive: true });
const session = (pid, more) => writeFileSync(join(top, 'sessions', pid + '.json'), JSON.stringify({ pid, sessionId: 's' + pid, cwd: a, name: 'Gespräch ' + pid, ...more })); session(1); session(2, { cwd: join(a, 'src') }); session(3, { cwd: b }); session(4);
const live = (t, me) => others(t, me, top, p => p !== 4), how = (command, cwd = a, id = 's1') => judge({ session_id: id, cwd, tool_input: { command } }, live)?.how ?? null;

test('others: alive, in the same working copy, not oneself', () => { assert.deepEqual(live(root(a), 's1'), ['Gespräch 2']); assert.deepEqual(live(root(b), 's3'), []); assert.equal(how('git add -A', b, 's3'), null); });
test('staging everything is refused, single files are not', () => {
  for (const c of ['git add -A', 'git add .', 'git add --all && git commit -m x', 'git commit -am "x"', 'git commit -a', 'npm test; git -c a=b add :/', `cd src && git add .`, `GIT_X=1 git add -u`]) assert.equal(how(c), 'deny', c);
  for (const c of ['git add -- a.mjs', 'git add src/a.mjs', 'git add -n .', 'git commit -m "git add -A"', 'git commit --amend', 'git commit -F - <<\'E\'\ngit add -A\nE', "git commit -m @'\ngit reset --hard isn't\n'@", 'echo "git add ."', '# git add .', 'git status', 'ls']) assert.equal(how(c), null, c);
});
test('throwing away is the user\'s decision', () => {
  for (const c of ['git reset --hard', 'git reset --hard HEAD~1', 'git checkout -- a', 'git checkout .', 'git restore a', 'git clean -fdx', 'git stash', 'git stash pop', 'git switch -f x']) assert.equal(how(c), 'ask', c);
  for (const c of ['git reset', 'git restore --staged a', 'git clean -n', 'git clean -nfd', 'git stash list', 'git stash apply', 'git checkout -b neu', 'git reset --help']) assert.equal(how(c), null, c);
  assert.equal(how('git reset --hard; git add -A'), 'deny');
});
test('the folder counts in which Git works', () => { assert.equal(how(`git -C "${b}" add -A`, a, 's3'), null); assert.equal(how(`cd "${b}" && git add -A`, a, 's3'), null); assert.equal(how(`git -C "${a}" add -A`, b), 'deny'); assert.equal(how('cd "$X" && git add -A'), null); });
test('as Claude Code calls it: an answer only if there is something to say, never an error', () => {
  session(process.pid, { sessionId: 'ich' }); const run = input => spawnSync(process.execPath, [join(import.meta.dirname, '../haken/git-schutz.mjs')], { input, encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: top } }), say = (id, command) => run(JSON.stringify({ session_id: id, cwd: a, tool_name: 'Bash', tool_input: { command } }));
  const r = JSON.parse(say('fremd', 'git add -A').stdout).hookSpecificOutput; assert.equal(r.permissionDecision, 'deny'); assert.match(r.permissionDecisionReason, /Gespräch/); for (const x of [say('fremd', 'git status'), run('kaputt'), run('')]) assert.deepEqual([x.status, x.stdout, x.stderr], [0, '', '']);
});
