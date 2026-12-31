// Sending, against a stand-in for Microsoft 365 on this computer. Nothing ever leaves it.
if (!process.env.ZENTRALE_EINSTELLUNGEN) throw new Error('Bitte mit „npm test“ starten.');
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
const root = mkdtempSync(join(tmpdir(), 'senden-')), EVA = '0a1b2c3d-0000-4000-8000-00000000abcd', ME = '00000000-0000-4000-8000-000000000001', log = []; let answer = () => null;
const stand = createServer((req, res) => { let t = ''; req.on('data', d => { t += d; }).on('end', () => {
  const path = decodeURIComponent(req.url), body = t ? JSON.parse(t) : null; log.push([req.method, path, body]); const own = answer(req.method, path); if (own === 'weg') return req.socket.destroy();
  const [status, out] = own ?? (path.startsWith('/users?') ? [200, { value: [{ id: EVA, displayName: 'Eva Beispiel', mail: 'eva@example.org' }] }] : path.startsWith('/users/') ? [200, { id: path.slice(7, 43), displayName: 'Eva Beispiel', mail: 'eva@example.org' }] : path === '/chats' ? [201, { id: '19:x@thread' }] : path === '/me/sendMail' ? [202, null] : [201, { id: '1' }]);
  res.writeHead(status, { 'content-type': 'application/json' }); res.end(out ? JSON.stringify(out) : ''); }); });
await new Promise(r => stand.listen(0, '127.0.0.1', r)); process.env.ZENTRALE_DATEN = join(root, 'daten'); process.env.ZENTRALE_GRAPH = `http://127.0.0.1:${stand.address().port}`;
const h = await import('../server/heute.mjs'), s = await import('../server/senden.mjs'), { settings } = await import('../server/ort.mjs'); after(() => { stand.close(); stand.closeAllConnections(); rmSync(root, { recursive: true, force: true }); });
const T = Date.now(), e = (key, kind) => ({ key, task: null, url: null, title: key, due: null, why: 'w', help: { kind, who: '', label: 'l' }, draft: { subject: 'S', text: 'x', check: '', made: 5 } }), sentOf = key => h.readPlan().focus.find(f => f.key === key).sent;
const fresh = () => { log.length = 0; answer = () => null; h.savePlan({ day: h.dayOf(T), made: T, before: h.dayOf(T), skipped: [], projects: [], small: null, focus: [e('m', 'mail'), e('c', 'chat'), e('n', 'steps')] }); };
const mail = { key: 'm', made: 5, kind: 'mail', to: 'eva@example.org; ben@example.org', subject: ' Betreff ', text: 'Hallo Eva,\r\nalles gut.' }, chat = { key: 'c', made: 5, kind: 'chat', to: EVA, name: 'Eva Beispiel', text: 'Hallo <b>Eva</b>' };

