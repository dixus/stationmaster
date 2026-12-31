import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { heard, listen, self } from '../runner/live.mjs';
import { claude, follow, hide, inWords, pace } from '../server/claude.mjs';

const home = mkdtempSync(join(tmpdir(), 'claude-')); after(() => rmSync(home, { recursive: true, force: true }));
const id = n => `00000000-0000-4000-8000-00000000000${n}`, project = join(home, 'projects', 'd--Repos-x'), now = Date.now(), iso = t => new Date(t).toISOString(), all = async l => l;
for (const d of ['sessions', `projects/d--Repos-x/${id(1)}/subagents`]) mkdirSync(join(home, d), { recursive: true });
const session = (pid, more) => writeFileSync(join(home, 'sessions', pid + '.json'), JSON.stringify({ pid, sessionId: id(pid), cwd: 'd:\\Repos\\x', startedAt: now - 60000, kind: 'interactive', name: 'Test ' + pid, statusUpdatedAt: now - 5000, ...more }));
const call = (i, name, input) => ({ type: 'assistant', timestamp: iso(now - 4000), message: { content: [{ type: 'tool_use', id: i, name, input }] } }), result = i => ({ type: 'user', timestamp: iso(now - 3000), message: { content: [{ type: 'tool_result', tool_use_id: i }] } });
const write = (path, rows) => writeFileSync(path, rows.map(r => JSON.stringify(r)).join('\n') + '\n');
const look = (more = {}) => claude({ home, usage: home, now, alive: all, ...more });

