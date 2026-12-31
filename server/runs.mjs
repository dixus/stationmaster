// Turns task scheduler events into runs.
import { tr } from '../public/sprache.js';
const failed = () => ({ 101: tr`Start fehlgeschlagen`, 111: tr`Lauf wurde beendet`, 203: tr`Programm ließ sich nicht starten`, 329: tr`Zeitlimit überschritten` });

/** events of one task, oldest first -> [{ id, start, end, code, running, problem }] */
export function runsFrom(events, isRunning) {
  const runs = new Map(), FAILED = failed();
  for (const e of events) {
    const t = new Date(e.t).getTime();
    let r = runs.get(e.run);
    if (!r) { if (e.id !== 100 && e.id !== 101) continue; runs.set(e.run, r = { id: e.run, start: t, end: null, code: null, running: false, problem: null }); }
    if (e.id === 201) r.code = e.code;
    if (e.id === 102 || e.id === 103 || e.id === 101 || e.id === 111) r.end = t;
    if (FAILED[e.id]) r.problem = FAILED[e.id];
  }
  const list = [...runs.values()].sort((a, b) => a.start - b.start);
  list.forEach((r, i) => {
    if (!r.end) { if (isRunning && i === list.length - 1) r.running = true; else { r.end = r.start; r.problem ??= tr`Kein Ende im Protokoll, vermutlich ging der Rechner aus`; } }
    if (r.code) r.problem ??= tr`Beendet mit Fehlercode ${r.code}`;
  });
  return list;
}
