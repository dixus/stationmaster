// Hands a ticket over: as a prompt for Claude Code, or to the implementer right away. The page only names a ticket; everything else comes from the verdict.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { saveJson } from '../runner/bericht.mjs';
import { DATA } from '../server/ort.mjs';
import { openLink } from '../server/uebergabe.mjs';
import { REPOS } from './repos.mjs';
import { LOCALE, tr } from '../server/worte.mjs';
const HOME = join(DATA, 'ticket-umsetzer'), WISH = join(HOME, 'wunsch.json'), SOON = 10 * 60000;
const part = (name, l, mark = () => '-') => (l?.length ? `\n${name}\n${l.map((x, i) => `${mark(i)} ${x}`).join('\n')}\n` : '');

/** the prompt for a session with the user in the repository of the ticket */
export function handover(id, v) {
  const ask = v.verdict === 'rueckfrage' && v.questions?.length;
  return tr`Setze Ticket #${id} um: ${v.title}\n${v.url}\n\nStand laut Ticket-Prüfer vom ${new Date(v.made).toLocaleDateString(LOCALE)}${v.code ? tr` (Hauptzweig ${v.code})` : ''}:\n${v.held ? v.held + ' ' : ''}${v.why}\n${ask ? part(tr`Kläre zuerst diese Fragen mit mir:`, v.questions, i => `${i + 1}.`) : ''}${part(tr`Vorschlag für den Weg:`, v.plan)}${part(tr`Fertig, wenn:`, v.done)}${part(tr`Voraussichtlich betroffen:`, v.files)}
So gehst du vor:
- Lies zuerst CLAUDE.md und das Ticket mit allen Kommentaren.
- Prüfe den Stand oben gegen den aktuellen Hauptzweig. Er stammt von einer KI und kann überholt sein.
- Ist fachlich etwas offen, frag mich, bevor du etwas änderst.
- Arbeite auf einem eigenen Zweig vom Hauptzweig und lass fremde Änderungen im Ordner in Ruhe.
- Lass Bau und Tests laufen. Zeig mir das Ergebnis, bevor du einen Pull Request anlegst. Nicht mergen.`;
}
const judgement = (b, verdicts) => { const id = String(b.id ?? ''), v = /^\d{1,9}$/.test(id) && Object.hasOwn(verdicts, id) ? verdicts[id] : null; if (v && v.made !== b.made) throw new Error(tr`Das Ticket wurde inzwischen neu bewertet, bitte neu ansehen.`); return [id, v]; };
/** → a link that opens Claude Code in the folder of the repository */
export function link(b, verdicts, open = openLink, at = busy) { const [id, v] = judgement(b, verdicts); if (!v || !Object.hasOwn(REPOS, v.repo ?? '')) throw new Error(tr`Zu diesem Ticket gibt es keinen Auftrag.`); if (at()?.id === id) throw new Error(tr`Daran arbeitet gerade der Ticket-Umsetzer.`); return open(REPOS[v.repo].main, `ticket-${id}`, tr`Setze Ticket #${id} um.`, handover(id, v)); }

const read = file => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } }, alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const wish = now => { const w = read(WISH); return w && /^\d{1,9}$/.test(w.id) && now - w.t < SOON ? w : null; };
/** what the implementer is at: { id, step }, or null. A wish counts until it is picked up */
export function busy(now = Date.now()) {
  const lock = join(DATA, 'sperren', 'ticket-umsetzer'), dir = join(HOME, 'laeufe'); if (existsSync(lock) && alive(Number(readFileSync(lock, 'utf8'))) && existsSync(dir)) { const f = readdirSync(dir).filter(f => f.endsWith('.json')).sort().at(-1), r = f && read(join(dir, f)); if (r && !r.end) return { id: r.ticket ?? wish(now)?.id ?? null, step: r.current }; }
  const w = wish(now); return w ? { id: w.id, step: 'start' } : null;
}
/** The user wants this ticket now. → its number; throws if it is not ready */
export function order(b, { verdicts, book, at = busy, save = w => { mkdirSync(HOME, { recursive: true }); saveJson(WISH, w); } }) {
  const [id, v] = judgement(b, verdicts); if (!v || v.verdict !== 'machbar' || v.secure) throw new Error(tr`Dieses Ticket ist nicht bereit zur Umsetzung.`);
  if (book.some(x => x.id === id && x.state === 'offen')) throw new Error(tr`Dazu gibt es schon einen Pull Request.`); if (at()) throw new Error(tr`Der Ticket-Umsetzer arbeitet gerade an einem Ticket, bitte danach noch einmal.`); save({ id, t: Date.now() }); return id;
}
export const forgetWish = () => rmSync(WISH, { force: true });
/** the implementer picks the wish up, once */
export function takeWish(now = Date.now()) { const w = wish(now); forgetWish(); return w?.id ?? null; }
