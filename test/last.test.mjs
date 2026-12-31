import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { average, busy, cardReader, gpuFrom, parse, thin } from '../server/last.mjs';
const core = (user, idle) => ({ times: { user, nice: 0, sys: 0, idle, irq: 0 } });
test('processor load is the share of time not idle', () => { assert.equal(busy([core(0, 0), core(0, 0)], [core(100, 0), core(0, 100)]), 50); assert.equal(busy([core(50, 50)], [core(50, 150)]), 0); assert.equal(busy([core(1, 1)], [core(1, 1)]), null); });
test('the graphics card as nvidia-smi tells it', () => {
  assert.deepEqual(gpuFrom('NVIDIA GeForce RTX 3050 4GB Laptop GPU, 98, 655, 4096, 72, 25.31\r\n'), { name: 'NVIDIA GeForce RTX 3050 4GB Laptop GPU', load: 98, used: 655, total: 4096, temp: 72, watt: 25.31 });
  assert.equal(gpuFrom('X, 5, 1, 2, 40, [N/A]').watt, null); assert.equal(gpuFrom(''), null);
});
test('one miss of the graphics card does not switch it off, a missing program does', async () => {
  let n = 0; const flaky = cardReader(async () => { if (n++ === 0) throw new Error('timeout'); return 'X, 5, 1, 2, 40, 3'; }); assert.equal(await flaky(), null); assert.equal((await flaky()).load, 5);
  let m = 0; const none = cardReader(async () => { m++; throw Object.assign(new Error(), { code: 'ENOENT' }); }); await none(); await none(); assert.equal(m, 1);
});
test('a slow answer holds nothing up and is not asked for twice', async () => {
  let n = 0, go; const slow = cardReader(() => { n++; return new Promise(r => { go = r; }); }, { patience: 10 }); assert.equal(await slow(), null); assert.equal(await slow(), null); assert.equal(n, 1); go('X, 7, 1, 2, 40, 3'); assert.equal((await slow()).load, 7);
});
const at = (t, cpu, load) => ({ t, cpu, ram: 100, ramAll: 200, gpu: load == null ? null : { name: 'X', load, used: 1, total: 2, temp: 40, watt: 3 } });
test('several readings become one, a missing card does not count as zero', () => { const m = average([at(1, 10, 50), at(2, 20, null), at(3, 30, 70)]); assert.equal(m.t, 3); assert.equal(m.cpu, 20); assert.equal(m.gpu.load, 60); assert.equal(m.gpu.name, 'X'); assert.equal(average([at(1, null, null)]).gpu, null); });
test('one point per step', () => assert.deepEqual(thin([at(0, 10), at(5, 30), at(10, 50)], 10).map(x => [x.t, x.cpu]), [[5, 20], [10, 50]]));
test('old and broken lines of the log are left out', () => assert.deepEqual(parse('{"t":1}\n{"t":9}\n{"t":1', 5), [{ t: 9 }]));
test('the past is there again after a restart, for 30 days', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'last-')), now = Date.now(), MIN = 60000, DAY = 1440 * MIN, ages = [31 * DAY, 29 * DAY, 3 * DAY, 3 * MIN, 2 * MIN];
  writeFileSync(join(dir, 'last.jsonl'), ages.map(a => JSON.stringify(at(now - a, 10, 50)) + '\n').join(''));
  const code = `import { load, record } from ${JSON.stringify(new URL('../server/last.mjs', import.meta.url).href)}; record(); const n = {}; for (const s of ['live', 'woche', 'monat']) n[s] = (await load(s)).points.map(p => p.t); console.log(JSON.stringify(n)); process.exit(0);`;
  const n = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, ZENTRALE_DATEN: dir }, encoding: 'utf8' })), has = (s, a) => n[s].includes(now - a);
  assert.ok(has('live', 3 * MIN) && has('live', 2 * MIN)); assert.ok(has('woche', 3 * DAY) && !has('woche', 29 * DAY)); assert.ok(has('monat', 29 * DAY) && !has('monat', 31 * DAY));
  assert.equal(readFileSync(join(dir, 'last.jsonl'), 'utf8').trim().split('\n').length, 4); rmSync(dir, { recursive: true, force: true });
});
