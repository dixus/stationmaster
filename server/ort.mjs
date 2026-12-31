// Where things lie, and what belongs to the person at this computer: name, folders, addresses. All of that comes from settings.json (or einstellungen.json), which is not checked in.
// Its fields have English and German names (feldnamen.mjs); below only the German ones appear.
// Everything can be moved for tests.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { basename, isAbsolute, join, relative } from 'node:path';
import { known, LANGUAGES, speak, tr } from '../public/sprache.js';
import en from '../public/sprachen/en.js';
import enAgents from './sprachen/en.mjs';
import { inEnglish, inward, label, moduleName, outward, PLUGIN } from './feldnamen.mjs';
export const ROOT = join(import.meta.dirname, '..');
export const AGENTS = process.env.ZENTRALE_AGENTEN ?? join(ROOT, 'agents');

/** the name of an agent, which is also its file name; eigen-… are those made on the page */
export const ID = /^(?!eigen-)[a-z0-9]+(-[a-z0-9]+)*$/;
const slashes = p => p.replaceAll('\\', '/').replace(/\/+$/, ''), WORD = /^[\w-]+$/, WHOLE = /^([a-z]:[\\/]|\/)/i;
/** the settings, made safe: what is missing or odd is left out and named in `wrong`. Organisation and subscription end up in addresses and commands, so they are plain words */
/** the modules with a switch on the page. Switched off means: named under "aus", what was entered stays in the file */
const DROP = { ki: s => { s.ai = null; }, planner: s => { s.plan = null; }, devops: s => { s.organisation = s.project = null; }, mail: s => { s.mail = null; }, eingang: s => { if (s.mail) s.mail.inbox = false; }, senden: s => { s.sending = null; }, diktat: s => { s.dictation = null; }, telegram: s => { s.telegram = null; } };
export const SWITCHES = Object.keys(DROP);
/** all: also what is switched off */
export function settings(file, all = false) {
  const wrong = [], s = { name: '', about: '', repos: slashes(join(ROOT, '..')), groups: [], plugins: [], forbidden: [], organisation: null, project: null, subscription: null, mail: null, months: 12, sending: null, plan: null, telegram: null, dictation: null, ai: null, data: null, memory: null, off: [] }; let j;
  if (!existsSync(file)) return { ...s, wrong: [tr`Die Datei settings.json fehlt. Kopiere settings.example.json und trag Namen und Ordner ein. Bis dahin gelten Vorgaben, und Azure DevOps bleibt aus.`] };
  try { j = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); if (!j || typeof j !== 'object' || Array.isArray(j)) throw 0; const read = inward(j); j = read.j; for (const f of read.doubled) wrong.push(tr`In einstellungen.json steht „${f}“ auf Englisch und auf Deutsch. Keines von beiden gilt.`); } catch { return { ...s, wrong: [tr`Die Datei einstellungen.json ist nicht lesbar: kein gültiges JSON.`] }; }
  const text = (v, name, ok = () => true) => { if (v == null || v === '') return null; if (typeof v === 'string' && ok(v)) return v.trim(); wrong.push(tr`In einstellungen.json stimmt „${label(name)}“ nicht.`); return null; };
  text(j.sprache, 'sprache', v => LANGUAGES.includes(v)); s.data = text(j.daten, 'daten', v => WHOLE.test(v)); if (s.data) s.data = slashes(s.data);
  s.name = text(j.name, 'name') ?? ''; s.about = text(j.ueber, 'ueber') ?? ''; s.repos = slashes(text(j.repos, 'repos', v => WHOLE.test(v)) ?? s.repos);
  s.organisation = text(j.devops?.organisation, 'devops.organisation', v => WORD.test(v)); s.project = text(j.devops?.projekt, 'devops.projekt'); s.subscription = text(j.azure?.subscription, 'azure.subscription', v => WORD.test(v));
  // (the models in the company's Azure. Present but wrong is not the same as absent: then nothing is asked at all, instead of going to Claude without a word)
  if (j.azure?.ki != null) {
    const { endpunkt, klein, gross } = j.azure.ki, one = m => (typeof m?.modell === 'string' && /^[\w.-]+$/.test(m.modell) && m.ein > 0 && m.aus > 0 ? { name: m.modell, in: m.ein, out: m.aus } : null), small = one(klein), large = one(gross);
    if (typeof endpunkt === 'string' && /^(https:\/\/[a-z0-9-]+\.openai\.azure\.com|http:\/\/127\.0\.0\.1:\d+)$/.test(endpunkt) && small && large) s.ai = { endpoint: endpunkt, small, large }; else { s.ai = { endpoint: null }; wrong.push(tr`In einstellungen.json stimmt „azure.ki“ nicht: nötig sind „endpunkt“ sowie „klein“ und „gross“ mit „modell“, „ein“ und „aus“ (Dollar je Million Token). Bis dahin wertet Stationmaster nichts Persönliches aus.`); }
  }
  // (the sign-in that may read the person's own mail: tenant and app, both end up in an address)
  const tenant = text(j.post?.mandant, 'post.mandant', v => WORD.test(v)), app = text(j.post?.app, 'post.app', v => WORD.test(v)); if (tenant && app) s.mail = { tenant, app, inbox: j.post.eingang === true, claude: j.post.claude === true };
  // (how long the memory keeps mail. Outlook keeps its own)
  if (j.post?.monate != null) { if (Number.isInteger(j.post.monate) && j.post.monate >= 1 && j.post.monate <= 120) s.months = j.post.monate; else wrong.push(tr`In einstellungen.json stimmt „post.monate“ nicht: eine ganze Zahl von 1 bis 120. Bis dahin gelten zwölf Monate.`); }
  // (the sign-in that may send: an app of its own, because Microsoft lets a sign-in use every right its app was given)
  const from = text(j.senden?.mandant, 'senden.mandant', v => WORD.test(v)), by = text(j.senden?.app, 'senden.app', v => WORD.test(v)), signature = text(j.senden?.signatur, 'senden.signatur', v => v.length <= 1500);
  if (from && by) { if (by === app) wrong.push(tr`In einstellungen.json nennen „post“ und „senden“ dieselbe App. Dann dürfte auch die Anmeldung zum Lesen senden, deshalb bleibt das Senden aus.`); else s.sending = { tenant: from, app: by, signature: signature ?? '' }; }
  // (the plan in Microsoft Planner, else Stationmaster keeps its own list; and the file with the access to the Telegram bot, which only the agents read)
  s.plan = text(j.aufgaben?.planner, 'aufgaben.planner', v => /^[\w-]{10,60}$/.test(v)); s.telegram = text(j.telegram, 'telegram', v => WHOLE.test(v) && !/["\r\n]/.test(v)); if (s.telegram) s.telegram = slashes(s.telegram);
  // (speech is written down by a program on this computer: its Python and the folder of the model)
  const python = text(j.diktat?.python, 'diktat.python', v => WHOLE.test(v)), model = text(j.diktat?.modell, 'diktat.modell', v => WHOLE.test(v)), words = text(j.diktat?.woerter, 'diktat.woerter', v => v.length <= 1000); if (python && model) s.dictation = { python, model, words: words ?? '' };
  // (a plugin is code that runs with the rights of the person: it is only ever entered here, by hand)
  for (const x of Array.isArray(j.plugins) ? j.plugins : j.plugins == null ? [] : [null]) {
    if (typeof x?.ordner === 'string' && WHOLE.test(x.ordner) && Array.isArray(x.agenten) && x.agenten.every(a => typeof a === 'string' && ID.test(a))) s.plugins.push({ folder: slashes(x.ordner), ids: [...new Set(x.agenten)] }); else wrong.push(tr`In einstellungen.json stimmt ein Eintrag unter „plugins“ nicht: nötig sind „ordner“ (ganzer Pfad) und „agenten“ (Liste der Kennungen).`);
  }
  // (what the memory reads and under which project it files a conversation. The project decides what stays excluded, so one odd entry makes the whole section void)
  if (j.gedaechtnis != null) {
    const { repos, ordner = {}, privat = null } = j.gedaechtnis, plain = v => typeof v === 'string' && !!v.trim() && !/[\\/]|^\.+$/.test(v);
    if (Array.isArray(repos) && repos.every(plain) && ordner && typeof ordner === 'object' && !Array.isArray(ordner) && Object.entries(ordner).every(([k, v]) => /^[\w-]+\*?$/.test(k) && plain(v) && (v !== '*' || k.endsWith('*'))) && (privat === null || (Array.isArray(privat) && privat.every(plain)))) s.memory = { repos: [...new Set(repos)], folders: Object.entries(ordner), own: privat && [...new Set(privat)] };
    else wrong.push(tr`In einstellungen.json stimmt „gedaechtnis“ nicht: nötig sind „repos“ (Liste der Ordnernamen) und „ordner“ (Name bei Claude Code → Projekt), dazu auf Wunsch „privat“ (Liste von Projekten). Bis dahin liest das Gedächtnis nichts.`);
  }
  // (words that must never get into this repository, for the test that looks for them)
  if (Array.isArray(j.verboten)) s.forbidden = j.verboten.filter(v => typeof v === 'string' && v.trim().length > 2).map(v => v.trim());
  if (Array.isArray(j.gruppen)) s.groups = j.gruppen.map(String);
  if (Array.isArray(j.aus) && j.aus.every(id => SWITCHES.includes(id))) s.off = [...new Set(j.aus)]; else if (j.aus != null) wrong.push(tr`In einstellungen.json stimmt „aus“ nicht: eine Liste aus ${SWITCHES.map(id => moduleName(id)).join(', ')}.`);
  if (!all) for (const id of s.off) DROP[id](s);
  return { ...s, wrong };
}
/** settings.json, or einstellungen.json as long as there is no other */
export const settingsIn = folder => ['settings.json', 'einstellungen.json'].map(f => join(folder, f)).find(existsSync) ?? join(folder, 'settings.json');
const FILE = process.env.ZENTRALE_EINSTELLUNGEN ?? settingsIn(ROOT);
/** English unless the settings ask for German. Read before everything else, because the messages about the settings are in that language too */
const language = file => { try { const j = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')), l = j?.language ?? j?.sprache; return LANGUAGES.includes(l) ? l : 'en'; } catch { return 'en'; } };
speak(language(FILE), { ...en, ...enAgents });
export const SETTINGS = settings(FILE);
if (!process.env.ZENTRALE_EINSTELLUNGEN && ['settings.json', 'einstellungen.json'].every(f => existsSync(join(ROOT, f)))) SETTINGS.wrong.push(tr`Es gibt settings.json und einstellungen.json. Gelesen wird nur settings.json.`);
/** what the agents write and the memory: outside the repository if the settings name a folder, so that no git command can sweep it away */
export const DATA = process.env.ZENTRALE_DATEN ?? SETTINGS.data ?? join(ROOT, 'daten');
/** agents made on the page belong to the person, not to the core */
export const OWN = join(DATA, 'agenten');
/** the person the agents work for: whole name, first name, and with what the person does */
export const NAME = SETTINGS.name || userInfo().username, FIRST = NAME.split(/\s+/)[0], PERSON = NAME + (SETTINGS.about ? ` (${SETTINGS.about})` : '');
/** a prompt from a file: {name} is the first name. Only for our own text, never for material */
export const named = text => text.replaceAll('{name}', () => FIRST);
export const REPOS = SETTINGS.repos;
/** null: no Azure DevOps here */
export const DEVOPS = SETTINGS.organisation && `https://dev.azure.com/${SETTINGS.organisation}`;

/** null: no mail here */
export const MAIL = SETTINGS.mail;
/** the models in the company's Azure; null: Claude does everything */
export const AI = SETTINGS.ai;
/** null: nothing is sent from here */
export const SENDING = SETTINGS.sending;
/** the plan in Microsoft Planner; null: the own list */
export const PLAN = SETTINGS.plan;
/** null: nothing goes to a telephone through Telegram */
export const TELEGRAM = SETTINGS.telegram;
/** null: no microphone on the page */
export const DICTATION = SETTINGS.dictation;

/** may mail go to a model at all? With own models only to those, and to nobody while their entry is wrong; without them to Claude, but only if the settings say so (post.claude) */
export const mailAllowed = (ai, mail) => (ai ? !!ai.endpoint : mail?.claude === true);
export const MAIL_READ = mailAllowed(AI, MAIL);
/** which modules are switched on. A profile of the core names in "needs" what it cannot do without */
const switchedOn = s => ({ planner: !!s.plan, devops: !!s.organisation, mail: !!s.mail, eingang: !!s.mail?.inbox && mailAllowed(s.ai, s.mail), senden: !!s.sending, ki: !!s.ai?.endpoint, diktat: !!s.dictation, telegram: !!s.telegram });
export const ON = switchedOn(SETTINGS);

/** what may be typed on the page: plain words that settings() checks. Never a path, a program, the address of the own models or the consent that Claude reads mail: those stay with the hand in the file */
export const FIELDS = { planner: ['aufgaben.planner'], devops: ['devops.organisation', 'devops.projekt'], mail: ['post.mandant', 'post.app'], senden: ['senden.mandant', 'senden.app'] };
/** the file as it is now, next to what the server started with: wanted = on after a restart, entered = the switch is enough */
export function planned(file = FILE) {
  const now = settings(file), all = settings(file, true), entered = switchedOn(all); entered.eingang = !!now.mail && mailAllowed(now.ai, now.mail);
  return { wanted: switchedOn(now), entered, pending: JSON.stringify(now) !== JSON.stringify(SETTINGS) };
}
/** switches one module in the file; the version before lies in the data folder. Nothing is written that settings() would complain about → what is on after a restart */
export function switchModule(id, on, values = {}, file = FILE, keep = DATA) {
  if (!SWITCHES.includes(id) || typeof on !== 'boolean') throw new Error(tr`Dieses Modul lässt sich hier nicht schalten.`);
  let j, english; try { const raw = object(file), read = inward(raw); if (read.doubled.length) throw 0; j = read.j; english = inEnglish(raw); } catch { throw new Error(tr`Die Datei einstellungen.json fehlt oder ist nicht lesbar.`); }
  if (on) for (const name of FIELDS[id] ?? []) { const v = Object.hasOwn(values ?? {}, name) ? values[name] : ''; if (typeof v !== 'string' || v.length > 200) throw new Error(tr`Die Angabe „${label(name)}“ stimmt nicht.`); if (!v.trim()) continue; const [part, key] = name.split('.'); if (!j[part] || typeof j[part] !== 'object' || Array.isArray(j[part])) j[part] = {}; j[part][key] = v.trim(); }
  if (on && id === 'eingang' && j.post && typeof j.post === 'object') j.post.eingang = true;
  const off = (Array.isArray(j.aus) ? j.aus : []).filter(x => x !== id); if (!on) off.push(id); if (off.length) j.aus = off; else delete j.aus;
  const next = file + '.neu';
  try {
    writeFileSync(next, JSON.stringify(english ? outward(j) : j, null, 2) + '\n'); const before = settings(file).wrong, s = settings(next), bad = s.wrong.find(w => !before.includes(w)), result = switchedOn(s);
    if (bad) throw new Error(bad); if (on && !result[id]) throw new Error(tr`Dafür fehlen noch Angaben.`);
    mkdirSync(keep, { recursive: true }); copyFileSync(file, join(keep, basename(file) === 'settings.json' ? 'settings.previous.json' : 'einstellungen.vorher.json')); renameSync(next, file); return result;
  } finally { rmSync(next, { force: true }); }
}

/** the folders a profile may name instead of a fixed path, also the one beside ({data}/../x); {plugin} only in the profiles of a plugin */
const PLACES = { kern: slashes(ROOT), core: slashes(ROOT), daten: slashes(DATA), data: slashes(DATA), repos: REPOS };
export const placed = (v, places = PLACES) => (typeof v === 'string' ? v.replace(/\{(kern|core|daten|data|repos|plugin)\}(\/\.\.(?=\/))?/g, (all, k, up) => (places[k] == null ? all : up ? places[k].replace(/\/[^/]+$/, '') : places[k])) : Array.isArray(v) ? v.map(x => placed(x, places)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, placed(x, places)])) : v);
export const runDir = p => (p.own ? join(DATA, 'laeufe', p.id) : p.paths?.home ? join(p.paths.home, 'laeufe') : null);

/** does the file really lie in the folder, also after following links? */
export const within = (folder, file) => { const way = relative(realpathSync(folder), realpathSync(file)); return !!way && !way.startsWith('..') && !isAbsolute(way); };
/** plugin.json, "rebuild" or "umbau": what the implementer of the watcher may change there. Only below `ordner`, seen from the plugin or ("wurzel": "..") the folder above it; `geschuetzt` takes more out */
function rebuilding(folder, u) {
  const way = v => typeof v === 'string' && /^[\w-]+(\.[\w-]+)*(\/[\w-]+(\.[\w-]+)*)*$/.test(v), word = v => typeof v === 'string' && !!v.trim(); let more = null;
  if (!u || !way(u.ordner) || !word(u.pruefen) || !word(u.einrichten ?? 'true') || !(u.dazu ?? []).every?.(way) || ![undefined, '..'].includes(u.wurzel)) return null;
  try { more = u.geschuetzt == null ? null : new RegExp(u.geschuetzt, 'i'); } catch { return null; }
  return { root: u.wurzel ? folder.replace(/\/[^/]+$/, '') : folder, under: u.ordner, install: u.einrichten ?? 'true', check: u.pruefen, only: [...(u.dazu ?? []), u.ordner], more };
}

/** the version of what a plugin can rely on (plugin.json, "core" or "kern"). Goes up when an old plugin would no longer work */
export const INTERFACE = 1;
const object = file => { const j = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error(tr`kein Objekt`); return j; };
/** the profiles of the core are written in German, like the texts in the code */
const spoken = p => ({ ...p, name: known(p.name), group: known(p.group), purpose: known(p.purpose), ...(p.startNote ? { startNote: known(p.startNote) } : {}), ...(p.steps ? { steps: p.steps.map(s => ({ ...s, name: known(s.name), ...(s.text ? { text: known(s.text) } : {}) })) } : {}) });
const profilesIn = dir => readdirSync(dir).filter(f => f.endsWith('.json'));
/** all profiles: those of the core, the ones made on the page, and from each plugin only the agents that are listed in the settings.
    → { list, wrong, repos, places }: repos are the files that describe repositories for the ticket agents, places the folders the implementer of the watcher may change; whatever is wrong with a plugin is named and left out, the others still work */
export function gather({ agents = AGENTS, own = OWN, plugins = SETTINGS.plugins, on = ON } = {}) {
  const list = profilesIn(agents).map(f => ({ ...spoken(placed(object(join(agents, f)))), own: undefined, id: f.slice(0, -5) })).filter(p => (p.needs ?? []).every(n => on[n])), wrong = [], repos = [], places = [];
  // (what was typed into the form stays as it is)
  if (existsSync(own)) for (const f of profilesIn(own)) list.push({ ...object(join(own, f)), own: true, id: f.slice(0, -5) });
  const core = new Set(list.filter(p => !p.own).map(p => p.id)), same = (a, b) => a.toLowerCase() === b.toLowerCase();
  for (const { folder, ids } of plugins) {
    let about; const no = text => wrong.push(`Plugin ${about?.name ?? folder}: ${text}`);
    if (!existsSync(folder)) { no(tr`Den Ordner gibt es nicht.`); continue; }
    try { const read = inward(object(join(folder, 'plugin.json')), PLUGIN); about = read.j; if (typeof about.name !== 'string' || !about.name.trim()) throw 0; } catch { about = null; no(tr`plugin.json fehlt oder ist nicht lesbar.`); continue; }
    if (about.kern !== INTERFACE) { no(tr`Es ist für Version ${about.kern ?? '?'} der Schnittstelle gebaut, dieser Stationmaster hat ${INTERFACE}.`); continue; }
    if (about.repos !== undefined) { if (typeof about.repos === 'string' && /^[\w-]+(\/[\w-]+)*\.mjs$/.test(about.repos) && existsSync(join(folder, about.repos))) repos.push(join(folder, about.repos)); else no(tr`Die Beschreibung der Repositorys („repos“) fehlt.`); }
    if (about.umbau !== undefined) { const u = rebuilding(folder, about.umbau); if (u) places.push({ ...u, name: about.name.trim() }); else no(tr`Der Abschnitt „umbau“ stimmt nicht. Bis dahin ändert der Wächter dort nichts.`); }
    for (const id of ids) {
      let p; try { p = placed(object(join(folder, 'agents', `${id}.json`)), { ...PLACES, plugin: folder }); } catch { no(tr`Den Steckbrief ${id} gibt es nicht, oder er ist nicht lesbar.`); continue; }
      if (![p.name, p.group].every(s => typeof s === 'string' && s) || typeof p.task !== 'string' || !/^[^|"\\/]+$/.test(p.task) || !Array.isArray(p.steps)) { no(tr`Im Steckbrief ${id} fehlen name, group, task oder steps.`); continue; }
      // (an agent that moves out of the core is there twice for a while: then the listed one counts)
      const at = core.has(id) ? list.findIndex(x => x.id === id) : -1, others = list.filter((_, i) => i !== at);
      if (others.some(x => x.id === id)) { no(tr`Den Agenten ${id} gibt es schon.`); continue; } if (others.some(x => x.task && same(x.task, p.task))) { no(tr`Die Windows-Aufgabe „${p.task}“ (${id}) gehört schon einem anderen Agenten.`); continue; }
      // (own agents are run by the core with the rights of the form: a plugin cannot declare one)
      const { own: _, runner: __, ...rest } = p, mine = { ...rest, id, plugin: about.name.trim(), folder }; core.delete(id); if (at >= 0) list[at] = mine; else list.push(mine);
    }
  }
  return { list, wrong, repos, places };
}
export const profiles = () => gather().list;
