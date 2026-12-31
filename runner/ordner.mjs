// The queue for folders. An agent that changes files has its folder, and all below and above it, to itself; those that only read may share.
// daten/ordner: <pid>.wahl while a process draws its number, <pid>-<number>.json while it waits or works. The lower number goes first (Lamport's bakery), so nothing has to be locked. What a dead process left behind counts for nothing.
import { mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { DATA } from '../server/ort.mjs';
import { tr } from '../server/worte.mjs';

const LONGEST = 3 * 3600000; // (longer than waiting and working together: the number of the process belongs to somebody else by now)
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const real = f => { let p = resolve(f); try { p = realpathSync.native(p); } catch { /* gone: the path as it is written */ } return p.toLowerCase().replace(/[\\/]+$/, '') + sep; };
/** the same folder, or one inside the other */
export const overlap = (a, b) => { const x = real(a), y = real(b); return x.startsWith(y) || y.startsWith(x); };

/** everybody else who draws, waits or works. Unreadable (being written): in the way for a moment. */
function others(dir) {
  const list = [];
  for (const f of readdirSync(dir)) {
    const m = /^(\d+)(?:-(\d+)\.json|\.wahl)$/.exec(f); if (!m || Number(m[1]) === process.pid) continue; const file = join(dir, f);
    let old; try { old = Date.now() - statSync(file).mtimeMs > LONGEST; } catch { continue; } // (just left)
    if (old || !alive(Number(m[1]))) { rmSync(file, { force: true }); continue; }
    let x = null; if (m[2]) try { x = JSON.parse(readFileSync(file, 'utf8')); } catch { /* being written */ }
    list.push({ pid: Number(m[1]), number: m[2] ? Number(m[2]) : null, ...x, known: !!x });
  }
  return list;
}

/** waits for the folder; → release(). write: does the agent change files? wait(agent): called once if somebody is in the way */
export async function claim(agent, folder, write, { wait = () => {}, every = 2000, longest = 28 * 60000, dir = join(DATA, 'ordner') } = {}) {
  mkdirSync(dir, { recursive: true }); const begun = Date.now(), draws = join(dir, `${process.pid}.wahl`); let me = null, told = false;
  for (const f of readdirSync(dir)) if (f.startsWith(`${process.pid}-`)) rmSync(join(dir, f), { force: true }); // (left by a dead process with the same number)
  const release = () => { for (const f of [draws, me]) if (f) rmSync(f, { force: true }); process.off('exit', release); }; process.on('exit', release);
  try {
    writeFileSync(draws, ''); const number = Math.max(0, ...others(dir).map(o => o.number ?? 0)) + 1;
    me = join(dir, `${process.pid}-${number}.json`); writeFileSync(me, JSON.stringify({ agent, folder, write })); rmSync(draws, { force: true });
    for (;;) {
      const first = others(dir).find(o => !o.known || ((write || o.write) && (o.number < number || (o.number === number && o.pid < process.pid)) && overlap(folder, o.folder)));
      if (!first) return release;
      if (Date.now() - begun > longest) throw new Error(tr`Der Ordner wurde nicht frei${first.agent ? tr`, „${first.agent}“ arbeitet noch darin` : ''}.`);
      if (first.known && !told) { told = true; wait(first.agent); }
      await new Promise(r => setTimeout(r, first.known ? every : 50));
    }
  } catch (e) { release(); throw e; }
}
