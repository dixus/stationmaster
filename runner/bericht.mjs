// What the reporting agents share: the record of a run, the way to Telegram, the key vault and one question to Claude.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLI } from '../server/neu.mjs';
import { AI, DATA, SETTINGS, TELEGRAM } from '../server/ort.mjs';
import { askAzure } from './azure.mjs';
import { self } from './live.mjs';
import { tr } from '../server/worte.mjs';

const iso = () => new Date().toISOString(), alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
export const saveJson = (file, data) => { writeFileSync(file + '.neu', JSON.stringify(data, null, 1)); renameSync(file + '.neu', file); };
export const obj = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });

/** a value from the Key Vault; it stays in memory */
export function secret(vault, name) {
  if (!SETTINGS.subscription) throw new Error(tr`Azure ist nicht eingerichtet (azure in einstellungen.json).`);
  return az(`keyvault secret show --subscription ${SETTINGS.subscription} --vault-name ${vault} -n ${name} --query value -o tsv`);
}
/** fixed commands only: they go through cmd.exe */
export function az(command) {
  const r = spawnSync('cmd.exe', ['/d', '/c', 'az ' + command], { encoding: 'utf8', windowsHide: true, timeout: 90000 });
  if (r.status !== 0 || !r.stdout.trim()) throw new Error(/az login|AADSTS|expired/i.test(r.stderr ?? '') ? tr`Die Anmeldung bei Azure ist abgelaufen. Bitte einmal „az login“ ausführen.` : tr`Azure hat den Zugang nicht herausgegeben.`);
  return r.stdout.trim();
}

