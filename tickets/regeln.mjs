// What the ticket checker decides without Claude: which tickets are looked at, and what is never for an agent, whatever Claude says. Nothing here reads or writes.
import { NAME } from '../server/ort.mjs';
import { LOCALE, known, tr } from '../server/worte.mjs';
export const VERDICTS = { machbar: 'Bereit zur Umsetzung', rueckfrage: 'Rückfrage nötig', mensch: 'Nichts für den Agenten', fertig: 'Vermutlich schon umgesetzt', ueberholt: 'Vermutlich überholt', unnoetig: 'Empfehlung: schließen' };
/** what a second look can prove. 'unnoetig' is an opinion (not worth the rest any more), so only the user closes it */
export const CLOSABLE = ['fertig', 'ueberholt'];
/** security is judged like everything else, but no agent works on it, closes it or writes its title into a message */
export const secure = t => t.group === 'Sicherheit' || t.tags.includes('Security');
/** the code is done, but a person still has to do something (a legal check, a contract): closed, that would be forgotten */
export const waiting = v => CLOSABLE.includes(v.verdict) && v.rest?.length > 0;
/** may the agent close it alone? Customers are told about tickets of theirs, so those stay with the user */
export const alone = v => CLOSABLE.includes(v.verdict) && v.second?.ok === true && !v.secure && !v.customer && !waiting(v);
export const customer = t => /^\s*\[|\[(Antwort )?Kunde\]/i.test(t.title) || t.tags.some(x => /^(Support|Kunde)$/i.test(x));
export const AGAIN = 14 * 86400000; // the code moves on, even if the ticket does not
export const AREAS = ['oberflaeche', 'texte', 'logik', 'tests', 'doku', 'rechte', 'anmeldung', 'datenbank', 'infrastruktur', 'abrechnung', 'datenschutz', 'extern'];
const TABOO = { rechte: tr`Rechte`, anmeldung: tr`Anmeldung`, datenbank: tr`Datenbank`, infrastruktur: tr`Infrastruktur`, abrechnung: tr`Abrechnung`, datenschutz: tr`Datenschutz`, extern: tr`Zugänge oder Dienste außerhalb des Codes` };
/** the text of a ticket without its HTML */
export const plain = html => String(html ?? '').replace(/<(style|script)[\s\S]*?<\/\1>/gi, '').replace(/<li[^>]*>/gi, '\n- ').replace(/<\/(p|div|ul|ol|h\d|tr)>|<br[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff))).replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ').replace(/ ?\n[ \n]*/g, '\n').trim();

/** why a ticket is not looked at, or null. t: { group, tags, pulls: [{ status }], branches: names with commits that are not in main } */
export function aside(t) {
  if (t.group === 'Epics') return tr`Ein Epic ist kein einzelner Auftrag.`;
  if (t.group === 'In Arbeit') return tr`Ist schon in Arbeit.`;
  const open = t.pulls.find(p => p.status === 'active'); if (open) return tr`Pull Request ${open.id} ist offen.`;
  // (after a squash merge or an abandoned pull request the branch says nothing any more)
  return t.branches.length && !t.pulls.length ? tr`Auf dem Zweig ${t.branches[0]} liegt schon Arbeit.` : null;
}
/** a ticket is judged again only when it or one of its pull requests has changed */
export const stamp = t => [t.changed, ...t.pulls.map(p => `${p.id}:${p.status}`).sort()].join(' ');
export const due = (t, was, now) => !was || was.stamp !== stamp(t) || now - was.made > AGAIN;
const short = (v, max) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s; }, some = (l, n, max) => (l ?? []).map(x => short(x, max)).filter(Boolean).slice(0, n);

