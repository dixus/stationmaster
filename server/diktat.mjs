// Speaking instead of typing: the page sends a recording, a local listener writes it down. The recording is only ever in memory and never leaves this computer.
// The listener needs seconds to load and much memory, so it is woken when somebody starts to speak and sent away after a pause.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { DICTATION } from './ort.mjs';
import { tr } from '../public/sprache.js';

const RATE = 32000, PAUSE = 5 * 60000; // (bytes per second: 16 kHz, 16 bit, mono)
/** five minutes and a little */
export const MOST = 310 * RATE;
export class Unheard extends Error {}

export function listener({ start, pause = PAUSE, patience = 60000 }) {
  let child = null, waiting = null, timer = null, line = Promise.resolve();
  const rest = () => { clearTimeout(timer); timer = setTimeout(() => { if (!waiting) child?.stdin.end(); }, pause); timer.unref?.(); };
  function wake() {
    if (child) return rest(); const p = child = start(), lost = () => { if (child === p) child = null; const w = waiting; if (w?.by === p) { waiting = null; w.no(new Unheard(tr`Die Spracherkennung ist nicht gestartet oder hat abgebrochen.`)); } };
    p.on('error', lost); p.on('close', lost); p.stdin.on('error', () => {});
    createInterface({ input: p.stdout }).on('line', l => { let m; try { m = JSON.parse(l); } catch { return; } if (m.ready || waiting?.by !== p) return; const w = waiting; waiting = null; if (typeof m.text === 'string') w.ok(m.text); else w.no(new Unheard(tr`Die Aufnahme ließ sich nicht erkennen.`)); });
    rest();
  }
  /** one after the other */
  const hear = sound => { const mine = line.then(() => new Promise((ok, no) => {
    // (a listener that is just being sent away hears nothing more)
    if (child?.stdin.writableEnded) child = null; wake(); const p = child, late = setTimeout(() => { p.kill(); }, patience + 4000 * sound.length / RATE), done = f => x => { clearTimeout(late); rest(); f(x); };
    waiting = { by: p, ok: done(ok), no: done(no) }; const head = Buffer.alloc(4); head.writeUInt32LE(sound.length); p.stdin.write(head); p.stdin.write(sound);
  })); line = mine.catch(() => {}); return mine; };
  return { wake: () => { if (child?.stdin.writableEnded) child = null; wake(); }, hear, awake: () => !!child, stop: () => { clearTimeout(timer); child?.kill(); } };
}

/** without Python and the model named in the settings there is no microphone on the page */
export const HEARS = !!DICTATION && existsSync(DICTATION.python) && existsSync(DICTATION.model);
const ears = listener({ start: () => spawn(DICTATION.python, [join(import.meta.dirname, 'diktat.py'), DICTATION.model], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, DIKTAT_WOERTER: DICTATION.words } }) });
/** an empty recording only wakes the listener */
export async function dictate(sound) {
  if (!HEARS) throw new Unheard(tr`Auf diesem Rechner ist keine Spracherkennung eingerichtet.`); if (!sound.length) { ears.wake(); return ''; }
  if (sound.length % 2 || sound.length > MOST) throw new Unheard(tr`Diese Aufnahme ist nicht lesbar oder zu lang.`); return ears.hear(sound);
}
