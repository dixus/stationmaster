// What the person jots down: ideas, decisions, notes. They live in the memory (kind "idee"), so the search finds them and the backup holds them.
// The words stay as they were written; title, project and kind are added later by Claude or by hand.
import { randomUUID } from 'node:crypto';
import { hide } from '../server/claude.mjs';
import { closed, open, put, scrub, together } from './speicher.mjs';
import { known as word, tr } from '../server/worte.mjs';

export const ARTS = { idee: 'Idee', entscheidung: 'Entscheidung', notiz: 'Notiz' }, NOWHERE = 'Ohne Projekt', LONGEST_IDEA = 10000;
const day = t => new Date(t).toLocaleDateString('sv-SE'), first = s => { const l = s.split('\n')[0].trim(); return l.length > 80 ? l.slice(0, 79) + '…' : l; };
/** how it reads in the memory: what became of it belongs to it, so that the search tells it as well */
const body = i => `${word(ARTS[i.art]) ?? tr`Einfall`}: ${i.text}${i.state === 'verworfen' ? tr`\nVerworfen am ${day(i.changed)}${i.reason ? tr`, weil: ${i.reason}` : '.'}` : i.state === 'aufgabe' ? tr`\nAm ${day(i.changed)} als Aufgabe übernommen.` : ''}`;
const ROW = 'SELECT d.id, d.key, d.place, d.title, i.text, i.art, i.state, i.reason, i.via, i.made, i.changed, i.hint, i.sorted FROM idea i JOIN doc d ON d.id = i.doc';
const row = x => ({ ...x, sorted: !!x.sorted, hint: x.hint ? JSON.parse(x.hint) : null });
export const ideas = () => open().prepare(`${ROW} ORDER BY i.made DESC, d.id DESC`).all().map(row);
export function idea(id) { const x = open().prepare(`${ROW} WHERE d.id = ?`).get(Number(id) || 0); if (!x) throw new Error(tr`Diesen Eintrag gibt es nicht mehr.`); return row(x); }
export const unsorted = () => ideas().filter(i => !i.sorted).reverse();

/** keeps a text at once, before anybody thinks about it. The same text twice within ten minutes is one. → id */
export function jot(input, via, now = Date.now()) {
  const text = hide(String(input ?? '').replace(/\r\n?/g, '\n').trim()); if (text.length < 3) throw new Error(tr`Bitte einen Text eingeben.`); if (text.length > LONGEST_IDEA) throw new Error(tr`Der Text ist zu lang, höchstens ${LONGEST_IDEA} Zeichen.`);
  const same = ideas().find(i => i.state === 'offen' && i.text === text && now - i.made < 600000); if (same) return same.id;
  const key = `idee:${randomUUID()}`; if (!put({ kind: 'idee', key, place: NOWHERE, title: first(text), t: now, text: body({ text }) })) throw new Error(tr`„${NOWHERE}“ ist aus dem Gedächtnis ausgeschlossen, deshalb wurde nichts gespeichert. Bitte dort wieder zulassen.`);
  const { id } = open().prepare('SELECT id FROM doc WHERE key = ?').get(key); open().prepare('INSERT INTO idea (doc, text, via, made, changed) VALUES (?, ?, ?, ?, ?)').run(id, text, via, now, now); return id;
}
/** changes what is known about an entry, and with it what the memory says */
function set(id, more) {
  const i = { ...idea(id), ...more }; if (closed()(i.key, i.place)) throw new Error(tr`Dieses Projekt ist aus dem Gedächtnis ausgeschlossen.`);
  open().prepare('UPDATE idea SET art = ?, state = ?, reason = ?, changed = ?, hint = ?, sorted = ? WHERE doc = ?').run(i.art, i.state, i.reason, i.changed, i.hint ? JSON.stringify(i.hint) : null, i.sorted ? 1 : 0, i.id);
  put({ kind: 'idee', key: i.key, place: i.place, title: i.title, t: i.made, text: body(i) }); open().prepare('UPDATE doc SET place = ? WHERE id = ?').run(i.place, i.id); return i;
}
/** the projects an entry can belong to, with the newest conversations in them: the names alone say little */
export function projects() {
  const d = open(), no = closed(), names = d.prepare("SELECT place, max(t) AS t FROM doc WHERE kind IN ('gespraech', 'dokument', 'commit') GROUP BY place ORDER BY t DESC").all().filter(x => x.place !== NOWHERE && !no('', x.place));
  return names.map(({ place }) => ({ place, about: d.prepare("SELECT title FROM doc WHERE kind = 'gespraech' AND place = ? AND title <> '' ORDER BY t DESC LIMIT 6").all(place).map(x => x.title) }));
}
const known = place => place === NOWHERE || projects().some(p => p.place === place);
/** what Claude found out. Not if it was sorted by hand meanwhile */
export function arrange(id, { title, place, art, hint }) { if (idea(id).sorted) return idea(id); return set(id, { title: first(title) || idea(id).title, place: known(place) ? place : NOWHERE, art: Object.hasOwn(ARTS, art) ? art : 'notiz', hint, sorted: true }); }
export function correct(id, { place, art }) { if (!known(place)) throw new Error(tr`Dieses Projekt gibt es nicht.`); if (!Object.hasOwn(ARTS, art)) throw new Error(tr`Diese Art gibt es nicht.`); return set(id, { place, art, sorted: true }); }
const waiting = id => { const i = idea(id); if (i.state !== 'offen') throw new Error(tr`Das ist schon entschieden.`); return i; };
export function reject(id, reason, now = Date.now()) { waiting(id); const r = hide(String(reason ?? '').replace(/\s+/g, ' ').trim()); if (r.length > 500) throw new Error(tr`Der Grund ist zu lang.`); return set(id, { state: 'verworfen', reason: r, changed: now }); }
export function reopen(id, now = Date.now()) { if (idea(id).state !== 'verworfen') throw new Error(tr`Das ist nicht verworfen.`); return set(id, { state: 'offen', reason: '', changed: now }); }
/** add: puts it into the Planner; only when that worked the entry counts as a task. Two clicks at once make one task */
const busy = new Set();
export async function toTask(id, add, now = Date.now()) {
  const i = waiting(id); if (busy.has(i.id)) throw new Error(tr`Die Aufgabe wird gerade angelegt.`); busy.add(i.id);
  try { await add(i.title, tr`${i.text}\n\nQuelle: ${word(ARTS[i.art]) ?? tr`Einfall`} vom ${day(i.made)}, Stationmaster${i.place === NOWHERE ? '' : `, ${i.place}`}`); return set(i.id, { state: 'aufgabe', changed: now }); } finally { busy.delete(i.id); }
}
/** gone for good, without a trace of the title. → { docs } */
export function erase(id) { const i = idea(id); together(d => d.prepare('DELETE FROM doc WHERE id = ?').run(i.id)); scrub(); return { docs: [i.id] }; }
/** a hint must not go on telling what was forgotten */
export function forgetHints(docs) { const gone = new Set(docs); for (const i of ideas()) if (i.hint?.sources.some(s => gone.has(s.doc))) open().prepare('UPDATE idea SET hint = NULL WHERE doc = ?').run(i.id); scrub(); }
