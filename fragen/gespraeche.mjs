// What the user and Claude wrote to each other in Claude Code. Reads the transcripts only; wissen/ keeps the words.
import { createReadStream } from 'node:fs';
import { hide } from '../server/claude.mjs';

const LONGEST = 20000;
const MARKS = ['"origin":{"kind":"human"}', '"type":"assistant"', '"type":"ai-title"', '"type":"custom-title"'];

/** one line of a transcript → { name } or { t, me, text }, or null. me: the user wrote it */
export function row(r) {
  if (r.type === 'custom-title' && r.customTitle) return { name: r.customTitle, own: true }; if (r.type === 'ai-title' && r.aiTitle) return { name: r.aiTitle };
  const me = r.type === 'user' && r.origin?.kind === 'human' && !r.isMeta, t = Date.parse(r.timestamp); if (!(me || r.type === 'assistant') || r.isSidechain || !t) return null;
  const c = r.message?.content, said = (typeof c === 'string' ? [c] : Array.isArray(c) ? c.filter(b => b.type === 'text').map(b => b.text) : []).join('\n');
  // (what the editor adds is not from the user; what was pasted stays, that is often a mail)
  const text = hide(said.replace(/<(ide_\w+|system-reminder)\b[^>]*>[\s\S]*?<\/\1>/g, '').replace(/<\/?pasted_content[^>]*>/g, '')).trim(); return text ? { t, me, text: text.slice(0, LONGEST) } : null;
}
/** the new rows of a transcript, from where the last reading stopped */
export async function read(file, from = 0) {
  const rows = []; let rest = Buffer.alloc(0), at = from;
  for await (const chunk of createReadStream(file, { start: from, highWaterMark: 1 << 22 })) {
    const b = rest.length ? Buffer.concat([rest, chunk]) : chunk, end = b.lastIndexOf(10); if (end < 0) { rest = b; continue; } const starts = new Set();
    for (const m of MARKS) for (let i = b.indexOf(m); i >= 0 && i < end; i = b.indexOf(m, b.indexOf(10, i))) starts.add(b.lastIndexOf(10, i) + 1);
    for (const a of [...starts].sort((x, y) => x - y)) { if (b.toString('latin1', a, a + 21) === '{"type":"api-request"' || b.toString('latin1', a, a + 21) === '{"type":"api-request-') continue; try { const x = row(JSON.parse(b.toString('utf8', a, b.indexOf(10, a)))); if (x) rows.push(x); } catch { /* not a line of ours */ } }
    at += end + 1; rest = Buffer.from(b.subarray(end + 1));
  }
  return { rows, at };
}
/** a word at its beginning: "Chris" finds Christina as well */
export const finder = words => (words.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'giu') : null);
