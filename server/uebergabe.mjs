// Opens Claude Code with an order: in the right folder, filled in but not sent (https://code.claude.com/docs/en/deep-links).
// Windows cuts long links off, so the link only names a file with the whole order. Folder and file name are never taken from the page.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DATA } from './ort.mjs';
import { tr } from '../public/sprache.js';
const slashes = f => f.replaceAll('\\', '/');
/** the repository a file belongs to; other: where to go if there is none */
export function repository(file, other = join(import.meta.dirname, '..')) { for (let d = file; d && d !== dirname(d); d = dirname(d)) if (existsSync(join(d, '.git'))) return slashes(d); return slashes(other); }
export function openLink(folder, name, title, text) {
  const dir = join(DATA, 'uebergaben'), file = join(dir, `${name.replace(/[^\w-]/g, '')}.md`); mkdirSync(dir, { recursive: true }); writeFileSync(file, text);
  return `claude-cli://open?cwd=${encodeURIComponent(folder)}&q=${encodeURIComponent(tr`${title} Der ganze Auftrag steht in ${slashes(file)}, lies ihn zuerst.`)}`;
}
