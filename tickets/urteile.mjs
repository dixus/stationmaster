// Where the verdicts lie. The page only reads them.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA } from '../server/ort.mjs';
import { saveJson } from '../runner/bericht.mjs';
import { busy, handover } from './uebergabe.mjs';
import { CLOSABLE, closing, VERDICTS } from './regeln.mjs';
export const FILE = join(DATA, 'tickets', 'urteile.json');
const CLOSED = join(DATA, 'tickets', 'geschlossen.json');
export const BOOK = join(DATA, 'ticket-umsetzer', 'auftraege.json');
const read = (file, none) => { try { return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : none; } catch { return none; } };
export const readVerdicts = () => read(FILE, {});
/** what the agent closed itself: [{ id, title, url, why, t }], newest first */
export const readClosed = () => read(CLOSED, []);
/** what the implementer tried: [{ id, title, repo, pr, url, state, why, stamp, t }] */
export const readBook = () => read(BOOK, []);
export function saveVerdict(id, more) { const all = readVerdicts(); if (all[id]) { Object.assign(all[id], more); saveJson(FILE, all); } }
export const saveClosed = list => saveJson(CLOSED, list.slice(0, 200));
/** for the page: what the agents did in the last days */
export const done = (now = Date.now()) => ({ closed: readClosed().filter(c => now - c.t < 3 * 86400000), work: readBook().filter(b => b.state === 'offen' || (b.state === 'gescheitert' && now - b.t < 3 * 86400000)).reverse(), now: busy(now) });
/** adds to every ticket what the checker thinks of it; old: the ticket was changed since */
export const judged = (tickets, all = readVerdicts()) => tickets.map(t => { const v = Object.hasOwn(all, t.id.slice(1)) ? all[t.id.slice(1)] : null; return v ? { ...t, check: { verdict: v.verdict, label: VERDICTS[v.verdict] ?? v.verdict, why: v.why, held: v.held, doubt: v.second?.ok === false ? v.second.why : null, repo: v.repo, questions: v.questions, plan: v.plan, done: v.done, rest: v.rest ?? [], files: v.files, size: v.size, draft: v.draft, suggest: v.suggest ?? null, lost: v.lost ?? [], prompt: ['machbar', 'rueckfrage', 'mensch'].includes(v.verdict) ? handover(t.id.slice(1), v) : null, made: v.made, answered: v.answered ?? null, comment: CLOSABLE.includes(v.verdict) ? closing(v) : null, old: v.changed !== t.changed } } : t; });
