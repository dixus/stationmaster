// The mail that others sent: what is kept of it, and what waits for an answer. The texts lie in the memory as kind "eingang", the state in a table beside it.
// Written by others, so it is untrusted: it is only ever material. It is left out of what sessions of Claude Code can look up (wissen/nachschlagen.mjs) and of what goes to Telegram (ideen/lauf.mjs).
import { hide } from '../server/claude.mjs';
import { own } from './post.mjs';
import { closed, find, open, put, scrub, together } from './speicher.mjs';
import { tr } from '../server/worte.mjs';

const table = () => { const d = open(); d.exec("CREATE TABLE IF NOT EXISTS inbox (doc INTEGER PRIMARY KEY REFERENCES doc(id) ON DELETE CASCADE, mid TEXT NOT NULL, thread TEXT NOT NULL, name TEXT NOT NULL, address TEXT NOT NULL, reply TEXT NOT NULL, subject TEXT NOT NULL, link TEXT NOT NULL, direct INTEGER NOT NULL, t INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'neu', want TEXT NOT NULL DEFAULT '', due TEXT NOT NULL DEFAULT '', draft TEXT, sent TEXT, files TEXT, later TEXT)"); const has = new Set(d.prepare('PRAGMA table_info(inbox)').all().map(c => c.name)); for (const c of ['files', 'later']) if (!has.has(c)) d.exec(`ALTER TABLE inbox ADD COLUMN ${c} TEXT`); return d; };
// (later: what happened after it, as { state: 'offen' | 'vermutlich' | 'erledigt', why, source, at, seen, kept }; kept: the user said it is open, nobody asks again)
// (files: what came with it, as [{ id, name, size, kind, why, gist }]; null: not looked yet. The gists stand below the mail in the memory, each behind this mark)
const MARK = '[Anhang]', below = /\n+\[Anhang\] /;
const head = (m, name) => (m.internetMessageHeaders ?? []).find(h => h.name.toLowerCase() === name)?.value ?? '', low = s => String(s ?? '').trim().toLowerCase();
/** sent by a machine or to a list: nobody waits for an answer. (Azure DevOps does not mark its mail; tickets, pull requests and approvals stand there anyway) */
export const bulk = m => !!(head(m, 'list-unsubscribe') || head(m, 'list-id') || /bulk|list|junk/i.test(head(m, 'precedence')) || /^auto-/i.test(head(m, 'auto-submitted')) || /eventMessage/i.test(m['@odata.type'] ?? '') || /^azuredevops@microsoft\.com$/i.test(m.from?.emailAddress?.address ?? '') || /(^|[._-])(no-?reply|do-?not-?reply|notifications?|newsletter|mailer-daemon|postmaster)([._+-]|@)/i.test(m.from?.emailAddress?.address ?? ''));
/** the sender marked it as private or confidential */
export const secret = m => /private|personal|confidential/i.test(head(m, 'sensitivity')) || /private|personal|confidential/i.test(m.sensitivity ?? '');
/** one mail as Graph tells it → as it is kept; me: the person's own addresses */
export function letter(m, me = []) {
  const from = m.from?.emailAddress ?? {}, to = (m.toRecipients ?? []).map(r => low(r.emailAddress?.address));
  // (a forwarded mail says what it wants in the part that was passed on)
  const all = String(m.body?.content ?? '').replace(/\r/g, '').trim(), mine = own(all), text = mine.length < 40 || (/^(WG|FW|Fwd):/i.test(m.subject ?? '') && mine.length < 600) ? all : mine;
  return { mid: m.id, thread: m.conversationId ?? m.id, t: Date.parse(m.receivedDateTime), name: String(from.name || from.address || tr`Unbekannt`), address: low(from.address), reply: low(m.replyTo?.[0]?.emailAddress?.address || from.address), subject: hide(m.subject || tr`Ohne Betreff`).slice(0, 200), link: /^https:\/\/outlook\.(office|office365|live)\.com\//.test(m.webLink ?? '') ? m.webLink : '', direct: !me.length || to.some(a => me.includes(a)), text: hide(text).slice(0, 20000).replaceAll(MARK, '(Anhang)') };
}
/** new ones into the memory; older ones than `days` are only kept, nobody is asked about them. → how many */
export function take(list, now = Date.now(), days = 14) {
  const d = table(), no = closed(); let n = 0; if (no('', 'Post')) return 0;
  for (const m of list) {
    const key = `eingang:${m.mid}`; if (!m.address || find(key) || no(`von:${m.address}`)) continue;
    if (!put({ kind: 'eingang', key, place: 'Post', title: tr`${m.subject} (von ${m.name})`.slice(0, 240), t: m.t, text: m.text || tr`(ohne Text)` })) continue;
    d.prepare('INSERT OR IGNORE INTO inbox (doc, mid, thread, name, address, reply, subject, link, direct, t, state) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(find(key).id, m.mid, m.thread, m.name.slice(0, 120), m.address, m.reply, m.subject, m.link, m.direct ? 1 : 0, m.t, m.t < now - days * 86400000 ? 'nichts' : 'neu'); n++;
  }
  return n;
}
/** what is over without a click: answered in Outlook, moved out of the inbox, or asked again in a newer mail of the same conversation. answered: thread → when the person last wrote there; present: the ids still in the inbox. → how many */
export function clear(answered, present) {
  const d = table(), set = d.prepare("UPDATE inbox SET state = ? WHERE doc = ? AND state IN ('neu', 'wartet')"), newest = new Map(); let n = 0;
  const all = d.prepare("SELECT doc, mid, thread, t, state FROM inbox WHERE state IN ('neu', 'wartet') ORDER BY t DESC").all();
  for (const m of all) { const how = (answered.get(m.thread) ?? 0) > m.t ? 'beantwortet' : !present.has(m.mid) ? 'abgelegt' : newest.has(m.thread) ? 'ueberholt' : null; if (how) { if (m.state === 'wartet') n++; set.run(how, m.doc); } else if (m.state === 'wartet') newest.set(m.thread, m.doc); }
  return n;
}
const whole = doc => open().prepare('SELECT text FROM piece WHERE doc = ? ORDER BY n, id').all(doc).map(p => p.text).join('\n'), text = doc => whole(doc).split(below)[0];
/** how far back something is still open */
export const oldest = now => table().prepare("SELECT min(t) AS t FROM inbox WHERE state IN ('neu', 'wartet')").get().t ?? now;
/** not looked at yet, the newest first */
export const unjudged = () => table().prepare("SELECT * FROM inbox WHERE state = 'neu' ORDER BY t DESC").all().map(full);
/** what is still open and nobody has looked for attachments */
export const unlisted = () => table().prepare("SELECT doc, mid FROM inbox WHERE state IN ('neu', 'wartet') AND files IS NULL").all();
export const keepFiles = (doc, files) => table().prepare('UPDATE inbox SET files = ? WHERE doc = ?').run(JSON.stringify(files), doc);
/** files with what was read in them: the gists go into the memory, the files never */
export function keepGists(doc, files) {
  keepFiles(doc, files); const d = open().prepare('SELECT * FROM doc WHERE id = ?').get(doc), told = files.filter(f => f.gist); if (d && told.length) put({ kind: d.kind, key: d.key, place: d.place, title: d.title, t: d.t, text: [text(doc), ...told.map(f => `${MARK} ${f.name}: ${f.gist.replaceAll(MARK, '(Anhang)')}`)].join('\n\n') });
}
export const judge = (doc, { wants, want = '', due = '' }) => table().prepare("UPDATE inbox SET state = ?, want = ?, due = ? WHERE doc = ? AND state = 'neu'").run(wants ? 'wartet' : 'nichts', want, due, doc);
const json = s => { try { return JSON.parse(s); } catch { return null; } }, full = m => ({ ...m, text: text(m.doc), draft: json(m.draft), sent: json(m.sent), files: json(m.files) ?? [], later: json(m.later) });
/** what waits, for the page: due ones first, then the newest */
export const waiting = () => table().prepare("SELECT * FROM inbox WHERE state = 'wartet' ORDER BY due = '', due, t DESC LIMIT 60").all().map(full).map(({ doc, mid, thread, state, files, ...m }) => ({ id: doc, ...m, later: m.later?.state === 'vermutlich' ? { why: m.later.why, source: m.later.source } : null, text: m.text.slice(0, 6000), files: files.map(({ id, ...f }) => f) }));
/** waits and may be settled by now, for the run that looks */
export const waitingFull = () => table().prepare("SELECT * FROM inbox WHERE state = 'wartet' ORDER BY t DESC").all().map(full);
/** what the look at the time after it found. rest: what is still wanted when a part is done */
export function keepLater(doc, later, rest = '') { table().prepare("UPDATE inbox SET later = ?, state = CASE WHEN ? = 'erledigt' THEN 'geklaert' ELSE state END, want = CASE WHEN ? <> '' THEN ? ELSE want END WHERE doc = ? AND state = 'wartet'").run(JSON.stringify(later), later.state, rest, rest, doc); }
/** settled without a click since then, with the reason */
export const settledSince = t => table().prepare("SELECT * FROM inbox WHERE state = 'geklaert'").all().map(m => ({ ...m, later: json(m.later) })).filter(m => m.later?.at >= t).sort((a, b) => b.later.at - a.later.at).map(m => ({ id: m.doc, name: m.name, subject: m.subject, want: m.want, link: m.link, why: m.later.why, source: m.later.source, at: m.later.at }));
/** The user says that it is still open: it stays until they or their answer end it */
export function reopen(id) { const r = table().prepare("SELECT * FROM inbox WHERE doc = ? AND state = 'geklaert'").get(Number(id) || 0); if (!r) throw new Error(tr`Diese E-Mail ist nicht als geklärt vermerkt.`); table().prepare("UPDATE inbox SET state = 'wartet', later = ? WHERE doc = ?").run(JSON.stringify({ ...json(r.later), state: 'offen', kept: true }), r.doc); }
export function one(id) { const m = table().prepare("SELECT * FROM inbox WHERE doc = ? AND state = 'wartet'").get(Number(id) || 0); if (!m) throw new Error(tr`Diese E-Mail wartet nicht mehr.`); return full(m); }
export function mark(id, state) { const m = one(id); table().prepare('UPDATE inbox SET state = ? WHERE doc = ?').run(state, m.doc); return m; }
export const keepDraft = (id, draft) => { const m = one(id); table().prepare('UPDATE inbox SET draft = ? WHERE doc = ?').run(JSON.stringify(draft), m.doc); };
export const markReply = (id, sent) => table().prepare('UPDATE inbox SET sent = ? WHERE doc = ?').run(sent && JSON.stringify(sent), Number(id) || 0);
/** nothing of this sender is kept any more, now and later. It can be let in again on the page "Gedächtnis". → { docs } */
export function never(id) {
  const m = one(id), docs = table().prepare('SELECT doc FROM inbox WHERE address = ?').all(m.address).map(x => x.doc);
  together(d => { d.prepare('INSERT OR REPLACE INTO shut VALUES (?, ?, ?)').run(`key:von:${m.address}`, tr`E-Mails von ${m.address}`, Date.now()); for (const x of docs) d.prepare('DELETE FROM doc WHERE id = ?').run(x); }); scrub(); return { docs, title: m.address };
}
