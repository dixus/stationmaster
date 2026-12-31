// When a Windows task will run, computed from its triggers.
import { tr, LOCALE } from '../public/sprache.js';
const DAY = 86400000;

/** ISO 8601 duration as the task scheduler writes it (PT15M, P1D) in ms; null if empty */
export function duration(text) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(text ?? '');
  if (!m) return null;
  const ms = (Number(m[1] ?? 0) * 24 * 3600 + Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0)) * 1000;
  return ms || null;
}

/** a boundary with an offset is fixed in UTC, one without follows the local clock through DST */
function addDays(start, n) {
  const d = new Date(start);
  if (/(Z|[+-]\d\d:\d\d)$/.test(start)) return d.getTime() + n * DAY;
  d.setDate(d.getDate() + n);
  return d.getTime();
}

/** start times (ms) in [from, to) */
export function occurrences(trigger, from, to) {
  if (trigger.enabled === false || !trigger.start) return [];
  const first = new Date(trigger.start).getTime(), end = trigger.end ? new Date(trigger.end).getTime() : Infinity;
  const every = duration(trigger.every), during = duration(trigger.during) ?? Infinity, bases = [];
  if (/TimeTrigger$/.test(trigger.kind)) bases.push(first);
  else if (/(Daily|Weekly)Trigger$/.test(trigger.kind)) {
    const weekly = /Weekly/.test(trigger.kind), step = weekly ? 1 : trigger.days || 1;
    let n = Math.max(0, Math.floor((from - first) / DAY) - 2);
    if (!weekly) n -= n % step;
    const firstWeek = new Date(first).getDay();
    for (; addDays(trigger.start, n) < to; n += step) {
      const t = addDays(trigger.start, n);
      if (weekly && (!((trigger.weekdays ?? 0) & (1 << new Date(t).getDay())) || Math.floor((n + firstWeek) / 7) % (trigger.weeks || 1))) continue;
      bases.push(t);
    }
  } else return [];
  const out = new Set();
  bases.forEach((base, i) => {
    if (!every) { out.add(base); return; }
    const stop = Math.min(base + during, bases[i + 1] ?? Infinity, to);
    for (let t = base + Math.max(0, Math.ceil((from - base) / every)) * every; t < stop; t += every) out.add(t);
  });
  return [...out].filter(t => t >= from && t < to && t <= end).sort((a, b) => a - b);
}

export const upcoming = (triggers, from, to) => [...new Set(triggers.flatMap(t => occurrences(t, from, to)))].sort((a, b) => a - b);

const clock = t => new Date(t).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
/** the plan in words */
export function inWords(triggers) {
  const words = triggers.filter(t => t.enabled !== false).map(t => {
    const every = duration(t.every);
    if (every) { const min = every / 60000; return min === 60 ? tr`stündlich` : min % 60 ? tr`alle ${min} Minuten` : tr`alle ${min / 60} Stunden`; }
    if (/LogonTrigger$/.test(t.kind)) return tr`nach der Anmeldung`;
    if (/BootTrigger$/.test(t.kind)) return tr`nach dem Hochfahren`;
    if (/DailyTrigger$/.test(t.kind)) return tr`${(t.days || 1) === 1 ? tr`täglich` : tr`alle ${t.days} Tage`} um ${clock(t.start)}`;
    if (/WeeklyTrigger$/.test(t.kind)) return tr`${[tr`So`, tr`Mo`, tr`Di`, tr`Mi`, tr`Do`, tr`Fr`, tr`Sa`].filter((_, i) => t.weekdays & (1 << i)).join(', ')} um ${clock(t.start)}`;
    if (/TimeTrigger$/.test(t.kind)) return tr`einmal am ${new Date(t.start).toLocaleDateString(LOCALE)} um ${clock(t.start)}`;
    return tr`besonderer Auslöser`;
  });
  return [...new Set(words)].join(tr` und `) || tr`kein Zeitplan`;
}
