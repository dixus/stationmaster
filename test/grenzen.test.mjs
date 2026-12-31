// The monthly limit and the queue for the graphics card, in a temp folder.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { costIssue, costs } from '../server/kosten.mjs';
import { card, queue } from '../runner/schlange.mjs';
import { decide, DAY } from '../morgen/regeln.mjs';

const root = mkdtempSync(join(tmpdir(), 'grenzen-')), NOW = new Date('2026-12-28T12:00:00').getTime(); after(() => rmSync(root, { recursive: true, force: true }));
const agent = (id, runs) => { const home = join(root, id); mkdirSync(join(home, 'laeufe'), { recursive: true }); runs.forEach((steps, i) => writeFileSync(join(home, 'laeufe', `2026-${i}.json`), typeof steps === 'string' ? steps : JSON.stringify({ start: steps[0].start, steps }))); return { id, name: id, group: 'G', paths: { home } }; };
const spent = (start, cost) => ({ start, cost });

test('costs per agent and month, with a broken file and steps without a price', () => {
  const list = [agent('a', [[spent('2026-11-30T12:00:00Z', 5), spent('2026-12-01T12:00:00Z', 800)], '{"halb', [spent('2026-12-02T12:00:00Z', 30), { start: '2026-12-02T12:00:00Z' }]]), agent('b', [[spent('2026-12-03T12:00:00Z', 20)]]), { id: 'ohne', name: 'x', group: 'G' }]; list.unshift({ ...list[0], id: 'a-posten', order: 60 });
  const c = costs(NOW, list, {}); assert.equal(c.used, 850); assert.equal(c.limit, 1000); assert.equal(c.state, 'near'); assert.equal(c.agents[0].id, 'a'); assert.equal(c.agents.length, 2); assert.equal(c.agents[0].months['2026-11'], 5); assert.equal(costIssue(c).level, 'warn');
  list.push(agent('c', [[spent('2026-12-04T12:00:00Z', 150)]])); const full = costs(NOW, list, {}); assert.equal(full.state, 'full'); assert.equal(costIssue(full).level, 'halt');
  const more = costs(NOW, list, { '2026-12': 300, '2026-11': 900 }); assert.equal(more.limit, 1300); assert.equal(more.state, 'ok'); assert.equal(costIssue(more), null); assert.equal(costs(new Date('2027-01-02T12:00').getTime(), list, { '2026-12': 300 }).limit, 1000);
});
test('the limit is told once, not every day', () => {
  const t = [{ key: 'k', text: 'x', once: true }]; let r = decide({ k: { first: NOW - DAY, told: null } }, t, NOW); assert.equal(r.send.length, 1); assert.equal(decide(r.next, t, NOW + 3 * DAY).send.length, 0);
});
test('one after the other, in the order they came', async () => {
  const dir = join(root, 'gpu'), o = { dir, every: 20 }, order = []; const a = await card('a', o); assert.equal(queue(dir).holder.agent, 'a'); let told = null;
  const b = card('b', { ...o, wait: who => { told = who; } }).then(x => { order.push('b'); return x; }); await new Promise(r => setTimeout(r, 30)); const c = card('c', o).then(x => { order.push('c'); return x; }); await new Promise(r => setTimeout(r, 60));
  assert.equal(told, 'a'); assert.deepEqual(order, []); assert.deepEqual(queue(dir).waiting.map(w => w.agent), ['b', 'c']);
  a.release(); const second = await b; assert.ok(second.waited > 50); a.release(); assert.equal(queue(dir).holder.agent, 'b'); assert.deepEqual(order, ['b']); second.release(); (await c).release(); assert.deepEqual(queue(dir), { holder: null, waiting: [] });
});
test('what a dead process left behind blocks nobody', async () => {
  const dir = join(root, 'tot'); mkdirSync(dir); const p = spawn(process.execPath, ['-e', '']), pid = p.pid; await new Promise(r => p.on('close', r));
  writeFileSync(join(dir, 'belegt.json'), JSON.stringify({ agent: 'tot', pid, since: Date.now() })); writeFileSync(join(dir, `1-${pid}.json`), JSON.stringify({ agent: 'tot', pid, since: 1 })); assert.equal(queue(dir).holder, null);
  const x = await card('neu', { dir, every: 20 }); assert.equal(queue(dir).holder.agent, 'neu'); assert.ok(!existsSync(join(dir, `1-${pid}.json`))); x.release();
});
test('who waits too long gives up and leaves the line', async () => { const dir = join(root, 'lang'), a = await card('a', { dir }); await assert.rejects(card('b', { dir, every: 10, longest: 40 }), /nicht frei/); assert.equal(queue(dir).waiting.length, 0); a.release(); });
