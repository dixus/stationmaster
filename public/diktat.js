// A microphone in every larger text field: click, speak, click again, and the words stand where the cursor was. Nothing is sent off by itself.
import { tr } from './sprache.js';
const FIELDS = 'textarea:not([readonly], [disabled]), input:not([type], [disabled], [readonly])', LONG = 300, LIMIT = 5 * 60000, RATE = 16000, NS = 'http://www.w3.org/2000/svg';
const MIC = 'M8 1.5a2.2 2.2 0 0 0-2.2 2.2v4a2.2 2.2 0 0 0 4.4 0v-4A2.2 2.2 0 0 0 8 1.5zM3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2.5M5.5 14.5h5';
const wanted = el => el.localName === 'textarea' || el.maxLength >= LONG;
const icon = () => { const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', MIC); s.append(p); return s; };
/** 16 kHz, one channel, 16 bit: what the listener takes */
async function samples(blob) {
  const c = new AudioContext(); let a; try { a = await c.decodeAudioData(await blob.arrayBuffer()); } finally { c.close(); } const o = new OfflineAudioContext(1, Math.ceil(a.duration * RATE), RATE), s = o.createBufferSource(); s.buffer = a; s.connect(o.destination); s.start();
  return Int16Array.from((await o.startRendering()).getChannelData(0), v => Math.round(Math.max(-1, Math.min(1, v)) * 32767));
}
/** the words go where the cursor was, with a space where one is missing, and never beyond what the field takes */
export function insert(el, words, from = el.value.length, to = from) {
  const before = el.value.slice(0, from), after = el.value.slice(to), text = (before && !/\s$/.test(before) ? ' ' : '') + words + (after && !/^[\s.,;:!?)]/.test(after) ? ' ' : ''), room = el.maxLength > 0 ? el.maxLength - before.length - after.length : Infinity;
  el.setRangeText(text.slice(0, Math.max(0, room)), from, to, 'end'); el.dispatchEvent(new Event('input', { bubbles: true })); return text.length <= room;
}

export function dictation({ on, key, toast }) {
  const buttons = new WeakMap(); let now = null, n = 0, planned = false; // now: { field, state: 'asks' | 'records' | 'works', … }
  const send = async sound => { const r = await fetch('/api/diktat', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-Zentrale': key() }, body: sound }), text = await r.text(); if (!r.ok) throw new Error(text); return JSON.parse(text).text; };
  const LABEL = { asks: tr`Mikrofon wird freigegeben …`, records: tr`Aufnahme beenden (Esc verwirft sie)`, works: tr`Schreibt auf …` };
  function paint(field) { const b = buttons.get(field); if (!b) return; const s = now?.field === field ? now.state : ''; b.className = `mic ${s}`; b.title = LABEL[s] ?? tr`Sprechen statt tippen`; b.setAttribute('aria-label', b.title); b.disabled = s === 'asks' || s === 'works'; }
  const over = () => { const { field, tracks, timer } = now ?? {}; clearTimeout(timer); tracks?.forEach(t => t.stop()); now = null; if (field) paint(field); };
  const discard = why => { if (!now) return; now.dropped = true; if (now.rec?.state === 'recording') now.rec.stop(); over(); if (why) toast(why, true); };
  async function begin(field) {
    if (now) return toast(now.state === 'works' ? tr`Die letzte Aufnahme wird noch aufgeschrieben.` : tr`Es läuft schon eine Aufnahme.`, true); const me = now = { field, state: 'asks', from: field.selectionStart, to: field.selectionEnd }; paint(field);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, noiseSuppression: true, echoCancellation: true } }); me.tracks = stream.getTracks(); if (now !== me) return me.tracks.forEach(t => t.stop());
      const rec = me.rec = new MediaRecorder(stream), parts = []; rec.ondataavailable = e => parts.push(e.data); rec.onstop = () => { if (!me.dropped) write(me, new Blob(parts, { type: rec.mimeType })); }; rec.start(); me.state = 'records'; me.timer = setTimeout(end, LIMIT); paint(me.field);
      send(new Uint8Array()).catch(() => {}); // (wakes the listener while the user still speaks)
    } catch (e) { if (now === me) over(); toast(e.name === 'NotAllowedError' ? tr`Das Mikrofon ist nicht freigegeben. Erlaub es über das Symbol in der Titelleiste und versuch es noch einmal.` : e.name === 'NotFoundError' ? tr`Es ist kein Mikrofon angeschlossen.` : tr`Das Mikrofon ließ sich nicht einschalten.`, true); }
  }
  function end() { if (now?.state !== 'records') return; clearTimeout(now.timer); now.state = 'works'; now.rec.stop(); now.tracks.forEach(t => t.stop()); paint(now.field); }
  async function write(me, blob) {
    try {
      const words = await send(await samples(blob)); if (now !== me) return; const { field, from, to } = me; if (!words) return toast(tr`Ich habe nichts verstanden. Sprich bitte etwas näher am Mikrofon.`, true);
      if (!field.isConnected) return toast(tr`Das Textfeld gibt es nicht mehr. Verstanden habe ich: ${words}`, true);
      const all = insert(field, words, Math.min(from, field.value.length), Math.min(to, field.value.length)); field.focus(); if (!all) toast(tr`Der Text war zu lang für dieses Feld und ist gekürzt.`, true);
    } catch (e) { toast(e.name === 'EncodingError' ? tr`Die Aufnahme war zu kurz.` : e.message, true); } finally { if (now === me) over(); }
  }
  /** gives every field its button, also after the page was drawn anew; a recording moves along with its field */
  function dress() {
    planned = false; if (!on()) return;
    for (const f of document.querySelectorAll(FIELDS)) if (wanted(f) && !buttons.has(f)) {
      const b = document.createElement('button'), name = `--mic-${++n}`; b.type = 'button'; b.append(icon()); f.style.setProperty('anchor-name', name); b.style.setProperty('position-anchor', name); f.classList.add('spoken'); buttons.set(f, b);
      b.addEventListener('mousedown', e => e.preventDefault()); b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); if (now?.field === f && now.state === 'records') end(); else begin(f); }); f.after(b); paint(f);
    }
    if (now && !now.field.isConnected) { const k = now.field.dataset.key, twin = k && [...document.querySelectorAll('[data-key]')].find(x => x.dataset.key === k && buttons.has(x)); if (twin) { now.field = twin; paint(twin); } else if (now.state !== 'works') discard(tr`Die Aufnahme ist beendet, weil das Textfeld nicht mehr da ist.`); }
  }
  new MutationObserver(() => { if (!planned) { planned = true; queueMicrotask(dress); } }).observe(document.body, { childList: true, subtree: true });
  addEventListener('keydown', e => { if (e.key === 'Escape' && now?.state === 'records') { e.preventDefault(); e.stopPropagation(); discard(); toast(tr`Aufnahme verworfen.`); } }, true); addEventListener('pagehide', () => discard());
  return { busy: () => !!now };
}
