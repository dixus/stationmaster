// Conversations with Claude Code that end with a question of Claude's: the user may have closed the window before they answered. Read from the memory, so a closed one shows up too.
import { closeSync, openSync, readSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { open } from './speicher.mjs';
import { tr } from '../server/worte.mjs';

const HOME = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), DAYS = 14, MOST = 20, UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const table = () => { const d = open(); d.exec('CREATE TABLE IF NOT EXISTS chatdone (doc INTEGER PRIMARY KEY REFERENCES doc(id) ON DELETE CASCADE, n INTEGER NOT NULL)'); return d; };
/** the question a message ends with: its last paragraph, if that ends asking and is not a quote. null: it ends with a statement */
export function asked(text) { const last = String(text ?? '').trim().split(/\n\s*\n/).at(-1)?.replace(/\s+/g, ' ').trim() ?? ''; return !last.startsWith('>') && /\?[\s*_`"“”»«)\]]*$/.test(last) ? (last.length > 400 ? last.slice(0, 399) + '…' : last) : null; }
/** the size of the transcript and the folder the conversation ran in; null: the file is gone */
function transcript(key, home) {
  const file = join(home, 'projects', key); let size; try { size = statSync(file).size; } catch { return null; }
  let cwd = null; try { const f = openSync(file, 'r'), b = Buffer.alloc(65536), n = readSync(f, b, 0, b.length, 0); closeSync(f); const m = /"cwd":"((?:[^"\\]|\\.)*)"/.exec(b.toString('utf8', 0, n)); if (m) cwd = JSON.parse(`"${m[1]}"`); } catch { /* without the folder there is no command to copy */ }
  return { size, cwd };
}
/** → [{ id, session, place, title, t, text, folder }], the newest first. Left out: what the user ticked off, and conversations that went on since the memory last read them (nobody knows yet how they end) */
export function openChats(now = Date.now(), { days = DAYS, home = HOME } = {}) {
  const d = table(), last = d.prepare('SELECT me, text FROM piece WHERE doc = ? AND n = ? ORDER BY id'), out = [];
  for (const c of d.prepare("SELECT d.id, d.key, d.place, d.title, d.at, m.n, m.t FROM doc d JOIN (SELECT doc, max(n) AS n, max(t) AS t FROM piece GROUP BY doc) m ON m.doc = d.id LEFT JOIN chatdone c ON c.doc = d.id WHERE d.kind = 'gespraech' AND m.t > ? AND coalesce(c.n, -1) < m.n ORDER BY m.t DESC").all(now - days * 86400000)) {
    const parts = last.all(c.id, c.n); if (!parts.length || parts.some(p => p.me)) continue; const text = asked(parts.map(p => p.text).join('\n')); if (!text) continue;
    const file = transcript(c.key, home); if (file && file.size > c.at) continue;
    out.push({ id: c.id, session: c.key.split('/').at(-1).replace(/\.jsonl$/, ''), place: c.place, title: c.title || tr`Ohne Namen`, t: c.t, text, folder: file?.cwd ?? null }); if (out.length >= MOST) break;
  }
  return out;
}
/** → { folder, link }: the link takes an open conversation up again in VS Code. It finds the conversation only in the window that shows its folder (https://code.claude.com/docs/en/vs-code-settings), so the caller brings that one to the front first */
export function chatLink(id, opts) {
  const c = openChats(Date.now(), opts).find(c => c.id === Number(id)); if (!c) throw new Error(tr`Dieses Gespräch ist nicht mehr offen.`); if (!c.folder || !UUID.test(c.session)) throw new Error(tr`Zu diesem Gespräch ist der Ordner nicht bekannt.`);
  return { folder: c.folder, link: `vscode://anthropic.claude-code/open?session=${c.session}` };
}
/** The user has dealt with it. It comes back if the conversation goes on and ends with a question again */
export function chatDone(id) { const d = table(), n = d.prepare("SELECT max(p.n) AS n FROM piece p JOIN doc d ON d.id = p.doc WHERE d.id = ? AND d.kind = 'gespraech'").get(Number(id) || 0).n; if (n == null) throw new Error(tr`Dieses Gespräch gibt es nicht mehr.`); d.prepare('INSERT INTO chatdone (doc, n) VALUES (?, ?) ON CONFLICT(doc) DO UPDATE SET n = excluded.n').run(Number(id), n); }