/** Claude's answer, held against the rules. exists: is there such a file in the code? guarded: may no agent change it? */
export function settle(a, exists, guarded = () => false, isSecure = false) {
  const files = [...new Set((a.dateien ?? []).map(f => String(f).replaceAll('\\', '/').replace(/^\.?\//, '').replace(/:\d+(-\d+)?$/, '')))].filter(f => f && !f.split('/').includes('..') && !/^[a-z]:/i.test(f) && exists(f)).slice(0, 15);
  const r = { verdict: Object.hasOwn(VERDICTS, a.urteil) && a.urteil !== 'unnoetig' ? a.urteil : 'mensch', why: short(a.grund, 1200), questions: some(a.fragen, 4, 300), plan: some(a.plan, 6, 300), done: some(a.kriterien, 6, 250), rest: CLOSABLE.includes(a.urteil) ? some(a.rest, 3, 250) : [], files, size: a.aufwand, draft: ['fertig', 'ueberholt'].includes(a.urteil) ? '' : String(a.fassung ?? '').trim().slice(0, 6000), held: null };
  const area = (a.bereiche ?? []).find(b => Object.hasOwn(TABOO, b)), file = files.find(guarded);
  if (r.verdict === 'machbar') {
    const held = isSecure ? tr`Sicherheit bleibt bei dir.` : area ? tr`Betrifft ${TABOO[area]}.` : file ? tr`Müsste eine geschützte Datei ändern: ${file}.` : a.aufwand === 'gross' ? tr`Zu groß für einen Lauf.` : !files.length ? tr`Keine der genannten Dateien gibt es im Code.` : !r.done.length ? tr`Es fehlt, woran man das Ergebnis prüft.` : null;
    if (held) Object.assign(r, { verdict: 'mensch', held });
  }
  if (r.verdict === 'fertig' && !files.length) Object.assign(r, { verdict: 'rueckfrage', held: tr`Kein Beleg im Code genannt.` });
  if (r.verdict === 'rueckfrage' && !r.questions.length) r.questions = [tr`Was genau soll sich ändern, und woran erkennt man, dass es fertig ist?`];
  return r;
}
/** is it worth asking whether the rest still pays? Not for security, customers and bugs: those are not a matter of taste */
export const doubtful = v => ['machbar', 'rueckfrage', 'mensch'].includes(v.verdict) && !v.secure && !v.customer && v.kind !== 'Fehler' && !/^\s*Bug\b/i.test(v.title ?? '');
/** what the first look left open: its reason (gaps are named there) and its questions */
const points = v => [v.why && tr`Begründung: ${v.why}`, ...(v.questions ?? []).map(q => tr`Frage: ${q}`)].filter(Boolean);
/** the first look, for the prompt of the second: every point has a number, the plan is only for orientation */
export const assessment = v => tr`BEWERTUNG: ${known(VERDICTS[v.verdict])}\n${points(v).map((p, i) => `${i + 1}. ${p}`).join('\n') || tr`Keine Punkte.`}${v.plan?.length ? tr`\nGeplante Schritte:\n${v.plan.map(p => `- ${p}`).join('\n')}` : ''}`;
/** the points that are still open: said so, not answered, or answered without evidence. a: { punkte: [{ nummer, stand, beleg }] } */
export const unanswered = (v, a) => points(v).filter((_, i) => { const l = (a.punkte ?? []).filter(p => p.nummer === i + 1); return !l.length || l.some(p => !['geklaert', 'entfaellt'].includes(p.stand) || !short(p.beleg, 300)); });
/** the second opinion on the use: v becomes an advice to close, or stays as it was. a: { punkte, teile: [{ stand }], empfehlung, grund, kommentar } */
export function worth(v, a) {
  if (unanswered(v, a).length) return { ...v, worth: true }; // (whatever it advises: the user keeps the question)
  // (what Claude found part by part counts more than its advice: it tends to defend what is written down)
  const parts = a.teile ?? [], lost = parts.filter(p => p.stand === 'fehlt').map(p => short(p.teil, 200)), comment = String(a.kommentar ?? '').trim().slice(0, 1500);
  if (!['schliessen', 'umsetzen'].includes(a.empfehlung) || !comment || !parts.length || lost.length * (a.empfehlung === 'schliessen' ? 2 : 3) > parts.length) return { ...v, worth: true };
  return { ...v, worth: false, verdict: 'unnoetig', held: null, why: short(a.grund, 1200), suggest: comment, lost, questions: [tr`Empfehlung des Agenten: schließen. Einverstanden?`], plan: [], done: [], files: [], draft: '' };
}
/** the comment under a ticket that gets closed; colleagues read it */
export const closing = (v, auto = false) => [v.verdict === 'fertig' ? tr`Geschlossen: Das Ticket ist im Hauptzweig umgesetzt.` : tr`Geschlossen: Das Ticket ist überholt.`, '', v.why, ...(v.files?.length ? ['', tr`Belege im Code:`, ...v.files.map(f => `- ${f}`)] : []), '', tr`Geprüft von einer KI (Ticket-Prüfer) am ${new Date(v.made).toLocaleDateString(LOCALE)}${v.code ? tr`, Stand ${v.code}` : ''}. ${auto ? tr`Ein zweiter, unabhängiger Durchgang hat das bestätigt. Automatisch geschlossen; stimmt etwas nicht, bitte wieder öffnen.` : tr`Freigegeben von ` + NAME + '.'}`].join('\n');
/** the message: only what is new, tickets by number and title */
export function message(fresh, all, failed, closed = []) {
  const n = v => all.filter(x => x.verdict === v).length, line = x => (x.secure ? tr`#${x.id} (Sicherheit)` : `#${x.id} ${short(x.title, 90)}`), block = (l, head, row = line) => (l.length ? [`\n${head} (${l.length})`, ...l.slice(0, 8).map(x => `• ${row(x)}`), ...(l.length > 8 ? [tr`… und ${l.length - 8} weitere`] : [])] : []), part = (v, head) => block(fresh.filter(x => x.verdict === v && !waiting(x)), head), left = all.filter(waiting).length;
  return [tr`🎫 Tickets geprüft: ${fresh.length} neu bewertet`, ...(closed.length ? [tr`\nGeschlossen (${closed.length})`, ...closed.map(x => `• ${line(x)}`)] : []), ...block(fresh.filter(waiting), tr`Code fertig, noch bei dir`, x => (x.secure ? line(x) : `${line(x)}: ${short(x.rest.join(' '), 160)}`)), ...part('machbar', tr`Bereit zur Umsetzung`), ...part('fertig', tr`Vermutlich schon umgesetzt, nicht sicher genug zum Schließen`), ...part('ueberholt', tr`Vermutlich überholt, nicht sicher genug zum Schließen`), ...part('unnoetig', tr`Empfehlung: schließen, lohnt sich nicht mehr`), ...part('rueckfrage', tr`Braucht eine Antwort von dir`), ...part('mensch', tr`Nichts für den Agenten`),
    ...(failed ? [tr`\n${failed} ${failed === 1 ? tr`Ticket ließ` : tr`Tickets ließen`} sich nicht bewerten, nächste Nacht wieder.`] : []), tr`\nOffen bleiben: ${n('machbar')} bereit, ${n('fertig')} vermutlich fertig, ${n('ueberholt')} überholt${left ? tr` (davon ${left} mit Restpunkt bei dir)` : ''}, ${n('unnoetig')} mit Empfehlung zum Schließen, ${n('rueckfrage')} mit Rückfrage, ${n('mensch')} für Menschen. Details in Stationmaster unter „Tickets“.`].join('\n');
}
