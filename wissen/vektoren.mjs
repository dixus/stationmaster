// Vectors: the meaning of a text as numbers, made by a small model in Ollama on this computer. Nothing leaves it. On the processor only, the graphics card belongs to the night agents.
import { tr } from '../server/worte.mjs';
export const MODEL = 'embeddinggemma', DIM = 768;
const HOST = process.env.ZENTRALE_OLLAMA ?? 'http://127.0.0.1:11434', THREADS = 6;

/** eight bits per number instead of 32: a quarter of the room, the order of the hits stays practically the same */
export function pack(v) { let top = 0; for (const x of v) top = Math.max(top, Math.abs(x)); const out = new Int8Array(v.length); if (top) for (let i = 0; i < v.length; i++) out[i] = Math.round((v[i] / top) * 127); return new Uint8Array(out.buffer); }
/** how near two packed vectors are, from -1 to 1 */
export function near(a, b) { const x = new Int8Array(a.buffer, a.byteOffset, a.length), y = new Int8Array(b.buffer, b.byteOffset, b.length); if (x.length !== y.length) return -1; let s = 0, p = 0, q = 0; for (let i = 0; i < x.length; i++) { s += x[i] * y[i]; p += x[i] * x[i]; q += y[i] * y[i]; } return p && q ? s / Math.sqrt(p * q) : -1; }

async function embed(input, wait) {
  const r = await fetch(`${HOST}/api/embed`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: MODEL, input, truncate: true, keep_alive: '2m', options: { num_gpu: 0, num_thread: THREADS } }), signal: AbortSignal.timeout(wait) }).catch(() => { throw new Error(tr`Ollama antwortet nicht.`); });
  if (!r.ok) throw new Error(`Ollama: HTTP ${r.status}`); const { embeddings } = await r.json(); if (embeddings?.length !== input.length || embeddings.some(v => v.length !== DIM)) throw new Error(tr`Ollama hat etwas Unerwartetes geantwortet.`); return embeddings.map(pack);
}
/** is there a model that makes them? */
export async function ready() { try { const r = await fetch(`${HOST}/api/tags`, { signal: AbortSignal.timeout(1500) }); return r.ok && ((await r.json()).models ?? []).some(m => m.name === MODEL || String(m.name).startsWith(MODEL + ':')); } catch { return false; } }
// (the model wants to be told what is a question and what a text)
export const ofTexts = list => embed(list.map(x => `title: ${x.title || 'none'} | text: ${x.text}`), 180000);
export const ofQuestions = list => embed(list.map(q => `task: search result | query: ${q}`), 60000);
