// Runs an agent of a plugin: node [--env-file=…] runner/plugin.mjs <id> [command …] [--probe]. Its profile names the script ("script": "{plugin}/…/lauf.mjs").
// The script exports a function and is handed the shared tools, so a plugin needs no path to the core. Only agents listed in einstellungen.json run.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gather, named, REPOS, SETTINGS, within } from '../server/ort.mjs';
import { begin, obj, saveJson, secret } from './bericht.mjs';
import { pull, repo } from './repo.mjs';
import { refused } from './nacht.mjs';
import { ask } from './claude.mjs';
import { outside as limits } from '../tickets/auftraege.mjs';
import { ready, room } from '../tickets/container.mjs';
import { kinds, REPOS as DESCRIBED } from '../tickets/repos.mjs';
import { tr } from '../server/worte.mjs';

const [id, ...rest] = process.argv.slice(2), probe = rest.includes('--probe'), args = rest.filter(a => a !== '--probe'), stop = text => { console.error(text); process.exit(2); };
if (!/^[a-z0-9-]+$/.test(id ?? '')) stop(tr`node runner/plugin.mjs <id> [Befehl …] [--probe]`);
const { list, wrong } = gather(), p = list.find(p => p.id === id && p.plugin); if (!p) stop([tr`Den Agenten ${id} gibt es in keinem eingetragenen Plugin.`, ...SETTINGS.wrong, ...wrong].join('\n'));
if (typeof p.script !== 'string' || !existsSync(p.script)) stop(tr`Der Steckbrief ${id} nennt kein Skript („script“), oder es fehlt.`);
// (the script lies in the plugin, not somewhere else)
if (!within(p.folder, p.script)) stop(tr`Das Skript von ${id} liegt nicht im Ordner des Plugins.`);
const { default: run } = await import(pathToFileURL(join(p.script)).href); if (typeof run !== 'function') stop(tr`${p.script} liefert keine Funktion (export default).`);
/** begin: the record of the run, Telegram and Claude, already with the id of this agent · named: puts the first name into a prompt · repo, pull: a working copy and pull requests · repos: the folder with the person's clones · refused: why Claude may not start now, or null · repowork: what the ticket agents use to change a described repository: Claude in a working copy (ask), the limits of a change, build and tests in Docker · args: a command such as „freigeben“ · paths: from the profile */
await run({ id, probe, args, paths: p.paths ?? {}, begin: () => begin(id, probe), obj, saveJson, secret, named, refused, repo, pull, repos: REPOS, repowork: { ask, kinds, limits, ready, REPOS: DESCRIBED, room } });
