// What the conversations come down to: decisions, promises and open questions, each with its day and the message it comes from. Made by verdichten/lauf.mjs.
// The project belongs to the point, not to the folder the conversation was held in. Everything hangs on its conversation: when that is forgotten, this goes too. It can always be made again from the memory.
import { open, together } from './speicher.mjs';
import { join, WEIGHT } from './suche.mjs';
import { near } from './vektoren.mjs';
import { known, tr } from '../server/worte.mjs';

export const KINDS = { entscheidung: 'Entscheidung', zusage: 'Zusage', frage: 'Offene Frage' };
export const QUIET = 30 * 86400000;
/** quiet: an open question that nobody has brought up or confirmed for a month; it is probably long answered somewhere else */
const row = x => ({ ...x, people: JSON.parse(x.people), topic: x.topic ? JSON.parse(x.topic) : [], hint: x.hint ? JSON.parse(x.hint) : null, quiet: x.art === 'frage' && x.state === 'gilt' && Date.now() - Math.max(x.t, x.checked ?? 0) > QUIET });
const ROW = 'SELECT f.id, f.doc, f.n, f.t, f.art, f.text, f.why, f.people, f.who, f.due, f.state, f.next, f.place, f.weight, f.checked, f.hint, f.topic, d.title AS name FROM fact f JOIN doc d ON d.id = f.doc';
export const facts = (place = null) => open().prepare(`${ROW} WHERE f.state <> 'falsch' AND (? IS NULL OR f.place = ?) ORDER BY f.t DESC, f.id DESC`).all(place, place).map(row);

const cut = (s, head, tail) => (s.length > head + tail + 20 ? `${s.slice(0, head)} […] ${s.slice(-tail)}` : s);
/** what is new in the conversations since `since`: every message of the user's and Claude's last one before it (the steps in between only tell how, not what).
    → [{ doc, place, name, list: [{ n, t, me, text, old }] }], old: read before, only there for the context */
