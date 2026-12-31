// The settings and plugin.json can be written with English or German field names. Inside the code the German ones count; this file translates at the door.
import { LANG } from '../public/sprache.js';

const one = { modell: 'model', ein: 'input', aus: 'output' };
/** German → English, or [English, the fields below it]. A field that is missing here is called the same in both */
export const SETTING = {
  sprache: 'language', ueber: 'about', daten: 'data', gruppen: 'groups', aufgaben: 'tasks', verboten: 'forbidden', aus: 'off',
  devops: ['devops', { organisation: 'organization', projekt: 'project' }],
  azure: ['azure', { ki: ['ai', { endpunkt: 'endpoint', klein: ['small', one], gross: ['large', one] }] }],
  post: ['mail', { mandant: 'tenant', eingang: 'inbox', monate: 'months' }], senden: ['sending', { mandant: 'tenant', signatur: 'signature' }],
  diktat: ['dictation', { modell: 'model', woerter: 'words' }], gedaechtnis: ['memory', { ordner: 'folders', privat: 'private' }], plugins: ['plugins', { ordner: 'folder', agenten: 'agents' }],
};
export const PLUGIN = { kern: 'core', umbau: ['rebuild', { wurzel: 'root', ordner: 'folder', dazu: 'also', geschuetzt: 'protected', pruefen: 'check', einrichten: 'install' }] };
/** the modules, as they stand in the list "off" */
const MODULE = { ki: 'ai', eingang: 'inbox', senden: 'sending', diktat: 'dictation' };

const plain = v => !!v && typeof v === 'object' && !Array.isArray(v), name = t => (Array.isArray(t) ? t[0] : t), below = t => (Array.isArray(t) ? t[1] : null);
const back = map => new Map(Object.entries(map).map(([de, t]) => [name(t), de]));
function turn(v, map, english, doubled, way) {
  if (!map) return v; if (Array.isArray(v)) return v.map(x => turn(x, map, english, doubled, way)); if (!plain(v)) return v;
  const out = {}, german = back(map);
  for (const [k, x] of Object.entries(v)) {
    const de = Object.hasOwn(map, k) ? k : german.get(k) ?? k, to = english && Object.hasOwn(map, de) ? name(map[de]) : de;
    // (named in both languages: nobody can tell which one is meant, so neither counts. An empty object is refused wherever it matters)
    if (Object.hasOwn(out, to)) { doubled.push([...way, name(map[de])].join('.')); out[to] = {}; } else out[to] = turn(x, Object.hasOwn(map, de) ? below(map[de]) : null, english, doubled, [...way, k]);
  }
  return out;
}
const modules = (list, map) => (Array.isArray(list) ? list.map(x => (typeof x === 'string' && map.has(x) ? map.get(x) : x)) : list);
/** what somebody wrote → { j: with the German names, doubled: fields that are there in both languages } */
export function inward(raw, map = SETTING) { const doubled = [], j = turn(raw, map, false, doubled, []); if (map === SETTING && j.aus !== undefined) j.aus = modules(j.aus, back(MODULE)); return { j, doubled }; }
/** the way back, for a file that is written in English */
export function outward(j) { const out = turn(j, SETTING, true, [], []); if (out.off !== undefined) out.off = modules(out.off, new Map(Object.entries(MODULE))); return out; }
const speaks = (v, map, english) => (Array.isArray(v) ? v.some(x => speaks(x, map, english)) : plain(v) && Object.entries(v).some(([k, x]) => Object.entries(map).some(([de, t]) => (name(t) !== de && k === (english ? name(t) : de)) || ((k === de || k === name(t)) && below(t) && speaks(x, below(t), english)))));
/** is the file written in English? One without a telling field follows the language of the page */
export const inEnglish = raw => (speaks(raw, SETTING, true) ? true : speaks(raw, SETTING, false) ? false : LANG !== 'de');

/** a field as the messages name it: "post.monate" is "mail.months" on an English page */
export function label(path, english = LANG !== 'de') { if (!english) return path; let map = SETTING; return path.split('.').map(k => { const t = map && Object.hasOwn(map, k) ? map[k] : null; map = below(t); return t ? name(t) : k; }).join('.'); }
export const moduleName = (id, english = LANG !== 'de') => (english ? MODULE[id] ?? id : id);
