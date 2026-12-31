// What Claude costs per agent and month (list price), read from the records of the runs, and the limit for all agents together.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DATA, profiles, runDir } from './ort.mjs';
import { tr, LOCALE, COMMA } from '../public/sprache.js';

export const LIMIT = 1000, MORE = 300, WARN = 0.8;
export const EXTRA = join(DATA, 'budget.json'); // { "2026-12": 100 }: what the user allowed on top in a month
export const monthOf = t => new Date(t).toLocaleDateString('sv-SE').slice(0, 7);
const seen = new Map();
/** the sums of one run by month; read again only if the file changed */
function sums(file) {
  let s; try { s = statSync(file); } catch { return {}; } const stamp = `${s.mtimeMs}-${s.size}`, hit = seen.get(file); if (hit?.stamp === stamp) return hit.by;
  let run; try { run = JSON.parse(readFileSync(file, 'utf8')); } catch { return hit?.by ?? {}; } // (being written right now)
  const by = {}; for (const x of Array.isArray(run.steps) ? run.steps : []) if (Number.isFinite(x.cost)) { const m = monthOf(x.start ?? run.start); by[m] = (by[m] ?? 0) + x.cost; }
  seen.set(file, { stamp, by }); return by;
}
export const extras = () => { try { return JSON.parse(readFileSync(EXTRA, 'utf8')); } catch { return {}; } };

export function costs(now = Date.now(), list = profiles(), extra = extras()) {
  const month = monthOf(now), agents = [], counted = new Set();
  // (the agent that posts shares the folder of the one that makes: counted once, for the first in the group)
  for (const p of [...list].sort((a, b) => (a.order ?? 50) - (b.order ?? 50))) {
    const dir = runDir(p), months = {}; if (!dir || !existsSync(dir) || counted.has(dir)) continue; counted.add(dir);
    for (const f of readdirSync(dir)) if (/^[\w-]+\.json$/.test(f)) for (const [m, c] of Object.entries(sums(join(dir, f)))) months[m] = (months[m] ?? 0) + c;
    if (Object.keys(months).length) agents.push({ id: p.id, name: p.name, group: p.group, months });
  }
  const used = agents.reduce((n, a) => n + (a.months[month] ?? 0), 0), limit = LIMIT + (Number(extra[month]) || 0);
  return { month, used, limit, more: MORE, state: used >= limit ? 'full' : used >= WARN * limit ? 'near' : 'ok', agents: agents.sort((a, b) => (b.months[month] ?? 0) - (a.months[month] ?? 0)) };
}
const money = n => tr`${n.toFixed(2).replace('.', COMMA)} $`, name = m => new Date(m + '-15').toLocaleDateString(LOCALE, { month: 'long' });
/** the message on the page and on the phone; told once, not every day */
export function costIssue(c) {
  if (c.state === 'ok') return null; const text = tr`Im ${name(c.month)} sind ${money(c.used)} von ${c.limit} $ Listenpreis verbraucht.`;
  return c.state === 'full' ? { level: 'halt', title: tr`Monatsgrenze für Claude erreicht`, once: true, budget: c.limit, text: tr`${text} Die Nachtagenten starten erst wieder, wenn du mehr erlaubst oder ein neuer Monat beginnt.` }
    : { level: 'warn', title: tr`Monatsgrenze für Claude fast erreicht`, once: true, budget: c.limit, text: tr`${text} Ist die Grenze erreicht, starten die Nachtagenten nicht mehr.` };
}
