// Conversations that end with a question, against an own folder.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
const root = mkdtempSync(join(tmpdir(), 'offen-')); process.env.ZENTRALE_DATEN = join(root, 'daten');
const m = await import('../wissen/speicher.mjs'), o = await import('../wissen/offen.mjs'); after(() => { m.close(); rmSync(root, { recursive: true, force: true }); });
const T = Date.now() - 3600000, home = join(root, 'claude'), say = (me, text, t) => ({ me, text, t }), talk = (key, rows, from = 0, at = 1000) => m.grow({ key: `p/${key}.jsonl`, place: 'Alpha', title: key, from, at, rows });
mkdirSync(join(home, 'projects/p'), { recursive: true });

test('a message asks if its last paragraph does', () => {
  assert.equal(o.asked('Fertig.\n\nSoll ich  das\ncommitten?'), 'Soll ich das committen?'); assert.equal(o.asked('Was nun? Ich habe es so gemacht.\n\nAlles ist erledigt.'), null); assert.equal(o.asked(''), null); assert.equal(o.asked('Fertig.\n\n**Passt das so?**'), '**Passt das so?**'); assert.equal(o.asked('> Was meinst du? fragte er.'), null); assert.equal(o.asked('> Machst du das selbst?'), null); assert.equal(o.asked('Ist es das? Dann mache ich weiter.'), null); assert.equal(o.asked('x'.repeat(500) + '?').length, 400);
});
test('shown is what ends with a question of Claude and did not go on since', () => {
  talk('fragt', [say(true, 'Mach das.', T), say(false, 'Gemacht.\n\nSoll ich committen?', T + 1)]); talk('fertig', [say(true, 'Mach das.', T), say(false, 'Alles erledigt.', T + 2)]); talk('wartet', [say(false, 'Passt das?', T), say(true, 'Ja.', T + 3)]); talk('alt', [say(false, 'Noch gewünscht?', T - 30 * 86400000)]); talk('weiter', [say(false, 'Soll ich?', T + 4)]);
  writeFileSync(join(home, 'projects/p/fragt.jsonl'), '{"cwd":"D:\\\\Repos\\\\alpha","x":1}'.padEnd(10)); writeFileSync(join(home, 'projects/p/weiter.jsonl'), 'x'.repeat(2000));
  const list = o.openChats(Date.now(), { home }); assert.deepEqual(list.map(c => [c.session, c.title, c.text, c.folder]), [['fragt', 'fragt', 'Soll ich committen?', 'D:\\Repos\\alpha']]);
  // (without the file it still shows; ticked off it is gone until it asks again)
  rmSync(join(home, 'projects/p/weiter.jsonl')); assert.deepEqual(o.openChats(Date.now(), { home }).map(c => c.session), ['weiter', 'fragt']);
  const id = '0a1b2c3d-0000-4000-8000-00000000abcd'; assert.throws(() => o.chatLink(list[0].id, { home }), /Ordner/); assert.throws(() => o.chatLink(99999, { home }), /nicht mehr offen/);
  talk(id, [say(false, 'Weiter?', T - 5)]); writeFileSync(join(home, `projects/p/${id}.jsonl`), '{"cwd":"D:\\\\Repos\\\\alpha"}'.padEnd(10)); const mine = o.openChats(Date.now(), { home }).find(c => c.session === id); assert.deepEqual(o.chatLink(mine.id, { home }), { folder: 'D:\\Repos\\alpha', link: `vscode://anthropic.claude-code/open?session=${id}` }); o.chatDone(mine.id);
  o.chatDone(list[0].id); assert.deepEqual(o.openChats(Date.now(), { home }).map(c => c.session), ['weiter']); assert.throws(() => o.chatDone(99999), /nicht mehr/);
  talk('fragt', [say(true, 'Ja.', T + 5), say(false, 'Und pushen?', T + 6)], 1000, 1000); assert.deepEqual(o.openChats(Date.now(), { home }).map(c => c.text), ['Und pushen?', 'Soll ich?']);
});
