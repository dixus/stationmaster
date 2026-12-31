// The questions the user asked on the page "Gedächtnis" and the answers, newest first.
import { readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA } from './ort.mjs';
const FILE = join(DATA, 'fragen.json'), KEPT = 10;
export const readAnswers = () => { try { return JSON.parse(readFileSync(FILE, 'utf8')); } catch { return []; } };
/** the same question again replaces the old answer */
export function keepAnswer(a) { const same = s => s.toLowerCase().replace(/\W+/g, ' ').trim(), list = [a, ...readAnswers().filter(x => same(x.question) !== same(a.question))].slice(0, KEPT); writeFileSync(FILE + '.neu', JSON.stringify(list, null, 1)); renameSync(FILE + '.neu', FILE); }
/** what the user forgets must not live on in answers and in the records of the runs that used it. docs: numbers in the memory */
export function forgetAnswers(docs, dir = join(DATA, 'zentrale-fragen/laeufe')) {
  const gone = new Set(docs), all = readAnswers(), left = all.filter(a => !a.used?.some(d => gone.has(d))); if (left.length < all.length) { writeFileSync(FILE + '.neu', JSON.stringify(left, null, 1)); renameSync(FILE + '.neu', FILE); }
  let files = []; try { files = readdirSync(dir).filter(f => f.endsWith('.json')); } catch { /* no question yet */ }
  for (const f of files) try { if (JSON.parse(readFileSync(join(dir, f), 'utf8')).used?.some(d => gone.has(d))) rmSync(join(dir, f)); } catch { /* being written */ }
}
