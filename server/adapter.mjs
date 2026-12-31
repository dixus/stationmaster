// What the page shows of an agent. The core reads runs, plan and posts in its own format; an agent that keeps other files brings a module in its plugin:
// "adapter": "{plugin}/anzeige.mjs#name". The module exports a function; it is handed the tools and returns { name: (p, now, slots) => … }, or { name: { show, posts } } if its posts are approved in a way of their own.
// Like the scripts of a plugin this is code that the user entered by hand; it is only ever loaded from the folder of the plugin.
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { posten, redaktion, topics } from './adapters/beitraege.mjs';
import { calls, merged, money, nothingYet, price, priceChart, recorded } from './adapters/aufgezeichnet.mjs';
import { eigene } from './adapters/eigene.mjs';
import { combined, exists, json, lines, offer, text } from './files.mjs';
import { DATA, within } from './ort.mjs';
import { tr } from '../public/sprache.js';

export class Refused extends Error {}
/** a stop file is kept, not deleted */
export function lift(file) { const dir = join(DATA, 'archiv'); mkdirSync(dir, { recursive: true }); copyFileSync(file, join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${file.split(/[\\/]/).at(-1)}`)); rmSync(file); }

const CORE = { eigene, runs: eigene, redaktion, posten }, load = createRequire(import.meta.url), views = new Map();
const TOOLS = { files: { combined, exists, json, lines, offer, text }, runs: { calls, merged, money, nothingYet, price, priceChart, recorded, topics }, Refused, lift };
/** → { show, posts? }. A module is read once: after a change to it Stationmaster has to be started again */
export function adapter(p) {
  if (!p?.adapter) return { show: () => ({}) }; if (Object.hasOwn(CORE, p.adapter)) return { show: CORE[p.adapter] };
  const [file, name] = p.adapter.split('#'); if (!p.plugin || !name || !existsSync(file) || !within(p.folder, file)) throw new Error(tr`Die Anzeige „${p.adapter}“ gibt es nicht.`);
  if (!views.has(file)) { const { default: make } = load(file); if (typeof make !== 'function') throw new Error(tr`${file} liefert keine Funktion (export default).`); views.set(file, make(TOOLS)); }
  const all = views.get(file), v = Object.hasOwn(all, name) ? all[name] : null; if (!v) throw new Error(tr`Die Anzeige „${name}“ fehlt in ${file}.`);
  return typeof v === 'function' ? { show: v } : v;
}