export function unread(since) {
  const d = open(), docs = d.prepare("SELECT d.id AS doc, d.place, d.title AS name, coalesce(g.n, -1) AS done FROM doc d LEFT JOIN digested g ON g.doc = d.id WHERE d.kind = 'gespraech' AND d.t > ? ORDER BY d.place, d.t").all(since), pieces = d.prepare('SELECT n, t, me, text FROM piece WHERE doc = ? ORDER BY n, id');
  return docs.map(({ done, ...x }) => {
    const all = []; for (const p of pieces.all(x.doc)) { const l = all.at(-1); if (l?.n === p.n) l.text += `\n${p.text}`; else all.push({ ...p, me: !!p.me }); }
    const said = all.filter((m, i) => m.me || !all[i + 1] || all[i + 1].me), fresh = said.findIndex(m => m.n > done && m.t > since);
    return { ...x, list: fresh < 0 ? [] : said.slice(Math.max(0, fresh - 1)).map((m, i) => ({ ...m, old: i === 0 && fresh > 0, text: m.me ? cut(m.text, 2200, 600) : cut(m.text, 1200, 800) })) };
  }).filter(x => x.list.some(m => m.me && !m.old));
}
/** keeps what was found and how far each conversation is read, both or nothing. reached: [{ doc, n }] */
export function keep(found, reached, now = Date.now()) {
  return together(d => {
    const there = d.prepare('SELECT 1 FROM doc WHERE id = ?'), add = d.prepare('INSERT INTO fact (doc, n, t, place, art, text, why, people, who, due, weight, made) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'), mark = d.prepare('INSERT INTO digested (doc, n) VALUES (?, ?) ON CONFLICT(doc) DO UPDATE SET n = max(n, excluded.n)'), ids = [];
    // (a conversation can have been forgotten while Claude was reading)
    for (const f of found) if (there.get(f.doc)) ids.push(Number(add.run(f.doc, f.n, f.t, f.place, f.art, f.text, f.why, JSON.stringify(f.people), f.who, f.due, f.weight ?? '', now).lastInsertRowid));
    for (const r of reached) if (there.get(r.doc)) mark.run(r.doc, r.n); return ids;
  });
}
/** old is replaced (ueberholt), settled (erledigt) or said again (doppelt) by a newer one */
export const replace = list => together(d => { const set = d.prepare("UPDATE fact SET state = ?, next = ? WHERE id = ? AND state = 'gilt'"); let n = 0; for (const { old, next, how } of list) n += Number(set.run(how, next, old).changes); return n; });
/** what replaced it is gone: then it counts again */
export const revive = () => open().prepare("UPDATE fact SET state = 'gilt' WHERE state IN ('ueberholt', 'erledigt', 'doppelt') AND next IS NULL AND own = 0").run().changes;
export function wrong(id, now = Date.now()) { if (!open().prepare("UPDATE fact SET state = 'falsch', checked = ? WHERE id = ? AND state <> 'falsch'").run(now, Number(id) || 0).changes) throw new Error(tr`Diesen Eintrag gibt es nicht mehr.`); open().prepare("UPDATE fact SET state = 'gilt', next = NULL WHERE next = ?").run(Number(id)); }
/** the people with how often they come up, and one line that shows who it is */
export function people() { const by = new Map(); for (const f of facts()) for (const p of f.people) { const x = by.get(p) ?? { name: p, n: 0, about: `${f.place}: ${f.text}` }; x.n++; by.set(p, x); } return [...by.values()].sort((a, b) => b.n - a.n); }
/** the same person under one name. names: Map old → new */
export const rename = names => together(d => { const set = d.prepare('UPDATE fact SET people = ?, who = ? WHERE id = ?'); let n = 0; for (const f of d.prepare('SELECT id, people, who FROM fact').all()) { const was = JSON.parse(f.people), now = [...new Set(was.map(p => names.get(p) ?? p))], who = names.get(f.who) ?? f.who; if (JSON.stringify(was) !== JSON.stringify(now) || who !== f.who) { set.run(JSON.stringify(now), who, f.id); n++; } } return n; });
/** points that nobody has weighed yet, and their weights: Map id → 'wichtig' | 'detail' */
export const unweighed = (n = 150) => open().prepare(`${ROW} WHERE f.weight = '' AND f.state <> 'falsch' ORDER BY f.place, f.t LIMIT ?`).all(n).map(row);
export const weigh = weights => together(d => { const set = d.prepare("UPDATE fact SET weight = ? WHERE id = ? AND weight = ''"); let n = 0; for (const [id, w] of weights) n += Number(set.run(w, id).changes); return n; });
/** a topic as it is kept: at most three steps, short names, nothing that could be taken for the sign between the steps */
export const tidy = path => (Array.isArray(path) ? path : []).map(s => String(s ?? '').replace(/[\u0000-\u001f›]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40).trim()).filter(Boolean).slice(0, 3);
/** points that count and that nobody has given a topic yet, mixed over the projects so that the first batch sees all of them; and their topics: Map id → path */
export const unsorted = (n = 120) => open().prepare(`${ROW} WHERE f.topic = '' AND f.state = 'gilt' ORDER BY (f.id * 7919) % 1009, f.id LIMIT ?`).all(n).map(row);
export const sort = paths => together(d => { const set = d.prepare("UPDATE fact SET topic = ? WHERE id = ? AND topic = ''"); let n = 0; for (const [id, path] of paths) { const p = tidy(path); if (p.length) n += Number(set.run(JSON.stringify(p), id).changes); } return n; });
/** every topic in use with how many points it has → [{ path, n }], the most used first */
export function topics() { const by = new Map(); for (const { topic } of open().prepare("SELECT topic FROM fact WHERE topic <> '' AND state <> 'falsch'").all()) by.set(topic, (by.get(topic) ?? 0) + 1); return [...by].map(([t, n]) => ({ path: JSON.parse(t), n })).sort((a, b) => b.n - a.n || (a.path.join() < b.path.join() ? -1 : 1)); }
/** renames a topic with all below it, or moves it: onto a topic that exists, the two become one. → how many points changed */
export function retopic(from, to) {
  const a = tidy(from), b = tidy(to); if (!a.length || !b.length) throw new Error(tr`Ein Thema braucht einen Namen.`); if (JSON.stringify(a) === JSON.stringify(b)) return 0;
  const n = together(d => { const set = d.prepare('UPDATE fact SET topic = ? WHERE id = ?'); let n = 0; for (const f of d.prepare("SELECT id, topic FROM fact WHERE topic <> ''").all()) { const p = JSON.parse(f.topic); if (a.every((x, i) => p[i] === x)) { set.run(JSON.stringify(tidy([...b, ...p.slice(a.length)])), f.id); n++; } } return n; });
  if (!n) throw new Error(tr`Dieses Thema gibt es nicht mehr.`); return n;
}
export const bare = (n = 64) => open().prepare("SELECT id, text, place AS title FROM fact WHERE vec IS NULL AND state <> 'falsch' LIMIT ?").all(n);
export const keepVectors = list => together(d => { const set = d.prepare('UPDATE fact SET vec = ? WHERE id = ?'); for (const { id, vec } of list) set.run(vec, id); });

