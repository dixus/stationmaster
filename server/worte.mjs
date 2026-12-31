// The words for everything that is not the page: settings are read first, so that even a text at the top of a file is in the right language.
import './ort.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LANG } from '../public/sprache.js';
/** an amount: 1,20 $ or $1.20 */
export const money = n => (LANG === 'de' ? `${n.toFixed(2).replace('.', ',')} $` : `$${n.toFixed(2)}`);
export { known, LANG, LOCALE, tr } from '../public/sprache.js';
/** a prompt that has a file of its own: auftrag.md in German, auftrag.en.md in English */
export const prompt = (folder, name) => readFileSync(join(folder, LANG === 'de' ? name : name.replace(/\.md$/, `.${LANG}.md`)), 'utf8');
