// node --test: every text of the page and of the messages exists in every language, with the same places for values.
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { VERDICTS } from '../tickets/regeln.mjs';
import { KINDS } from '../wissen/fakten.mjs';
import { ARTS, NOWHERE } from '../wissen/ideen.mjs';
import { known, LANGUAGES, LOCALE, speak, tr } from '../public/sprache.js';

const ROOT = join(import.meta.dirname, '..'), read = f => readFileSync(join(ROOT, f), 'utf8');
const AGENTS = '{abgleich,fragen,ideen,morgen,posteingang,runner,tickets,verdichten,waechter,wissen}';
const files = ['public/*.js', 'server/**/*.mjs', AGENTS + '/*.mjs'].flatMap(p => globSync(p, { cwd: ROOT })).filter(f => !f.endsWith('sprache.js') && !f.includes('sprachen'));
/** the texts in the profiles of the core, which come as data */
const profile = globSync('agents/*.json', { cwd: ROOT }).flatMap(f => { const p = JSON.parse(readFileSync(join(ROOT, f), 'utf8')); return [p.name, p.group, p.purpose, p.startNote, ...p.steps.flatMap(s => [s.name, s.text])].filter(Boolean); });
const others = await Promise.all(LANGUAGES.filter(l => l !== 'de').map(async l => [l, { ...(await import(`../public/sprachen/${l}.js`)).default, ...(await import(`../server/sprachen/${l}.mjs`)).default }]));

