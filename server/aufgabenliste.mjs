// The simple task list of Stationmaster itself, for everybody without Microsoft Planner: one file in the data folder.
// The page and the agents are separate processes, so every change takes the lock, reads the file again and puts a whole new one in its place.
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA } from './ort.mjs';
import { tr } from '../public/sprache.js';

export const COLUMNS = ['In Arbeit', 'Nächste', 'Wartet', 'Backlog'];
const FILE = join(DATA, 'aufgaben.json'), LOCK = FILE + '.belegt', OLD = 10000, UNREADABLE = tr`Die Aufgabenliste (aufgaben.json) ist nicht lesbar.`;
const nap = ms => new Promise(ok => setTimeout(ok, ms));

/** an unreadable file is an error, never an empty list: the next change would overwrite everything */
function read() {
  if (!existsSync(FILE)) return [];
  let l; try { l = JSON.parse(readFileSync(FILE, 'utf8')); } catch { throw new Error(UNREADABLE); } if (!Array.isArray(l)) throw new Error(UNREADABLE); return l;
}
async function alter(work) {
  mkdirSync(DATA, { recursive: true }); const until = Date.now() + 2 * OLD;
  for (;;) {
    try { writeFileSync(LOCK, String(process.pid), { flag: 'wx' }); break; } catch (e) { if (!['EEXIST', 'EPERM', 'EACCES'].includes(e.code)) throw e; }
    // (left behind by a process that was stopped: a change takes milliseconds)
    try { if (Date.now() - statSync(LOCK).mtimeMs > OLD) { rmSync(LOCK, { force: true }); continue; } } catch { /* just released */ }
    if (Date.now() > until) throw new Error(tr`Die Aufgabenliste ist gerade belegt.`); await nap(20);
  }
  try { const list = read(), out = work(list); writeFileSync(FILE + '.neu', JSON.stringify(list, null, 1)); renameSync(FILE + '.neu', FILE); return out; } finally { rmSync(LOCK, { force: true }); }
}
const find = (list, id, done) => { const t = list.find(t => t.id === id && t.done === done); if (!t) throw new Error(tr`Diese Aufgabe steht nicht mehr in der Liste.`); return t; };
const brief = ({ id, title, due, bucket }) => ({ id, title, due, bucket });
const open = () => read().filter(t => !t.done).sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.made - b.made).map(brief);
const isDay = d => /^\d{4}-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);

/** the open tasks, or a text that says why there are none */
export async function readTasks() { try { return open(); } catch (e) { return e.message; } }
/** what stands in the note of a task; '' if there is none, null if it cannot be read */
export async function readNote(id) { try { return read().find(t => t.id === id)?.note ?? null; } catch { return null; } }
/** every task, finished ones too, with its note; null if they cannot be read */
export async function readAll() { try { return read(); } catch { return null; } }
/** what the page shows */
export async function planner() { try { return { tasks: open(), at: Date.now(), error: null }; } catch (e) { return { tasks: [], at: Date.now(), error: e.message }; } }

export async function addTask(title, note = '', bucket = 'Backlog', due = null) {
  const name = String(title ?? '').replace(/\s+/g, ' ').trim(), day = due || null;
  if (!name) throw new Error(tr`Bitte einen Titel eingeben.`); if (name.length > 250) throw new Error(tr`Der Titel ist zu lang.`); if (String(note ?? '').length > 20000) throw new Error(tr`Die Notiz ist zu lang.`);
  if (!COLUMNS.includes(bucket)) throw new Error(tr`Diese Spalte gibt es nicht.`); if (day !== null && !(typeof day === 'string' && isDay(day))) throw new Error(tr`Dieses Datum gibt es nicht.`);
  await alter(l => { l.push({ id: 'a' + randomBytes(5).toString('hex'), title: name, note: String(note ?? ''), due: day, bucket, done: false, made: Date.now(), closed: null }); });
}
/** conditions in Azure DevOps belong to the Planner; here nothing is ticked off by itself */
export async function sync() { return []; }
const finish = t => { t.done = true; t.closed = Date.now(); return brief(t); };
export async function finishTask(id) { await alter(l => finish(find(l, id, false))); }
/** a finished task is open again */
export async function reopenTask(id, bucket) { await alter(l => { Object.assign(find(l, id, true), { done: false, closed: null, bucket: COLUMNS.includes(bucket) ? bucket : 'Nächste' }); }); }
/** done, or into another column; resolves to the task as it was, or throws with a reason */
export async function change(id, bucket = null) {
  if (bucket !== null && !COLUMNS.includes(bucket)) throw new Error(tr`Diese Spalte gibt es nicht.`);
  return alter(l => { const t = find(l, id, false), was = brief(t); if (bucket === null) finish(t); else t.bucket = bucket; return was; });
}
