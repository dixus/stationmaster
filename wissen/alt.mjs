// What grows too old: mail leaves the memory after "post.monate" (twelve if the settings name nothing), and what the agents that read private texts were asked and answered leaves their records after a month. Outlook keeps its own mail; nothing is deleted there.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { saveJson } from '../runner/bericht.mjs';
import { forgetAnswers } from '../server/fragen.mjs';
import { DATA, SETTINGS } from '../server/ort.mjs';
import { forgetFinished } from './erledigt.mjs';
import { forgetHints } from './ideen.mjs';
import { open, scrub, together } from './speicher.mjs';

const DAY = 86400000, records = () => readdirSync(DATA).filter(d => d.startsWith('zentrale-')).map(d => join(DATA, d, 'laeufe')).filter(existsSync);
/** the moment before which mail is too old */
export const limit = (now = Date.now(), months = SETTINGS.months) => { const d = new Date(now), day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() - months); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return +d; };
/** old mail goes, with everything that was made from it. What still waits for an answer stays. → how many */
export function outdate(now = Date.now(), months = SETTINGS.months) {
  const d = open(), box = d.prepare("SELECT 1 FROM sqlite_master WHERE name = 'inbox'").get(), docs = d.prepare(`SELECT id FROM doc WHERE kind IN ('mail', 'eingang') AND t < ?${box ? " AND id NOT IN (SELECT doc FROM inbox WHERE state = 'wartet')" : ''}`).all(limit(now, months)).map(x => x.id); if (!docs.length) return 0;
  for (const dir of records()) forgetAnswers(docs, dir); forgetHints(docs); forgetFinished(docs);
  together(d => { const gone = new Set(docs), clear = d.prepare('UPDATE fact SET hint = NULL WHERE id = ?'), out = d.prepare('DELETE FROM doc WHERE id = ?'); for (const f of d.prepare('SELECT id, hint FROM fact WHERE hint IS NOT NULL').all()) { let from = null; try { from = JSON.parse(f.hint).doc; } catch { /* unreadable: away with it */ } if (from === null || gone.has(from)) clear.run(f.id); } for (const x of docs) out.run(x); });
  scrub(); return docs.length;
}
/** prompts and answers in the records hold whole mails and conversations; the result and the figures stay. → how many records */
export function fade(now = Date.now(), days = 30) {
  let n = 0; for (const dir of records()) for (const f of readdirSync(dir).filter(f => f.endsWith('.json'))) try { const file = join(dir, f); if (now - statSync(file).mtimeMs < days * DAY) continue; const r = JSON.parse(readFileSync(file, 'utf8')); if (!r.steps?.some(s => s.prompt || s.answer)) continue; for (const s of r.steps) { delete s.prompt; delete s.answer; } saveJson(file, r); n++; } catch { /* the next time */ } return n;
}
