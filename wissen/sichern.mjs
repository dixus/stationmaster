// The nightly copy of the memory, encrypted. The vectors stay out: they can be made again and would only make it big.
// With "gedaechtnis.privat" in the settings there are two: the projects named there go into the person's own OneDrive, everything else (mail, Planner and whatever is not clearly private too) into that of the company, each with its own key. Without it everything goes into the person's own.
// By hand: node wissen/sichern.mjs                             makes the copies now
//          node wissen/sichern.mjs zurueck <copy> <new file>   turns a copy back into a database; never overwrites. Another key: ZENTRALE_SCHLUESSEL
//          node wissen/sichern.mjs dazu <copy> <file>          adds the other copy to that new file
// The keys lie in the data folder (sicherung.schluessel, sicherung-firma.schluessel). Without them no copy can be read, so they are needed in a password manager as well.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync, gzipSync } from 'node:zlib';
import { DATA, SETTINGS } from '../server/ort.mjs';
import { close, FILE, open } from './speicher.mjs';
import { tr } from '../server/worte.mjs';

const MARK = Buffer.from('ZGED1'), KEPT = 7, day = '\\d{4}-\\d\\d-\\d\\d', today = () => new Date().toLocaleDateString('sv-SE');
const WHOLE = { id: 'alles', head: 'gedaechtnis', key: 'sicherung.schluessel', where: tr`im privaten OneDrive`, home: () => process.env.ZENTRALE_SICHERUNG ?? process.env.OneDriveConsumer, none: tr`Das private OneDrive` }, OWN = { ...WHOLE, id: 'privat', head: 'gedaechtnis-privat' };
const FIRM = { id: 'firma', head: 'gedaechtnis-firma', key: 'sicherung-firma.schluessel', where: tr`im Firmen-OneDrive`, home: () => process.env.ZENTRALE_SICHERUNG_FIRMA ?? process.env.OneDriveCommercial, none: tr`Das Firmen-OneDrive` };
/** which copies there are. own: the private projects, null: not divided */
const kinds = own => (own === null ? [WHOLE] : own.length ? [FIRM, OWN] : [FIRM]), mine = () => { if (!SETTINGS.memory) throw new Error(tr`Sicherung: In einstellungen.json fehlt „gedaechtnis“, oder es stimmt nicht. Ohne diese Angaben ist nicht klar, was wohin gehört.`); return SETTINGS.memory.own; };
/** the older copies stay where they are, and new ones beside them */
const cloud = k => { const home = k.home(); if (!home || !existsSync(home)) throw new Error(tr`Sicherung: ${k.none} ist auf diesem Rechner nicht gefunden.`); const old = join(home, 'Backups', 'Agent-Zentrale'); return existsSync(old) ? old : join(home, 'Backups', 'Stationmaster'); };
const copies = (dir, head) => { const name = new RegExp(`^${head}-${day}\\.sicherung$`); try { return readdirSync(dir).filter(f => name.test(f)).sort(); } catch { return []; } };
const parse = text => { const k = Buffer.from(text.trim(), 'base64'); if (k.length !== 32) throw new Error(tr`Sicherung: Der Schlüssel ist nicht lesbar.`); return k; }, print = k => createHash('sha256').update('gedaechtnis').update(k).digest().subarray(0, 8);
/** made once. With copies in the cloud and no key here, a new one would lock the user out of the old ones without a word */
function key(dir, k) {
  const file = join(DATA, k.key); if (process.env.ZENTRALE_SCHLUESSEL) return parse(process.env.ZENTRALE_SCHLUESSEL); if (existsSync(file)) return parse(readFileSync(file, 'utf8'));
  if (copies(dir, k.head).length || (k === OWN && copies(dir, WHOLE.head).length)) throw new Error(tr`Sicherung: Der Schlüssel fehlt (${k.key} im Datenordner), es gibt aber schon Sicherungen. Bitte aus dem Passwortmanager wieder ablegen.`);
  writeFileSync(file, randomBytes(32).toString('base64') + '\n', { flag: 'wx', mode: 0o600 }); return parse(readFileSync(file, 'utf8'));
}
export function lock(data, k) { const iv = randomBytes(12), head = Buffer.concat([MARK, print(k), iv]), c = createCipheriv('aes-256-gcm', k, iv); c.setAAD(head); const body = Buffer.concat([c.update(gzipSync(data)), c.final()]); return Buffer.concat([head, c.getAuthTag(), body]); }
export function unlock(b, k) {
  if (!b.subarray(0, 5).equals(MARK)) throw new Error(tr`Das ist keine Sicherung des Gedächtnisses.`); if (!b.subarray(5, 13).equals(print(k))) throw new Error(tr`Diese Sicherung gehört zu einem anderen Schlüssel.`);
  const c = createDecipheriv('aes-256-gcm', k, b.subarray(13, 25)); c.setAAD(b.subarray(0, 25)); c.setAuthTag(b.subarray(25, 41)); try { return gunzipSync(Buffer.concat([c.update(b.subarray(41)), c.final()])); } catch { throw new Error(tr`Die Sicherung ist beschädigt.`); }
}
const clear = f => { for (const x of ['', '-wal', '-shm', '-journal']) rmSync(f + x, { force: true }); };
/** the numbers of a database that is in order, else an error */
function check(file) { const d = new DatabaseSync(file, { readOnly: true }); try { if (d.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error(tr`Sicherung: Die Datenbank ist nicht in Ordnung.`); return { docs: d.prepare('SELECT count(*) AS n FROM doc').get().n, pieces: d.prepare('SELECT count(*) AS n FROM piece').get().n }; } finally { d.close(); } }

/** what does not belong into this copy goes out of it, down to the file. An entry belongs where its project belongs */
function only(d, id, own) {
  if (id === 'alles') return; d.exec('PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON'); const list = JSON.stringify(own), has = new Set(d.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(x => x.name));
  // (the index would lose each piece by itself, which takes minutes: its triggers rest, and it is made anew at the end)
  const triggers = d.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'trigger'").all();
  d.exec('BEGIN'); for (const x of triggers) d.exec(`DROP TRIGGER ${x.name}`); d.prepare(`DELETE FROM doc WHERE place ${id === 'privat' ? 'NOT IN' : 'IN'} (SELECT value FROM json_each(?))`).run(list);
  // (a private point can carry a hint from a mail, an idea one from anywhere; what was ticked off and which senders are shut out belongs to the company's copy)
  if (id === 'privat') { d.exec('UPDATE fact SET hint = NULL; UPDATE idea SET hint = NULL'); if (has.has('finished')) d.exec('DELETE FROM finished'); d.prepare("DELETE FROM shut WHERE what NOT IN (SELECT 'place:' || value FROM json_each(?))").run(list); }
  else { d.prepare("DELETE FROM shut WHERE what IN (SELECT 'place:' || value FROM json_each(?))").run(list); d.exec('UPDATE idea SET hint = NULL'); }
  for (const x of triggers) d.exec(x.sql); d.exec("COMMIT; INSERT INTO words(words) VALUES ('rebuild')");
}
/** no OneDrive on this computer, nothing divided and never a copy made: then the module is simply off. Whoever had copies hears that they stopped */
export const without = (own = mine()) => own === null && !WHOLE.home() && !existsSync(join(DATA, WHOLE.key));
/** true if a copy of today is missing */
export const due = (own = mine()) => kinds(own).some(k => !copies(cloud(k), k.head).includes(`${k.head}-${today()}.sicherung`));
function one(k, own) {
  const dir = cloud(k), secret = key(dir, k), plain = join(DATA, 'sicherung.tmp.db'), proof = join(DATA, 'sicherung.probe.db'), file = join(dir, `${k.head}-${today()}.sicherung`); mkdirSync(dir, { recursive: true }); clear(plain); clear(proof);
  try {
    open().prepare('VACUUM INTO ?').run(plain); const d = new DatabaseSync(plain); try { only(d, k.id, own); d.exec('UPDATE piece SET vec = NULL; VACUUM'); } finally { d.close(); } const was = check(plain);
    const locked = lock(readFileSync(plain), secret); writeFileSync(file + '.neu', locked); writeFileSync(proof, unlock(readFileSync(file + '.neu'), secret)); const now = check(proof);
    if (now.docs !== was.docs || now.pieces !== was.pieces || (!now.docs && k.id !== 'privat')) { rmSync(file + '.neu'); throw new Error(tr`Sicherung: Die Kopie ist nicht vollständig.`); }
    renameSync(file + '.neu', file); for (const old of copies(dir, k.head).slice(0, -KEPT)) rmSync(join(dir, old)); return { id: k.id, where: k.where, file, mb: locked.length / 1e6, ...now };
  } finally { clear(plain); clear(proof); }
}
/** writes the copies of today, reads each back and only then removes its oldest ones. One that fails does not keep the other from being made. → [{ id, where, file, mb, docs, pieces }] */
export function backup(own = mine()) {
  const good = [], bad = []; for (const k of kinds(own)) try { good.push(one(k, own)); } catch (e) { bad.push(e.message); } if (bad.length) throw Object.assign(new Error(bad.join(' ')), { good }); return good;
}
const keyFor = b => { if (process.env.ZENTRALE_SCHLUESSEL) return parse(process.env.ZENTRALE_SCHLUESSEL); const all = [WHOLE, FIRM].map(k => join(DATA, k.key)).filter(existsSync).map(f => parse(readFileSync(f, 'utf8'))); if (!all.length) throw new Error(tr`Sicherung: Hier liegt kein Schlüssel.`); return all.find(k => b.subarray(5, 13).equals(print(k))) ?? all[0]; };
/** a copy → a new database */
export function restore(copy, target) { if (existsSync(target)) throw new Error(tr`Diese Datei gibt es schon, sie wird nicht überschrieben.`); const b = readFileSync(copy); writeFileSync(target, unlock(b, keyFor(b)), { flag: 'wx' }); return check(target); }
/** the other copy into a restored file. What is there already stays; never into the memory in use */
export function add(copy, target) {
  if (!existsSync(target)) throw new Error(tr`Diese Datei gibt es nicht. Zuerst eine Sicherung mit „zurueck“ holen.`); if (resolve(target).toLowerCase() === resolve(FILE).toLowerCase()) throw new Error(tr`Das ist das Gedächtnis in Gebrauch. Bitte in eine neue Datei.`);
  const other = `${target}.dazu`; restore(copy, other); const d = new DatabaseSync(target, { enableForeignKeyConstraints: false });
  try {
    d.prepare('ATTACH ? AS b').run(other); d.exec('BEGIN'); const tables = db => d.prepare(`SELECT name, sql FROM ${db}.sqlite_master WHERE type = 'table' AND name NOT LIKE 'words%' AND name NOT LIKE 'sqlite_%'`).all(), here = new Set(tables('main').map(t => t.name));
    for (const t of tables('b')) { if (!here.has(t.name)) d.exec(t.sql); const cols = db => d.prepare(`PRAGMA ${db}.table_info(${t.name})`).all().map(c => c.name), mainCols = new Set(cols('main')), both = cols('b').filter(c => mainCols.has(c)).join(', '); d.exec(`INSERT OR IGNORE INTO main.${t.name} (${both}) SELECT ${both} FROM b.${t.name}`); }
    if (d.prepare('PRAGMA main.foreign_key_check').all().length) throw new Error(tr`Die beiden Sicherungen passen nicht zusammen.`); d.exec('COMMIT; DETACH b');
  } catch (e) { try { d.exec('ROLLBACK'); } catch { /* not begun */ } throw e; } finally { d.close(); clear(other); }
  return check(target);
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) try {
  const [what, copy, target] = process.argv.slice(2);
  if (what === 'dazu') { if (!copy || !target) throw new Error(tr`So geht es: node wissen/sichern.mjs dazu <Sicherung> <Datei>`); const r = add(copy, target); console.log(tr`Zusammengeführt: ${r.docs} Einträge, ${r.pieces} Textstücke.`); }
  else if (what === 'zurueck') { if (!copy || !target) throw new Error(tr`So geht es: node wissen/sichern.mjs zurueck <Sicherung> <neue Datei>`); const r = restore(copy, target); console.log(tr`Wiederhergestellt: ${r.docs} Einträge, ${r.pieces} Textstücke.`); }
  else for (const r of backup()) console.log(tr`Gesichert: ${r.docs} Einträge, ${r.pieces} Textstücke, ${r.mb.toFixed(1)} MB, ${r.file}`);
  close();
} catch (e) { console.error(tr`Fehler: ${e.message}`); process.exitCode = 1; }