/** probe: messages are printed instead of sent */
export function begin(id, probe) {
  self.id = id;
  const now = new Date(), home = join(DATA, id), dir = join(home, 'laeufe'), lock = join(DATA, 'sperren', id), empty = join(DATA, 'leer');
  for (const d of [dir, join(DATA, 'sperren'), empty]) mkdirSync(d, { recursive: true });
  if (existsSync(lock) && alive(Number(readFileSync(lock, 'utf8')))) { console.log(tr`Läuft schon.`); process.exit(0); }
  writeFileSync(lock, String(process.pid));
  const stamp = now.toLocaleString('sv-SE').replace(/[-:]/g, '').replace(' ', '-');
  const run = { id: `${stamp}-${process.pid}`, start: now.toISOString(), end: null, title: probe ? tr`Probelauf` : '', outcome: null, text: '', result: null, post: null, current: null, failedAt: null, steps: [] };
  const save = () => saveJson(join(dir, run.id + '.json'), run);

  async function step(name, work, round = 1) {
    const s = { step: name, round, start: iso(), end: null, ok: null, text: '' }; run.steps.push(s); run.current = name; save();
    try { const r = await work(s); Object.assign(s, { end: iso(), ok: s.ok ?? true }); save(); return r; } catch (e) { Object.assign(s, { end: iso(), ok: false, text: e.message.slice(0, 500) }); run.failedAt = name; save(); throw e; }
  }
  /** nobody wants messages: then none is missing. Wanted but without access is a fault */
  const without = () => { if (TELEGRAM) throw new Error(tr`Telegram: Zugang fehlt (HP_TELEGRAM_TOKEN, HP_TELEGRAM_CHAT).`); };
  /** keys: buttons below the text, as Telegram wants them; silent: arrives without a sound (at night) */
  async function say(text, keys, silent = false) {
    if (probe) return console.log(text);
    const { HP_TELEGRAM_TOKEN: token, HP_TELEGRAM_CHAT: chat, TELEGRAM_API: api = 'https://api.telegram.org' } = process.env; if (!token || !chat) return without();
    // (never the address in an error: the token is in it)
    const r = await fetch(`${api}/bot${token}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text: text.slice(0, 4000), link_preview_options: { is_disabled: true }, ...(silent ? { disable_notification: true } : {}), ...(keys ? { reply_markup: { inline_keyboard: keys } } : {}) }), signal: AbortSignal.timeout(30000) }).catch(() => { throw new Error(tr`Telegram ist nicht erreichbar.`); });
    if (!r.ok) throw new Error(tr`Telegram: HTTP ${r.status}`);
  }
  /** 2 to 10 pictures as one album */
  async function album(files, caption) {
    if (probe) return console.log(caption, files);
    const { HP_TELEGRAM_TOKEN: token, HP_TELEGRAM_CHAT: chat, TELEGRAM_API: api = 'https://api.telegram.org' } = process.env; if (!token || !chat) return without();
    const f = new FormData(); f.set('chat_id', chat); f.set('media', JSON.stringify(files.map((_, i) => ({ type: 'photo', media: `attach://bild${i}`, ...(i ? {} : { caption: caption.slice(0, 1000) }) })))); files.forEach((p, i) => f.set(`bild${i}`, new Blob([readFileSync(p)]), `bild${i}.jpg`));
    const r = await fetch(`${api}/bot${token}/sendMediaGroup`, { method: 'POST', body: f, signal: AbortSignal.timeout(120000) }).catch(() => { throw new Error(tr`Telegram ist nicht erreichbar.`); }); if (!r.ok) throw new Error(tr`Telegram: HTTP ${r.status}`);
  }
  /** one film, as a reel is seen on the phone */
  async function film(file, caption) {
    if (probe) return console.log(caption, file);
    const { HP_TELEGRAM_TOKEN: token, HP_TELEGRAM_CHAT: chat, TELEGRAM_API: api = 'https://api.telegram.org' } = process.env; if (!token || !chat) return without();
    const f = new FormData(); f.set('chat_id', chat); f.set('caption', caption.slice(0, 1000)); f.set('supports_streaming', 'true'); f.set('video', new Blob([readFileSync(file)], { type: 'video/mp4' }), 'film.mp4');
    const r = await fetch(`${api}/bot${token}/sendVideo`, { method: 'POST', body: f, signal: AbortSignal.timeout(300000) }).catch(() => { throw new Error(tr`Telegram ist nicht erreichbar.`); }); if (!r.ok) throw new Error(tr`Telegram: HTTP ${r.status}`);
  }
  /** the agents of Stationmaster itself read conversations, mail and tasks: with azure.ki in the settings only the company's Azure sees that, never Claude, not even when Azure fails */
  const inHouse = !!AI && id.startsWith('zentrale-');
  /** Claude without tools, files and web; it answers in a fixed form. s: the step that keeps prompt and answer */
  function ask(s, prompt, schema, { model = 'sonnet', budget = 1, minutes = 5, parts = [] } = {}) {
    if (parts.length && !inHouse) throw new Error(tr`Anhänge liest nur das eigene Azure.`); s.prompt = prompt; save();
    if (inHouse) try { const { out, ...used } = askAzure(AI, prompt, schema, { model, budget, minutes, parts }); Object.assign(s, used, { answer: JSON.stringify(out, null, 2) }); return out; } catch (e) { Object.assign(s, e.used); throw e; }
    const r = spawnSync(CLI, ['-p', '--restricted', '--strict-mcp-config', '--permission-mode', 'dontAsk', '--tools', '', '--no-session-persistence', '--output-format', 'json', '--model', model, '--max-budget-usd', String(budget), '--json-schema', JSON.stringify(schema)], { cwd: empty, input: prompt, encoding: 'utf8', maxBuffer: 1e8, timeout: minutes * 60000, windowsHide: true });
    let j; try { j = JSON.parse(r.stdout); } catch { throw new Error(r.error?.code === 'ENOENT' ? tr`Claude Code ist auf diesem Rechner nicht gefunden.` : tr`Claude hat nicht geantwortet.`); }
    const u = j.usage ?? {}; Object.assign(s, { model: Object.keys(j.modelUsage ?? {}).join(', '), tokensIn: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), tokens: u.output_tokens ?? 0, cost: j.total_cost_usd ?? 0, answer: JSON.stringify(j.structured_output ?? j.result ?? '', null, 2) });
    if (j.is_error || !j.structured_output) throw new Error(tr`Claude meldet einen Fehler: ${String(j.result ?? j.subtype).slice(0, 300)}`);
    return j.structured_output;
  }
  /** the newest earlier run that fits */
  const earlier = fits => { for (const f of readdirSync(dir).filter(f => f.endsWith('.json') && !f.startsWith(run.id)).sort().reverse()) try { const r = JSON.parse(readFileSync(join(dir, f), 'utf8')); if (fits(r)) return r; } catch { /* the one before */ } return null; };
  const finish = (outcome, text) => { Object.assign(run, { outcome, text: text.slice(0, 500) }); if (outcome === 'good' || outcome === 'empty') run.failedAt = null; };
  /** runs the work, reports a failure to the user (quiet: only in the record) and closes the record */
  async function go(name, work, { quiet = false } = {}) {
    try { await work(); } catch (e) { finish('problem', e.message); if (!quiet && !/^Telegram/.test(run.text)) await say(`⚠️ ${name}: ${run.text}`).catch(() => {}); }
    Object.assign(run, { end: iso(), current: null }); save(); rmSync(lock, { force: true });
    if (run.outcome === 'problem') { console.error(run.text); process.exitCode = 1; }
  }
  return { now, home, run, step, say, album, film, ask, earlier, finish, go };
}
