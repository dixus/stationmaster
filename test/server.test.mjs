// The real server, started on a port of its own: every file of the page has to arrive. The other tests use its parts only and would not notice a page that stays away.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
const ROOT = join(import.meta.dirname, '..');
const free = () => new Promise(ok => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

test('the server delivers the page and everything it loads', { timeout: 60000 }, async t => {
  const port = await free(), door = await free(), data = mkdtempSync(join(tmpdir(), 'zentrale-server-')), p = spawn(process.execPath, [join(ROOT, 'server/index.mjs')], { env: { ...process.env, PORT: String(port), ZENTRALE_DATEN: data, ZENTRALE_TELEFON: String(door) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let said = ''; p.stdout.on('data', d => { said += d; }); p.stderr.on('data', d => { said += d; }); t.after(async () => { const gone = new Promise(r => p.once('exit', r)); if (p.exitCode === null && p.kill()) await gone; rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
  const get = path => fetch(`http://127.0.0.1:${port}${path}`);
  for (let i = 0; ; i++) { try { await get('/icon.svg'); break; } catch { if (i > 150 || p.exitCode !== null) assert.fail(`did not start: ${said}`); await new Promise(r => setTimeout(r, 200)); } }
  const code = readFileSync(join(ROOT, 'server/index.mjs'), 'utf8'), paths = [...code.match(/^const PAGE = .*$/m)[0].matchAll(/'(\/[\w./-]*)': \[/g)].map(m => m[1]);
  assert.ok(paths.length > 10);
  for (const path of paths) { const r = await get(path), body = await r.text(); assert.equal(r.status, 200, `${path}: ${body.slice(0, 200)}`); assert.ok(body.length > 0, path); }
  assert.match(await (await get('/')).text(), /<html lang="de">/);
});
