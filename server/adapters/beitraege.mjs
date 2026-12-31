// Agents that make posts: the one that writes them (runs, editorial plan) and the one that asks the user and posts. Both keep plain JSON in one folder: beitraege.json, plan.json, nacht.log, angehalten.txt.
import { join } from 'node:path';
import { exists, json, lines, offer, text } from '../files.mjs';
import { runDir } from '../ort.mjs';
import { calls, money, nothingYet, price, priceChart, recorded } from './aufgezeichnet.mjs';
import { tr } from '../../public/sprache.js';
const ms = t => (t ? Date.parse(t) : null);
const postsOf = home => json(join(home, 'beitraege.json'), []).map(b => ({
  id: b.name, title: b.title, format: b.format === 'reel' || !b.format ? 'Reel' : b.format, state: b.state, key: b.key, note: b.note ?? '', planned: b.state === 'freigegeben' ? ms(b.planned) : null, posted: ms(b.posted), made: ms(b.day), channels: b.channels ?? ['Instagram'], links: (b.links ?? []).map(l => ({ ...l, t: ms(l.t) })), text: b.text ?? '', changed: false,
  cover: b.cover && exists(b.cover) ? offer(b.cover) : null, media: (b.media ?? []).filter(exists).map(f => ({ kind: f.endsWith('.mp4') ? 'video' : 'image', url: offer(f) })),
}));
export function redaktion(p) {
  const at = f => join(p.paths.home, f), runs = recorded(runDir(p), () => exists(at('lauf.sperre'))), plan = json(at('plan.json'), []);
  return {
    episodes: runs, plan, chart: priceChart(runs), summarise: () => ({ outcome: 'empty', text: tr`Nichts zu tun.` }),
    stats: [{ label: tr`Themen offen`, value: String(plan.filter(t => t.state === 'offen').length) }, { label: tr`Fertige Beiträge`, value: String(json(at('beitraege.json'), []).length) }, { label: tr`Claude-Aufrufe`, value: String(calls(runs).length) }, { label: tr`Listenpreis gesamt`, value: money(price(runs)) }],
  };
}
/** open topics of the editorial plan with the day the agent expects them to go out: nothing of them exists yet */
export const topics = home => json(join(home, 'plan.json'), []).filter(t => t.state === 'offen' && t.planned).map(t => ({ id: 'thema' + t.nr, title: t.title, part: t.part ?? '', note: t.angle ?? '', planned: Date.parse(t.planned + 'T09:00') })).filter(t => t.planned);
const OURS = /^Gepostet: |: (freigegeben|abgelehnt) \(|^Posten: |geklärt, |nicht sicher durch|nach der Freigabe geändert|^Telegram |^fetch failed/;
export function posten(p) {
  const at = f => join(p.paths.home, f), posts = postsOf(p.paths.home), stop = at('angehalten.txt'), count = s => String(posts.filter(b => b.state === s).length);
  const entries = lines(at('nacht.log')).map(l => { const [t, ...m] = l.split('\t'); return { t: Date.parse(t), text: m.join(' ') }; }).filter(e => e.t && OURS.test(e.text)), miss = e => /fetch failed|^Telegram /.test(e.text);
  return {
    entries, posts, ahead: topics(p.paths.home), halt: exists(stop) ? { reason: tr`Unklar, ob der letzte Beitrag vollständig online ist.`, post: text(stop).trim().split(/[,\n]/)[0] } : null,
    summarise(list, running) {
      const errors = list.filter(miss), other = list.filter(e => !miss(e)), bad = other.findLast(e => /^Posten: |nicht sicher durch|nach der Freigabe geändert/.test(e.text));
      if (bad) return { outcome: 'problem', text: bad.text }; if (errors.length > 3) return { outcome: 'problem', text: tr`${errors.length} Verbindungsfehler: ${errors.at(-1).text}` };
      return other.length ? { outcome: 'good', text: other.at(-1).text } : { outcome: 'empty', text: nothingYet(posts, running, p.steps?.some(s => s.id === 'telegram')) };
    },
    news: entries.filter(e => /^Gepostet: |: (freigegeben|abgelehnt) \(/.test(e.text)).map(e => ({ t: e.t, text: e.text, outcome: 'good' })),
    stats: [{ label: tr`Warten auf dich`, value: count('wartet') }, { label: tr`Freigegeben`, value: count('freigegeben') }],
  };
}
