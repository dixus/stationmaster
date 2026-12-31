// Closes tickets that the user picked on the page, with a comment. What the checker calls done or superseded, or any judged ticket if the user writes the reason themselves; always only as they saw it.
import { closeWorkItem, forget, login, readWorkItem } from '../server/devops.mjs';
import { readVerdicts } from './urteile.mjs';
import { alone, closing, CLOSABLE } from './regeln.mjs';
import { NAME } from '../server/ort.mjs';
import { tr } from '../server/worte.mjs';

const escape = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const html = text => text.split('\n').map(l => `<div>${escape(l) || '<br>'}</div>`).join('');
const real = { verdicts: readVerdicts, login, read: readWorkItem, close: closeWorkItem, forget };
/** picked: [{ id, made, text }] as the page showed them; text: the user's own reason, then the verdict does not matter → { closed: [id], failed: [{ id, why }] } */
export async function closeTickets(picked, by = real, auto = false) {
  if (!Array.isArray(picked) || !picked.length || picked.length > 40) throw new Error(tr`Bitte mindestens ein Ticket wählen.`);
  const all = by.verdicts(), ids = new Set(), closed = [], failed = []; let token = null;
  for (const x of picked) {
    const id = String(x?.id ?? ''); if (ids.has(id)) continue; ids.add(id);
    try {
      const v = /^\d{1,9}$/.test(id) && Object.hasOwn(all, id) ? all[id] : null, own = auto ? '' : String(x?.text ?? '').trim();
      if (own.length > 4000) throw new Error(tr`hat einen zu langen Kommentar`); if (!v || (!own && !CLOSABLE.includes(v.verdict))) throw new Error(tr`steht nicht zum Schließen an`); if (auto && !alone(v)) throw new Error(tr`darf der Agent nicht allein schließen`); if (v.made !== x.made) throw new Error(tr`wurde inzwischen neu bewertet, bitte neu ansehen`);
      token ??= await by.login(); const w = await by.read(token, id);
      if (/^(Closed|Done|Removed)$/.test(w.fields['System.State'])) { by.forget(id); throw new Error(tr`ist schon geschlossen`); }
      if (Date.parse(w.fields['System.ChangedDate']) !== v.changed) throw new Error(tr`wurde seit der Prüfung geändert, wird heute Nacht neu bewertet`);
      await by.close(token, w, html(own ? tr`Geschlossen von ${NAME}:\n${own}` : closing(v, auto))); by.forget(id); closed.push(id);
    } catch (e) { failed.push({ id, why: e.message }); }
  }
  return { closed, failed };
}
