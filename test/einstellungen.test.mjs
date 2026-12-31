// node --test: what belongs to the person at the computer, and that the core holds nothing of it.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { DEVOPS, named, placed, profiles, settings } from '../server/ort.mjs';
import { draftPrompt, prompt } from '../server/heute.mjs';

const dir = mkdtempSync(join(tmpdir(), 'einstellungen-')), file = join(dir, 'e.json'), read = x => { writeFileSync(file, typeof x === 'string' ? x : JSON.stringify(x)); return settings(file); }; after(() => rmSync(dir, { recursive: true, force: true }));
const ROOT = join(import.meta.dirname, '..');

test('without the file it still starts, says so, and Azure DevOps stays off', () => { const s = settings(join(dir, 'fehlt.json')); assert.match(s.wrong[0], /fehlt/); assert.equal(s.organisation, null); assert.ok(s.repos); });
test('a broken file is named, and a byte order mark does no harm', () => { for (const x of ['{', '[]', 'null', '3']) assert.match(read(x).wrong[0], /nicht lesbar/, x); assert.equal(read('\uFEFF{"name":"A B"}').name, 'A B'); });
test('what ends up in an address or a command is a plain word', () => {
  for (const bad of ['a&calc', 'a b', 'x/../y', 'a@b.c', '"', 7]) { const s = read({ devops: { organisation: bad }, azure: { subscription: bad } }); assert.equal(s.organisation, null); assert.equal(s.subscription, null); assert.equal(s.wrong.length, 2, String(bad)); }
  const s = read({ devops: { organisation: 'firma', projekt: 'Mein Projekt' }, azure: { subscription: 'Abo-1' } }); assert.deepEqual([s.organisation, s.project, s.subscription, s.wrong], ['firma', 'Mein Projekt', 'Abo-1', []]);
});
test('the folder of the repositories: whole paths only, one kind of slash', () => { assert.equal(read({ repos: 'E:\\Code\\' }).repos, 'E:/Code'); assert.equal(read({ repos: '../x' }).wrong.length, 1); });
test('the example is read without a complaint', () => assert.deepEqual(settings(join(ROOT, 'settings.example.json')).wrong, []));
test('profiles name their folders by place, unknown places stay as they are', () => {
  assert.deepEqual(placed({ a: ['{repos}/x', { b: '{anderes}/y' }], n: 1, z: null }), { a: ['D:/Repos/x', { b: '{anderes}/y' }], n: 1, z: null }); assert.match(placed('{daten}/a'), /^[^{\\]+\/a$/);
  for (const p of profiles()) assert.doesNotMatch(JSON.stringify([p.paths, p.files, p.control, p.steps]), /\{(repos|daten|kern)\}/, p.id);
});
test('prompts speak of the person in the settings', () => {
  assert.equal(named('Für {name}, {x}'), 'Für Kim, {x}'); const now = Date.parse('2027-01-01T07:00:00Z'); assert.match(prompt([], [], now), /Kim Muster \(Produkt und Buch\) arbeitet/);
  for (const kind of ['mail', 'chat', 'call', 'post', 'steps', 'code']) assert.doesNotMatch(draftPrompt({ title: 'T', why: 'W', help: { kind, who: '' } }, '', now, { text: 'a', wish: 'b' }), /\$\{|\{name\}/, kind);
  assert.equal(DEVOPS, 'https://dev.azure.com/beispiel');
});
test('the data folder is a whole path or left out', () => { assert.equal(read({ daten: 'D:\\Agenten\\zentrale\\' }).data, 'D:/Agenten/zentrale'); assert.equal(read({ daten: '' }).data, null); const s = read({ daten: 'daten' }); assert.equal(s.data, null); assert.match(s.wrong[0], /daten/); });
test('what the memory reads: whole or not at all, because excluded projects are known by these names', () => {
  assert.equal(read({}).memory, null); const good = read({ gedaechtnis: { repos: ['a', 'B C', 'a'], ordner: { 'X-wt-*': 'B C', 'Y-*': '*' } } }); assert.deepEqual(good.memory, { repos: ['a', 'B C'], folders: [['X-wt-*', 'B C'], ['Y-*', '*']], own: null }); assert.deepEqual(read({ gedaechtnis: { repos: [], privat: ['Buch', 'Buch'] } }).memory.own, ['Buch']);
  assert.equal(read({}).months, 12); assert.equal(read({ post: { monate: 6 } }).months, 6); for (const monate of [0, 1.5, '6', 121]) { const s = read({ post: { monate } }); assert.equal(s.months, 12); assert.match(s.wrong[0], /monate/); } assert.deepEqual(good.wrong, []);
  for (const bad of [3, {}, { repos: 'a' }, { repos: ['../x'] }, { repos: ['..'] }, { repos: ['a/b'] }, { repos: [''] }, { repos: ['a'], ordner: [] }, { repos: [], ordner: { 'a.*': 'b' } }, { repos: [], ordner: { a: '*' } }, { repos: [], ordner: { a: 1 } }, { repos: [], privat: 'Buch' }, { repos: [], privat: ['a/b'] }]) { const s = read({ gedaechtnis: bad }); assert.equal(s.memory, null, JSON.stringify(bad)); assert.match(s.wrong[0], /gedaechtnis/); }
});
test('speech needs the program and the model, both as whole paths', () => { assert.deepEqual(read({ diktat: { python: 'D:/v/python.exe', modell: 'D:/m', woerter: 'Eva, Muster' } }).dictation, { python: 'D:/v/python.exe', model: 'D:/m', words: 'Eva, Muster' }); assert.equal(read({ diktat: { python: 'D:/v/python.exe' } }).dictation, null); const s = read({ diktat: { python: 'python', modell: 'D:/m' } }); assert.equal(s.dictation, null); assert.match(s.wrong[0], /diktat\.python/); });
test('a profile can name the folder beside a place', () => { assert.equal(placed('{repos}/../x/a'), 'D:/x/a'); assert.equal(placed('{repos}/a/../b'), 'D:/Repos/a/../b'); assert.equal(placed('{anderes}/../x'), '{anderes}/../x'); });
