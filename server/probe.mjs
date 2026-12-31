// A trial run of an agent that does not exist yet: the filled form is run once, without a Windows task and without a profile among the agents.
// There is one at a time. It lies in daten/probe, its run in daten/laeufe/probe, and the next one takes its place.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { check, Invalid } from './neu.mjs';
import { DATA, OWN, ROOT } from './ort.mjs';
import { tr } from '../public/sprache.js';

export const PROBE = 'probe', HOME = join(DATA, 'probe'), RUNS = join(DATA, 'laeufe', PROBE);
const LOCK = join(DATA, 'sperren', PROBE), read = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
let child = null, stopped = false;
export const going = () => (child ? true : existsSync(LOCK) && alive(Number(readFileSync(LOCK, 'utf8'))));
const latest = () => { const f = existsSync(RUNS) && readdirSync(RUNS).filter(f => f.endsWith('.json')).sort().at(-1); return f ? { file: join(RUNS, f), run: read(join(RUNS, f)) } : null; };
/** what the result depends on; the schedule and the name do not matter */
const same = (a, b) => ['model', 'rights', 'folder'].every(k => a?.[k] === b?.[k]);

export function start(b, run = (...a) => spawn(process.execPath, a, { windowsHide: true, stdio: 'ignore' })) {
  const c = check({ ...b, name: b.name || tr`Probelauf` }); if (going()) throw new Invalid(tr`Es läuft noch ein Probelauf. Warte, bis er fertig ist, oder brich ihn ab.`);
  rmSync(RUNS, { recursive: true, force: true }); mkdirSync(HOME, { recursive: true }); stopped = false;
  writeFileSync(join(HOME, PROBE + '.md'), c.prompt + '\n'); writeFileSync(join(HOME, PROBE + '.json'), JSON.stringify({ name: c.name, runner: { ...c.runner, remember: false } }, null, 2) + '\n');
  const p = child = run(join(ROOT, 'runner', 'lauf.mjs'), PROBE), over = () => { if (child === p) child = null; }; p.on('error', over); p.on('exit', over);
}
/** only the trial this server started is ever ended, with the Claude it started */
export function stop() {
  if (!child) throw new Invalid(tr`Es läuft kein Probelauf, der sich abbrechen lässt.`);
  stopped = true; spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 20000 }); rmSync(LOCK, { force: true });
}
/** for the page: no prompt, only what it shows */
export function view() {
  const running = going(), r = latest()?.run; if (!running && !r && !existsSync(join(HOME, PROBE + '.json'))) return { running: false, run: null };
  const work = r?.steps?.find(s => s.step === 'arbeit');
  if (!running && !r?.end) return { running, run: { start: r?.start ?? null, outcome: stopped ? 'stopped' : 'problem', text: stopped ? tr`Du hast den Probelauf abgebrochen.` : tr`Der Probelauf ist nicht zu Ende gekommen.`, result: null, trace: [] } };
  return { running, run: r && { start: r.start, end: r.end, outcome: r.outcome, text: r.text, result: r.result, cost: work?.cost ?? null, trace: (work?.trace ?? []).slice(-4).map(t => t.text) } };
}
/** the trial becomes the first run of the agent, if it was made with the same order. One that may only describe its changes is no report to compare with */
export function hand(p) {
  const last = latest(), was = read(join(HOME, PROBE + '.json')); if (going() || last?.run?.outcome !== 'good' || p.runner.rights === 'edit' || !same(was?.runner, p.runner)) return false;
  if (readFileSync(join(HOME, PROBE + '.md'), 'utf8').trim() !== readFileSync(join(OWN, p.id + '.md'), 'utf8').trim()) return false;
  const to = join(DATA, 'laeufe', p.id); mkdirSync(to, { recursive: true }); copyFileSync(last.file, join(to, last.run.id + '.json')); rmSync(RUNS, { recursive: true, force: true }); return true;
}
