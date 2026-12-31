// The checker's questions on the phone: sent once a night by Telegram, answered with the number of the ticket in front ("7282 Ja, beide Sprachen").
// daten/tickets/gefragt.json keeps which judgement was asked about, so that an answer never lands under other questions. Security and customer tickets stay on the page.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA } from '../server/ort.mjs';
import { saveJson } from '../runner/bericht.mjs';
import { answer } from './antworten.mjs';
import { readVerdicts } from './urteile.mjs';
import { tr } from '../server/worte.mjs';
const FILE = join(DATA, 'tickets', 'gefragt.json'), MOST = 5, ROOM = 3800;
const cut = (s, n) => { const x = String(s ?? '').replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n - 1) + '…' : x; };
export const readAsked = () => { try { return existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {}; } catch { return {}; } };

/** → { text, asked }: what was not asked yet, only as much as fits into one message, or null. asked: what counts as asked once it is sent */
export function questions(all, asked = {}) {
  const open = Object.entries(all).filter(([, v]) => v.verdict === 'rueckfrage' && v.questions?.length && !v.answered && !v.secure && !v.customer), still = Object.fromEntries(open.filter(([id, v]) => asked[id] === v.made).map(([id, v]) => [id, v.made])), parts = []; let room = ROOM;
  for (const [id, v] of open.filter(([id]) => !still[id])) { if (parts.length === MOST) break; const p = `\n#${id} ${cut(v.title, 90)}\n${v.questions.map((q, i) => (v.questions.length > 1 ? `${i + 1}. ` : '') + cut(q, 300)).join('\n')}`; if (p.length > room) continue; room -= p.length; parts.push(p); still[id] = v.made; }
  return parts.length ? { text: [tr`❓ ${parts.length === 1 ? tr`Eine Rückfrage` : tr`Rückfragen§gezählt`} zu Tickets`, ...parts, tr`\nAntworte mit der Nummer davor, zum Beispiel: ${Object.keys(still).at(-1)} Ja, so machen.`].join('\n'), asked: still } : null;
}
export const keepAsked = asked => saveJson(FILE, asked);

/** a message from the phone: → what to say back, or null if it is no answer to a question that was asked */
export async function reply(text, by = { asked: readAsked, verdicts: readVerdicts, answer }) {
  const m = /^\s*#?(\d{1,9})(?:\s*[:.,–-]\s*|\s+)(\S[\s\S]*)$/.exec(String(text ?? '')); if (!m) return null; const [, id, words] = m, asked = by.asked(); if (!Object.hasOwn(asked, id)) return null;
  const v = by.verdicts()[id]; if (v?.answered) return tr`Zu #${id} hast du schon geantwortet. Mehr geht im Ticket selbst.`;
  try { await by.answer({ id, made: asked[id], text: words.trim() }); return tr`Antwort steht im Ticket #${id}. Heute Nacht wird es neu bewertet.`; } catch (e) { return tr`Nicht gespeichert, #${id}: ${cut(e.message, 300)}`; }
}
