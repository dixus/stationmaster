// The sent mail, against pages made up here; Microsoft is not asked.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
const root = mkdtempSync(join(tmpdir(), 'post-')); process.env.ZENTRALE_DATEN = root; after(() => rmSync(root, { recursive: true, force: true }));
const p = await import('../wissen/post.mjs');
const m = (id, to, text, over = {}) => ({ id, conversationId: 'c' + id, subject: 'Betreff ' + id, sentDateTime: '2026-12-01T10:00:00Z', toRecipients: to.map(name => ({ emailAddress: { name, address: 'x@example.org' } })), body: { content: text }, ...over });

test('the sign-in is encrypted, and the plain one from before moves over', { skip: process.platform !== 'win32' }, async () => {
  const plain = join(root, 'post.json'), kept = join(root, 'post.dat'); writeFileSync(plain, JSON.stringify({ refresh: 'geheim-1' }));
  assert.equal(await p.kept(), 'geheim-1'); assert.ok(!existsSync(plain)); assert.ok(!readFileSync(kept).includes('geheim')); await p.store('geheim-2'); assert.equal(await p.kept(), 'geheim-2');
});
test('only what the person wrote is kept, the quoted mail below is cut', () => {
  assert.equal(p.own('Hallo Eva,\r\n\r\ndie Domains sind gekündigt.\r\n\r\n\r\n\r\nGruß\r\n\r\nVon: Eva Beispiel <eva@example.org>\r\nGesendet: Montag\r\nBitte kündigen.'), 'Hallo Eva,\n\ndie Domains sind gekündigt.\n\nGruß');
  assert.equal(p.own('Passt.\n\nAm 01.12.2026 um 10:00 schrieb Eva Beispiel:\n> alt'), 'Passt.'); assert.equal(p.own('Passt.\n-----Ursprüngliche Nachricht-----\nalt'), 'Passt.'); assert.equal(p.own('Von: der Sache her gut, sagte er.'), 'Von: der Sache her gut, sagte er.');
  assert.equal(p.own('Die Rechnung kommt von: uns.'), 'Die Rechnung kommt von: uns.'); assert.equal(p.own(null), '');
  assert.equal(p.own('Hallo,\ndas passt.\n\nViele Grüße\nKim\n\nBeispiel GmbH\nTel. 0123'), 'Hallo,\ndas passt.\n\nViele Grüße'); assert.equal(p.own('Viele Grüße an alle, die das lesen und sich fragen, was das soll.\nMehr.'), 'Viele Grüße an alle, die das lesen und sich fragen, was das soll.\nMehr.');
});
test('all pages are read and counted', async () => {
  const pages = { first: { value: [m('1', ['Eva', 'Ben'], 'Ein Text, der lang genug ist, um als Mail mit Inhalt zu zählen.'), m('2', ['Eva'], 'Ok')], '@odata.nextLink': 'next' }, next: { value: [m('3', [], 'x'.repeat(50), { conversationId: 'c1' })] } }, asked = [];
  const list = await p.sent(Date.parse('2026-11-01'), async url => { asked.push(url); return pages[url === 'next' ? 'next' : 'first']; });
  assert.equal(asked.length, 2); assert.match(asked[0], /sentitems.*sentDateTime%20ge%202026-11-01/); assert.deepEqual(list.map(x => x.id), ['1', '2', '3']); assert.deepEqual(list[0].to, ['Eva', 'Ben']);
  const c = p.count(list); assert.equal(c.mails, 3); assert.equal(c.empty, 1); assert.equal(c.threads, 2); assert.deepEqual(c.to[0], ['Eva', 2]);
});
