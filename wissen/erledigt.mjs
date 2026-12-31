// What was found to be done without the user ticking it off: the news it is judged by, and the record of what it was judged to be, with its source. Made by abgleich/lauf.mjs.
// The record is also a text in the memory, so that "Frag mich" and the look up from Claude Code know that it is done, when, and which conversation did it.
import { PLACE } from '../server/aufgaben.mjs';
import { drop, open, put, together } from './speicher.mjs';
import { tr } from '../server/worte.mjs';

const DAY = 86400000, table = () => { const d = open(); d.exec("CREATE TABLE IF NOT EXISTS finished (key TEXT PRIMARY KEY, task TEXT, bucket TEXT NOT NULL DEFAULT '', title TEXT NOT NULL, doc INTEGER, source TEXT NOT NULL DEFAULT '', t INTEGER NOT NULL, made INTEGER NOT NULL, why TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'erledigt')"); return d; };
const cut = (s, head, tail) => (s.length > head + tail + 20 ? `${s.slice(0, head)} […] ${s.slice(-tail)}` : s), memory = x => `erledigt:${x.key}`;
/** how far the memory is filled; by number and not by time, because a mail comes in later than it was sent */
export const newest = () => open().prepare('SELECT coalesce(max(id), 0) AS id FROM piece').get().id;
/** the number just before the first piece since a time */
export const before = t => (open().prepare("SELECT min(p.id) AS id FROM piece p JOIN doc d ON d.id = p.doc WHERE d.kind IN ('gespraech', 'mail') AND p.t >= ?").get(t).id ?? newest() + 1) - 1;
/** conversations and sent mail with something new after piece `from`: every message, with `back` earlier ones for the context. What Claude said on the way is cut shorter,
    but not left out: with helpers in the background the news that something is live is often followed by more from Claude.
    docs: only these. → [{ doc, kind, place, name, list: [{ n, t, me, text, old }] }] */
export function heard(from, now = Date.now(), { back = 3, docs = null, long = false } = {}) {
  const d = open(), pieces = d.prepare('SELECT id, n, t, me, text FROM piece WHERE doc = ? ORDER BY n, id');
  return d.prepare("SELECT DISTINCT d.id AS doc, d.kind, d.place, d.title AS name FROM piece p JOIN doc d ON d.id = p.doc WHERE p.id > ? AND p.t > ? AND d.kind IN ('gespraech', 'mail') ORDER BY d.t").all(from, now - 14 * DAY).filter(x => !docs || docs.includes(x.doc)).map(x => {
    const all = []; for (const p of pieces.all(x.doc)) { const l = all.at(-1); if (l?.n === p.n || (x.kind === 'mail' && l)) l.text += `\n${p.text}`; else all.push({ n: p.n, t: p.t, me: x.kind === 'mail' || !!p.me, text: p.text, old: p.id <= from }); }
    const first = all.findIndex(m => !m.old), most = long ? [2400, 1200] : [900, 600], way = long ? [1000, 400] : [350, 150];
    return { ...x, list: first < 0 ? [] : all.slice(Math.max(0, first - back)).map((m, i, l) => ({ ...m, text: cut(m.text, ...(m.me || !l[i + 1] || l[i + 1].me ? most : way)) })) };
  }).filter(x => x.list.length);
}
const row = x => ({ ...x });
/** x: { key, task, bucket, title, doc, place, source, t, why } */
export function finished(x, now = Date.now()) {
  table().prepare("INSERT INTO finished (key, task, bucket, title, doc, source, t, made, why) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET task = excluded.task, bucket = excluded.bucket, title = excluded.title, doc = excluded.doc, source = excluded.source, t = excluded.t, made = excluded.made, why = excluded.why, state = 'erledigt'").run(x.key, x.task ?? null, x.bucket ?? '', x.title, x.doc ?? null, x.source ?? '', x.t, now, x.why ?? '');
  put({ kind: 'aufgabe', key: memory(x), place: x.place || PLACE, title: x.title, t: x.t, text: tr`Erledigt am ${new Date(x.t).toLocaleDateString('sv-SE')}: ${x.title}\n${x.why ?? ''}${x.source ? tr`\nBeleg: ${x.source}` : ''}` });
}
/** what was ticked off by itself since a time, the newest first */
export const finishedSince = t => table().prepare("SELECT key, task, bucket, title, source, t, made, why FROM finished WHERE state = 'erledigt' AND made >= ? ORDER BY made DESC").all(t).map(row);
/** The user said that it is not done: these are never ticked off by themselves again */
export const refusedKeys = () => new Set(table().prepare("SELECT key FROM finished WHERE state = 'offen'").all().map(x => x.key));
/** the texts in the memory that say why something is done and take it from a mail that was sent */
export const fromMail = () => new Set(table().prepare("SELECT f.key FROM finished f JOIN doc d ON d.id = f.doc WHERE d.kind = 'mail'").all().map(memory));
export function finishedOne(key) { const x = table().prepare("SELECT * FROM finished WHERE key = ? AND state = 'erledigt'").get(String(key)); if (!x) throw new Error(tr`Das ist nicht mehr als erledigt vermerkt.`); return row(x); }
export function notFinished(key) { const x = finishedOne(key); table().prepare("UPDATE finished SET state = 'offen' WHERE key = ?").run(x.key); drop(memory(x)); return x; }
/** the conversation it was found in is forgotten: then what was taken from it goes too */
export function forgetFinished(docs) { const d = table(); for (const doc of docs) for (const x of d.prepare('SELECT key FROM finished WHERE doc = ?').all(doc)) { drop(memory(x)); together(d => d.prepare("UPDATE finished SET why = '', source = '', doc = NULL WHERE key = ?").run(x.key)); } }
