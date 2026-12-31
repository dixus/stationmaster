// One question to Claude with the tools of exactly one right: 'web', 'read' or 'edit' (read and change files), never web and files (see RIGHTS in server/neu.mjs).
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { listen } from './live.mjs';
import { CLI, RIGHTS } from '../server/neu.mjs';
import { DATA } from '../server/ort.mjs';
import { tr } from '../server/worte.mjs';

/** s: the step that keeps prompt, trace and answer. → { data, opened }: opened = the addresses that WebFetch really delivered */
export function ask(s, prompt, schema, { rights, folder, model = 'opus', budget, minutes = 30 }) {
  if (!['web', 'read', 'edit'].includes(rights)) throw new Error(tr`Unbekanntes Recht.`);
  const empty = join(DATA, 'leer'), tools = RIGHTS[rights].join(','), calls = new Map(), opened = new Set(); mkdirSync(empty, { recursive: true }); Object.assign(s, { prompt, trace: [] });
  return new Promise((ok, no) => {
    const p = spawn(CLI, ['-p', '--restricted', '--strict-mcp-config', '--permission-mode', 'dontAsk', '--tools', tools, '--allowedTools', tools, '--no-session-persistence', '--output-format', 'stream-json', '--verbose', '--model', model, '--max-budget-usd', String(budget), '--json-schema', JSON.stringify(schema)], { cwd: rights === 'web' ? empty : folder, windowsHide: true });
    const live = listen(p.pid, s); let last = null, late = false; const timer = setTimeout(() => { late = true; p.kill(); }, minutes * 60000);
    p.on('error', e => { clearTimeout(timer); live.end(); no(e); }); p.stdin.on('error', () => {}); p.stdin.end(prompt); p.stderr.resume();
    createInterface({ input: p.stdout }).on('line', l => {
      let e; try { e = JSON.parse(l); } catch { return; }
      if (e.type === 'result') last = e; live.hear(e);
      for (const c of Array.isArray(e.message?.content) ? e.message.content : []) {
        if (c.type === 'tool_use') { calls.set(c.id, c); if (s.trace.length < 300) s.trace.push({ t: new Date().toISOString(), text: `${c.name}: ${String(c.input?.query ?? c.input?.url ?? c.input?.pattern ?? c.input?.file_path ?? '').slice(0, 200)}` }); }
        if (c.type === 'tool_result' && !c.is_error && calls.get(c.tool_use_id)?.name === 'WebFetch') opened.add(calls.get(c.tool_use_id).input.url);
      }
    });
    p.on('close', () => {
      clearTimeout(timer); live.end(); const u = last?.usage ?? {};
      if (last) Object.assign(s, { model: Object.keys(last.modelUsage ?? {}).join(', '), tokensIn: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), tokens: u.output_tokens ?? 0, cost: last.total_cost_usd ?? 0, answer: JSON.stringify(last.structured_output ?? last.result ?? '', null, 2) });
      if (late) no(new Error(tr`Nach ${minutes} Minuten abgebrochen.`));
      else if (!last || last.is_error || !last.structured_output) no(new Error(last?.subtype === 'error_max_budget_usd' ? tr`Die Kostengrenze von ${budget} $ war erreicht.` : tr`Claude hat kein Ergebnis geliefert: ${String(last?.result ?? last?.subtype ?? '').slice(0, 300)}`));
      else ok({ data: last.structured_output, opened });
    });
  });
}
