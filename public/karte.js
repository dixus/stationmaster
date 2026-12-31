// The map of the memory: balls in a room that turns; they can be pulled and swing back on their lines. Two pictures: projects and people, with a line where a person comes up in a project,
// and the cloud of topics, which goes one step deeper with every click.
import { tr } from './sprache.js';
/** live: the points that count → the marks, the lines, and who of a point is a person on the map (people, and who it is up to when that is one of them) */
export function graph(live) {
  const names = new Set(live.flatMap(f => f.people)), of = f => [...new Set([...f.people, f.who])].filter(p => names.has(p)), nodes = new Map(), links = new Map();
  const node = (kind, name) => { const key = `${kind}:${name}`; if (!nodes.has(key)) nodes.set(key, { key, kind, name, n: 0, open: 0 }); return nodes.get(key); }, count = (x, f) => { x.n++; if (f.art === 'frage') x.open++; };
  for (const f of live) { const a = node('projekt', f.place); count(a, f); for (const p of of(f)) { const b = node('person', p), k = `${a.key}|${b.key}`; count(b, f); links.set(k, { a: a.key, b: b.key, n: (links.get(k)?.n ?? 0) + 1 }); } }
  return { names, nodes: [...nodes.values()].sort((x, y) => y.n - x.n || (x.key < y.key ? -1 : 1)), links: [...links.values()] };
}

export const MOST = 30;
const GOLD = 2.39996, FLAT = 0.55, clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/** how big a ball is: a project or topic, a person, or a single point. side: it only stands beside what the picture is about */
export const size = n => (n.kind === 'punkt' ? 6 : n.kind === 'person' ? 6 + Math.sqrt(n.n) * 1.5 : (7 + Math.sqrt(n.n) * 1.9) * (n.side ? 0.6 : 1));
/** the picture of projects and people: the biggest marks and the lines between them */
export function net(g) { const nodes = g.nodes.slice(0, MOST), there = new Set(nodes.map(n => n.key)); return { set: 'netz', nodes, links: g.links.filter(l => there.has(l.a) && there.has(l.b)) }; }
/** scope: { path: the topic we are in, by: { kind, name } the project or person it is narrowed to }. Does the point belong to it? */
export const within = (f, { path = [], by = null }) => (!by || (by.kind === 'projekt' ? f.place === by.name : f.people.includes(by.name) || f.who === by.name)) && path.every((p, i) => f.topic[i] === p);
/** the cloud one step below the scope: its topics, sized by their points. At the very top the projects stand around them, with a line where a topic comes up in a project;
 *  further down everything hangs on the mark we came through (hub), and where no topics are left, the points themselves do. kinds: { art: name }, in the order of their colours
 *  → { set, nodes, links, list: the points of the scope, topics: all below, loose: points that stop here } */