const day = t => new Date(t).toLocaleDateString('sv-SE'), STATE = { ueberholt: tr`überholt`, erledigt: tr`erledigt` }, LIVE = { entscheidung: tr`gilt`, zusage: tr`steht aus`, frage: tr`offen` };
/** one point as a line for Claude: what it is, whether it still counts, and what took its place */
export const line = f => `${day(f.t)}, ${known(KINDS[f.art])} (${f.place}), ${f.state === 'gilt' ? (f.quiet ? tr`offen, aber seit über 30 Tagen nicht mehr erwähnt` : LIVE[f.art]) : STATE[f.state]}: ${f.text}${f.why ? tr` Grund: ${f.why}` : ''}${f.who ? ` (${f.art === 'frage' ? tr`klärt` : tr`von`}: ${f.who})` : ''}${f.due ? tr` Bis ${f.due}.` : ''}${f.by ? tr` → ${f.state === 'erledigt' ? tr`Erledigt` : tr`Ersetzt`} am ${day(f.by.t)} durch: ${f.by.text}` : ''}`;
/** the points that fit a question, by word and by meaning like the search itself; what matters comes first. One that no longer counts brings what replaced it (by) */
export function fitting({ words = [], vectors = [], most = 10 }) {
  const all = open().prepare(`${ROW.replace('f.weight,', 'f.weight, f.vec,')} WHERE f.state IN ('gilt', 'ueberholt', 'erledigt')`).all(), by = new Map(all.map(f => [f.id, f])), keys = words.map(w => w.toLowerCase()).filter(w => w.length > 2);
  const hay = f => `${f.text} ${f.why} ${f.people} ${f.place}`.toLowerCase(), named = keys.length ? all.map(f => { const h = hay(f); return [keys.filter(k => h.includes(k)).length, f]; }).filter(x => x[0]).sort((a, b) => b[0] - a[0] || b[1].t - a[1].t).slice(0, 60).map(x => x[1].id) : [];
  const meant = vectors.length ? all.filter(f => f.vec).map(f => [Math.max(...vectors.map(v => near(v, f.vec))), f.id]).sort((a, b) => b[0] - a[0]).slice(0, 60).map(x => x[1]) : [];
  return [...join([{ ids: named, weight: WEIGHT.words }, { ids: meant, weight: WEIGHT.meaning }])].map(([id, s]) => [s * (by.get(id).weight === 'detail' ? 0.8 : 1), id]).sort((a, b) => b[0] - a[0]).slice(0, most)
    .map(([, id]) => { const { vec, ...f } = by.get(id); let next = by.get(f.next), i = 0; while (next?.next && by.has(next.next) && i++ < 5) next = by.get(next.next); return { ...row(f), by: f.state !== 'gilt' && next ? { t: next.t, text: next.text } : null }; }).sort((a, b) => b.t - a.t);
}

// The look through, once a week: the user says of old questions and promises whether they still stand. Without it every memory goes stale.
const WEEK = 7 * 86400000, AGAIN = 60 * 86400000, gone = () => new Error(tr`Diesen Punkt gibt es so nicht mehr.`);
/** what is worth a look: open questions and promises that matter, a week old or past their day, and not looked at for two months. Overdue first, then the oldest.
    → { ids, done: how many the user looked at since Monday } */
