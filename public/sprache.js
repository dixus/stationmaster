// The language of the page and of the messages. The German text in the code is the key, sprachen/<language>.js holds the other languages: tr`Lauf ${n}` looks up "Lauf {0}".
// What a "§" follows is only there to tell two meanings of one German word apart. A text without a translation stays German, so nothing is ever missing.
export const LANGUAGES = ['de', 'en'];
/** how dates and numbers are written; MONTH is how a short date names its month, because 1/2 means two different days in English */
export let LANG = 'de', LOCALE = 'de-DE', COMMA = ',', MONTH = 'numeric'; let words = null;
export function speak(lang, dictionary) { words = lang === 'de' ? null : dictionary; LANG = lang; [LOCALE, COMMA, MONTH] = lang === 'de' ? ['de-DE', ',', 'numeric'] : ['en-GB', '.', 'short']; }

const fill = (text, values) => text.replace(/\{(\d+)\}/g, (_, i) => String(values[i]));
export function tr(parts, ...values) {
  const key = parts.reduce((all, p, i) => `${all}{${i - 1}}${p}`);
  return fill(words?.[key] ?? key.split('§')[0], values);
}
/** a word that comes as data but belongs to the program, such as the name of a column */
export const known = word => words?.[word] ?? word;

// in the browser the server has written the language into the page. (The fixed texts of the page itself are translated here, before anything else is drawn.)
if (globalThis.document) {
  const lang = document.documentElement.lang;
  if (lang !== 'de' && LANGUAGES.includes(lang)) {
    speak(lang, (await import(`./sprachen/${lang}.js`)).default);
    for (const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); walk.nextNode();) { const n = walk.currentNode, t = n.data.trim(); if (words[t]) n.data = n.data.replace(t, words[t]); }
    for (const el of document.querySelectorAll('[aria-label]')) el.setAttribute('aria-label', known(el.getAttribute('aria-label')));
  }
}