export function cloud(live, scope, kinds = {}) {
  const { path = [], by = null } = scope, list = live.filter(f => within(f, scope)), at = path.length, sub = new Map(), places = new Map(), lines = new Map(), loose = [], order = Object.keys(kinds), open = l => l.filter(f => f.art === 'frage').length;
  const mark = (map, kind, name, f) => { const x = map.get(name) ?? { key: `${kind}:${name}`, kind, name, n: 0, open: 0 }; x.n++; if (f.art === 'frage') x.open++; map.set(name, x); return x; };
  for (const f of list) { const name = f.topic[at]; if (!name) { loose.push(f); continue; } const t = mark(sub, 'thema', name, f); if (!at && !by) { const p = mark(places, 'projekt', f.place, f), k = (p.side = true) && `${t.key}|${p.key}`; lines.set(k, { a: t.key, b: p.key, n: (lines.get(k)?.n ?? 0) + 1, far: 190, k: 0.003 }); } }
  const big = map => [...map.values()].sort((x, y) => y.n - x.n || (x.key < y.key ? -1 : 1)), topics = big(sub), set = JSON.stringify([path, by?.kind ?? '', by?.name ?? '']), more = { set, list, topics, loose };
  if (at || by) { const hub = { key: 'hub', kind: at ? 'thema' : by.kind, name: at ? path[at - 1] : by.name, n: list.length, open: open(list), hub: true }, below = topics.length ? topics.slice(0, MOST - 1) : list.slice(0, MOST - 1).map(f => ({ key: `punkt:${f.id}`, kind: 'punkt', id: f.id, name: f.text, n: 1, open: 0, tone: order.indexOf(f.art) })); return { ...more, nodes: [hub, ...below], links: below.map(n => ({ a: 'hub', b: n.key, n: topics.length ? n.n : 0 })) }; }
  // (a thin line says little and there would be very many: only where a project has a real share of a topic. Long, soft lines, or the many of them pull everything into one lump)
  const t = topics.slice(0, 18), p = big(places).slice(0, MOST - t.length), there = new Map([...t, ...p].map(n => [n.key, n]));
  return { ...more, nodes: [...there.values()].sort((x, y) => y.n - x.n || (x.key < y.key ? -1 : 1)), links: [...lines.values()].filter(l => there.has(l.a) && there.has(l.b) && l.n >= Math.max(2, there.get(l.a).n * 0.08)) };
}
/** direction i of n, spread evenly over a ball */
export const around = (i, n) => { const y = n > 1 ? 1 - 2 * (i + 0.5) / n : 0, s = Math.sqrt(1 - y * y), a = i * GOLD; return [Math.cos(a) * s, y, Math.sin(a) * s]; };
/** where each ball starts, without chance: the biggest in the middle, the room wider than high so it fills a wide sheet at every turn. → bodies { ...node, r, x, y, z, vx, vy, vz, g } */
export function seed(nodes) { return nodes.map((n, i) => { const [x, y, z] = around(i, nodes.length), d = 100 * Math.cbrt(i); return { ...n, r: size(n), x: x * d, y: y * d * FLAT, z: z * d, vx: 0, vy: 0, vz: 0, g: 0 }; }); }
/** one beat: balls push each other away, lines pull like springs, everything leans to the middle. The held ball stays where the hand is. → how much still moves */
export function step(bodies, links, by, held = null) {
  for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
    const a = bodies[i], b = bodies[j]; let dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z; if (!dx && !dy && !dz) { dx = 0.1 * (i + 1); dz = 0.1 * (j + 1); }
    const d = Math.hypot(dx, dy, dz), room = a.r + b.r + (a.kind === 'punkt' || b.kind === 'punkt' ? 22 : 50), f = (Math.min(2, 5000 / (d * d)) + (d < room ? (room - d) * 0.12 : 0)) / d;
    a.vx -= dx * f; a.vy -= dy * f; a.vz -= dz * f; b.vx += dx * f; b.vy += dy * f; b.vz += dz * f;
  }
  for (const l of links) { const a = by.get(l.a), b = by.get(l.b), dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 1, f = (d - (a.r + b.r + (l.far ?? 110))) * (l.k ?? 0.01) / d; a.vx += dx * f; a.vy += dy * f; a.vz += dz * f; b.vx -= dx * f; b.vy -= dy * f; b.vz -= dz * f; }
  let moved = 0;
  for (const b of bodies) {
    if (b === held) { b.vx = b.vy = b.vz = 0; continue; }
    b.vx -= b.x * 0.0035; b.vy -= b.y * 0.0035 / FLAT / FLAT; b.vz -= b.z * 0.0035;
    b.vx = clamp(b.vx * 0.84, -24, 24); b.vy = clamp(b.vy * 0.84, -24, 24); b.vz = clamp(b.vz * 0.84, -24, 24); b.x += b.vx; b.y += b.vy; b.z += b.vz; moved += b.vx * b.vx + b.vy * b.vy + b.vz * b.vz;
  }
  return moved;
}
/** lets the balls come to rest before the first look, so nothing flies about */
export function settle(bodies, links, rounds = 900) { const by = new Map(bodies.map(b => [b.key, b])); for (let i = 0; i < rounds; i++) step(bodies, links, by); return bodies; }
/** a place in the room → where it is seen. cam: { yaw, pitch, zoom, far, tall: the room lies on its side, for a sheet higher than wide }. → { x, y (from the middle of the sheet), z (towards the eye), s (how big one step looks there) } */
export function view(p, cam) {
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), x = p.x * cy + p.z * sy, z1 = p.z * cy - p.x * sy, y = p.y * cp - z1 * sp, z = z1 * cp + p.y * sp, s = cam.far / Math.max(120, cam.far - z) * cam.zoom;
  return cam.tall ? { x: -y * s, y: x * s, z, s } : { x: x * s, y: y * s, z, s };
}
/** the way back: a move on the sheet, at a place seen with s → the move in the room, without changing how far away it is */
export function unview(dx, dy, s, cam) { const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), x = (cam.tall ? dy : dx) / s, y = (cam.tall ? -dx : dy) / s, z1 = -y * sp; return [x * cy - z1 * sy, y * cp, z1 * cy + x * sy]; }