test('a mail goes out once, as it was confirmed', async () => {
  fresh(); await s.send(mail); assert.deepEqual(log, [['POST', '/me/sendMail', { message: { subject: 'Betreff', body: { contentType: 'Text', content: 'Hallo Eva,\nalles gut.' }, toRecipients: ['eva@example.org', 'ben@example.org'].map(address => ({ emailAddress: { address } })) } }]]);
  assert.equal(sentOf('m').to, 'eva@example.org, ben@example.org'); assert.equal(sentOf('m').unclear, undefined); await assert.rejects(s.send(mail), /schon verschickt/); assert.equal(log.length, 1);
  fresh(); const both = await Promise.allSettled([s.send(mail), s.send(mail)]); assert.deepEqual(both.map(r => r.status).sort(), ['fulfilled', 'rejected']); assert.equal(log.length, 1);
});
test('a chat goes to the colleague that was chosen, as plain text', async () => {
  fresh(); await s.send(chat); assert.deepEqual(log.map(l => l.slice(0, 2)), [['GET', `/users/${EVA}?$select=id,displayName,mail`], ['POST', '/chats'], ['POST', '/chats/19:x@thread/messages']]); assert.deepEqual(log[1][2].members.map(m => m['user@odata.bind'].slice(-39, -2)), [ME, EVA].map(x => `'${x}`)); assert.deepEqual(log[2][2], { body: { contentType: 'text', content: 'Hallo <b>Eva</b>' } });
  fresh(); for (const b of [{ name: 'Eva Anders' }, { to: ME }, { to: '../me' }, { to: 'eva@example.org' }]) await assert.rejects(s.send({ ...chat, ...b })); assert.ok(!log.some(l => l[0] === 'POST'));
});
test('what was not confirmed like this does not go out', async () => {
  fresh(); for (const b of [{ made: 4 }, { kind: 'chat' }, { key: 'n', kind: 'steps' }, { key: 'fremd' }, { text: ' ' }, { subject: '' }, { to: '' }, { to: 'eva' }, { to: 'Eva <eva@example.org>' }, { to: 'a@b.de\nBcc: x@y.de' }, { to: Array.from({ length: 11 }, (_, i) => `a${i}@b.de`).join(';') }, { text: 'x'.repeat(10001) }]) await assert.rejects(s.send({ ...mail, ...b }), undefined, JSON.stringify(b).slice(0, 60)); assert.equal(log.length, 0); assert.equal(sentOf('m'), undefined);
});
test('refused can be tried again, unclear cannot until there is a new draft', async () => {
  fresh(); answer = () => [403, { error: { message: 'Access denied' } }]; await assert.rejects(s.send(mail), /lehnt ab: Access denied/); assert.equal(sentOf('m'), undefined); answer = () => null; await s.send(mail); assert.equal(log.length, 2);
  for (const how of ['weg', [503, null]]) { fresh(); answer = () => how; await assert.rejects(s.send(mail), /unklar/); assert.equal(sentOf('m').unclear, true); answer = () => null; await assert.rejects(s.send(mail), /schon verschickt/); }
  h.saveDraft('m', { subject: 'S', text: 'neu', check: '', repo: '' }); await s.send({ ...mail, made: h.readPlan().focus[0].draft.made });
});
test('colleagues are looked up by name, and a quote cannot leave the search', async () => { fresh(); assert.deepEqual(await s.people('Ev"a'), [{ id: EVA, name: 'Eva Beispiel', mail: 'eva@example.org' }]); assert.match(log[0][1], /\$search="displayName:Ev a"&/); assert.deepEqual(await s.people('E'), []); assert.equal(log.length, 1); });
test('the sign-in to send is an app of its own', () => {
  const file = join(root, 'e.json'), read = x => { writeFileSync(file, JSON.stringify(x)); return settings(file); }, post = { mandant: 'm', app: 'a' };
  assert.equal(read({ post, senden: post }).sending, null); assert.match(read({ post, senden: post }).wrong[0], /dieselbe App/); assert.deepEqual(read({ post, senden: { mandant: 'm', app: 'b', signatur: 'Firma\nOrt' } }).sending, { tenant: 'm', app: 'b', signature: 'Firma\nOrt' }); assert.equal(read({ post }).sending, null);
});
test('only the page can send: nothing that runs by itself knows the module', () => {
  const top = join(import.meta.dirname, '..'), files = readdirSync(top, { recursive: true }).map(f => f.replaceAll('\\', '/')).filter(f => f.endsWith('.mjs') && !/^(test|node_modules|daten)\//.test(f)); assert.deepEqual(files.filter(f => /senden\.mjs'/.test(readFileSync(join(top, f), 'utf8'))).sort(), ['server/aktionen.mjs', 'server/index.mjs']);
});
test('a designed signature goes below, what was written stays text', async () => {
  const at = f => join(process.env.ZENTRALE_DATEN, f); fresh(); try {
    writeFileSync(at('signatur.html'), '<table><tr><td><b>Firma &amp; Co</b><br>Ort</td><td><img src="cid:logo"></td></tr></table>'); assert.equal(s.sending().signature, 'Firma & Co\nOrt'); await assert.rejects(s.send(mail), /Bild der Signatur/); assert.equal(sentOf('m'), undefined); assert.equal(log.length, 0);
    writeFileSync(at('signatur.png'), 'bild'); await s.send({ ...mail, text: 'Hallo <b>Eva</b>,\ngut & schön.' }); const { body, attachments } = log[0][2].message; assert.equal(body.contentType, 'HTML'); assert.match(body.content, /Hallo &lt;b&gt;Eva&lt;\/b&gt;,<br>gut &amp; schön\.<\/div><br><table>/); assert.deepEqual([attachments[0].contentId, attachments[0].isInline, Buffer.from(attachments[0].contentBytes, 'base64').toString()], ['logo', true, 'bild']);
  } finally { for (const f of ['signatur.html', 'signatur.png']) rmSync(at(f), { force: true }); }
});
