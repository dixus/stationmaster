// Runs that an agent wrote down itself: one JSON per run, with the prompts as they were sent.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { exists, json } from '../files.mjs';
import { tr, COMMA } from '../../public/sprache.js';

const SHOW = 60;
/** the number of the process is the end of the run's id; a lock file alone may be left behind by a dead one */
export const works = id => { const pid = Number(/-(\d+)$/.exec(id ?? '')?.[1]); if (!pid) return true; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/** alive: is there still a process behind a run without an end? */
export function recorded(dir, alive = () => true) {
  if (!dir || !exists(dir)) return [];
  return readdirSync(dir).filter(f => /^[\w-]+\.json$/.test(f)).sort().slice(-SHOW).map(f => { try { return json(join(dir, f)); } catch { return null; } }).filter(r => r?.start && Array.isArray(r.steps)).map(r => {
    const dead = !r.end && !(alive(r) && works(r.id)), last = r.steps.at(-1), end = r.end ? Date.parse(r.end) : dead ? Date.parse(last?.end ?? last?.start ?? r.start) : null;
    return {
      rid: r.id, start: Date.parse(r.start), end, title: r.title ?? '', outcome: dead ? 'problem' : r.outcome, text: dead ? tr`Der Lauf brach ohne Meldung ab.` : r.text ?? '', post: r.post ?? null, current: end ? null : r.current, failedAt: dead ? last?.step ?? null : r.failedAt, reached: r.current ?? last?.step ?? null, entries: [], result: r.result ?? null,
      steps: r.steps.map(s => ({ step: s.step, round: s.round ?? 1, start: Date.parse(s.start), t: Date.parse(s.end ?? s.start), done: !!s.end || dead, ok: s.ok !== false, text: s.text ?? '', model: s.model, tokens: s.tokens, cost: s.cost, trace: s.trace, sent: !!s.prompt })),
    };
  });
}
/** recorded runs replace what was only guessed from the log */
export const merged = (runs, guessed, now) => [...runs, ...guessed.filter(g => !runs.some(r => g.start >= r.start - 5000 && g.start <= (r.end ?? now) + 5000))].sort((a, b) => a.start - b.start);
export const calls = runs => runs.flatMap(r => r.steps).filter(s => s.cost != null);
export const price = runs => calls(runs).reduce((t, c) => t + c.cost, 0);
export const money = n => (n > 0 && n < 0.01 ? tr`unter 0,01 $` : tr`${n.toFixed(2).replace('.', COMMA)} $`);
export const priceChart = runs => ({ title: tr`Listenpreis je Lauf`, unit: '$', digits: 2, bars: runs.filter(r => calls([r]).length).slice(-14).map(r => ({ t: r.start, time: true, value: price([r]) })) });
/** a posting agent without news: while it runs, say whether the user has to do something. Not every one listens to Telegram itself. */
export function nothingYet(posts, running, listens) {
  if (!running) return tr`Nichts gepostet, keine neue Antwort von dir.`;
  const n = s => posts.filter(p => p.state === s).length, waiting = n('wartet'), free = n('freigegeben');
  return tr`${listens ? tr`Hört auf Telegram` : tr`Prüft, was dran ist`}. ${waiting ? tr`${waiting} ${waiting === 1 ? tr`Beitrag wartet` : tr`Beiträge warten`} auf dich` : tr`Kein Beitrag wartet auf dich`}, ${free || tr`keiner`} ${free > 1 ? tr`sind` : tr`ist`} freigegeben.`;
}
