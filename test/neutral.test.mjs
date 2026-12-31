// node --test: nothing private gets into the repository. What counts as private stands in the settings of this computer, never here: the name, the addresses and the list "verboten".
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { ROOT, settings, settingsIn } from '../server/ort.mjs';

const git = (...a) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return ''; } };
const files = git('ls-files', '-co', '--exclude-standard').split('\n').filter(f => f && existsSync(join(ROOT, f))), read = f => readFileSync(join(ROOT, f), 'utf8');
/** the words that begin like one of these: "alpha" finds AlphaPilot, not "betaalpha" */
const finder = words => new RegExp(`(?<![\\p{L}\\d])(${words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'iu');

test('no fixed folder and no address of a company in the code', { skip: !files.length && 'kein Git' }, () => {
  for (const f of files.filter(f => /\.(mjs|js|md|json|ps1|py)$/.test(f) && !/^test\/|README|beispiel|example/.test(f))) assert.doesNotMatch(read(f), /[a-z]:[\\/]+repos|dev\.azure\.com\/\w/i, f);
});
test('the search finds words by their beginning', () => { const r = finder(['Alpha', 'a.b']); for (const s of ['alphaPilot', 'x-alpha', 'nach A.B gehen', 'D:/alpha']) assert.match(s, r); for (const s of ['betaalpha', 'axb']) assert.doesNotMatch(s, r); });
// (another working copy of this repository has no settings of its own: then those beside the first one count)
const file = [ROOT, resolve(ROOT, git('rev-parse', '--git-common-dir').trim() || '.', '..')].map(settingsIn).find(existsSync);
test('no name, address or forbidden word of this computer in any file', { skip: !(file && files.length) && 'keine eigenen Einstellungen' }, () => {
  const s = settings(file), host = a => a && new URL(a).hostname.split('.')[0], words = [...s.name.split(/\s+/), s.organisation, s.project, s.subscription, host(s.ai?.endpoint), s.mail?.tenant, s.mail?.app, s.sending?.app, ...s.forbidden].filter(w => w?.length > 2), r = finder(words), found = [];
  // (the licence names the author on purpose)
  for (const f of files.filter(f => f !== 'LICENSE')) { if (r.test(f)) found.push(f); if (/\.(png|jpg|ico|woff2?)$/.test(f)) continue; read(f).split('\n').forEach((l, i) => { const m = r.exec(l); if (m) found.push(`${f}:${i + 1} ${m[1]}`); }); }
  assert.deepEqual(found, []);
});
