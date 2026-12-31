// The user's tasks in Microsoft Planner, through planner.py, which signs in with the Azure CLI.
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { DEVOPS, PLAN, SETTINGS } from './ort.mjs';
import { tr } from '../public/sprache.js';

const SCRIPT = process.env.ZENTRALE_PLANNER ?? join(import.meta.dirname, 'planner.py'), FRESH = 120000;
const ENV = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1', ZENTRALE_PLAN: PLAN ?? '', ZENTRALE_ADO: DEVOPS && SETTINGS.project ? `${DEVOPS}/${encodeURIComponent(SETTINGS.project)}/_apis` : '' };
export const COLUMNS = ['In Arbeit', 'Nächste', 'Wartet', 'Backlog'];

/** the lines of planner.py list → [{ id, title, due, bucket }] */
export function tasks(out) {
  let bucket = null;
  return out.split(/\r?\n/).flatMap(l => {
    const b = /^\[(.+)\]$/.exec(l.trim()); if (b) { bucket = b[1]; return []; }
    const m = /^- (\S+) (.*?)(?: – fällig (\d{4}-\d\d-\d\d)(?: ÜBERFÄLLIG)?)?$/.exec(l.trim()); return m ? [{ id: m[1], title: m[2], due: m[3] ?? null, bucket }] : [];
  });
}
const python = (args, script = SCRIPT) => new Promise(ok => execFile('python', [script, ...args], { encoding: 'utf8', windowsHide: true, timeout: 60000, env: ENV }, (e, out, err) => ok({ good: !e, out: out ?? '', all: `${out}${err}` })));
const why = all => (/az login/i.test(all) ? tr`Planner nicht erreichbar: bitte einmal „az login“ ausführen.` : tr`Planner nicht erreichbar.`);

/** the open tasks, or a text that says why there are none */
export async function readTasks() { const r = await python(['list']); return r.good && /Planner-Aufgaben/.test(r.out) ? tasks(r.out) : why(r.all); }

/** what stands in the note of a task; '' if there is none, null if it cannot be read */
export async function readNote(id) { const r = await python([SCRIPT, id], join(import.meta.dirname, 'notiz.py')); return r.good ? r.out.trim() : null; }

/** every task, finished ones too, with its note; null if they cannot be read */
export async function readAll() { const r = await python([SCRIPT], join(import.meta.dirname, 'notiz.py')); if (!r.good) return null; try { return JSON.parse(r.out).map(t => ({ ...t, made: Date.parse(t.made), closed: t.closed ? Date.parse(t.closed) : null })); } catch { return null; } }

let cache = { list: null, at: 0, error: null }, reading = null, changes = 0;
/** what the page shows: at once if it was read before, and read again in the background when it is old */
export async function planner() {
  if (Date.now() - cache.at > FRESH) {
    reading ??= (async () => { const before = changes; try { const r = await readTasks(); if (before === changes) cache = typeof r === 'string' ? { ...cache, at: Date.now(), error: r } : { list: r, at: Date.now(), error: null }; } finally { reading = null; } })();
    if (!cache.list) await reading;
  }
  return { tasks: cache.list ?? [], at: cache.at, error: cache.error };
}
/** a new task; the text comes from the person, who has confirmed it */
export async function addTask(title, note, bucket = 'Backlog') {
  const r = await python(['add', `--bucket=${bucket}`, `--note=${note}`, '--', title]); if (!r.good) throw new Error(why(r.all)); changes++; cache = { ...cache, at: 0 };
}
/** completes the tasks whose own condition is met (planner.py sync) → [{ task, title, why }], null if that did not work */
export async function sync() { const r = await python(['sync']); return r.good ? r.out.split(/\r?\n/).flatMap(l => { const m = /^Automatisch erledigt: (\S+) (.*) – (.*)$/.exec(l.trim()); return m ? [{ task: m[1], title: m[2], why: m[3] }] : []; }) : null; }
/** for the agent, which has just read the task itself */
export async function finishTask(id) { const r = await python(['done', '--', id]); if (!r.good) throw new Error(why(r.all)); }
/** a finished task is open again */
export async function reopenTask(id, bucket) { const r = await python([SCRIPT, id, COLUMNS.includes(bucket) ? bucket : 'Nächste'], join(import.meta.dirname, 'wieder.py')); if (!r.good) throw new Error(why(r.all)); changes++; cache = { ...cache, at: 0, list: null }; }
/** done, or into another column. Only tasks from the list that was read; resolves to the task, or throws with a reason */
export async function change(id, bucket = null) {
  const t = (await planner()).tasks.find(t => t.id === id); if (!t) throw new Error(tr`Diese Aufgabe steht nicht mehr im Planner.`);
  if (bucket !== null && !COLUMNS.includes(bucket)) throw new Error(tr`Diese Spalte gibt es nicht.`);
  // (an id may begin with a dash, so it comes after --)
  const r = await python(bucket === null ? ['done', '--', t.id] : ['move', '--bucket', bucket, '--', t.id]); if (!r.good) throw new Error(why(r.all));
  // (Planner needs a moment until it tells the new state itself)
  changes++; cache = { ...cache, at: Date.now(), list: bucket === null ? cache.list.filter(x => x.id !== id) : cache.list.map(x => (x.id === id ? { ...x, bucket } : x)) }; return t;
}