export function review(now = Date.now()) {
  const d = new Date(now), today = d.toLocaleDateString('sv-SE'), monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime();
  const ids = open().prepare("SELECT id FROM fact WHERE state = 'gilt' AND art IN ('frage', 'zusage') AND (hint IS NOT NULL OR (weight <> 'detail' AND (checked IS NULL OR checked < ?) AND (t < ? OR (due <> '' AND due < ?)))) ORDER BY hint IS NOT NULL DESC, (due <> '' AND due < ?) DESC, CASE WHEN due <> '' AND due < ? THEN due END, t").all(now - AGAIN, now - WEEK, today, today, today).map(x => x.id);
  return { ids, done: open().prepare('SELECT count(*) AS n FROM fact WHERE checked >= ?').get(monday).n };
}
/** sent mail that was not yet held against the open points, oldest first → [{ doc, t, title, text }] */
export const unmatched = () => open().prepare("SELECT d.id AS doc, d.t, d.title, (SELECT group_concat(text, char(10)) FROM (SELECT text FROM piece WHERE doc = d.id ORDER BY n, id)) AS text FROM doc d WHERE d.kind = 'mail' AND NOT EXISTS (SELECT 1 FROM digested g WHERE g.doc = d.id) ORDER BY d.t").all();
/** the promises and questions a mail could settle */
export const pending = () => open().prepare(`${ROW} WHERE f.state = 'gilt' AND f.art IN ('frage', 'zusage') AND f.hint IS NULL ORDER BY f.t`).all().map(row);
/** notes what the mails probably settle and that they were read, both or nothing. hints: [{ id, doc, t, title, why }], read: the mails */
export const hinted = (hints, read) => together(d => { const set = d.prepare("UPDATE fact SET hint = ? WHERE id = ? AND state = 'gilt' AND hint IS NULL"), mark = d.prepare('INSERT INTO digested (doc, n) VALUES (?, 0) ON CONFLICT(doc) DO NOTHING'); let n = 0; for (const { id, ...h } of hints) n += Number(set.run(JSON.stringify(h), id).changes); for (const m of read) mark.run(m.doc); return n; });
/** Planner tasks that a sent mail or a conversation probably settles: task → { t, title, why, kind }. Only what the user has not answered yet */
export const taskHints = () => new Map(open().prepare("SELECT h.task, h.t, h.title, h.why, d.kind FROM taskhint h JOIN doc d ON d.id = h.doc WHERE h.state = 'offen'").all().map(({ task, ...h }) => [task, h]));
/** list: [{ task, doc, t, title, why }]. After a "still open" only a later mail counts again */
export const hintTasks = list => together(d => { const set = d.prepare("INSERT INTO taskhint (task, doc, t, title, why) VALUES (?, ?, ?, ?, ?) ON CONFLICT(task) DO UPDATE SET doc = excluded.doc, t = excluded.t, title = excluded.title, why = excluded.why, state = 'offen' WHERE excluded.t > taskhint.t"), there = d.prepare('SELECT 1 FROM doc WHERE id = ?'); let n = 0; for (const h of list) if (there.get(h.doc)) n += Number(set.run(h.task, h.doc, h.t, h.title, h.why).changes); return n; });
/** the task is still open, says the user */
export function taskOpen(task) { if (!open().prepare("UPDATE taskhint SET state = 'nein' WHERE task = ? AND state = 'offen'").run(String(task)).changes) throw new Error('Zu dieser Aufgabe gibt es keinen Hinweis mehr.'); }
/** it still stands: asked again in two months, and a quiet question counts again */
export function still(id, now = Date.now()) { if (!open().prepare("UPDATE fact SET checked = ?, hint = NULL WHERE id = ? AND state = 'gilt'").run(now, Number(id) || 0).changes) throw gone(); }
/** answered or done, says the user */
export function settled(id, now = Date.now()) { if (!open().prepare("UPDATE fact SET state = 'erledigt', own = 1, next = NULL, checked = ? WHERE id = ? AND state = 'gilt'").run(now, Number(id) || 0).changes) throw gone(); }
/** takes back what the user just said of it */
export function undo(id) { if (!open().prepare("UPDATE fact SET state = 'gilt', own = 0, next = NULL, checked = NULL WHERE id = ? AND checked IS NOT NULL AND (own = 1 OR state IN ('gilt', 'falsch'))").run(Number(id) || 0).changes) throw gone(); }
