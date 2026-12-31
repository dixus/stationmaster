// Agents made in Stationmaster itself.
import { join } from 'node:path';
import { exists, json } from '../files.mjs';
import { DATA, runDir } from '../ort.mjs';
import { calls, money, price, priceChart, recorded } from './aufgezeichnet.mjs';
import { tr } from '../../public/sprache.js';
export function eigene(p) {
  const runs = recorded(runDir(p), () => exists(join(DATA, 'sperren', p.id)));
  const plan = p.paths?.home && join(p.paths.home, 'plan.json');
  return {
    plan: plan && exists(plan) ? json(plan, []) : null, // (an agent that keeps an editorial plan)
    episodes: runs, // (a watchman runs so often that only its latest runs are kept)
    summarise: () => (p.quiet ? { outcome: 'empty', text: tr`Nichts zu melden.` } : { outcome: 'problem', text: tr`Der Lauf hat nichts aufgezeichnet.` }), chart: priceChart(runs),
    stats: [{ label: tr`Läufe`, value: String(runs.length) }, { label: tr`Claude-Aufrufe`, value: String(calls(runs).length) }, { label: tr`Listenpreis gesamt`, value: money(price(runs)) }],
  };
}
