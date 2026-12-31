// Looks over a plugin without starting anything of it: node runner/pruefen.mjs <folder>. Ends with 1 if Stationmaster would refuse something.
// Mistakes keep an agent from working here, hints are only worth a look. The scripts are read and checked for syntax, never run.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gather, ID, ON, within } from '../server/ort.mjs';
import { LANG, tr } from '../server/worte.mjs';

const FIELDS = ['name', 'group', 'order', 'quiet', 'task', 'purpose', 'startNote', 'adapter', 'script', 'control', 'paths', 'steps', 'files', 'onDemand', 'wholePlan', 'promptSource', 'promptBase'], STEP = ['id', 'name', 'kind', 'text', 'retryTo', 'prompts'], KINDS = ['script', 'claude', 'human'];
/** a module of the plugin that hands out a function → a text that says what is wrong, or null */
function broken(folder, file) {
  if (!existsSync(file) || !statSync(file).isFile()) return tr`gibt es nicht`; if (!within(folder, file)) return tr`liegt nicht im Ordner des Plugins`;
  if (spawnSync(process.execPath, ['--check', file], { windowsHide: true, timeout: 20000 }).status !== 0) return tr`enthält einen Syntaxfehler`; return /export\s+default\b|export\s*\{[^}]*\bas\s+default\b/.test(readFileSync(file, 'utf8')) ? null : tr`liefert keine Funktion (export default)`;
}
/** every text in a profile */
const texts = v => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(texts) : []);

/** → { agents: [ids], wrong: [text], hints: [text] } */
export function examine(where, options = {}) {
  const folder = resolve(where).replaceAll('\\', '/'), dir = join(folder, 'agents'), wrong = [], hints = []; if (!existsSync(join(folder, 'plugin.json'))) return { agents: [], wrong: [tr`Hier liegt keine plugin.json.`], hints };
  const names = existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)) : [], ids = names.filter(n => ID.test(n)); for (const n of names) if (!ids.includes(n)) wrong.push(tr`${n}.json: Die Kennung darf nur aus Kleinbuchstaben, Ziffern und Bindestrichen bestehen und nicht mit „eigen-“ beginnen.`);
  // (the same way Stationmaster takes it in, beside nothing but the core with every module)
  const all = gather({ own: join(folder, 'gibt-es-nicht'), on: Object.fromEntries(Object.keys(ON).map(k => [k, true])), ...options, plugins: [{ folder, ids }] }), mine = all.list.filter(p => p.folder === folder), core = new Set(readdirSync(join(import.meta.dirname, '../agents')).map(f => f.slice(0, -5))); wrong.push(...all.wrong);
  if (!names.length) hints.push(tr`Unter agents/ liegt kein Steckbrief.`);
  for (const p of mine) {
    const no = text => wrong.push(`${p.id}: ${text}`), look = text => hints.push(`${p.id}: ${text}`), raw = JSON.parse(readFileSync(join(dir, p.id + '.json'), 'utf8').replace(/^\uFEFF/, ''));
    if (core.has(p.id)) look(tr`So heißt schon ein mitgelieferter Agent. Dieser hier nimmt seinen Platz ein.`);
    if (p.script === undefined) look(tr`Es fehlt „script“. Dann lässt er sich nicht über runner/plugin.mjs starten.`); else { const b = typeof p.script === 'string' ? broken(folder, p.script) : tr`ist kein Text`; if (b) no(tr`Das Skript ${b}.`); }
    if (p.adapter && !['eigene', 'runs', 'redaktion', 'posten'].includes(p.adapter)) { const [file, name] = String(p.adapter).split('#'), b = name ? broken(folder, file) : tr`braucht einen Namen hinter #`; if (b) no(tr`Die Anzeige ${b}.`); else if (!readFileSync(file, 'utf8').includes(name)) no(tr`Die Anzeige „${name}“ kommt in der Datei nicht vor.`); }
    if (p.adapter && !p.paths?.home) look(tr`Ohne „paths.home“ findet Stationmaster keine Läufe.`);
    const at = new Map(); p.steps.forEach((s, i) => { if (![s?.id, s?.name].every(x => typeof x === 'string' && x) || !KINDS.includes(s.kind)) return no(tr`Schritt ${i + 1} braucht id, name und kind (${KINDS.join(', ')}).`); if (at.has(s.id)) no(tr`Den Schritt „${s.id}“ gibt es zweimal.`); if (s.retryTo !== undefined && !at.has(s.retryTo)) no(tr`Schritt „${s.id}“ geht zurück zu „${s.retryTo}“, das ist kein früherer Schritt.`); at.set(s.id, i); for (const k of Object.keys(s)) if (!STEP.includes(k)) look(tr`Das Feld „${k}“ in Schritt „${s.id}“ kennt Stationmaster nicht.`); });
    if (!p.steps.length) look(tr`Ohne Schritte zeigt die Seite keinen Ablauf.`); if (!p.purpose) look(tr`Es fehlt „purpose“: ein Satz, was er tut.`);
    for (const k of Object.keys(raw)) if (!FIELDS.includes(k)) look(tr`Das Feld „${k}“ hat in einem Plugin keine Wirkung.`);
    for (const t of texts(raw)) { if (/^[a-z]:[\\/]/i.test(t)) look(tr`„${t}“ gibt es nur auf diesem Rechner. Pfade beginnen mit {plugin}, {daten} oder {repos}.`); for (const [m] of t.matchAll(/\{\w+\}/g)) if (!['{plugin}', '{data}', '{daten}', '{repos}', '{core}', '{kern}'].includes(m)) look(tr`${m} kennt Stationmaster nicht.`); }
  }
  return { agents: mine.map(p => p.id), wrong: [...new Set(wrong)], hints: [...new Set(hints)] };
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  if (!process.argv[2]) { console.error(tr`node runner/pruefen.mjs <Ordner des Plugins>`); process.exit(2); }
  const folder = resolve(process.argv[2]).replaceAll('\\', '/'), r = examine(folder); for (const t of r.wrong) console.log(tr`Fehler:  ${t}`); for (const t of r.hints) console.log(tr`Hinweis: ${t}`);
  if (r.wrong.length) { console.log(tr`So nimmt Stationmaster das Plugin nicht vollständig an.`); process.exitCode = 1; } else console.log(tr`In Ordnung. Zum Einbinden in einstellungen.json unter „plugins“:\n${JSON.stringify(LANG === 'de' ? { ordner: folder, agenten: r.agents } : { folder, agents: r.agents })}`);
}
