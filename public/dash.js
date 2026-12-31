// The dashboard: the gist of every view on one screen, and it moves. Runs inside the page of Stationmaster and alone on a paired telephone.
// It only reads /api/dash. Text from agents and sessions is only ever set as text.
import { figure } from './claude.js';
import { tr, LOCALE, COMMA } from './sprache.js';

const SPAN = 5 * 60000, GAP = 25000, JOIN = 70000, HOUR = 3600000; // (GAP: older than this is not the newest value any more; JOIN: points further apart are not joined by a line)
const WORD = { good: 'ok', healed: 'ok', problem: tr`Fehler`, none: tr`leer`, you: tr`du`, empty: tr`nichts`, running: tr`läuft` }, SIGN = { halt: '×', warn: '!', off: '–', none: '–' };

function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.'), el = document.createElement(name || 'div'); if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props)) { if (v == null || v === false) continue; if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'style') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x); else el.setAttribute(k, v === true ? '' : v); }
  el.append(...kids.flat(9).filter(k => k != null && k !== false)); return el;
}
const two = n => String(n).padStart(2, '0'), clock = t => new Date(t).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
const hms = ms => { const x = Math.max(0, Math.floor(ms / 1000)), hours = Math.floor(x / 3600); return `${hours ? hours + ':' : ''}${two(Math.floor(x / 60) % 60)}:${two(x % 60)}`; };
const gb = b => (b / 2 ** 30).toFixed(1).replace('.', COMMA), day = t => new Date(t).toLocaleDateString('sv-SE'), still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** draws a part anew only when what it shows has changed, so that what moves is not started over every two seconds */
const fill = (el, value, make) => { const print = JSON.stringify(value); if (el.print === print) return; el.print = print; el.replaceChildren(...[make()].flat(9).filter(Boolean)); };
/** a number that runs to its new value */
function roll(el, to, unit = '') {
  const from = el.shown ?? to; el.shown = to; cancelAnimationFrame(el.rolling); if (to == null) { el.textContent = '–'; return; } if (from == null || from === to || still()) { el.textContent = Math.round(to) + unit; return; }
  const start = performance.now(), step = t => { const k = Math.min(1, (t - start) / 600), e = 1 - (1 - k) ** 3; el.textContent = Math.round(from + (to - from) * e) + unit; if (k < 1) el.rolling = requestAnimationFrame(step); }; el.rolling = requestAnimationFrame(step);
}

/** one measure of the computer: its number, and the last five minutes as a small curve that time runs through (key: which value of a point; without one, a bar) */
function meter(name, colour, key) {
  const canvas = key && h('canvas', { 'aria-hidden': 'true' }), bar = h('i'), value = h('b', {}, '–'), el = h('div.d-meter', { style: { '--c': colour } }, h('span', {}, name), value, canvas || h('div.d-bar', {}, bar)), ctx = canvas?.getContext('2d');
  let points = [], w = 0, ht = 0, ink = '', head = null;
  if (canvas) new ResizeObserver(() => { const r = canvas.getBoundingClientRect(), d = devicePixelRatio || 1; w = r.width; ht = r.height; canvas.width = Math.round(w * d); canvas.height = Math.round(ht * d); ctx.setTransform(d, 0, 0, d, 0, 0); }).observe(canvas);
  return { el,
    set(v, text, list) { el.hidden = v === undefined; roll(value, v ?? null, ' %'); el.classList.toggle('hot', v >= 90); el.title = [name, v == null ? null : `${Math.round(v)} %`, v >= 90 && 'hoch', text].filter(Boolean).join(' · '); bar.style.width = Math.min(100, v ?? 0) + '%'; if (canvas) { points = list.filter(p => p[key] != null); ink = getComputedStyle(canvas).color; } },
    frame(n) {
      if (!canvas || !w) return; ctx.clearRect(0, 0, w, ht); const list = points.filter(p => p.t >= n - SPAN - GAP && p.t <= n); if (!list.length) return;
      const X = t => w - 4 - (w - 4) * ((n - t) / SPAN), Y = v => 3 + (ht - 6) * (1 - Math.min(100, v) / 100), last = list.at(-1), fresh = n - last.t < GAP; head = head == null || still() ? last[key] : head + (last[key] - head) * 0.1;
      ctx.beginPath(); let before = null, first = null; for (const p of list) { if (before == null || p.t - before > JOIN) { ctx.moveTo(X(p.t), Y(p[key])); first ??= X(p.t); } else ctx.lineTo(X(p.t), Y(p[key])); before = p.t; } if (fresh) ctx.lineTo(X(n), Y(head));
      ctx.strokeStyle = ink; ctx.lineWidth = 1.5; ctx.lineJoin = ctx.lineCap = 'round'; ctx.stroke(); ctx.lineTo(X(fresh ? n : last.t), ht); ctx.lineTo(first, ht); ctx.globalAlpha = 0.14; ctx.fillStyle = ink; ctx.fill(); ctx.globalAlpha = 1;
      if (fresh) { ctx.beginPath(); ctx.arc(X(n), Y(head), 2.5, 0, 7); ctx.fill(); }
    } };
}
/** how much of an hour an agent ran: four steps of one colour */
const level = min => (min <= 0 ? 0 : min < 5 ? 1 : min < 20 ? 2 : min < 45 ? 3 : 4);
/** the first letters of a group, to tell the brands apart in little room */
const letters = name => { const w = String(name ?? '').split(/\s+/).filter(Boolean); return w.length > 1 ? w.map(x => x[0]).join('').slice(0, 3) : (w[0] ?? '').slice(0, 2); };
const dayName = (t, n) => (day(t) === day(n) ? '' : new Date(t).toLocaleDateString(LOCALE, { weekday: 'short' }).replace('.', '') + ' ');