/** reads the template that begins at i (after the `) → [its key, where it ends]; what stands inside ${…} is walked through, because a template can hold others */
function template(s, i) {
  let key = '', n = 0;
  for (; s[i] !== '`'; i++) {
    if (s[i] === '\\') { key += s[i] + s[++i]; continue; }
    if (s[i] === '$' && s[i + 1] === '{') { key += `{${n++}}`; i = inside(s, i + 2); continue; }
    key += s[i];
  }
  return [key.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\(.)/gs, '$1'), i];
}
function inside(s, i) {
  for (let depth = 0; ; i++) {
    if (s[i] === '`') i = template(s, i + 1)[1]; else if (s[i] === "'" || s[i] === '"') { const q = s[i++]; while (s[i] !== q) i += s[i] === '\\' ? 2 : 1; }
    else if (s[i] === '{') depth++; else if (s[i] === '}' && !depth--) return i;
  }
}
const keys = new Map(); for (const f of files) { const s = read(f); for (const m of s.matchAll(/\btr`/g)) keys.set(template(s, m.index + 3)[0], f); }
const places = t => (t.match(/\{\d+\}/g) ?? []).sort().join();

test('every text has a translation with the same places for values', () => {
  assert.ok(keys.size > 1000);
  for (const [lang, words] of others) {
    assert.deepEqual([...keys].filter(([k]) => !(k in words)).map(([k, f]) => `${lang}, ${f}: ${k}`), []);
    assert.deepEqual([...keys.keys()].filter(k => places(k) !== places(words[k])), []);
  }
});
test('no text is translated twice, once for the page and once for the agents', async () => { for (const l of LANGUAGES.filter(l => l !== 'de')) { const page = (await import(`../public/sprachen/${l}.js`)).default; assert.deepEqual(Object.keys((await import(`../server/sprachen/${l}.mjs`)).default).filter(k => k in page), []); } });
test('no text stands twice in a file: the second would win without a word', () => { for (const f of globSync('{public,server}/sprachen/*.{js,mjs}', { cwd: ROOT })) { const all = [...read(f).matchAll(/^  ("(?:[^"\\]|\\.)*"):/gm)].map(m => m[1]); assert.ok(all.length > 100); assert.deepEqual(all.filter((k, i) => all.indexOf(k) !== i), [], f); } });
test('the profiles and the prompts with files of their own exist in every language', () => {
  for (const [lang, words] of others) {
    assert.deepEqual([...new Set(profile)].filter(k => !words[k]), []);
    for (const f of globSync('{tickets,waechter}/*.md', { cwd: ROOT }).filter(f => !/README|\.\w+\.md$/.test(f))) { const de = read(f), other = read(f.replace(/\.md$/, `.${lang}.md`)), fixed = t => [...new Set(t.match(/`[a-zäöüß_]+`/g))].sort(); assert.deepEqual(fixed(de).filter(w => !fixed(other).includes(w)), [], f); assert.equal(de.includes('{name}'), other.includes('{name}'), f); }
  }
});
test('words that come as data have a translation too', () => { for (const [lang, words] of others) assert.deepEqual([...Object.values(JSON.parse(read('server/messung.json')).gebiete), ...Object.values(KINDS), ...Object.values(ARTS), ...Object.values(VERDICTS), NOWHERE].filter(k => !words[k]).map(k => `${lang}: ${k}`), []); });
test('no translation is left over', () => {
  // (columns, groups and the fixed texts of the HTML are not in the code as tr`…`)
  const html = read('public/index.html') + read('public/telefon.html'), data = [...Object.values(JSON.parse(read('server/messung.json')).gebiete), ...Object.values(KINDS), ...Object.values(ARTS), ...Object.values(VERDICTS), NOWHERE, 'Backlog', 'Nächste', 'In Arbeit', 'Wartet', 'Sicherheit', 'Fehler', 'Änderungen', 'Epics', 'Eigene', ...profile];
  for (const [lang, words] of others) assert.deepEqual(Object.keys(words).filter(k => !keys.has(k) && !data.includes(k) && !html.includes(k)).map(k => `${lang}: ${k}`), []);
});
test('no German text of the page is without tr', () => {
  // (a text with an umlaut or German quotation marks that stands outside of every tr`…`; names of columns come as data)
  const names = Object.values(VERDICTS), data = { test: x => /^(Nächste|Änderungen)$|\|hängt\||^von:/.test(x) || names.includes(x) }, found = [];
  // (or two words and one of these. A single word can be a state in the data)
  const german = t => /[äöüßÄÖÜ„]/.test(t) || (/\S\s+\S|\{\}/.test(t) && /(^|[\s>(])(auf|dich|dir|du|und|oder|der|die|das|den|dem|ein|eine|einen|einer|nicht|kein|keine|ist|sind|mit|von|vom|für|noch|wird|nur|seit|bis|zum|zur|bei|nach|vor|aus|heute|gestern|Uhr|alle|Minuten|Stunden|Tage|Lauf|fertig|offen)(?=$|[\s.,:;!?)<{])/.test(t) && !/\b(the|is|and|not|SELECT|FROM|of|also)\b/.test(t));
  // (walks through the code and hands over every text that is not a tr`…`; comments and patterns are skipped)
  const text = (s, i, out) => { let t = ''; for (; i < s.length && s[i] !== '`'; i++) { if (s[i] === '\\') t += s[++i]; else if (s[i] === '$' && s[i + 1] === '{') { t += '{}'; i = code(s, i + 2, out); } else t += s[i]; } return [t, i]; };
  const code = (s, i, out, top = false) => {
    for (let depth = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++; } else if (c === '/' && s[i + 1] === '*') i = s.indexOf('*/', i) + 1;
      else if (c === '/' && /([(,=:[!&|?{};\n]|return|=>)\s*$/.test(s.slice(Math.max(0, i - 12), i))) { for (let set = false, k = ++i; k < s.length && (s[k] !== '/' || set) && s[k] !== '\n'; i = ++k) { if (s[k] === '\\') k++; else if (s[k] === '[') set = true; else if (s[k] === ']') set = false; } }
      else if (c === '`') { const mine = /\btr$/.test(s.slice(Math.max(0, i - 3), i)), [t, end] = text(s, i + 1, out); if (!mine) out(t); i = end; }
      else if (c === "'" || c === '"') { let t = ''; for (i++; i < s.length && s[i] !== c; i++) t += s[i] === '\\' ? s[++i] : s[i]; out(t); }
      else if (c === '{') depth++; else if (c === '}' && !depth-- && !top) return i;
    }
    return i;
  };
  const look = (s, f) => code(s, 0, t => { if (german(t) && !data.test(t)) found.push(`${f}: ${t.slice(0, 90)}`); }, true);
  // (measuring the search is a tool for the developer; quotation marks around a name are fine)
  for (const f of files.filter(f => !f.endsWith('messen.mjs'))) look(read(f), f);
  assert.deepEqual(found.filter(x => /[äöüß]|\p{L}{3}/iu.test(x.slice(x.indexOf(': ') + 2).replace(/\{\d+\}/g, '')) && (/[äöüßÄÖÜ]/.test(x) || german(x.slice(x.indexOf(': ') + 2)))), []);
});
test('German is what the code says, another language fills in the same values', () => {
  const n = 3; assert.equal(tr`Lauf ${n}§Beispiel`, 'Lauf 3'); assert.equal(known('Wartet'), 'Wartet');
  try { speak('en', { 'Lauf {0} von {1}': 'Of {1}, run {0}', Wartet: 'Waiting' }); assert.equal(tr`Lauf ${n} von ${'{0}'}`, 'Of {0}, run 3'); assert.equal(tr`Neu ${n}`, 'Neu 3'); assert.equal(known('Wartet'), 'Waiting'); assert.equal(LOCALE, 'en-GB'); } finally { speak('de'); }
  assert.equal(LOCALE, 'de-DE');
});
