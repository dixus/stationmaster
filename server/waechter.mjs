// What the watcher found, for the page. It writes stand.json, the user's answers go into antworten.json: so the two never overwrite each other.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { works } from './adapters/aufgezeichnet.mjs';
import { DATA, profiles } from './ort.mjs';
import { repository } from './uebergabe.mjs';
import { busy, outdated, progress, result } from '../waechter/auftraege.mjs';
import { tr } from '../public/sprache.js';

export const ID = 'zentrale-waechter', HOME = join(DATA, ID), SHOWN = 3;
const read = (f, other) => { try { return JSON.parse(readFileSync(join(HOME, f), 'utf8')); } catch { return other; } };
export const readStand = () => read('stand.json', { seen: [], tries: {}, checks: [], proposals: [], week: null });
/** every proposal with what the user said to it. What the implementer found already fixed in the code needs nothing more from them */
export function proposals(stand = readStand()) { const said = read('antworten.json', {}); return stand.proposals.map(p => ({ ...p, state: said[p.id]?.state === 'angenommen' && result(p.id)?.state === 'behoben' ? 'behoben' : said[p.id]?.state ?? 'offen', decided: said[p.id]?.t ?? null })); }
/** three at a time, the oldest first; the rest waits until one is decided */
export const shown = list => list.filter(p => p.state === 'offen').slice(0, SHOWN);

/** the run it is at right now */
function current() {
  const dir = join(HOME, 'laeufe'); if (!existsSync(dir)) return null; const f = readdirSync(dir).filter(f => f.endsWith('.json')).sort().at(-1); if (!f) return null;
  try { const r = JSON.parse(readFileSync(join(dir, f), 'utf8')); return !r.end && works(r.id) ? r.steps.at(-1)?.text || tr`die letzten Läufe` : null; } catch { return null; }
}
/** for the eye in the corner */
export const eye = () => ({ about: current(), open: shown(proposals()).length });
export function view() {
  const stand = readStand(), all = proposals(stand), open = shown(all), at = busy(); let list = null;
  // (old: the code went on since, so it cannot be taken over any more)
  const work = p => { const w = progress(p.id, Date.now(), at); return w?.state === 'bereit' ? { ...w, old: outdated(repository((list ??= profiles()).find(a => a.id === p.agent)?.files?.[0] ?? ''), p.id) } : w; };
  return { open, more: all.filter(p => p.state === 'offen').length - open.length, accepted: all.filter(p => p.state === 'angenommen').sort((a, b) => b.decided - a.decided).slice(0, 10).map(p => ({ ...p, work: work(p) })), fixed: all.filter(p => p.state === 'behoben').map(p => ({ id: p.id, agent: p.agent, titel: p.titel, t: result(p.id).t, why: result(p.id).why })).sort((a, b) => b.t - a.t).slice(0, 10), rejected: all.filter(p => p.state === 'abgelehnt').length, checks: stand.checks.slice(-25).reverse(), week: stand.week, about: current() };
}
/** → the proposal. Only one that is on the page can be answered; an accepted one can still be put away */
export function decide(id, how) {
  const all = proposals(), p = shown(all).find(p => p.id === id) ?? all.find(p => p.id === id && p.state === 'angenommen' && how !== 'ja'); if (!p) throw new Error(tr`Diesen Vorschlag gibt es nicht mehr.`); if (!['ja', 'nein', 'erledigt'].includes(how) || (how === 'erledigt') !== (p.state === 'angenommen')) throw new Error(tr`Ja oder nein?`);
  mkdirSync(HOME, { recursive: true }); const f = join(HOME, 'antworten.json'), said = read('antworten.json', {}); said[id] = { state: { ja: 'angenommen', nein: 'abgelehnt', erledigt: 'erledigt' }[how], t: Date.now() }; writeFileSync(f + '.neu', JSON.stringify(said, null, 1)); renameSync(f + '.neu', f); return p;
}
