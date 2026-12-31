// The answer to the checker's questions becomes a comment in the ticket. The next night the ticket is judged again, with the answer.
import { commentWorkItem, login } from '../server/devops.mjs';
import { html } from './schliessen.mjs';
import { readVerdicts, saveVerdict } from './urteile.mjs';
import { NAME } from '../server/ort.mjs';
import { tr } from '../server/worte.mjs';
const real = { verdicts: readVerdicts, login, comment: commentWorkItem, save: saveVerdict };
export async function answer(b, by = real) {
  const id = String(b.id ?? ''), text = String(b.text ?? '').trim(), all = by.verdicts(), v = /^\d{1,9}$/.test(id) && Object.hasOwn(all, id) ? all[id] : null;
  if (!v?.questions?.length) throw new Error(tr`Zu diesem Ticket gibt es keine offene Frage.`); if (v.made !== b.made) throw new Error(tr`Das Ticket wurde inzwischen neu bewertet, bitte neu ansehen.`); if (text.length < 2) throw new Error(tr`Bitte eine Antwort schreiben.`); if (text.length > 4000) throw new Error(tr`Die Antwort ist zu lang.`);
  await by.comment(await by.login(), id, html(tr`Offene Fragen des Ticket-Agenten:\n${v.questions.map((q, i) => `${i + 1}. ${q}`).join('\n')}\n\nAntwort von ${NAME}:\n${text}`)); by.save(id, { answered: Date.now() }); return id;
}
