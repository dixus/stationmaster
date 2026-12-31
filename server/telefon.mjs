// The dashboard on a telephone in the same network. A second door beside the server, and it only shows:
// GET alone, the dashboard and its numbers alone, and only for devices that were paired with the code on this computer's screen.
// The door is shut while no device is known and no code is shown. Nothing here can change anything.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { dirname, join } from 'node:path';
import { DATA } from './ort.mjs';
import { qr } from './qr.mjs';
import { tr } from '../public/sprache.js';

const MIN = 60000, OPEN = 5 * MIN, MOST = 5, TRIES = 5, YEAR = 365 * 86400;
const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/, NOT_REAL = /vEthernet|WSL|Hyper-V|VMware|VirtualBox|Docker|Loopback|Bluetooth|Tailscale|ZeroTier/i;
const HEAD = { 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'" };
const send = (res, code, type, body, more = {}) => { res.writeHead(code, { ...HEAD, 'Content-Type': type + '; charset=utf-8', ...more }); res.end(body); };
const hash = token => createHash('sha256').update(token).digest('hex'), same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
/** what is said about a device comes from a fixed list, never from what it sends */
const kind = ua => (/iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? (/Mobile/.test(ua) ? tr`Android-Telefon` : tr`Android-Tablet`) : /Windows|Macintosh|Linux/.test(ua) ? tr`Rechner` : tr`Gerät`);

/** the addresses of this computer in a home or office network, the most likely one first */
export function lan(nets = networkInterfaces()) {
  const rank = a => (NOT_REAL.test(a.name) ? 4 : 0) + (a.address.startsWith('192.168.') ? 0 : a.address.startsWith('169.254.') ? 3 : 1);
  return Object.entries(nets).flatMap(([name, list]) => (list ?? []).filter(a => (a.family === 'IPv4' || a.family === 4) && !a.internal && PRIVATE.test(a.address)).map(a => ({ name, address: a.address }))).sort((a, b) => rank(a) - rank(b));
}

/** serve: path → { type, body } or null, what a paired device may see */
export function phone({ port, serve, file = join(DATA, 'telefon.json'), nets = networkInterfaces, bind = '0.0.0.0', now = Date.now }) {
  let devices = [], pairing = null, server = null, opening = null, tries = 0;
  try { if (existsSync(file)) devices = JSON.parse(readFileSync(file, 'utf8')).devices.filter(d => typeof d?.hash === 'string' && typeof d.id === 'string'); } catch { devices = []; }
  const save = () => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file + '.neu', JSON.stringify({ devices }, null, 1)); renameSync(file + '.neu', file); };
  const at = () => server?.address()?.port ?? port, codeOpen = () => !!pairing && now() < pairing.until;
  /** shut again as soon as nobody is expected */
  function tidy() { if (!codeOpen()) pairing = null; if (!devices.length && !pairing && server) { const s = server; server = null; s.close(); s.closeAllConnections(); } }
  function listen() {
    if (server) return Promise.resolve();
    return opening ??= new Promise((ok, no) => { const s = createServer(handle); s.once('error', e => no(new Error(e.code === 'EADDRINUSE' ? tr`Der Port ${port} für das Telefon ist belegt.` : tr`Der Zugang fürs Telefon ließ sich nicht öffnen: ${e.message}`))); s.listen(port, bind, () => { server = s; ok(); }); }).finally(() => { opening = null; });
  }
  function pair(req, res, code) {
    if (!codeOpen()) { tidy(); return send(res, 403, 'text/plain', tr`Dieser Code gilt nicht mehr. Zeig am Rechner unter „Mehr“, „Telefon“ einen neuen an.`); }
    if (!same(code, pairing.code)) { if (++tries >= TRIES) pairing = null; tidy(); return send(res, 403, 'text/plain', tr`Dieser Code stimmt nicht.`); }
    const token = randomBytes(32).toString('base64url'); devices.push({ id: randomBytes(4).toString('hex'), name: kind(String(req.headers['user-agent'] ?? '')), hash: hash(token), since: now(), last: now() }); pairing = null; save();
    send(res, 303, 'text/plain', tr`Verbunden.`, { Location: '/', 'Set-Cookie': `zentrale=${token}; Max-Age=${YEAR}; Path=/; HttpOnly; SameSite=Lax` });
  }
  async function handle(req, res) {
    try {
      // (only from the same network, and only under this computer's own address: a foreign page cannot get here through a name)
      const from = (req.socket.remoteAddress ?? '').replace(/^::ffff:/, ''), own = [...lan(nets()).map(a => a.address), '127.0.0.1'];
      if (!(PRIVATE.test(from) || from === '127.0.0.1') || !own.some(a => req.headers.host === `${a}:${at()}`)) return send(res, 403, 'text/plain', tr`Nur aus dem eigenen Netz.`);
      if (req.method !== 'GET') return send(res, 405, 'text/plain', tr`Das geht hier nicht.`);
      const { pathname } = new URL(req.url, 'http://localhost'), code = /^\/k\/([\w-]{16})$/.exec(pathname); if (code) return pair(req, res, code[1]);
      const token = /(?:^|;\s*)zentrale=([\w-]{43})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1], d = token && devices.find(d => d.hash === hash(token));
      if (!d) return send(res, 403, 'text/plain', tr`Dieses Gerät ist nicht verbunden. Zeig am Rechner unter „Mehr“, „Telefon“ den Code an und lies ihn mit der Kamera.`);
      if (now() - d.last > 10 * MIN) { d.last = now(); try { save(); } catch { /* the next time then */ } }
      const out = await serve(pathname); if (!out) return send(res, 404, 'text/plain', tr`Nicht gefunden.`); send(res, 200, out.type, out.body);
    } catch (e) { console.error(e); if (!res.headersSent) send(res, 500, 'text/plain', tr`Das ging nicht.`); else res.destroy(); }
  }
  return {
    /** for the page: who is paired and whether a code is open. Never the code or a key */
    view() { tidy(); return { on: !!server, port: at(), most: MOST, until: pairing?.until ?? null, addresses: lan(nets()), devices: devices.map(({ hash: _, ...d }) => d) }; },
    /** opens the door and shows a code for five minutes; it works once */
    async pair() {
      const list = lan(nets()); if (!list.length) throw new Error(tr`Dieser Rechner ist in keinem WLAN oder Netz, aus dem ein Telefon ihn erreichen könnte.`); if (devices.length >= MOST) throw new Error(tr`Es sind schon ${MOST} Geräte verbunden. Trenn zuerst eines.`);
      await listen(); pairing = { code: randomBytes(12).toString('base64url'), until: now() + OPEN }; tries = 0; setTimeout(tidy, OPEN + 1000).unref();
      return { until: pairing.until, links: list.map(a => { const url = `http://${a.address}:${at()}/k/${pairing.code}`; return { ...a, url, qr: qr(url) }; }) };
    },
    /** → the name of the device that may no longer look */
    drop(id) { const d = devices.find(d => d.id === id); if (!d) throw new Error(tr`Dieses Gerät ist nicht verbunden.`); devices = devices.filter(x => x !== d); save(); tidy(); return d.name; },
    /** at the start of the server: open only if a device is known */
    start() { return devices.length ? listen().catch(e => console.error(e.message)) : Promise.resolve(); },
    stop() { pairing = null; if (server) { const s = server; server = null; s.close(); s.closeAllConnections(); } },
  };
}
let door = null;
/** the one door of this server; null in a process that has none */
export const openDoor = options => (door = phone(options)), theDoor = () => door;
