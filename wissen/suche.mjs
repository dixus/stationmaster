// Finds the places that fit a question: by word (names, numbers, domains) and by meaning (what was said in other words). Both lists are joined by rank.
import { bare, open } from './speicher.mjs';
import { near } from './vektoren.mjs';

const EACH = 150, SMOOTH = 60, DAY = 86400000;
/** how much each way counts, measured with wissen/messen.mjs */
export const WEIGHT = { words: 1, meaning: 2 };
/** a word at its beginning: "Chris" finds Christina as well. Everything is quoted, so nothing in a word is a command */
export const query = words => words.map(w => w.match(/[\p{L}\p{N}]+/gu)).filter(Boolean).map(l => `"${l.join(' ')}"*`).join(' OR ');
/** words that tell nothing, and further below those that tell that something is open or was answered: German and English, because conversations are in either */
const COMMON = new Set('about after again also another because been before being could does done each from have here into just make many more most much need only other over same should some such than that their them then there these they this those very want were what when where which while will with would your aber alle alles also andere auch beim bitte dabei damit dann dass deine denn dies diese diesem diesen dieser dieses doch dort eigentlich eine einem einen einer eines einfach etwas gibt haben hatte hatten hier immer jetzt kann kannst können könnte könnten machen mehr mein meine müssen nicht noch nochmal oder schon sein sind soll sollen sollte sollten über unser unsere unter viel vielleicht warum wäre weil welche wenn werden wieder wird wollen wollten worden wurde wurden zwischen'.split(' '));
/** the words of a text that tell most, without asking Claude: names, numbers and short forms first, then long words */
export const telling = (text, most = 10) => [...new Set(text.match(/[\p{L}\p{N}]+/gu) ?? [])].filter(w => (w.length > 3 || /^(\p{Lu}{2,}|\d{3,})$/u.test(w)) && !COMMON.has(w.toLowerCase())).map((w, i) => ({ w, i, n: (/\d|\p{Lu}.*\p{Lu}/u.test(w) ? 20 : /^\p{Lu}/u.test(w) ? 8 : 0) + Math.min(w.length, 12) })).sort((a, b) => b.n - a.n || a.i - b.i).slice(0, most).map(x => x.w);
const WHERE = '(? = 0 OR p.t >= ?) AND (? = 0 OR p.t < ?)', span = ({ from = 0, to = 0 }) => [from, from, to, to];

export function byWords(words, when = {}, most = EACH) {
  const q = query(words); if (!q) return []; return open().prepare(`SELECT p.id FROM words JOIN piece p ON p.id = words.rowid WHERE words MATCH ? AND ${WHERE} ORDER BY words.rank LIMIT ?`).all(q, ...span(when), most).map(x => x.id);
}
export function byMeaning(vectors, when = {}, most = EACH) {
  if (!vectors.length) return []; const best = [];
  for (const { id, vec } of open().prepare(`SELECT p.id, p.vec FROM piece p WHERE p.vec IS NOT NULL AND ${WHERE}`).iterate(...span(when))) { let s = -1; for (const v of vectors) s = Math.max(s, near(v, vec)); best.push([s, id]); }
  return best.sort((a, b) => b[0] - a[0]).slice(0, most).map(x => x[1]);
}
/** joins ranked lists: high in one is good, high in both is better */
export function join(lists) { const sum = new Map(); for (const { ids, weight } of lists) ids.forEach((id, i) => sum.set(id, (sum.get(id) ?? 0) + weight / (SMOOTH + i))); return sum; }

const SIGNAL = /(?<![\p{L}])(frag\w*|gefragt|klär\w*|geklärt|offen\w*|freigabe|zustimmung|zugesagt|erlaub\w*|antwort\w*|geantwortet|verschickt|geschickt|gesendet|mail\w*|besprech\w*|gesprochen|abstimm\w*|abgestimmt|entscheid\w*|entschieden|bestätig\w*|wartet?|ask\w*|question\w*|clarif\w*|clear up|settled?|open|approv\w*|promis\w*|answer\w*|repl(?:y|ied|ies)|sent|discuss\w*|agree\w*|decid\w*|decision\w*|confirm\w*|wait\w*)(?![\p{L}])/iu;
/** the best places, as many as there is room. state: what is open counts, so newer ones and the user's own words come first; else age does not matter.
    → { hits (oldest first), all }; a hit: { doc, kind, key, place, name, t, me, text, reply } */
export function search({ words, vectors = [], when = {}, state = false, now, room = 90000, perDoc = 12, skip = () => false }) {
  const d = open(), sum = join([{ ids: byWords(words, when), weight: WEIGHT.words }, { ids: byMeaning(vectors, when), weight: WEIGHT.meaning }]); if (!sum.size) return { hits: [], all: 0 };
  const read = d.prepare('SELECT p.id, p.n, p.t, p.me, p.text, d.id AS doc, d.kind, d.key, d.place, d.title AS name FROM piece p JOIN doc d ON d.id = p.doc WHERE p.id = ?'), after = d.prepare('SELECT me, t, text FROM piece WHERE doc = ? AND n > ? ORDER BY n, id LIMIT 1');
  const found = [], seen = new Set();
  for (const [id, base] of sum) {
    const p = read.get(id), same = p?.text.slice(0, 200); if (!p || seen.has(same) || skip(p)) continue; seen.add(same);
    const talk = p.kind === 'gespraech', next = talk && !p.me ? after.get(p.doc, p.n) : null; // (the answer to a question about Chris often does not say "Chris" again)
    found.push({ ...p, me: !!p.me, reply: next?.me ? next.text.replace(/\s+/g, ' ').slice(0, 300) : '', worth: base * ((talk && p.me) || p.kind === 'idee' ? 1.3 : 1) * (state ? (SIGNAL.test(p.text) ? 1.2 : 1) / (1 + Math.max(0, now - p.t) / (60 * DAY)) : 1) });
  }
  const hits = [], per = new Map(); let used = 0;
  for (const f of found.sort((a, b) => b.worth - a.worth)) { const n = f.text.length + f.reply.length + 80, k = per.get(f.doc) ?? 0; if (k >= perDoc || used + n > room) continue; per.set(f.doc, k + 1); used += n; hits.push(f); }
  return { hits: hits.sort((a, b) => a.t - b.t).map(({ worth, id, n, ...h }) => h), all: found.length };
}
/** conversations of the last days in which Claude asked something last and the user has not answered */
export const unanswered = (now, days = 5) => open().prepare("SELECT d.id AS doc, d.kind, d.key, d.place, d.title AS name, p.t, p.me, p.text FROM doc d JOIN piece p ON p.id = (SELECT id FROM piece WHERE doc = d.id ORDER BY n DESC, id DESC LIMIT 1) WHERE d.kind = 'gespraech' AND p.t > ? AND p.me = 0 ORDER BY p.t DESC").all(now - days * DAY)
  .filter(r => /\?/.test(r.text.slice(-500))).slice(0, 25).map(r => ({ ...r, me: false, text: `…${r.text.slice(-900)}`, reply: '' }));
/** true while texts still wait for their vectors */
export const unfinished = () => bare(1).length > 0;
