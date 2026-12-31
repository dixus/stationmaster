// The door for a telephone, against a stand-in network on this computer alone: pairing, what a paired device may see, and that nothing else gets in.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { check, qr } from '../server/qr.mjs';
import { lan, phone } from '../server/telefon.mjs';

const root = mkdtempSync(join(tmpdir(), 'telefon-')), file = join(root, 'telefon.json'); let clock = Date.now();
// (the stand-in network says this computer is 127.0.0.1 … which the door accepts as its own address anyway)
const nets = () => ({ WLAN: [{ family: 'IPv4', internal: false, address: '192.168.7.7' }] }), make = () => phone({ port: 0, bind: '127.0.0.1', file, nets, now: () => clock, serve: async p => (p === '/' ? { type: 'text/html', body: 'Dashboard' } : p === '/api/dash' ? { type: 'application/json', body: '{"ok":true}' } : null) });
const door = make(); after(() => { door.stop(); rmSync(root, { recursive: true, force: true }); });
const get = (path, { cookie, host, method = 'GET' } = {}) => new Promise((ok, no) => { const port = door.view().port, r = request({ host: '127.0.0.1', port, path, method, headers: { Host: host ?? `127.0.0.1:${port}`, ...(cookie ? { Cookie: cookie } : {}), 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0) <script>' } }, x => { let t = ''; x.on('data', d => { t += d; }).on('end', () => ok({ status: x.statusCode, text: t, cookie: x.headers['set-cookie']?.[0]?.split(';')[0], headers: x.headers })); }); r.on('error', no); r.end(); });
const codeOf = links => new URL(links[0].url).pathname;

test('a QR code has the right size and the known check bytes', () => {
  // (the example of the standard: "HELLO WORLD" in version 1-M)
  assert.deepEqual(check([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17], 10), [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  const m = qr('http://192.168.1.42:4821/k/AbCdEfGhIjKlMnOp'); assert.equal(m.length, 33); assert.ok(m.every(r => /^[01]{33}$/.test(r)));
  assert.equal(m[0].slice(0, 8), '11111110'); assert.equal(m[6].slice(0, 8), '11111110'); assert.equal(m[3].slice(0, 7), '1011101'); assert.equal(qr('x'.repeat(181)), null);
});
test('the addresses of a home network come first, virtual ones last', () => {
  const list = lan({ 'vEthernet (WSL)': [{ family: 'IPv4', internal: false, address: '172.21.32.1' }], WLAN: [{ family: 'IPv4', internal: false, address: '192.168.1.82' }, { family: 'IPv6', internal: false, address: 'fe80::1' }], Loopback: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }], Mobil: [{ family: 'IPv4', internal: false, address: '80.1.2.3' }] });
  assert.deepEqual(list.map(a => a.address), ['192.168.1.82', '172.21.32.1']);
});
test('the door is shut until a code is shown, and a code works once', async () => {
  assert.equal(door.view().on, false); const { links, until } = await door.pair(); assert.equal(door.view().on, true); assert.ok(until > clock); assert.match(links[0].url, /^http:\/\/192\.168\.7\.7:\d+\/k\/[\w-]{16}$/); assert.ok(links[0].qr.length >= 29);
  assert.equal(JSON.stringify(door.view()).includes(codeOf(links).slice(3)), false); // (what the page asks for again and again never holds the code)
  assert.equal((await get('/')).status, 403); assert.equal((await get('/api/dash')).status, 403); assert.equal((await get('/k/AAAAAAAAAAAAAAAA')).status, 403);
  const r = await get(codeOf(links)); assert.equal(r.status, 303); assert.match(r.headers['set-cookie'][0], /HttpOnly; SameSite=Lax$/); assert.equal((await get(codeOf(links))).status, 403);
  assert.equal((await get('/', { cookie: r.cookie })).text, 'Dashboard'); assert.equal((await get('/api/dash', { cookie: r.cookie })).text, '{"ok":true}');
  const d = door.view().devices; assert.deepEqual(d.map(x => x.name), ['iPhone']); assert.equal(JSON.stringify(d).includes('hash'), false); assert.equal(readFileSync(file, 'utf8').includes(r.cookie.split('=')[1]), false); // (only a hash of the key is kept)
  test.cookie = r.cookie;
});
test('a paired device can only look', async () => {
  const cookie = test.cookie; assert.equal((await get('/api/state', { cookie })).status, 404); assert.equal((await get('/api/act', { cookie, method: 'POST' })).status, 405); assert.equal((await get('/app.js', { cookie })).status, 404);
  assert.equal((await get('/', { cookie, host: 'evil.example' })).status, 403); assert.equal((await get('/', { cookie: 'zentrale=' + 'A'.repeat(43) })).status, 403);
});
test('a code ends after five minutes and after five wrong tries', async () => {
  const a = await door.pair(); clock += 6 * 60000; assert.equal((await get(codeOf(a.links))).status, 403); assert.equal(door.view().until, null);
  const b = await door.pair(); for (let i = 0; i < 5; i++) assert.equal((await get('/k/BBBBBBBBBBBBBBBB')).status, 403); assert.equal((await get(codeOf(b.links))).status, 403);
});
test('the devices outlast a restart, and the door shuts when the last one is dropped', async () => {
  const again = make(); assert.deepEqual(again.view().devices.map(d => d.name), ['iPhone']);
  const id = door.view().devices[0].id; assert.throws(() => door.drop('gibtesnicht'), /nicht verbunden/); assert.equal(door.drop(id), 'iPhone'); assert.equal(door.view().on, false); assert.ok(existsSync(file)); assert.deepEqual(make().view().devices, []);
});
test('without a network there is no code', async () => { await assert.rejects(phone({ port: 0, file: join(root, 'leer.json'), nets: () => ({}), serve: async () => null }).pair(), /in keinem WLAN/); });
