// How busy the computer is. Measured every 15 seconds, more often while somebody is looking; a mean per minute goes to daten/last.jsonl and stays for 30 days.
import { execFile } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { cpus, freemem, totalmem } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { DATA } from './ort.mjs';

const run = promisify(execFile), MIN = 60000, DAY = 1440 * MIN, STAY = 30 * DAY, EVERY = 1500, GAP = 2 * MIN, AGAIN = 5 * MIN, FILE = join(DATA, 'last.jsonl');
/** what the page can show: how far back, and how much time one point stands for */
export const SPANS = { live: { back: 5 * MIN, step: 0 }, stunde: { back: 60 * MIN, step: MIN }, tag: { back: DAY, step: 5 * MIN }, woche: { back: 7 * DAY, step: 15 * MIN }, monat: { back: STAY, step: 120 * MIN } };
const ASK = ['--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw', '--format=csv,noheader,nounits'];

/** share of time the processor worked between two readings of os.cpus(), in percent */
export function busy(before, after) {
  let idle = 0, all = 0;
  after.forEach((c, i) => { for (const [k, v] of Object.entries(c.times)) { const d = v - (before[i]?.times[k] ?? 0); all += d; if (k === 'idle') idle += d; } });
  return all > 0 ? Math.min(100, Math.max(0, Math.round(100 * (1 - idle / all)))) : null;
}
/** first card of nvidia-smi's answer; what the card does not tell ("[N/A]") is null */
export function gpuFrom(csv) {
  const [name, ...rest] = csv.trim().split(/\r?\n/)[0].split(',').map(s => s.trim()); if (!name || rest.length < 5) return null;
  const [load, used, total, temp, watt] = rest.map(s => (s !== '' && Number.isFinite(Number(s)) ? Number(s) : null)); return { name, load, used, total, temp, watt };
}

/** reads the card without holding up the rest: on a busy computer nvidia-smi can take seconds. A miss is tried again next time, only a missing program is left alone for a while */
export function cardReader(ask, { patience = 1200, fresh = 15000 } = {}) {
  let card = null, seen = 0, asking = null, until = 0;
  return async () => {
    if (Date.now() >= until) asking ??= ask().then(out => { card = gpuFrom(out); seen = Date.now(); }, e => { if (e.code === 'ENOENT') until = Date.now() + AGAIN; }).finally(() => { asking = null; });
    if (asking) await Promise.race([asking, new Promise(r => setTimeout(r, patience))]);
    return card && Date.now() - seen <= fresh ? card : null;
  };
}
const gpu = cardReader(async () => (await run('nvidia-smi', ASK, { windowsHide: true, timeout: 20000 })).stdout);

const mean = list => { const v = list.filter(x => x != null); return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null; };
/** several readings as one, with the time of the last */
export function average(list) {
  const end = list.at(-1), cards = list.map(x => x.gpu).filter(Boolean);
  return { t: end.t, cpu: mean(list.map(x => x.cpu)), ram: Math.round(mean(list.map(x => x.ram))), ramAll: end.ramAll, gpu: cards.length ? { ...cards.at(-1), ...Object.fromEntries(['load', 'used', 'temp', 'watt'].map(k => [k, mean(cards.map(c => c[k]))])) } : null };
}
/** one point per step */
export function thin(list, step) {
  const out = new Map(); for (const x of list) { const k = Math.floor(x.t / step); if (!out.has(k)) out.set(k, []); out.get(k).push(x); }
  return [...out.values()].map(average);
}
export const parse = (text, since) => text.split('\n').flatMap(l => { try { const x = JSON.parse(l); return x.t >= since ? [x] : []; } catch { return []; } }); // (a line cut off by a power failure is left out)

let last = cpus(), at = Date.now(), samples = [], minutes = [], open = [], measuring = null;
/** a new reading, or the one just made */
export function measure() {
  if (samples.length && Date.now() - at < EVERY) return Promise.resolve();
  return measuring ??= (async () => {
    try {
      if (Date.now() - at > GAP) { last = cpus(); await new Promise(r => setTimeout(r, 400)); } // (the computer slept: an average over hours says nothing)
      const card = await gpu(), now = cpus(), cpu = busy(last, now); last = now; at = Date.now();
      const s = { t: at, cpu, ram: totalmem() - freemem(), ramAll: totalmem(), gpu: card };
      if (open.length && Math.floor(open[0].t / MIN) !== Math.floor(at / MIN)) keep(average(open)); open.push(s);
      samples = [...samples.filter(x => x.t > at - SPANS.live.back), s];
    } finally { measuring = null; }
  })();
}
let writing = false;
function keep(m) {
  open = []; minutes = [...minutes.filter(x => x.t > m.t - STAY), m]; if (!writing) return;
  try { appendFileSync(FILE, JSON.stringify(m) + '\n'); } catch (e) { console.error(e.message); }
}
export async function load(span) {
  await measure(); const { back, step } = SPANS[span] ?? SPANS.live, now = Date.now(), from = now - back;
  const points = !step ? samples : thin([...minutes, ...(open.length ? [average(open)] : [])].filter(x => x.t >= from), step);
  return { from, to: now, gap: Math.max(step, MIN) * 2.5, latest: samples.at(-1), points: points.filter(x => x.t >= from) };
}
/** goes on measuring while nobody looks; called by the server alone */
export function record() {
  mkdirSync(DATA, { recursive: true }); const tidy = () => { try { writeFileSync(FILE + '.neu', minutes.map(m => JSON.stringify(m) + '\n').join('')); renameSync(FILE + '.neu', FILE); } catch (e) { console.error(e.message); } };
  if (existsSync(FILE)) minutes = parse(readFileSync(FILE, 'utf8'), Date.now() - STAY);
  samples = minutes.filter(x => x.t > Date.now() - SPANS.live.back); // (after a restart the last minutes stand in for the single readings)
  writing = true; tidy(); setInterval(tidy, 6 * 60 * MIN); const round = () => measure().catch(e => console.error(e.message)); round(); setInterval(round, 15000);
}
