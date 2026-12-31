// The queue for the graphics card. Each agent holds it only while it speaks or films, so that several share a night.
// daten/gpu: belegt.json is held by the one at work; <time>-<pid>.json are the tickets of those who wait. A ticket or lock of a dead process counts for nothing.
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA } from '../server/ort.mjs';
import { tr } from '../server/worte.mjs';

const HOUR = 3600000, LONGEST = 6 * HOUR; // (longer than any step: the number of the process belongs to somebody else by now)
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const read = f => { try { const x = JSON.parse(readFileSync(f, 'utf8')); return { ...x, file: f, valid: alive(x.pid) }; } catch { try { return { file: f, valid: Date.now() - statSync(f).mtimeMs < 5000 }; } catch { return null; } } }; // (unreadable: being written, or left half written)
const tickets = dir => { try { return readdirSync(dir).filter(f => /^\d+-\d+\.json$/.test(f)).sort().map(f => read(join(dir, f))).filter(Boolean); } catch { return []; } };
const holder = dir => { const x = read(join(dir, 'belegt.json')); return x && x.valid && !(x.since && Date.now() - x.since > LONGEST) ? x : null; };

/** for the page: who has the card, who waits. Changes nothing. */
export function queue(dir = join(DATA, 'gpu')) { const plain = x => ({ agent: x.agent ?? '', since: x.since ?? null }), h = holder(dir); return { holder: h ? plain(h) : null, waiting: tickets(dir).filter(t => t.valid && t.agent).map(plain) }; }

/** waits for the card, first come first served; → { release, waited (ms) }. wait(holder): called once if it is taken */
export async function card(agent, { wait = () => {}, every = 5000, longest = 5 * HOUR, dir = join(DATA, 'gpu') } = {}) {
  mkdirSync(dir, { recursive: true }); const begun = Date.now(), lock = join(dir, 'belegt.json'), me = join(dir, `${begun}-${process.pid}.json`); let told = false;
  writeFileSync(me, JSON.stringify({ agent, pid: process.pid, since: begun }));
  try {
    for (;;) {
      const now = holder(dir), line = tickets(dir); for (const t of line) if (!t.valid) rmSync(t.file, { force: true });
      // (only the first in the line touches the lock, so nobody removes the fresh lock of another)
      if (!now && line.find(t => t.valid)?.file === me) {
        rmSync(lock, { force: true });
        try { const since = Date.now(); writeFileSync(lock, JSON.stringify({ agent, pid: process.pid, since }), { flag: 'wx' }); let held = true; return { waited: since - begun, release: () => { if (held) rmSync(lock, { force: true }); held = false; } }; } catch (e) { if (e.code !== 'EEXIST') throw e; }
      }
      if (Date.now() - begun > longest) throw new Error(tr`Die Grafikkarte wurde nicht frei.`);
      if (!told) { told = true; wait(now?.agent ?? line.find(t => t.valid && t.file !== me)?.agent ?? ''); }
      await new Promise(r => setTimeout(r, every));
    }
  } finally { rmSync(me, { force: true }); }
}
