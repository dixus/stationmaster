// What a Claude that an agent started is doing right now, for the page. These calls keep no transcript of their own, so the agent writes down what it hears: one small file per process, gone when it ends.
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { follow, inWords } from '../server/claude.mjs';
import { DATA } from '../server/ort.mjs';

/** the agent this process is */
export const self = { id: null };
const DIR = join(DATA, 'live'), KEEP = 60, SHOWN = 8, DAY = 86400000;
/** pid: of the Claude process; s: its step in the record. → what to call for every event, and at the end. Whatever goes wrong here must not stop the agent */
export function listen(pid, s, dir = DIR) {
  const file = join(dir, `${Number(pid)}.json`), rows = [], recent = [], files = new Set(), since = Date.now(); let calls = 0;
  const quietly = f => { try { f(); } catch { /* only the page misses something */ } };
  const save = () => quietly(() => { const { say, last, doing } = follow(rows); writeFileSync(file + '.neu', JSON.stringify({ agent: self.id, step: s.step, round: s.round, text: s.text ?? '', since, say, last, doing, recent, calls, changed: files.size })); renameSync(file + '.neu', file); });
  quietly(() => { mkdirSync(dir, { recursive: true }); for (const f of readdirSync(dir)) if (Date.now() - statSync(join(dir, f)).mtimeMs > DAY) rmSync(join(dir, f), { force: true }); }); save();
  return {
    hear(e) {
      if (!['assistant', 'user'].includes(e?.type) || e.parent_tool_use_id) return; const t = Date.now(); rows.push({ type: e.type, message: e.message, timestamp: t }); if (rows.length > KEEP) rows.shift();
      for (const c of e.type === 'assistant' && Array.isArray(e.message?.content) ? e.message.content : []) if (c.type === 'tool_use' && c.name !== 'StructuredOutput') { const w = inWords(c.name, c.input); calls++; if (w.kind === 'write') files.add(String(c.input?.file_path)); recent.push({ t, ...w }); if (recent.length > SHOWN) recent.shift(); }
      save();
    },
    end() { quietly(() => rmSync(file, { force: true })); },
  };
}
/** what process pid is at; from: when its session began (Windows gives numbers away again) */
export function heard(pid, from = 0, dir = DIR) { try { const l = JSON.parse(readFileSync(join(dir, `${Number(pid)}.json`), 'utf8')); return l.since > from - 60000 ? l : null; } catch { return null; } }
