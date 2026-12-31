// One question to a model in the company's own Azure, for everything that holds personal or company text. No tools, no files, no web; the answer comes in a fixed form.
// Runs as its own process, because the agents wait for their answer: the question comes as JSON on stdin, the answer goes as JSON to stdout.
// The sign-in is that of the Azure CLI, there is no key. Chat Completions keep nothing on the other side.
import { execFileSync, spawnSync } from 'node:child_process';
import { tr } from '../server/worte.mjs';

const NOT = ['minLength', 'maxLength', 'pattern', 'format', 'minimum', 'maximum', 'multipleOf', 'minItems', 'maxItems', 'uniqueItems'];
/** the form without what Azure refuses in strict mode; a limit on a list is said in words instead */
export function plain(schema) {
  if (Array.isArray(schema)) return schema.map(plain); if (!schema || typeof schema !== 'object') return schema;
  // (below properties the keys are names of fields, not rules)
  const out = {}; for (const [k, v] of Object.entries(schema)) if (k === 'properties') out[k] = Object.fromEntries(Object.entries(v).map(([n, x]) => [n, plain(x)])); else if (!NOT.includes(k)) out[k] = k === 'enum' ? v : plain(v);
  if (schema.maxItems != null) out.description = [schema.description, tr`Höchstens ${schema.maxItems} Einträge.`].filter(Boolean).join(' '); return out;
}
/** what an answer cost in dollars; what was read from the cache counts in full, so it is never too little */
export const price = (model, usage) => ((usage?.prompt_tokens ?? 0) * model.in + (usage?.completion_tokens ?? 0) * model.out) / 1e6;
/** the answer of the service → { out, tokensIn, tokens, model } or an error that says why not */
export function read(status, j) {
  if (status !== 200) throw new Error(j?.error?.code === 'content_filter' ? tr`Der Inhaltsfilter von Azure hat den Text abgelehnt.` : tr`Azure lehnt ab (HTTP ${status}): ${String(j?.error?.message ?? '').slice(0, 200)}`);
  const c = j?.choices?.[0]; if (c?.finish_reason === 'length') throw new Error(tr`Die Antwort war zu lang.`); if (c?.finish_reason === 'content_filter') throw new Error(tr`Der Inhaltsfilter von Azure hat die Antwort abgelehnt.`); if (c?.message?.refusal) throw new Error(tr`Das Modell lehnt ab: ${String(c.message.refusal).slice(0, 200)}`);
  try { return JSON.parse(c.message.content); } catch { throw new Error(tr`Azure hat keine brauchbare Antwort geliefert.`); }
}
/** asked by an agent, which waits. ai: AI from server/ort.mjs; model: the one the agent would take at Claude; parts: PDF files and pictures that go with the question. → { out, model, tokensIn, tokens, cost } */
export function askAzure(ai, prompt, schema, { model = 'sonnet', budget = 1, minutes = 5, parts = [] } = {}) {
  if (!ai.endpoint) throw new Error(tr`In einstellungen.json stimmt „azure.ki“ nicht. Bis dahin wird nichts ausgewertet.`); const m = model === 'haiku' ? ai.small : ai.large;
  const r = spawnSync(process.execPath, [import.meta.filename], { input: JSON.stringify({ endpoint: ai.endpoint, model: m, prompt, parts, schema: plain(schema), most: Math.max(2000, Math.min(32000, Math.floor((budget / m.out) * 1e6))), until: Date.now() + minutes * 60000 }), encoding: 'utf8', maxBuffer: 1e8, timeout: minutes * 60000 + 5000, windowsHide: true });
  let j; try { j = JSON.parse(r.stdout); } catch { throw new Error(tr`Azure hat nicht geantwortet.`); } if (j.wrong) throw Object.assign(new Error(j.wrong), { used: j.used }); return j;
}

async function main() {
  let text = ''; for await (const c of process.stdin) text += c; const { endpoint, model, prompt, parts, schema, most, until } = JSON.parse(text); let used = {};
  try {
    // (tests put a stand-in on this computer in the place of Azure; it gets no real sign-in)
    let token = 'test'; if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(endpoint)) try { token = execFileSync('cmd.exe', ['/d', '/c', 'az account get-access-token --resource https://cognitiveservices.azure.com --query accessToken -o tsv'], { encoding: 'utf8', windowsHide: true, timeout: 60000, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { throw new Error(tr`Azure nicht erreichbar: bitte einmal „az login“ ausführen.`); }
    const body = JSON.stringify({ model: model.name, messages: [{ role: 'user', content: parts?.length ? [{ type: 'text', text: prompt }, ...parts] : prompt }], max_completion_tokens: most, store: false, response_format: { type: 'json_schema', json_schema: { name: 'antwort', strict: true, schema } } }); let r, j;
    for (let k = 0; ; k++) {
      const left = until - Date.now(); if (left < 1000) throw new Error(tr`Azure hat nicht rechtzeitig geantwortet.`);
      r = await fetch(`${endpoint}/openai/v1/chat/completions`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body, signal: AbortSignal.timeout(left) }).catch(e => { throw new Error(e.name === 'TimeoutError' ? tr`Azure hat nicht rechtzeitig geantwortet.` : tr`Azure ist nicht erreichbar.`); }); j = await r.json().catch(() => null);
      if ((r.status !== 429 && r.status < 500) || k >= 4) break; await new Promise(ok => setTimeout(ok, Math.min(until - Date.now(), Math.min(60, Number(r.headers.get('retry-after')) || 5 * 2 ** k) * 1000)));
    }
    used = { model: j?.model ?? model.name, tokensIn: j?.usage?.prompt_tokens ?? 0, tokens: j?.usage?.completion_tokens ?? 0, cost: price(model, j?.usage) }; process.stdout.write(JSON.stringify({ out: read(r.status, j), ...used }));
  } catch (e) { process.stdout.write(JSON.stringify({ wrong: e.message, used })); }
}
if (process.argv[1] === import.meta.filename) await main();
