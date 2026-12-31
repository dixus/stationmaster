// The memory of Stationmaster: one SQLite file (daten/wissen.db) with texts, full-text index and vectors. It is the only lasting copy of the
// conversations, because Claude Code deletes its own after about 30 days. What the user forgets is really gone and is never read in again.
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DATA } from '../server/ort.mjs';
import { tr } from '../server/worte.mjs';

export const FILE = join(DATA, 'wissen.db'), LONGEST = 1200, WORTH = 40; // (a "ja" alone gets no vector)
export const digest = s => createHash('sha1').update(s).digest('hex');
let db = null;
export function open(file = FILE) {
  if (db) return db; mkdirSync(DATA, { recursive: true }); db = new DatabaseSync(file, { timeout: 30000 });
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA secure_delete = ON; PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS doc (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, key TEXT NOT NULL UNIQUE, place TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', own INTEGER NOT NULL DEFAULT 0, t INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL DEFAULT 0, hash TEXT NOT NULL DEFAULT '');
    CREATE TABLE IF NOT EXISTS piece (id INTEGER PRIMARY KEY AUTOINCREMENT, doc INTEGER NOT NULL REFERENCES doc(id) ON DELETE CASCADE, n INTEGER NOT NULL, t INTEGER NOT NULL, me INTEGER NOT NULL DEFAULT 0, text TEXT NOT NULL, vec BLOB);
    CREATE INDEX IF NOT EXISTS piece_doc ON piece(doc, n); CREATE INDEX IF NOT EXISTS piece_bare ON piece(doc) WHERE vec IS NULL;
    CREATE TABLE IF NOT EXISTS idea (doc INTEGER PRIMARY KEY REFERENCES doc(id) ON DELETE CASCADE, text TEXT NOT NULL, art TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'offen', reason TEXT NOT NULL DEFAULT '', via TEXT NOT NULL, made INTEGER NOT NULL, changed INTEGER NOT NULL, hint TEXT, sorted INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS fact (id INTEGER PRIMARY KEY AUTOINCREMENT, doc INTEGER NOT NULL REFERENCES doc(id) ON DELETE CASCADE, n INTEGER NOT NULL, t INTEGER NOT NULL, place TEXT NOT NULL, art TEXT NOT NULL, text TEXT NOT NULL, why TEXT NOT NULL DEFAULT '', people TEXT NOT NULL DEFAULT '[]', who TEXT NOT NULL DEFAULT '', due TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'gilt', next INTEGER REFERENCES fact(id) ON DELETE SET NULL, made INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS fact_doc ON fact(doc); CREATE INDEX IF NOT EXISTS fact_next ON fact(next); CREATE TABLE IF NOT EXISTS digested (doc INTEGER PRIMARY KEY REFERENCES doc(id) ON DELETE CASCADE, n INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS taskhint (task TEXT PRIMARY KEY, doc INTEGER NOT NULL REFERENCES doc(id) ON DELETE CASCADE, t INTEGER NOT NULL, title TEXT NOT NULL, why TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'offen');
    CREATE TABLE IF NOT EXISTS shut (what TEXT PRIMARY KEY, name TEXT NOT NULL, t INTEGER NOT NULL);
    CREATE VIRTUAL TABLE IF NOT EXISTS words USING fts5(text, content='piece', content_rowid='id', tokenize='unicode61 remove_diacritics 0', prefix='3 4');
    INSERT INTO words(words, rank) VALUES ('secure-delete', 1);
    CREATE TRIGGER IF NOT EXISTS piece_in AFTER INSERT ON piece BEGIN INSERT INTO words(rowid, text) VALUES (new.id, new.text); END;
    CREATE TRIGGER IF NOT EXISTS piece_out AFTER DELETE ON piece BEGIN INSERT INTO words(words, rowid, text) VALUES ('delete', old.id, old.text); END;`);
  // (added later: how much a point matters, and its vector)
  const has = new Set(db.prepare('PRAGMA table_info(fact)').all().map(c => c.name)); if (!has.has('weight')) db.exec("ALTER TABLE fact ADD COLUMN weight TEXT NOT NULL DEFAULT ''"); if (!has.has('vec')) db.exec('ALTER TABLE fact ADD COLUMN vec BLOB');
  // (checked: when the user last looked at it themselves. own: they set its state, so nothing brings it back)
  if (!has.has('checked')) db.exec('ALTER TABLE fact ADD COLUMN checked INTEGER'); if (!has.has('own')) db.exec('ALTER TABLE fact ADD COLUMN own INTEGER NOT NULL DEFAULT 0');
  // (hint: a sent mail that probably settles the point, as { doc, t, title, why }. The user decides)
  if (!has.has('hint')) db.exec('ALTER TABLE fact ADD COLUMN hint TEXT');
  // (topic: what the point is about, across all projects, as a path from the general to the particular: ["Betrieb","Zertifikate"]. Empty: nobody has sorted it yet)
  if (!has.has('topic')) db.exec("ALTER TABLE fact ADD COLUMN topic TEXT NOT NULL DEFAULT ''");
  return db;
}
export const close = () => { db?.close(); db = null; };
/** all or nothing */
export function together(work) { const d = open(); d.exec('BEGIN IMMEDIATE'); try { const r = work(d); d.exec('COMMIT'); return r; } catch (e) { d.exec('ROLLBACK'); throw e; } }

/** a long text in parts, cut between paragraphs, else between lines or sentences */
export function parts(text, most = LONGEST) {
  const out = []; let rest = text.trim();
  while (rest.length > most) { const head = rest.slice(0, most), cut = [head.lastIndexOf('\n\n'), head.lastIndexOf('\n'), head.lastIndexOf('. ') + 1, head.lastIndexOf(' ')].find(i => i > most / 3) ?? most; out.push(rest.slice(0, cut).trim()); rest = rest.slice(cut).trim(); }
  if (rest) out.push(rest); return out;
}

const shut = d => new Set(d.prepare('SELECT what FROM shut').all().map(x => x.what));
/** forgotten or excluded: must not come in */
export const closed = () => { const s = shut(open()); return (key, place) => s.has('key:' + key) || s.has('place:' + place); };
export const find = key => open().prepare('SELECT * FROM doc WHERE key = ?').get(key);
/** a text that is replaced as a whole when it changes: { kind, key, place, title, t, text }. → true if it was new or changed */
export function put({ kind, key, place, title, t, text }) {
  const hash = digest(`${title}\n${text}`); if (find(key)?.hash === hash) return false;
  return together(d => {
    // (looked up again inside: the user may have forgotten it a moment ago)
    if (closed()(key, place)) return false;
    d.prepare('INSERT INTO doc (kind, key, place, title, t, hash) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET title = excluded.title, place = excluded.place, t = excluded.t, hash = excluded.hash').run(kind, key, place, title, t, hash); const { id } = find(key);
    // (parts that stayed the same keep their vectors)
    const old = new Map(d.prepare('SELECT text, vec FROM piece WHERE doc = ?').all(id).map(p => [p.text, p.vec])); d.prepare('DELETE FROM piece WHERE doc = ?').run(id);
    const add = d.prepare('INSERT INTO piece (doc, n, t, text, vec) VALUES (?, ?, ?, ?, ?)'); parts(text).forEach((p, n) => add.run(id, n, t, p, old.get(p) ?? null)); return true;
  });
}
/** what was added to a conversation. n counts the messages, the parts of a long one share it. from: where the reading began, so that two processes never add the same twice */
export function grow({ key, place, title, own, from, at, rows, fresh = false }) {
  return together(d => {
    if (closed()(key, place)) return 0;
    const was = find(key); if ((was?.at ?? 0) !== from && !fresh) return 0;
    d.prepare("INSERT INTO doc (kind, key, place, title, own, at) VALUES ('gespraech', ?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET at = excluded.at, title = CASE WHEN excluded.title <> '' AND (excluded.own OR NOT own) THEN excluded.title ELSE title END, own = max(own, excluded.own)").run(key, place, title ?? '', own ? 1 : 0, at);
    const { id } = find(key); if (fresh) d.prepare('DELETE FROM piece WHERE doc = ?').run(id);
    let n = d.prepare('SELECT max(n) AS n FROM piece WHERE doc = ?').get(id).n ?? -1; const add = d.prepare('INSERT INTO piece (doc, n, t, me, text) VALUES (?, ?, ?, ?, ?)');
    for (const r of rows) { n++; for (const p of parts(r.text)) add.run(id, n, r.t, r.me ? 1 : 0, p); }
    d.prepare('UPDATE doc SET t = coalesce((SELECT max(t) FROM piece WHERE doc = ?), t) WHERE id = ?').run(id, id); return rows.length;
  });
}
/** a file that is no longer there: its text is outdated, unlike a conversation */
export const drop = key => open().prepare("DELETE FROM doc WHERE key = ? AND kind <> 'gespraech'").run(key).changes;
export const keys = (kind, place) => open().prepare('SELECT key FROM doc WHERE kind = ? AND place = ?').all(kind, place).map(x => x.key);

/** pieces without a vector: conversations and notes first, then the newest */
export const bare = (n, skip = 0) => open().prepare(`SELECT p.id, p.text, d.title FROM piece p JOIN doc d ON d.id = p.doc WHERE p.vec IS NULL AND length(p.text) >= ${WORTH} AND p.id > ? ORDER BY d.kind IN ('gespraech', 'notiz', 'idee') DESC, p.t DESC LIMIT ?`).all(skip, n);
export const keepVectors = list => together(d => { const set = d.prepare('UPDATE piece SET vec = ? WHERE id = ?'); for (const { id, vec } of list) set.run(vec, id); });
export function numbers() {
  const d = open(), left = d.prepare(`SELECT count(*) AS n FROM piece WHERE vec IS NULL AND length(text) >= ${WORTH}`).get().n;
  return { places: d.prepare('SELECT place, kind, count(*) AS n, min(CASE WHEN t > 0 THEN t END) AS first, max(t) AS last FROM doc GROUP BY place, kind ORDER BY place').all().map(x => ({ ...x })), shut: d.prepare('SELECT what, name, t FROM shut ORDER BY t DESC').all().map(x => ({ ...x })), pieces: d.prepare('SELECT count(*) AS n FROM piece').get().n, left, vectors: !!d.prepare('SELECT 1 FROM piece WHERE vec IS NOT NULL LIMIT 1').get() };
}

export const scrub = () => { const d = open(); d.exec('PRAGMA wal_checkpoint(TRUNCATE)'); };
/** forgets one entry for good. → { title, docs } */
export function forget(id) {
  const r = together(d => { const x = d.prepare('SELECT * FROM doc WHERE id = ?').get(id); if (!x) throw new Error(tr`Das steht nicht mehr im Gedächtnis.`); d.prepare('INSERT OR REPLACE INTO shut VALUES (?, ?, ?)').run('key:' + x.key, x.title || tr`Ohne Namen`, Date.now()); d.prepare('DELETE FROM doc WHERE id = ?').run(id); return { title: x.title || tr`Ohne Namen`, docs: [x.id] }; });
  scrub(); return r;
}
/** forgets a whole project and keeps it out. → { title, docs } */
export function exclude(place) {
  const r = together(d => { const all = d.prepare('SELECT id FROM doc WHERE place = ?').all(place).map(x => x.id); if (!all.length) throw new Error(tr`Dieses Projekt gibt es im Gedächtnis nicht.`); d.prepare('INSERT OR REPLACE INTO shut VALUES (?, ?, ?)').run('place:' + place, place, Date.now()); d.prepare('DELETE FROM doc WHERE place = ?').run(place); d.prepare('DELETE FROM fact WHERE place = ?').run(place); return { title: place, docs: all }; });
  scrub(); return r;
}
/** lets it in again with the next reading; what Claude Code has deleted by then does not come back */
export function admit(what) { const d = open(), x = d.prepare('SELECT name FROM shut WHERE what = ?').get(what); if (!x) throw new Error(tr`Das ist nicht ausgeschlossen.`); d.prepare('DELETE FROM shut WHERE what = ?').run(what); return x.name; }