const short = (s, n = 26) => (s.length > n ? `${s.slice(0, n - 1)}…` : s), said = b => (b.kind === 'punkt' ? b.name.slice(0, 300) : `${b.name}: ${b.n === 1 ? tr`ein Punkt` : tr`${b.n} Punkte`}${b.open ? tr`, davon ${b.open === 1 ? tr`eine offene Frage§Satz` : tr`${b.open} offene Fragen`}` : ''}`);
/** The room on the page, made once and kept over every redraw. pick(ball): a ball was clicked; open(ball): a double click; hold(on): a hand is on it, the page must not be drawn anew.
 *  Names only ever become text on the canvas. → { el, show(g, lit) }: g { set, nodes, links } as net() and cloud() make it; another set flies in anew. lit: the key of the ball that is chosen */
export function space({ pick, open, hold = () => {} }) {
  const el = document.createElement('canvas'), c = el.getContext('2d'), cam = { yaw: 0.5, pitch: -0.3, zoom: 1, far: 900 }, calm = matchMedia('(prefers-reduced-motion: reduce)'), spin = { x: 0, y: 0 }, reach = { x: 300, y: 200 };
  el.className = 'space'; el.setAttribute('role', 'img'); el.setAttribute('aria-label', tr`Themen, Projekte und Personen als Kugeln im Raum. Dasselbe steht unter „Als Liste“.`);
  let bodies = [], links = [], by = new Map(), near = new Map(), chosen = null, ink = null, seen = [], fit = 1, most = 1, set = null, hot = null, held = null, press = null, running = false, still = 0, drift = 1500, burst = 1;
  const wake = () => { still = 0; if (!running) { running = true; requestAnimationFrame(frame); } }, scale = () => fit * (0.2 + 0.8 * burst);
  const read = () => { const s = getComputedStyle(el), v = k => s.getPropertyValue(k).trim(); ink = { projekt: v('--project'), person: v('--person'), thema: v('--topic'), ink: v('--ink'), muted: v('--muted'), surface: v('--surface'), tones: [0, 1, 2, 3].map(i => v('--s' + i)), font: s.fontFamily }; };

  function show(g, lit = null) {
    const fresh = g.set !== set, old = fresh ? new Map() : by;
    bodies = seed(g.nodes).map(b => { const o = old.get(b.key); return o ? Object.assign(o, { n: b.n, open: b.open, r: b.r, name: b.name }) : b; }); links = g.links.map(l => ({ ...l })); most = Math.max(1, ...links.map(l => l.n)); by = new Map(bodies.map(b => [b.key, b])); chosen = lit;
    // (another picture: it comes to rest unseen and then flies in from the middle)
    if (fresh) { settle(bodies, links); if (set !== null && !calm.matches) burst = 0; set = g.set; hot = held = press = null; el.title = ''; reach.x = Math.max(120, ...bodies.map(b => Math.hypot(b.x, b.z) + b.r)) * 1.08; reach.y = Math.max(80, ...bodies.map(b => Math.abs(b.y) + b.r)) * 1.2; }
    near = new Map(bodies.map(b => [b.key, new Set()])); for (const l of links) { near.get(l.a).add(l.b); near.get(l.b).add(l.a); }
    if (hot && by.get(hot.key) !== hot) hot = null; if (held && by.get(held.key) !== held) held = press = null; ink = null; wake(); return el;
  }

  function draw(w, h) {
    const d = devicePixelRatio || 1, k = scale(); c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h); c.textAlign = 'center'; c.lineJoin = c.lineCap = 'round';
    seen = bodies.map(b => { const v = view(b, cam); return { b, x: w / 2 + v.x * k, y: h / 2 + v.y * k, s: v.s * k, z: v.z }; }).sort((a, b) => a.z - b.z);
    const at = new Map(seen.map(p => [p.b.key, p])), main = hot && !hot.hub ? hot : null, lit = main && new Set([main.key, ...near.get(main.key)]), fog = z => (0.42 + 0.58 * clamp((z + reach.x) / (2 * reach.x), 0, 1)) * Math.min(1, burst * 1.4); let moving = false;
    for (const l of links) { const a = at.get(l.a), b = at.get(l.b), on = main && (l.a === main.key || l.b === main.key); c.globalAlpha = (on ? 0.95 : lit ? 0.13 : 0.42) * fog((a.z + b.z) / 2); c.strokeStyle = on ? ink.ink : ink.muted; c.lineWidth = (1 + 3 * l.n / most) * Math.min(1.5, (a.s + b.s) / 2); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); }
    for (const p of seen) {
      const b = p.b, on = !lit || lit.has(b.key), picked = b.hub || b.key === chosen, want = b === hot ? 1 : picked ? 0.5 : 0; if (Math.abs(want - b.g) > 0.01) { b.g += (want - b.g) * 0.22; moving = true; } else b.g = want;
      const r = p.r = b.r * p.s * (1 + 0.16 * b.g) * (b === held ? 0.9 : 1), a = (on ? 1 : 0.35) * fog(p.z), x = p.x, y = p.y;
      c.globalAlpha = a; c.beginPath(); if (b.kind === 'person') c.roundRect(x - r, y - r, 2 * r, 2 * r, r * 0.3); else c.arc(x, y, r, 0, 2 * Math.PI);
      c.fillStyle = (b.kind === 'punkt' ? ink.tones[b.tone] : ink[b.kind]) || ink.muted; c.shadowColor = c.fillStyle; c.shadowBlur = 22 * b.g; c.fill(); c.shadowBlur = 0;
      const light = c.createRadialGradient(x - r * 0.38, y - r * 0.42, r * 0.05, x, y, r * 1.08); light.addColorStop(0, 'rgba(255,255,255,.6)'); light.addColorStop(0.42, 'rgba(255,255,255,.04)'); light.addColorStop(1, 'rgba(0,0,0,.38)'); c.fillStyle = light; c.fill();
      if (picked || b === hot) { c.strokeStyle = ink.ink; c.lineWidth = 2; c.stroke(); }
      // (a topic wears a ring, so that it is not told from a project by its colour alone)
      if (b.kind === 'thema') { c.beginPath(); c.arc(x, y, r + 3.5, 0, 2 * Math.PI); c.strokeStyle = ink.thema; c.lineWidth = 1.2; c.stroke(); }
      p.a = a; p.first = b === hot || picked ? 2 : lit?.has(b.key) ? 1 : 0;
    }
    // (names last, over all balls. Where two would lie on each other, the bigger mark keeps its name; the other one fades until the room is turned)
    const taken = [], text = (s, x, y, px, colour) => { c.font = `${px}px ${ink.font}`; c.lineWidth = 4; c.strokeStyle = ink.surface; c.strokeText(s, x, y); c.fillStyle = colour; c.fillText(s, x, y); };
    for (const p of [...seen].sort((a, b) => b.first - a.first || b.b.n - a.b.n || b.z - a.z)) {
      const b = p.b, name = short(b.name), note = b.kind === 'punkt' ? '' : `${b.n}${b.open ? tr` · ${b.open} offen` : ''}`; if (b.said !== name) { c.font = `12px ${ink.font}`; b.wide = c.measureText(name).width + 10; b.said = name; }
      const box = { x: p.x - b.wide / 2, y: p.y + p.r + (b.kind === 'thema' ? 5 : 2), w: b.wide, h: note ? 32 : 17 }, free = p.first === 2 || !taken.some(t => box.x < t.x + t.w && t.x < box.x + box.w && box.y < t.y + t.h && t.y < box.y + box.h), want = free ? 1 : 0; if (free) taken.push(box);
      b.ink ??= want; if (Math.abs(want - b.ink) > 0.02) { b.ink += (want - b.ink) * 0.2; moving = true; } else b.ink = want; if (b.ink < 0.03) continue;
      c.globalAlpha = p.a * b.ink; text(name, p.x, box.y + 13, 12, ink.ink); if (note) text(note, p.x, box.y + 27, 11, ink.muted);
    }
    c.globalAlpha = 1; return moving;
  }

  function frame() {
    const w = el.clientWidth, h = el.clientHeight, d = devicePixelRatio || 1; if (!el.isConnected || !w || !h) { running = false; return; }
    if (el.width !== Math.round(w * d) || el.height !== Math.round(h * d)) { el.width = Math.round(w * d); el.height = Math.round(h * d); } if (!ink) read();
    cam.tall = h > w * 1.1; const [long, cross] = cam.tall ? [h / 2 - 36, w / 2 - 60] : [w / 2 - 60, h / 2 - 36]; fit = Math.max(0.2, Math.min(long / reach.x, cross / (reach.y * Math.cos(cam.pitch) + reach.x * Math.abs(Math.sin(cam.pitch)) * 0.8)));
    // (a slow turn at first shows that this is a room; it ends at the first touch, and never starts for who wants no motion)
    const turning = drift > 0 && !calm.matches && !hot, flying = burst < 1; if (turning) { drift--; cam.yaw += 0.0016 * Math.min(1, drift / 120); } if (flying) burst = Math.min(1, burst + (1 - burst) * 0.11 + 0.004);
    if (!press) { cam.yaw += spin.x; cam.pitch = clamp(cam.pitch + spin.y, -1.1, 1.1); spin.x *= 0.94; spin.y *= 0.94; }
    const moved = step(bodies, links, by, held), moving = draw(w, h); still = turning || flying || press || moving || moved > 0.05 || Math.abs(spin.x) + Math.abs(spin.y) > 0.0004 ? 0 : still + 1;
    if (still > 20) running = false; else requestAnimationFrame(frame);
  }

  const where = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, hit = (x, y) => seen.findLast(p => Math.hypot(x - p.x, y - p.y) <= Math.max(10, p.r + 2))?.b ?? null;
  const point = b => { if (b === hot) return; hot = b; el.style.cursor = b ? 'pointer' : 'grab'; el.title = b ? said(b) : ''; wake(); };
  el.addEventListener('pointerdown', e => { if (e.button) return; const [x, y] = where(e), b = hit(x, y); el.setPointerCapture(e.pointerId); press = { x, y, x0: x, y0: y, b, moved: false }; held = b; drift = 0; spin.x = spin.y = 0; el.style.cursor = 'grabbing'; hold(true); wake(); });
  el.addEventListener('pointermove', e => {
    const [x, y] = where(e); if (!press) { point(hit(x, y)); return; } const dx = x - press.x, dy = y - press.y; if (!press.moved && Math.hypot(x - press.x0, y - press.y0) < 4) return; press.moved = true; press.x = x; press.y = y;
    if (held) { const [mx, my, mz] = unview(dx, dy, view(held, cam).s * scale(), cam); held.x += mx; held.y += my; held.z += mz; } else { spin.x = (cam.tall ? dy : dx) * 0.006; spin.y = (cam.tall ? dx : -dy) * 0.006; cam.yaw += spin.x; cam.pitch = clamp(cam.pitch + spin.y, -1.1, 1.1); } wake();
  });
  const let_go = e => { const p = press; if (p) hold(false); press = held = null; el.style.cursor = hot ? 'pointer' : 'grab'; wake(); if (!p?.b || p.moved || e.type !== 'pointerup') return; navigator.vibrate?.(8); pick(p.b); };
  el.addEventListener('pointerup', let_go); el.addEventListener('pointercancel', let_go); el.addEventListener('lostpointercapture', let_go); el.addEventListener('pointerleave', () => { if (!press) point(null); });
  el.addEventListener('dblclick', e => { const b = hit(...where(e)); if (b) open(b); });
  // (the wheel belongs to the page; with Ctrl, or two fingers pinching, it comes closer)
  el.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); cam.zoom = clamp(cam.zoom * Math.exp(-e.deltaY * 0.004), 0.6, 3); wake(); }, { passive: false });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { ink = null; wake(); }); new ResizeObserver(wake).observe(el);
  return { el, show };
}