test('sessions: status, current call, waiting, unknown', async () => {
  session(1, { status: 'busy' }); session(2, { status: 'waiting', waitingFor: 'permission prompt' }); session(3, { status: 'brandneu' }); session(4, { status: 'idle' }); writeFileSync(join(home, 'sessions', '9.json'), '{"halb'); writeFileSync(join(home, 'sessions', '1.abc.key'), 'geheim');
  write(join(project, id(1) + '.jsonl'), [call('a', 'Read', { file_path: 'd:\\a\\alt.md' }), result('a'), call('b', 'Edit', { file_path: 'd:\\a\\neu.md' })]);
  write(join(project, id(4) + '.jsonl'), [call('c', 'Bash', { command: 'x' })]);
  const { sessions, found } = await look(), by = n => sessions.find(s => s.id === id(n));
  assert.equal(found, true); assert.equal(sessions.length, 4); assert.equal(by(1).doing.text, 'Ändert neu.md'); assert.equal(by(1).project, 'x'); assert.equal(by(2).permission, true); assert.equal(by(3).status, 'unknown');
  assert.equal(by(4).doing, null, 'an interrupted call of a quiet session is over'); assert.ok(!JSON.stringify(sessions).includes('geheim'));
});
test('subagents: only running ones of this run of the session', async () => {
  const dir = join(project, id(1), 'subagents'), meta = (n, m, age = 0) => { const f = join(dir, `agent-${n}.meta.json`); writeFileSync(f, JSON.stringify({ agentType: 'Explore', description: n, ...m })); utimesSync(f, new Date(now - age), new Date(now - age)); };
  meta('an', {}); meta('fertig', { finished: true }); meta('frueher', {}, 120000); write(join(dir, 'agent-an.jsonl'), [call('z', 'Grep', { pattern: 'abc' })]);
  const s = (await look()).sessions.find(x => x.id === id(1)); assert.deepEqual(s.agents.map(a => a.task), ['an']); assert.equal(s.agents[0].doing.detail, 'abc');
  const late = (await look({ now: now + 3600000 })).sessions.find(x => x.id === id(1)); assert.equal(late.agents.length, 0, 'silent for long: aborted');
});
test('a conversation open in two terminals shows once, as the one used last', async () => {
  session(7, { status: 'idle', statusUpdatedAt: now - 9000 }); session(8, { sessionId: id(7), status: 'busy', statusUpdatedAt: now - 1000 });
  const twins = (await look()).sessions.filter(s => s.id === id(7)); assert.equal(twins.length, 1); assert.equal(twins[0].status, 'busy'); assert.equal(twins[0].twice, true);
  for (const n of [7, 8]) rmSync(join(home, 'sessions', n + '.json'));
  assert.equal((await look()).sessions.find(s => s.id === id(1)).twice, false);
});
test('a long transcript is read from its end, also behind a huge line', async () => {
  session(5, { status: 'busy' }); write(join(project, id(5) + '.jsonl'), [{ type: 'user', message: { content: 'x'.repeat(5e6) } }, call('q', 'WebSearch', { query: 'Wetter' }), { type: 'api-request', message: 'y'.repeat(9e5) }]);
  assert.equal((await look()).sessions.find(s => s.id === id(5)).doing.detail, 'Wetter');
});
test('a new prompt ends what was open; tool results do not', () => {
  assert.equal(follow([call('a', 'Bash', {}), { type: 'user', message: { content: 'weiter' } }]).doing, null);
  const f = follow([call('a', 'Bash', {}), call('b', 'Read', { file_path: 'b' }), result('b')]); assert.equal(f.doing.kind, 'shell'); assert.equal(f.doing.more, 0);
});
test('an answer is shown without the marks of Markdown', () => { assert.equal(follow([{ type: 'assistant', message: { content: [{ type: 'text', text: '## Fertig\n- **Lauf** [9345](https://x.de/a) mit `npm test`, a_b*c' }] } }]).say, 'Fertig Lauf 9345 mit npm test, a_b*c'); });
test('stopped by the usage limit: until when, and over as soon as the conversation goes on', async () => {
  const stop = until => ({ type: 'assistant', timestamp: iso(now - 9000), isApiErrorMessage: true, apiError: 'usage_limit_reached', apiErrorParams: { rate_limit_info: { resetsAt: until / 1000 } }, message: { content: [{ type: 'text', text: 'You\'ve hit your limit' }] } }), until = Math.floor(now / 1000) * 1000 + 60000;
  assert.deepEqual(follow([stop(until)]).limit, { t: now - 9000, until }); assert.equal(follow([stop(until), { type: 'user', message: { content: 'weiter' } }]).limit, null); assert.equal(follow([{ ...stop(until), apiErrorParams: undefined }]).limit.until, null);
  session(7, { status: 'idle' }); write(join(project, id(7) + '.jsonl'), [stop(until)]); const at = async more => (await look(more)).sessions.find(s => s.id === id(7)).limit; assert.deepEqual(await at(), { until, free: false }); assert.deepEqual(await at({ now: until + 1 }), { until, free: true });
  session(7, { status: 'busy' }); assert.equal(await at(), null); rmSync(join(home, 'sessions', '7.json'));
});
test('secrets in commands are hidden', () => {
  for (const s of ['curl -H "Authorization: Bearer abc123"', 'x --password abc123', 'API_KEY=abc123 node x', 'git clone https://ich:abc123@host/x', 'ACCESS_TOKEN="abc123"']) assert.ok(!hide(s).includes('abc123'), s);
  assert.equal(inWords('mcp__a_b__do_it', {}).text, 'Nutzt a b: do it');
});
test('a sentence about a token stays whole, a value after it does not', () => {
  for (const s of ['Hat Kim den Token des AlphaPilot-Telegram-Bots bei BotFather erneuert?', 'Der Token steht in der .env-Datei.', 'Der AlphaPilot-Telegram-Token steht noch aus.', '- Token für den Bot', 'Wo das Passwort liegt, weiß Eva.', 'Der API-Key ist abgelaufen.', 'Läuft es mit dem Token  nicht?']) assert.equal(hide(s), s);
  for (const [s, is] of [['Token 123456:AAbbCC-dd_ee', 'Token •••'], ['Das Passwort Sommerregen gilt', 'Das Passwort ••• gilt'], ['Passwort: steht', 'Passwort: •••'], ['TOKEN=des', 'TOKEN=•••'], ['x --password steht', 'x --password •••'], ['x --api-token des y', 'x --api-token ••• y'], ['token "des"', 'token •••"'], ['Token des-4f9a', 'Token •••'], ['Token steht1', 'Token •••'], ['Der Token des Bots, token abc123', 'Der Token des Bots, token •••'], ['Bearer des', 'Bearer •••']]) assert.equal(hide(s), is);
});
test('limits: forecast, after the reset, without the overlay', async () => {
  const W = 7 * 86400000; assert.equal(pace(50, W, W, W / 2).out, W); assert.ok(pace(80, W, W, W / 2).out < W); assert.equal(pace(5, W, W, W / 100), null);
  assert.equal((await look()).limits, null);
  writeFileSync(join(home, 'usage.json'), JSON.stringify({ fetched_at: iso(now), five_hour: null, seven_day: { used_pct: 80, resets_at: iso(now + W / 2) }, account: { organization: 'ich@firma.de' }, scoped: [{ label: 'Fable', used_pct: 10, resets_at: iso(now - 1000) }] }));
  const { limits } = await look(); assert.deepEqual(limits.rows.map(r => [r.name, r.over, !!r.out]), [['Woche', false, true], ['Woche, Fable', true, false]]); assert.ok(!JSON.stringify(limits).includes('firma'));
});
test('no Claude Code on this computer', async () => { const r = await look({ home: join(home, 'nichts') }); assert.equal(r.found, false); assert.deepEqual(r.sessions, []); });
test('commands in the background: begun, ended, stopped, from an earlier run', async () => {
  const path = join(project, id(6) + '.jsonl'), begin = (n, command, t = now - 3000) => [{ type: 'assistant', timestamp: iso(t), message: { content: [{ type: 'tool_use', id: 't' + n, name: 'Bash', input: { command, description: 'Lauf ' + n } }] } }, { type: 'user', timestamp: iso(t), toolUseResult: { backgroundTaskId: n }, message: { content: [{ type: 'tool_result', tool_use_id: 't' + n }] } }];
  const rows = [...begin('alt', 'x', now - 9e6), ...begin('an', 'python a.py --token abc123'), ...begin('ende', 'y'), ...begin('stopp', 'z'), ...begin('web', 'npx vite --port 1')]; session(6, { status: 'idle' }); write(path, rows);
  const jobs = async () => (await look()).sessions.find(s => s.id === id(6)).jobs; assert.deepEqual((await jobs()).map(j => [j.text, j.server]), [['Lauf an', false], ['Lauf ende', false], ['Lauf stopp', false], ['Lauf web', true]]);
  const notice = (n, more) => ({ type: 'queue-operation', content: `<task-notification>\n<task-id>${n}</task-id>\n${more}` });
  write(path, [...rows, notice('ende', '<status>completed</status>'), notice('an', '<event>noch da</event>'), { type: 'user', toolUseResult: { message: 'Successfully stopped task: stopp', task_id: 'stopp' }, message: { content: [] } }]);
  const left = await jobs(); assert.deepEqual(left.map(j => j.text), ['Lauf an', 'Lauf web']); assert.ok(!JSON.stringify(left).includes('abc123'));
});
test('a Claude started by an agent has no transcript: the agent tells what it does', async () => {
  const dir = join(home, 'live'), l = listen(77, { step: 'umsetzen', round: 2, text: '#1 Titel' }, dir); self.id = 'ticket-umsetzer'; l.hear(call('a', 'Read', { file_path: 'd:\\a\\alt.md' })); l.hear(result('a')); l.hear(call('b', 'Edit', { file_path: 'd:\\a\\neu.md', new_string: 'GEHEIM' })); l.hear({ type: 'result' }); l.hear(null);
  session(7, { status: 'busy', pid: 77, sessionId: '00000000-0000-4000-8000-000000000077' }); const seen = async () => (await look({ live: (p, from) => heard(p, from, dir) })).sessions.find(s => s.id.endsWith('77')), s = await seen();
  assert.equal(s.doing.text, 'Ändert neu.md'); assert.deepEqual([s.agent.id, s.agent.step, s.agent.round, s.agent.text, s.agent.calls, s.agent.changed], ['ticket-umsetzer', 'umsetzen', 2, '#1 Titel', 2, 1]); assert.deepEqual(s.agent.recent.map(r => r.text), ['Liest alt.md', 'Ändert neu.md']); assert.ok(!JSON.stringify(s).includes('GEHEIM'));
  assert.equal(heard(77, now + 9e6, dir), null, 'left over from an earlier process with this number'); l.end(); const after = await seen(); assert.equal(after.agent, null); assert.equal(after.doing, null); assert.equal(listen(78, {}, 'Z:\\gibt\\es\\nicht').hear(call('a', 'Read', {})), undefined);
});
