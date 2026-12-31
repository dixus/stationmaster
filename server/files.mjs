// Read-only file access with a cache by date and size.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
const cache = new Map(), media = new Map();

function cached(kind, file, make, none) {
  let s; try { s = statSync(file); } catch { return none; }
  const key = kind + file, stamp = `${s.mtimeMs}-${s.size}`, hit = cache.get(key);
  if (hit?.stamp === stamp) return hit.value;
  let value; try { value = make(); } catch (e) { if (hit) return hit.value; throw e; } // (being written right now)
  cache.set(key, { stamp, value });
  return value;
}
export const exists = existsSync;
export const text = (file, none = '') => cached('t', file, () => readFileSync(file, 'utf8'), none);
export const json = (file, none) => cached('j', file, () => JSON.parse(readFileSync(file, 'utf8')), none);
export const lines = file => text(file).split(/\r?\n/).filter(Boolean);
export const digest = file => cached('h', file, () => createHash('sha256').update(readFileSync(file)).digest('hex'), null);
/** the agents' own checksums run over several files; recomputed only if one of them changed */
export function combined(key, files, make) {
  const stamp = files.map(f => { try { const s = statSync(f); return `${f}${s.mtimeMs}-${s.size}`; } catch { return f; } }).join('|'), hit = cache.get('c' + key);
  if (hit?.stamp === stamp) return hit.value;
  const value = make(); cache.set('c' + key, { stamp, value }); return value;
}
/** only files offered here can be fetched by the page */
export function offer(file) { const id = createHash('sha256').update(file).digest('hex').slice(0, 24); media.set(id, file); return `/media/${id}`; }
export const offered = id => media.get(id);
