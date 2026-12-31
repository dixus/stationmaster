// The cutoff an order may ask for, counted from the start of the run: Claude cannot run anything and rounds when it works one out itself.
//   {stichtag 14}         the moment 14 × 24 hours before the start, with seconds, time zone and Unix seconds
//   {stichtag 14 muster}  a regular expression for Unix seconds (ten digits) from that moment on, the moment itself included
import { tr } from '../server/worte.mjs';
const two = n => String(n).padStart(2, '0');
export const cutoff = (start, days) => Math.floor(start.getTime() / 1000) - days * 86400;

/** matches every number with as many digits as n that is at least n, for Grep, which cannot compare */
export function atLeast(n) {
  const s = String(n), parts = [s];
  for (let i = s.length - 1; i >= 0; i--) { const from = Number(s[i]) + 1, rest = s.length - 1 - i; if (from < 10) parts.push(s.slice(0, i) + (from === 9 ? '9' : `[${from}-9]`) + (rest ? `[0-9]{${rest}}` : '')); }
  return `(${parts.join('|')})`;
}
export function moment(seconds) {
  const d = new Date(seconds * 1000), o = -d.getTimezoneOffset(), a = Math.abs(o);
  return tr`${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}, ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())} Uhr (UTC${o < 0 ? '-' : '+'}${two(Math.floor(a / 60))}:${two(a % 60)}, Unix-Sekunden ${seconds})`;
}
export const fill = (order, start) => order.replace(/\{stichtag ([1-9]\d{0,3})( muster)?\}/g, (_, days, pattern) => { const s = cutoff(start, Number(days)); return pattern ? atLeast(s) : moment(s); });
