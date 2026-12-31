// The own task list, in a folder of its own.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { promisify } from 'node:util';

const dir = mkdtempSync(join(tmpdir(), 'zentrale-aufgaben-')), file = join(dir, 'aufgaben.json'); process.env.ZENTRALE_DATEN = dir;
writeFileSync(join(dir, 'e.json'), '{ "sprache": "de" }'); process.env.ZENTRALE_EINSTELLUNGEN = join(dir, 'e.json');
const l = await import('../server/aufgaben.mjs'); after(() => rmSync(dir, { recursive: true, force: true }));

test('without a plan in the settings the tasks lie in the own list, which starts empty', async () => { assert.equal(l.PLACE, 'Aufgaben'); assert.deepEqual((await l.planner()).tasks, []); assert.deepEqual(await l.readAll(), []); assert.equal(existsSync(file), false); });
test('add, move, finish, open again', async () => {
  await l.addTask('  Später\n lesen ', 'Notiz'); await l.addTask('Bald', '', 'Nächste', '2027-01-04'); const [a, b] = (await l.planner()).tasks;
  assert.deepEqual([a.title, a.due, a.bucket, b.title, b.bucket], ['Bald', '2027-01-04', 'Nächste', 'Später lesen', 'Backlog']); assert.equal(await l.readNote(b.id), 'Notiz'); assert.equal(await l.readNote(a.id), '');
  assert.equal((await l.change(b.id, 'Wartet')).bucket, 'Backlog'); assert.equal((await l.change(a.id)).title, 'Bald'); assert.deepEqual((await l.readTasks()).map(t => t.bucket), ['Wartet']);
  const gone = (await l.readAll()).find(t => t.id === a.id); assert.equal(gone.done, true); assert.ok(gone.closed >= gone.made); await assert.rejects(l.finishTask(a.id), /nicht mehr/);
  await l.reopenTask(a.id, 'Erledigt'); assert.equal((await l.readTasks())[0].bucket, 'Nächste'); assert.deepEqual(await l.sync(), []);
});
test('odd input changes nothing', async () => {
  const was = readFileSync(file, 'utf8'); for (const x of [['  '], ['x'.repeat(251)], ['a', '', 'Erledigt'], ['a', '', 'Backlog', '2027-02-30'], ['a', '', 'Backlog', 'morgen']]) await assert.rejects(l.addTask(...x));
  await assert.rejects(l.change('gibtesnicht')); await assert.rejects(l.change((await l.readTasks())[0].id, 'Erledigt')); assert.equal(readFileSync(file, 'utf8'), was);
});
test('several processes at once lose nothing, a lock left behind does not block', async () => {
  const n = (await l.readAll()).length, at = new URL('../server/aufgaben.mjs', import.meta.url).href, run = promisify(execFile), lock = file + '.belegt'; writeFileSync(lock, '1'); utimesSync(lock, 1, 1);
  await Promise.all([1, 2, 3, 4].map(i => run(process.execPath, ['--input-type=module', '-e', `const l = await import(${JSON.stringify(at)}); for (let k = 0; k < 10; k++) await l.addTask('P${i}-' + k);`], { env: process.env })));
  assert.equal((await l.readAll()).length, n + 40); assert.equal(existsSync(lock), false);
});
test('a broken file is named and never overwritten', async () => { writeFileSync(file, '{kaputt'); assert.match(await l.readTasks(), /nicht lesbar/); assert.equal(await l.readAll(), null); assert.match((await l.planner()).error, /nicht lesbar/); await assert.rejects(l.addTask('x'), /nicht lesbar/); assert.equal(readFileSync(file, 'utf8'), '{kaputt'); });