/** links: tiles and names lead into the views, and posts show their picture (not on a telephone, which has only this page). → { el, start, stop, now } */
export function dashboard({ links = true, api = '/api/dash', gone = () => {} } = {}) {
  const to = href => (links ? href : null), orb = h('i.d-orb'), head = h('h1.headline');
  const meters = { cpu: meter('CPU', 'var(--s0)', 'cpu'), gpu: meter('GPU', 'var(--s1)', 'gpu'), ram: meter('RAM', 'var(--s2)', 'ram'), mem: meter('VRAM', 'var(--muted)') };
  const runs = h('div.d-runs'), agentsNote = h('span.d-count'), key = h('span.d-key', { 'aria-hidden': 'true' }, h('i.l1'), h('i.l2'), h('i.l3'), h('i.l4'), tr`min je h`, h('i.bad'), tr`Fehler`), rows = h('div.d-rows'), tip = h('div.d-tip', { hidden: true }), heat = h('div.d-heat', {}, rows, tip), talks = h('div.d-talks'), counts = h('div.d-counts'), limits = h('div.d-limits'), tiles = h('div.d-tiles'), posts = h('div.d-posts'), postsNote = h('span.d-count'), news = h('ol.d-news');
  const title = (text, href, ...more) => h('header', {}, h('h2', {}, to(href) ? h('a', { href }, text) : text), more);
  const el = h('div.dash', {},
    h('div.d-hero', {}, orb, head, h('div.d-meters', { 'aria-label': tr`Rechner, letzte 5 Minuten` }, Object.values(meters).map(m => m.el))),
    tiles,
    h('div.d-main', {},
      h('section.d-card', {}, title(tr`Agenten`, '#/leitstand', agentsNote, key), runs, heat),
      h('section.d-card', {}, title('Claude Code', '#/claude'), counts, talks, limits),
      h('div.d-side', {}, h('section.d-card', {}, title(tr`Beiträge`, '#/beitraege', postsNote), posts), h('section.d-card', {}, title(tr`Zuletzt`, '#/log'), news))));
  let offset = 0, timer = null, raf = null, on = false, last = 0, failed = 0, map = null; const now = () => Date.now() + offset;
  // (what a square of the heatmap means, said in words where the pointer or the finger is)
  heat.addEventListener('pointermove', e => { const cell = e.target.closest?.('.d-cells i'), row = cell && map?.rows[Number(cell.parentElement.dataset.row)]; if (!row) { tip.hidden = true; return; }
    const i = [...cell.parentElement.children].indexOf(cell), from = map.from + i * HOUR, min = row.min[i]; tip.textContent = tr`${row.name} · ${dayName(from, now())}${new Date(from).getHours()}–${new Date(from + HOUR).getHours()} Uhr · ${min ? (min >= 60 ? tr`die ganze Stunde` : `${min} min`) : tr`nicht gelaufen`}${row.bad.includes(i) ? tr` · Fehler` : ''}`; tip.hidden = false;
    const box = heat.getBoundingClientRect(), c = cell.getBoundingClientRect(); tip.style.left = Math.max(0, Math.min(box.width - tip.offsetWidth, c.left - box.left - tip.offsetWidth / 2)) + 'px'; tip.style.top = c.top - box.top - tip.offsetHeight - 6 + 'px'; });
  for (const ev of ['pointerleave', 'pointercancel']) heat.addEventListener(ev, () => { tip.hidden = true; });

  function show(d) {
    offset = d.now - Date.now(); orb.className = 'd-orb ' + d.level; head.textContent = d.headline;
    const m = d.machine; if (m) { meters.cpu.set(m.cpu, tr`alle Kerne`, m.points); meters.ram.set(m.ram, tr`${gb(m.ramUsed)} von ${gb(m.ramAll)} GB`, m.points); meters.gpu.set(m.gpu ? m.gpu.load : undefined, m.gpu && [m.gpu.name, m.gpu.temp != null && `${Math.round(m.gpu.temp)} °C`, m.gpu.watt != null && `${Math.round(m.gpu.watt)} W`].filter(Boolean).join(' · '), m.points); meters.mem.set(m.gpu?.mem ?? undefined, tr`Speicher der Grafikkarte`); }
    const a = d.agents; agentsNote.textContent = tr`${a.running.length}/${a.all} laufen${a.card ? ` · GPU: ${a.card}` : ''}`;
    fill(runs, a.running, () => a.running.map(r => h('article.d-run', { title: [r.step, r.text].filter(Boolean).join(': ') }, h(to('x') ? 'a' : 'b', { href: to(`#/agent/${r.id}`) }, h('small', {}, letters(r.group)), r.name),
      r.at ? h('div.d-steps', { role: 'img', 'aria-label': tr`Schritt ${r.at} von ${r.of}${r.step ? ': ' + r.step : ''}` }, Array.from({ length: r.of }, (_, i) => h(`i${i + 1 < r.at ? '.done' : i + 1 === r.at ? '.at' : ''}`))) : h('span.d-say', {}, r.text),
      h('time', { 'data-run': r.since }, hms(now() - r.since)))));
    map = a.heat; const start = new Date(map.from).getHours(), mark = i => (start + i) % 6 === 0;
    fill(rows, [a.heat, links], () => [a.heat.rows.map((r, n) => h(`${to('x') ? 'a' : 'div'}.d-row${n && a.heat.rows[n - 1].group !== r.group ? '.gap' : ''}`, { href: to(`#/agent/${r.id}`), 'aria-label': tr`${r.name} (${r.group}): ${r.text}. In den letzten 24 Stunden ${r.min.filter(Boolean).length} Stunden mit Läufen${r.bad.length ? tr`, ${r.bad.length} mit Fehler` : ''}.` },
      h(`span.d-name.k-${r.kind}`, { title: `${r.name} (${r.group}): ${r.text}` }, h('small', { 'aria-hidden': 'true' }, !n || a.heat.rows[n - 1].group !== r.group ? letters(r.group) : ''), h('i', { 'aria-hidden': 'true' }, SIGN[r.kind] ?? ''), r.name),
      h('span.d-cells', { 'data-row': n, 'aria-hidden': 'true' }, r.min.map((v, i) => h(`i.l${level(v)}${r.bad.includes(i) ? '.bad' : ''}${mark(i) ? '.mark' : ''}`))),
      h('time', {}, r.next ? dayName(r.next, d.now) + clock(r.next) : ''))),
      h('div.d-row.d-axis', { 'aria-hidden': 'true' }, h('span'), h('span.d-cells', {}, a.heat.rows[0]?.min.map((_, i) => h('i', {}, mark(i) ? two((start + i) % 24) : '')) ?? []), h('time', {}, tr`nächster`))]);
    const c = d.claude;
    fill(counts, c && [c.working, c.waiting, c.quiet, c.helpers, c.jobs], () => (c ? [['work', c.working, tr`arbeiten`], ['wait', c.waiting, tr`warten`], ['quiet', c.quiet, tr`ruhig`], ['help', c.helpers, tr`Unteragenten`], ['job', c.jobs, tr`Befehle`]].map(([k, n, name]) => h(`div.c-${k}${n ? '.on' : ''}`, {}, h('b', {}, String(n)), h('span', {}, name))) : null));
    fill(talks, c?.list ?? null, () => (!c ? h('p.empty-note', {}, tr`Die Sitzungen ließen sich nicht lesen.`) : c.list.map(x => h(`article.d-talk${x.waits ? '.waits' : ''}`, { title: `${x.name} (${x.project}): ${x.text}` }, figure(x.waits ? 'waiting' : 'busy', x.kind),
      h('div', {}, h('header', {}, h('b', {}, x.name), x.since && h('time', { 'data-run': x.since }, hms(now() - x.since))),
        h('p', {}, x.helpers > 0 && h('span.d-helpers', { role: 'img', 'aria-label': `${x.helpers} ${x.helpers === 1 ? tr`Unteragent` : tr`Unteragenten§klein`}` }, Array.from({ length: Math.min(6, x.helpers) }, () => figure('helper')), x.helpers > 6 && `+${x.helpers - 6}`), x.jobs > 0 && h('span.d-jobs', { title: `${x.jobs} ${x.jobs === 1 ? tr`Befehl läuft` : tr`Befehle laufen`}` }, `▸${x.jobs}`), h('span.d-say', {}, x.text)))))));
    fill(limits, [c?.limits, c?.old], () => (c?.limits.length ? [c.limits.map(l => h(`div.d-limit${l.tight ? '.tight' : ''}`, { title: tr`${l.name}: ${Math.round(l.used)} % verbraucht, neu ${dayName(l.reset, d.now)}${clock(l.reset)}${l.tight ? tr` · knapp` : ''}` }, h('span', {}, l.name), h('div', { role: 'img', 'aria-label': `${l.name}: ${Math.round(l.used)} %` }, h('i', { style: { width: Math.min(100, l.used) + '%' } })), h('b', {}, `${l.tight ? '▲ ' : ''}${Math.round(l.used)} %`))), c.old && h('p.dim', {}, tr`Die Limits sind nicht aktuell.`)] : null));
    fill(tiles, d.tiles, () => d.tiles.map(t => h(`${to('x') ? 'a' : 'div'}.d-tile${t.alert ? '.alert' : ''}`, { href: to(t.href), title: `${t.name}: ${t.value} ${t.label}. ${t.note}` }, h('span', {}, t.name, t.alert && h('em', {}, '!')), h('b', {}, String(t.value)), h('small', {}, t.label), t.part != null && h('div.d-part', {}, h('i', { style: { width: t.part + '%' } })))));
    const waiting = d.posts.filter(p => p.waits).length; postsNote.textContent = d.posts.length ? (waiting ? tr`${waiting} ${waiting === 1 ? tr`wartet` : tr`warten§Satz`} auf dich` : tr`alle freigegeben`) : '';
    fill(posts, [d.posts, day(d.now), links], () => (d.posts.length ? d.posts.map(p => { const when = p.waits ? tr`wartet auf dein Ja` : p.t <= d.now ? tr`ist fällig` : tr`geht ${dayName(p.t, d.now)}${clock(p.t)} online`;
      return h(`${to('x') ? 'a' : 'div'}.d-post${p.waits ? '.waits' : ''}`, { href: to('#/beitraege'), title: `${p.title} (${p.group}, ${p.format}) ${when}` },
        h('span.d-pic', {}, links && p.cover ? h('img', { src: p.cover, alt: '', loading: 'lazy' }) : h('b', { 'aria-hidden': 'true' }, p.format.slice(0, 1)), h('em', {}, letters(p.group)), p.waits && h('u', { 'aria-hidden': 'true' }, '?')),
        h('time', {}, p.waits ? tr`wartet§Kachel` : p.t <= d.now ? tr`fällig` : (dayName(p.t, d.now).trim() || clock(p.t)))); }) : h('p.empty-note', {}, tr`Kein Beitrag geplant.`)));
    fill(news, d.news, () => (d.news.length ? d.news.map(x => h('li.o-' + x.outcome, { title: `${x.who}: ${x.text}` }, h('time', {}, clock(x.t)), h('b', {}, WORD[x.outcome] ?? ''), h('div', {}, h('span.dim', {}, x.who), ' ', x.text, x.n > 1 && h('span.dim', {}, tr` (${x.n}-mal)`)))) : h('li.empty-note', {}, tr`In den letzten Tagen ist nichts gemeldet.`)));
  }
  async function ask() {
    clearTimeout(timer); if (!on) return;
    if (!document.hidden) try { const r = await fetch(api); if (r.status === 403) { on = false; return gone(await r.text()); } if (!r.ok) throw 0; show(await r.json()); failed = 0; el.classList.remove('lost'); } catch { if (++failed > 2) { el.classList.add('lost'); head.textContent = tr`Keine Verbindung zu Stationmaster.`; } }
    if (on) timer = setTimeout(ask, document.hidden ? 5000 : 2000);
  }
  /** the timers every second, the curves about thirty times a second, once a second for whoever wants less motion */
  function frame(t) {
    if (!on) return; raf = requestAnimationFrame(frame); if (document.hidden || t - last < (still() ? 1000 : 32)) return; const tick = Math.floor(t / 1000) !== Math.floor(last / 1000); last = t; for (const m of Object.values(meters)) m.frame(now());
    if (tick) for (const x of el.querySelectorAll('[data-run]')) x.textContent = hms(now() - Number(x.dataset.run));
  }
  return { el, now, start() { if (on) return; on = true; ask(); raf = requestAnimationFrame(frame); }, stop() { on = false; clearTimeout(timer); cancelAnimationFrame(raf); } };
}
