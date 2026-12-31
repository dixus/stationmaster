// The field names of the settings: English and German mean the same, and a mix never opens anything by accident.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { inEnglish, inward, label, outward, PLUGIN } from '../server/feldnamen.mjs';
import { settings, settingsIn, switchModule } from '../server/ort.mjs';

const root = mkdtempSync(join(tmpdir(), 'felder-')), file = join(root, 'settings.json'); after(() => rmSync(root, { recursive: true, force: true }));
const put = j => { writeFileSync(file, JSON.stringify(j)); return file; }, read = j => settings(put(j), true), model = { model: 'm', input: 1, output: 2 }, modell = { modell: 'm', ein: 1, aus: 2 };
const EN = { language: 'de', name: 'Eva Miller', about: 'x', repos: 'D:/R', data: 'D:/d', groups: ['A'], devops: { organization: 'o', project: 'p' }, tasks: { planner: 'plan-123456789' }, azure: { subscription: 's', ai: { endpoint: 'https://a.openai.azure.com', small: model, large: model } }, mail: { tenant: 't', app: 'a', inbox: true, claude: true, months: 3 }, sending: { tenant: 't', app: 'b', signature: 'E' }, dictation: { python: 'D:/p.exe', model: 'D:/m', words: 'w' }, memory: { repos: ['r'], folders: { 'data-*': 'r' }, private: ['r'] }, plugins: [{ folder: 'D:/P', agents: ['a-1'] }], forbidden: ['Geheim'], off: ['ai', 'inbox', 'sending', 'dictation', 'mail'] };
const DE = { sprache: 'de', name: 'Eva Miller', ueber: 'x', repos: 'D:/R', daten: 'D:/d', gruppen: ['A'], devops: { organisation: 'o', projekt: 'p' }, aufgaben: { planner: 'plan-123456789' }, azure: { subscription: 's', ki: { endpunkt: 'https://a.openai.azure.com', klein: modell, gross: modell } }, post: { mandant: 't', app: 'a', eingang: true, claude: true, monate: 3 }, senden: { mandant: 't', app: 'b', signatur: 'E' }, diktat: { python: 'D:/p.exe', modell: 'D:/m', woerter: 'w' }, gedaechtnis: { repos: ['r'], ordner: { 'data-*': 'r' }, privat: ['r'] }, plugins: [{ ordner: 'D:/P', agenten: ['a-1'] }], verboten: ['Geheim'], aus: ['ki', 'eingang', 'senden', 'diktat', 'mail'] };

test('both languages mean the same, there and back', () => {
  assert.deepEqual(inward(EN), { j: DE, doubled: [] }); assert.deepEqual(inward(DE), { j: DE, doubled: [] }); assert.deepEqual(outward(DE), EN);
  const a = read(EN), b = read(DE); assert.deepEqual(a, b); assert.deepEqual(a.wrong, []); assert.equal(a.months, 3); assert.equal(a.memory.folders[0][0], 'data-*', 'names the user chose are not translated');
  assert.deepEqual(inward({ core: 1, rebuild: { root: '..', folder: 'f', also: [], protected: 'x', check: 'c', install: 'i' } }, PLUGIN).j, { kern: 1, umbau: { wurzel: '..', ordner: 'f', dazu: [], geschuetzt: 'x', pruefen: 'c', einrichten: 'i' } });
});
test('a field in both languages counts for nothing: no own models means nobody, not Claude', () => {
  const s = read({ ...EN, azure: { ai: EN.azure.ai, ki: DE.azure.ki } }); assert.equal(s.ai.endpoint, null); assert.match(s.wrong[0], /azure\.ai/);
  const m = read({ ...EN, gedaechtnis: DE.gedaechtnis }); assert.equal(m.memory, null); const p = read({ ...EN, mail: { ...EN.mail, eingang: true } }); assert.equal(p.mail.inbox, false);
});
test('a switch keeps the language of the file', () => {
  const was = { ...EN, off: undefined }; switchModule('ki', false, {}, put(was), join(root, 'd')); let j = JSON.parse(readFileSync(file, 'utf8')); assert.deepEqual(j.off, ['ai']); assert.equal(j.aus, undefined); assert.deepEqual(j.mail, EN.mail);
  switchModule('ki', true, {}, file, join(root, 'd')); assert.equal(JSON.parse(readFileSync(file, 'utf8')).off, undefined); assert.ok(readFileSync(join(root, 'd/settings.previous.json'), 'utf8').includes('"ai"'));
  switchModule('ki', false, {}, put({ ...DE, aus: undefined }), join(root, 'd')); j = JSON.parse(readFileSync(file, 'utf8')); assert.deepEqual(j.aus, ['ki']); assert.equal(j.off, undefined);
  const both = JSON.stringify({ ...EN, ueber: 'y' }); writeFileSync(file, both); assert.throws(() => switchModule('ki', false, {}, file, join(root, 'd'))); assert.equal(readFileSync(file, 'utf8'), both, 'nothing is lost');
});
test('the messages name the fields in the language of the page', () => { assert.equal(label('post.monate', true), 'mail.months'); assert.equal(label('post.monate', false), 'post.monate'); assert.equal(label('azure.ki.klein.ein', true), 'azure.ai.small.input'); assert.equal(inEnglish({ mail: {} }), true); assert.equal(inEnglish({ devops: { projekt: 'x' } }), false); });
test('settings.json comes first', () => { assert.equal(settingsIn(root), file); assert.equal(settingsIn(join(root, 'leer')), join(root, 'leer/settings.json').replaceAll('/', process.platform === 'win32' ? '\\' : '/')); });
