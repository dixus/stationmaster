// Sorts what was jotted down: node ideen/lauf.mjs             sorts everything that is not sorted yet (the page has saved it already)
//                              node ideen/lauf.mjs telegram    a message from the phone as JSON on stdin: { "text": "…", "spoken": true if it was a voice message }. Prints lines { "note": "…" } for the answer, the last one counts; null: nothing to keep
// Saved first, thought about later: if Claude or the search fails, the text is still there. Claude has no tools, no files and no web.
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { begin } from '../runner/bericht.mjs';
import { arrange, ideas, jot, projects, unsorted } from '../wissen/ideen.mjs';
import { close } from '../wissen/speicher.mjs';
import { search, telling } from '../wissen/suche.mjs';
import { ofQuestions } from '../wissen/vektoren.mjs';
import { reply as answered } from '../tickets/telefon.mjs';
import { form, reply, settle, sortPrompt, worthKeeping } from './regeln.mjs';
import { tr } from '../server/worte.mjs';

const phone = process.argv[2] === 'telegram', tell = note => { if (phone) console.log(JSON.stringify(note && { note })); }; let mine = null;
if (phone) {
  const { text, spoken } = JSON.parse(readFileSync(0, 'utf8'));
  // (a number out of a voice message is too easily misheard)
  const said = spoken ? null : await answered(text); if (said) { tell(said); process.exit(0); }
  if (!worthKeeping(text)) { tell(null); process.exit(0); }
  try { mine = jot(text, spoken ? 'sprache' : 'telegram'); } catch (e) { tell(tr`Nicht gespeichert: ${e.message}`); process.exit(0); } tell(tr`Gemerkt. Eingeordnet ist es noch nicht.`);
}
const { now, home, run, step, ask, finish, go } = begin('zentrale-ideen', false); run.title = tr`Einfälle einordnen`; run.used = [];
const tried = new Set();
await go(tr`Ideen`, async () => {
  let n = 0; const wrong = [];
  for (let i; (i = unsorted().find(i => !tried.has(i.id))); ) {
    tried.add(i.id); run.used.push(i.id); const round = tried.size;
    try {
      const hits = await step('suchen', async x => { const vectors = await ofQuestions([i.text.slice(0, 1500)]).catch(() => []), { hits } = search({ words: telling(i.text), vectors, now: now.getTime(), room: 26000, perDoc: 4, skip: p => p.doc === i.id || p.kind === 'eingang' }); run.used.push(...new Set(hits.map(h => h.doc))); x.text = tr`${hits.length} ähnliche Stellen gefunden${vectors.length ? '' : tr`, nur über Wörter`}.`; return hits; }, round);
      const done = await step('einordnen', async s => { const places = projects(), r = arrange(i.id, settle(ask(s, sortPrompt(i.text, places, hits, now.getTime()), form(places), { model: 'sonnet', budget: 0.5, minutes: 2 }), hits)); s.text = `${r.title} (${r.place})`; return r; }, round);
      n++; if (i.id === mine) tell(reply(done));
    } catch (e) { wrong.push(e.message); }
  }
  if (wrong.length) throw new Error(wrong[0]); finish(n ? 'good' : 'empty', n ? tr`${n === 1 ? tr`Ein Einfall` : tr`${n} Einfälle`} eingeordnet.` : tr`Nichts einzuordnen.`);
}, { quiet: true });
// (deleted while Claude was at it: then the record with the text goes too)
const left = new Set(ideas().map(i => i.id)); if ([...tried].some(id => !left.has(id))) rmSync(join(home, 'laeufe', `${run.id}.json`), { force: true }); close();
