// The page. Text from logs and posts is only ever set as text, never as HTML.
import { claudeView } from './claude.js';
import { dashboard } from './dash.js';
import { dictation } from './diktat.js';
import { dayView } from './heute.js';
import { moduleView } from './module.js';
import { makerView } from './neu.js';
import { productView } from './produktiv.js';
import { tr, LOCALE, COMMA, MONTH } from './sprache.js';
// (a server that was not restarted since the watcher came does not know this file: the rest of the page must work all the same)
const { eyeView } = await import('./auge.js').catch(() => ({ eyeView: () => () => [tr`Der Wächter erscheint, sobald Stationmaster neu gestartet ist.`] }));
const $ = s => document.querySelector(s), main = $('#main'), tip = $('#tip'), dialog = $('#dialog'), MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const RANGES = { stunden: { name: tr`Stunden`, back: 3 * HOUR, ahead: 5 * HOUR }, tag: { name: tr`Tag`, back: 12 * HOUR, ahead: 20 * HOUR }, woche: { name: tr`Woche`, back: 3 * DAY, ahead: 4 * DAY, days: true }, weit: { name: tr`2 Wochen`, back: 3 * DAY, ahead: 14 * DAY, days: true } };
let busy = false;
let state = null, seen = '', range = RANGES[localStorage.range] ? localStorage.range : 'tag', offset = 0; const prompts = new Map();

function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.'), el = document.createElement(name || 'div'); if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props)) { if (v == null || v === false) continue; if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'style') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x); else if (k === 'tip') hint(el, v); else el.setAttribute(k, v === true ? '' : v); }
  el.append(...kids.flat(9).filter(k => k != null && k !== false)); return el;
}
const ICONS = { halt: 'M4 4l8 8M12 4l-8 8', warn: 'M8 2v7M8 12v2', good: 'M3 8.5l3.5 3.5L13 4.5', healed: 'M3 8.5l3.5 3.5L13 4.5', run: 'M5 3l7 5-7 5z', ready: '', off: 'M3 8h10', none: 'M3 8h10', empty: 'M6 8h4', claude: 'M8 1.5v13M1.5 8h13M3.4 3.4l9.2 9.2M12.6 3.4l-9.2 9.2', script: 'M2.5 4l4 4-4 4M8.5 12.5h5', you: 'M3 8.5l3.5 3.5L13 4.5', human: 'M8 8a3 3 0 100-6 3 3 0 000 6zM2.5 14.5c.5-3.500 2.500-4.500 5.500-4.500s5 1 5.500 4.500' };
function icon(name) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('aria-hidden', 'true'); for (const [k, v] of Object.entries({ d: ICONS[name] ?? '', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) p.setAttribute(k, v); s.append(p); return s; }
const lamp = (kind, label) => h('span.lamp.' + (kind === 'run' ? 'live' : kind), { role: 'img', 'aria-label': label ?? '' }, icon(kind));
const LAMP = { you: 'ready', good: 'good', problem: 'halt', none: 'warn', empty: 'off', running: 'run' }, WORD = { you: tr`Von dir`, good: tr`Erledigt`, problem: tr`Fehler`, none: tr`Kein Ergebnis`, empty: tr`Nichts zu tun`, running: tr`Läuft gerade` };

const clock = t => new Date(t).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' }), dayOf = t => new Date(t).toLocaleDateString('sv-SE'), now = () => Date.now() + offset;
/** a date that has passed means: at the next pass of the posting agent */
const goes = t => (t <= Date.now() ? tr`in Kürze` : when(t));
function when(t) {
  const d = dayOf(t), n = now(); if (d === dayOf(n)) return tr`heute ${clock(t)}`;
  const m = new Date(n); m.setDate(m.getDate() + 1); if (d === dayOf(m)) return tr`morgen ${clock(t)}`; m.setDate(m.getDate() - 2); if (d === dayOf(m)) return tr`gestern ${clock(t)}`;
  return `${new Date(t).toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: MONTH })} ${clock(t)}`;
}
const long = ms => (ms < 1000 ? tr`unter 1 s` : ms < MIN ? `${Math.round(ms / 1000)} s` : ms < HOUR ? `${Math.round(ms / MIN)} min` : `${Math.floor(ms / HOUR)} h ${Math.round((ms % HOUR) / MIN)} min`);
const many = (n, one, more) => `${n === 1 ? tr`ein` : n} ${n === 1 ? one : more}`, money = c => (c > 0 && c < 0.01 ? tr`unter 0,01 $` : tr`${c.toFixed(2).replace('.', COMMA)} $`), full = a => (a.group === tr`Ohne Steckbrief` ? a.name : `${a.name} (${a.group})`);

function hint(el, make) {
  const show = () => { const [title, ...rest] = [make()].flat(); tip.replaceChildren(h('b', {}, title), ...rest.map(r => h('div', {}, r))); tip.hidden = false; const r = el.getBoundingClientRect(), w = tip.offsetWidth, ht = tip.offsetHeight; tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px'; tip.style.top = (r.top - ht - 8 > 0 ? r.top - ht - 8 : r.bottom + 8) + 'px'; };
  const hide = () => { tip.hidden = true; }; el.addEventListener('mouseenter', show); el.addEventListener('focus', show); el.addEventListener('mouseleave', hide); el.addEventListener('blur', hide);
}
const allPosts = () => state.agents.flatMap(a => a.posts.map(p => ({ ...p, agent: a, ...(p.changed ? { planned: null, slot: p.planned } : {}) })));
/** needs the user's yes: a new draft, or one that was changed after the yes and so is not posted. (No date then: it does not go out.) */
const waits = p => p.state === 'wartet' || (p.state === 'freigegeben' && p.changed);
const link = (a, more = {}) => `#/agent/${a.id ?? a}${Object.keys(more).length ? '?' + new URLSearchParams(more) : ''}`;

/* ---------- doing things ---------- */
const toast = (text, bad) => { const t = $('#toast'); t.textContent = text; t.className = bad ? 'bad' : ''; t.hidden = false; clearTimeout(toast.timer); toast.timer = setTimeout(() => { t.hidden = true; }, bad ? 12000 : 5000); };
async function act(body) {
  const r = await fetch('/api/act', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Zentrale': state.key }, body: JSON.stringify(body) }), text = await r.text();
  if (!r.ok) throw new Error(text); return JSON.parse(text);
}
/** asks first, then does it; resolves to true if it worked */
function ask({ title, text, ok, danger, body, done }) {
  return new Promise(end => {
    const c = $('#confirm'), wrong = h('p.wrong', { role: 'alert' }), yes = h(`button.btn.main${danger ? '.danger' : ''}`, {}, ok); let worked = false;
    yes.onclick = async () => { yes.disabled = busy = true; yes.textContent = tr`Einen Moment …`; wrong.textContent = ''; try { await act(body); worked = true; await load(true); c.close(); toast(done ?? tr`Erledigt.`); } catch (e) { wrong.textContent = e.message; yes.disabled = false; yes.textContent = ok; } finally { busy = false; } };
    c.replaceChildren(h('h2', {}, title), h('p', {}, text), wrong, h('div.buttons', {}, h('button.btn', { onclick: () => c.close(), autofocus: true }, tr`Abbrechen`), yes)); c.onclose = () => { c.replaceChildren(); end(worked); }; c.showModal();
  });
}
const btn = (label, onclick, cls = '', key = label) => h('button.btn' + cls, { onclick, 'data-key': 'btn' + key }, label);
const setUp = a => btn(tr`Einrichten`, () => ask({ title: tr`${a.name} einrichten?`, text: tr`Es entsteht die Windows-Aufgabe „${a.taskName}“. Sie läuft ${a.setup}${a.setup === tr`nur von Hand` ? '' : tr`, auch wenn Stationmaster zu ist`}. ${a.purpose}`, ok: tr`Einrichten`, body: { do: 'setup', agent: a.id }, done: tr`${a.name} ist eingerichtet.` }), '.main', 'setup' + a.id);
function controls(a) {
  const run = a.runs.some(r => r.running); if (!a.hasTask) return a.own ? h('div.buttons', {}, ownButtons(a)) : a.setup ? h('div.buttons', {}, setUp(a)) : null;
  return h('div.buttons', {},
    !a.paused && !a.idle && !run && btn(tr`Jetzt starten`, () => ask({ title: tr`${a.name} jetzt starten?`, text: a.startNote || (a.own ? tr`Claude arbeitet den Auftrag sofort ab.` : tr`Die Windows-Aufgabe startet sofort.`), ok: tr`Starten`, body: { do: 'start', agent: a.id }, done: tr`${a.name} ist gestartet.` })),
    a.paused ? btn(tr`Fortsetzen`, () => ask({ title: tr`${a.name} fortsetzen?`, text: tr`Der Agent läuft dann wieder ${a.schedule}.`, ok: tr`Fortsetzen`, body: { do: 'resume', agent: a.id }, done: tr`${a.name} läuft wieder nach Plan.` }), '.main') : btn(tr`Pausieren`, () => ask({ title: tr`${a.name} pausieren?`, text: tr`Er startet nicht mehr, bis du ihn fortsetzt.${run ? tr` Der laufende Lauf geht noch zu Ende.` : ''}`, ok: tr`Pausieren`, body: { do: 'pause', agent: a.id }, done: tr`${a.name} ist pausiert.` })), a.own && ownButtons(a));
}
const ownButtons = a => [h('a.btn', { href: `#/neu/${a.id}` }, tr`Bearbeiten`), btn(tr`Löschen`, async () => { if (await ask({ title: tr`${a.name} löschen?`, text: tr`Die Windows-Aufgabe wird entfernt. Auftrag und Steckbrief wandern in den Papierkorb unter daten/papierkorb.`, ok: tr`Löschen`, danger: true, body: { do: 'remove', agent: a.id }, done: tr`${a.name} ist gelöscht.` })) location.hash = '#/leitstand'; })];
const raise = () => { const { limit, more } = state.costs; return btn(tr`${more} $ mehr erlauben`, () => ask({ title: tr`Monatsgrenze auf ${limit + more} $ erhöhen?`, text: tr`Das gilt nur für den laufenden Monat und für alle Agenten zusammen. Danach gilt wieder die normale Grenze.`, ok: tr`Erhöhen`, body: { do: 'budget', limit }, done: tr`Die Grenze liegt jetzt bei ${limit + more} $.` }), '.main', 'budget'); };
const issueButtons = i => (i.budget ? raise() : i.resume ? btn(tr`Weiterlaufen lassen`, () => ask({ title: tr`${i.name} weiterlaufen lassen?`, text: tr`Der Stopp wird aufgehoben, der nächste Lauf arbeitet wieder. Sieh dir vorher den Grund an: Hat die Seite dich abgemeldet oder gesperrt, hilft das nicht.`, ok: tr`Weiterlaufen lassen`, body: { do: 'lift', agent: i.agent }, done: tr`Der Stopp ist aufgehoben.` }), '.main', 'lift' + i.agent)
  : i.post && i.postTitle ? [['online', tr`Ist online`, tr`Der Beitrag gilt dann als gepostet und wird nicht wiederholt.`], ['offline', tr`Ist nicht online`, tr`Der Agent versucht es noch einmal auf den Kanälen, die noch fehlen. Ist der Beitrag dort doch schon online, erscheint er doppelt.`]].map(([how, label, text]) => btn(label, () => ask({ title: tr`„${i.postTitle}“ ${how === 'online' ? tr`ist online?` : tr`ist nicht online?`}`, text: tr`Hast du auf den Profilen nachgesehen? ${text}`, ok: label, danger: how === 'offline', body: { do: 'clear', agent: i.agent, post: i.post, how }, done: tr`Geklärt, der Agent arbeitet weiter.` }), '', how + i.agent)) : null);
function postButtons(p) {
  const a = p.agent ?? state.agents.find(x => x.posts.some(y => y.id === p.id)); if (!['wartet', 'freigegeben', 'abgelehnt', 'geaendert'].includes(p.state) || !p.key) return null; const single = !a.wholePlan, yes = p.state !== 'freigegeben' || p.changed, close = async o => { if (await ask(o)) dialog.close(); };
  return h('div.buttons', {}, yes && btn(tr`Freigeben`, () => close({ title: tr`„${p.title}“ freigeben?`, text: tr`Der Beitrag geht damit ohne weitere Rückfrage öffentlich online, auf ${p.channels.join(', ')}. Freigegeben ist nur genau diese Fassung.`, ok: tr`Freigeben`, body: { do: 'approve', agent: a.id, post: p.id, key: p.key }, done: tr`„${p.title}“ ist freigegeben.` }), '.main'),
    single && p.state !== 'abgelehnt' && btn(p.state === 'freigegeben' ? tr`Freigabe zurückziehen` : tr`Ablehnen`, () => close({ title: tr`„${p.title}“ nicht posten?`, text: tr`Der Beitrag geht nicht online. Du kannst ihn später trotzdem noch freigeben.`, ok: tr`Nicht posten`, body: { do: 'reject', agent: a.id, post: p.id }, done: tr`„${p.title}“ wird nicht gepostet.` })));
}

/* ---------- Leitstand ---------- */
// (a failed run that was started by hand shows on the agent's card; the headline is for what fails by itself)
function headline() {
  const by = k => state.agents.filter(a => a.lamp.kind === k), halted = by('halt'), full = a => `${a.name} (${a.group})`, warn = by('warn').filter(a => a.runs.at(-1)?.outcome !== 'problem' || !a.runs.at(-1).manual), next = allPosts().filter(p => p.planned).sort((a, b) => a.planned - b.planned)[0], waiting = allPosts().filter(waits).length;
  const running = state.agents.filter(a => a.runs.some(r => r.running)).length, off = state.agents.filter(a => a.paused), rest = off.length ? tr` ${off.map(a => a.name).join(tr` und `)} ${off.length === 1 ? tr`ist` : tr`sind`} pausiert.` : '';
  const first = halted.length ? `${halted.map(full).join(tr` und `)} ${halted.length === 1 ? tr`steht` : tr`stehen`}, ${warn.length ? tr`${many(warn.length, tr`weiterer Agent hat`, tr`weitere Agenten haben`)} Fehler.` : tr`alle anderen arbeiten.`}${rest}` : warn.length ? tr`${warn.map(full).join(tr` und `)} ${warn.length === 1 ? tr`hat` : tr`haben`} Fehler.${rest}` : off.length ? rest.trim() : running ? tr`${running} von ${state.agents.length} Agenten laufen.` : tr`Alle Agenten sind bereit.`;
  return [h('h1.headline', {}, first), h('p.sub', {}, [waiting ? tr`${waiting === 1 ? tr`Ein Beitrag wartet` : waiting + tr` Beiträge warten`} auf deine Freigabe.` : tr`Kein Beitrag wartet auf dich.`, next ? tr`Der nächste geht ${goes(next.planned)} online: ${next.title}.` : tr`Es ist kein Beitrag geplant.`].join(' '))];
}
const issue = (i, own) => h('li.issue.' + i.level, {}, lamp(i.level, i.title), h('div', {}, h('strong', {}, `${i.agent ? full(i) + ': ' : ''}${i.title}`), i.since ? tr` seit ${when(i.since)}` : '', h('p', {}, i.text), i.picture && own === true && h('a.shot', { href: i.picture, target: '_blank' }, h('img', { src: i.picture, alt: tr`Bild vom Moment des Fehlers` })), issueButtons(i) && h('div.buttons', {}, issueButtons(i))), i.agent && (i.run || own !== true) && h('a.go', { href: link(i.agent, i.run ? { lauf: i.run } : {}) }, tr`Ansehen`));

function board() {
  const { back, ahead } = RANGES[range], n = now(), from = n - back, to = n + ahead, x = t => ((t - from) / (to - from)) * 100, pc = t => x(t) + '%', width = Math.max(300, main.clientWidth - 330), px = (to - from) / width;
  const ticks = [], stepH = RANGES[range].days ? 24 : range === 'tag' ? (width < 700 ? 6 : 3) : 1, d = new Date(from); d.setMinutes(0, 0, 0); if (stepH === 24) d.setHours(0);
  for (; d < to; d.setHours(d.getHours() + (stepH === 24 ? 24 : 1))) if (d >= from && !(d.getHours() % stepH)) ticks.push(+d);
  const lanes = []; let group = null;
  for (const a of state.agents) {
    if (a.group !== group) lanes.push(h('div.group', {}, group = a.group));
    const items = [], runs = a.runs.filter(r => (r.end ?? n) >= from && r.start <= to), next = a.next.filter(t => t > n && t < to);
    for (const r of runs) { const s = Math.max(r.start, from), e = Math.max(s, r.end ?? n); items.push(h(`button.run.${r.outcome}`, { 'data-key': 'run' + r.id, style: { left: pc(s), width: (x(e) - x(s)) + '%' }, 'aria-label': `${a.name}, ${when(r.start)}: ${WORD[r.outcome]}`, tip: () => [`${WORD[r.outcome]}, ${when(r.start)}`, `${r.end ? tr`Dauer ` + long(r.end - r.start) : tr`seit ` + long(now() - r.start)}${r.manual ? tr`, von Hand gestartet` : ''}`, (r.title ? r.title + '. ' : '') + (r.text ?? '').slice(0, 220)], onclick: () => { location.hash = link(a, { lauf: r.id }); } })); }
    if (next.length > 1 && (next[1] - next[0]) / px < 14) items.push(h('div.band', { style: { left: pc(next[0]) }, tip: () => [tr`Geplant: ${a.schedule}`, tr`Nächster Lauf ${when(next[0])}`, a.idle ? tr`Tut nichts, solange der Agent angehalten ist.` : ''] }));
    else for (const t of next) items.push(h('div.slot', { style: { left: pc(t) }, tip: () => [tr`Geplant ${when(t)}`, a.idle ? tr`Tut nichts, solange der Agent angehalten ist.` : a.purpose] }));
    const flags = [...a.posts.map(p => ({ p, t: p.changed ? null : p.planned ?? p.posted })), ...a.ahead.map(p => ({ p, t: p.planned, idea: true }))].filter(f => f.t && f.t > from && f.t < to).sort((f, g) => f.t - g.t), rows = [];
    for (const f of flags) { const left = (f.t - from) / px; let r = rows.findIndex(end => end + 4 < left); if (r < 0) r = rows.length; rows[r] = left + 150; const flip = left > width - 150, place = { ...(flip ? { right: 0 } : { left: pc(f.t) }), top: 6 + r * 30 + 'px' }; if (f.idea) items.push(h('div.flag.idea', { 'data-key': 'flag' + a.id + f.p.id, style: place, tip: () => [f.p.part ? `${f.p.title} (${f.p.part})` : f.p.title, tr`Thema im Redaktionsplan, noch nicht erstellt. Voraussichtlich ${new Date(f.t).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: MONTH })}`, f.p.note] }, h('span', {}, f.p.title))); else items.push(h(`button.flag${f.p.planned ? '' : '.done'}`, { 'data-key': 'flag' + f.p.id, style: place, tip: () => [f.p.title, `${f.p.format}, ${f.p.planned ? tr`geht ` + goes(f.t) + tr` online` : tr`online seit ` + when(f.t)}`, f.p.channels.join(', ')], onclick: () => openPost(f.p) }, f.p.cover && h('img', { src: f.p.cover, alt: '' }), h('span', {}, f.p.title))); }
    const top = rows.length * 30, height = Math.max(68, top + 46);
    lanes.push(h(`div.lane${a.idle ? '.idle' : ''}`, { style: { height: height + 'px' } }, h('a.who', { href: link(a), 'data-key': 'who' + a.id }, lamp(a.lamp.kind, a.lamp.text), h('b', {}, a.name), h('small', {}, `${a.lamp.text}, ${a.schedule}`)), h('div.plot', { style: { '--now': pc(n), '--mid': (rows.length ? top + 20 : 34) + 'px' } }, items)));
  }
  const past = day && day.points.filter(p => p.t >= from && p.t <= n); if (past?.length > 1) {
    const line = (name, of) => { const c = curve({ from, to, gap: day.gap, points: past }, of); c.setAttribute('class', name); return c; }, last = past.at(-1), whole = n => (n == null ? '–' : Math.round(n));
    lanes.unshift(h('div.lane.load', { style: { height: '76px' }, 'aria-label': tr`Auslastung des Rechners im Zeitraum` }, h('div.who', {}, h('span'), h('b', {}, tr`Auslastung`), h('small', {}, h('i.key.cpu'), `CPU ${whole(last.cpu)} %`, ' ', h('i.key.gpu'), `GPU ${whole(last.gpu?.load)} %`)), h('div.plot', {}, line('cpu', x => x.cpu), line('gpu', x => x.gpu?.load ?? null))));
  }
  const label = t => (stepH === 24 || new Date(t).getHours() === 0 ? new Date(t).toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: MONTH }) : clock(t)), near = t => Math.abs(t - n) / px < 52;
  return h('section', {}, h('div.boardhead', {}, h('h2', {}, tr`Fahrplan`),
    h('div.range', { role: 'group', 'aria-label': tr`Zeitraum` }, Object.entries(RANGES).map(([k, r]) => h('button', { 'data-key': 'range' + k, 'aria-pressed': String(k === range), onclick: () => { localStorage.range = range = k; render(); fetchDay(); } }, r.name))),
    h('div.legend', {}, [['good', tr`Erledigt`], ['empty', tr`Nichts zu tun`], ['problem', tr`Fehler`], ['slot', tr`Geplant`], ['idea', tr`Thema, noch nicht erstellt`]].map(([k, w]) => h('span', {}, h('i.key.' + k), w)))),
  h('div.board', {}, h('div.overlay', {}, h('div.pastside', { style: { width: pc(n) } }), ticks.map(t => h('i.vline', { style: { left: pc(t) } }))),
    h('div.axis', {}, h('span'), h('div.plot', {}, ticks.filter((t, i) => !near(t) && x(t) > 2 && x(t) < 98 && (stepH < 24 || i % Math.ceil(84 * px / DAY) === 0)).map(t => h(`span.tick${new Date(t).getHours() === 0 ? '.day' : ''}`, { style: { left: pc(t) } }, label(t))))), lanes,
    h('div.overlay', {}, h('div.nowline', { style: { left: pc(n) } }, h('b', {}, clock(n))))));
}
function ahead() {
  const posts = allPosts().filter(p => p.planned).map(p => ({ t: p.planned, node: h('button.row', { 'data-key': 'next' + p.id, onclick: () => openPost(p) }, h('time', {}, when(p.planned)), p.cover ? h('img.pic', { src: p.cover, alt: '' }) : h('span.pic'), h('div', {}, h('p', {}, tr`${p.title} geht online`), h('small', {}, `${p.agent.group}, ${p.format}, ${p.channels.join(', ')}`))) }));
  const runs = state.agents.filter(a => a.next[0] && !a.idle).map(a => ({ t: a.next[0], node: h('a.row', { href: link(a), 'data-key': 'nextrun' + a.id }, h('time', {}, when(a.next[0])), h('span.pic', {}, lamp('ready')), h('div', {}, h('p', {}, tr`${full(a)} startet`), h('small', {}, a.schedule))) }));
  return h('section', {}, h('h2', {}, tr`Kommt als Nächstes`), h('ul.list', {}, [...posts, ...runs].sort((a, b) => a.t - b.t).slice(0, 9).map(e => h('li', {}, e.node))));
}
/* what is being done this moment */
const two = n => String(n).padStart(2, '0'), hms = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`; };
const since = t => h('time.since', { 'data-since': t }, hms(now() - t)), stamp = t => new Date(t).toLocaleTimeString(LOCALE), short = (s, n = 200) => { const x = String(s ?? '').replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n - 1) + '…' : x; };
/** how long this step usually takes: the middle one of those that went through */
function usual(a, id) { const t = a.runs.flatMap(r => r.steps ?? []).filter(s => s.step === id && s.start && s.done !== false && s.t - s.start > 1000).map(s => s.t - s.start).sort((x, y) => x - y); return t.length ? t[Math.floor(t.length / 2)] : null; }
function nowLine(a, run) {
  const s = a.steps.find(x => x.id === run.current), c = run.steps.findLast(x => x.step === run.current); if (!s || !c) return null; const mid = usual(a, s.id), l = run.live, part = l?.total ? l.done / l.total : null;
  return h('div.nowline2', {}, h('p.doing', {}, h('b', {}, s.name), c.round > 1 && h('span.round', {}, tr`Durchgang ${c.round}`), since(c.start), mid && h('span.dim', {}, tr`sonst etwa ${long(mid)}`)), h('p', {}, l?.text ?? s.text, h('i.cursor')), (talk?.sessions ?? []).filter(x => x.agent?.id === a.id && x.agent.step === run.current).map(x => h('p', {}, h('b', {}, x.doing?.text ?? tr`Denkt nach`), h('span.dim', {}, ` ${[x.doing?.detail, tr`${x.agent.calls} Schritte bisher`, x.agent.changed > 0 && tr`${x.agent.changed} Dateien geändert`].filter(Boolean).join(' · ')}`))), part != null && h('div.meter', { role: 'img', 'aria-label': tr`${l.done} von ${l.total} fertig` }, Array.from({ length: l.total }, (_, i) => h(`i${i < l.done ? '.on' : i === l.done ? '.at' : ''}`))));
}
function trace(a, run, n) {
  const name = id => a.steps.find(s => s.id === id)?.name ?? id;
  return h('ol.trace', {}, run.steps.filter(s => s.done !== false).slice(-n).map(s => h(s.ok ? 'li' : 'li.bad', {}, h('time', {}, stamp(s.t)), h('b', {}, s.ok ? 'ok' : tr`zurück`), h('span', {}, `${name(s.step)}${s.round > 1 ? ` #${s.round}` : ''}`), h('span.dim', {}, [s.start && s.t - s.start > 999 ? long(s.t - s.start) : '', s.cost != null ? money(s.cost) : '', short(s.text, 170)].filter(Boolean).join(' · ')))));
}
function process(a, run) {
  const at = a.steps.findIndex(s => s.id === run.current);
  return h('article.proc', {}, h('header', {}, h('a', { href: link(a, { lauf: run.id }), 'data-key': 'proc' + a.id }, full(a)), h('span', {}, run.title || a.schedule), h('span.total', {}, tr`Lauf `, since(run.start))),
    h('ol.pipe', { style: { '--n': a.steps.length } }, a.steps.map((s, i) => { const all = run.steps.filter(x => x.step === s.id), done = i < at; return h(`li${i === at ? '.at' : done ? '.done' : ''}`, { 'aria-current': i === at ? 'step' : null }, h('a', { href: link(a, { lauf: run.id, schritt: s.id }), 'data-key': `pipe${a.id}${s.id}` }, h('b', {}, s.name), h('small', {}, i === at ? tr`läuft` : done ? (all.length ? tr`fertig${all.length > 1 ? tr`, ${all.length}-mal` : ''}` : tr`entfällt`) : all.length ? tr`${all.length}-mal zurück` : s.kind === 'human' ? tr`du` : tr`offen`))); })),
    nowLine(a, run), run.steps.some(s => s.done !== false) && trace(a, run, 5));
}
/** who has the graphics card and who waits for it */
function cardLine() {
  const { holder, waiting } = state.gpu, name = id => { const a = state.agents.find(x => x.id === id); return a ? full(a) : id; }; if (!holder && !waiting.length) return null;
  return h('p.cardline', {}, h('b', {}, tr`Grafikkarte`), holder ? h('span', {}, name(holder.agent), ' ', since(holder.since)) : h('span', {}, tr`wird gerade frei`), waiting.map((w, i) => h('span.dim', {}, tr`${i + 1}. in der Schlange: ${name(w.agent)} `, since(w.since))));
}
function live() {
  const on = state.agents.map(a => ({ a, run: a.runs.findLast(r => r.running) })).filter(x => x.run), big = on.filter(x => x.run.current && x.run.steps?.length), small = on.filter(x => !big.includes(x));
  return h('section', {}, h('h2', {}, tr`Läuft jetzt`), cardLine(), big.map(x => process(x.a, x.run)), small.length > 0 && h('ul.watch', {}, small.map(({ a, run }) => h('li', {}, lamp('run', tr`Läuft gerade`), h('a', { href: link(a, { lauf: run.id }), 'data-key': 'watch' + a.id }, full(a)), since(run.start), h('span.dim', {}, short(run.text, 120))))), !on.length && h('p.empty-note', {}, tr`Gerade läuft kein Agent.`));
}
function readouts() {
  const from = new Date(now()).setHours(0, 0, 0, 0), runs = state.agents.flatMap(a => a.runs), cost = runs.flatMap(r => r.steps ?? []).filter(s => s.cost != null && s.t >= from).reduce((t, s) => t + s.cost, 0), open = state.issues.filter(i => i.level !== 'healed').length, waiting = allPosts().filter(waits).length, next = state.agents.filter(a => a.next[0] && !a.idle).sort((a, b) => a.next[0] - b.next[0])[0];
  const cell = (label, value, href, cls = '') => h('a.read' + cls, { href, 'data-key': 'read' + label }, h('span', {}, label), h('b', {}, value));
  return h('div.reads', {}, cell(tr`Agenten laufen`, `${state.agents.filter(a => a.runs.some(r => r.running)).length}/${state.agents.length}`, '#/leitstand'), cell(tr`Offene Meldungen`, open, '#/log', open ? '.alert' : ''), cell(tr`Warten auf dich`, waiting, '#/beitraege', waiting ? '.alert' : ''), next && cell(tr`Nächster Start: ${next.name}`, clock(next.next[0]), link(next)), cell(tr`Claude heute, Listenpreis`, money(cost), '#/kosten'), cell(tr`Claude, Monat (max. ${state.costs.limit})`, money(state.costs.used), '#/kosten', state.costs.state === 'ok' ? '' : '.alert'));
}
/* how busy the computer is: one element that stays, so that the curves run on while the rest is drawn anew */
const machine = h('section.machine', { hidden: true, 'aria-label': tr`Auslastung des Rechners` }), gb = b => (b / 2 ** 30).toFixed(1).replace('.', COMMA);
const SPANS = { live: [tr`5 Minuten`, tr`vor 5 min`], stunde: [tr`1 Stunde`, tr`vor 1 h`], tag: [tr`24 Stunden`, tr`vor 24 h`], woche: [tr`7 Tage`, tr`vor 7 Tagen`], monat: [tr`30 Tage`, tr`vor 30 Tagen`] }; let span = SPANS[localStorage.span] ? localStorage.span : 'live', drawn = null;
/** by time, not by number: where nothing was measured the line breaks off */
function curve({ from, to, gap, points }, of) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), parts = []; let before = null;
  svg.setAttribute('viewBox', '0 -2 1000 104'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('aria-hidden', 'true');
  for (const p of points) { const v = of(p); if (v == null) { before = null; continue; } if (before == null || p.t - before > gap) parts.push([]); parts.at(-1).push([(1000 * (p.t - from)) / (to - from), 100 - v].map(n => n.toFixed(1)).join(',')); before = p.t; }
  const add = (cls, d) => { const p = document.createElementNS(svg.namespaceURI, 'path'); p.setAttribute('class', cls); p.setAttribute('d', d); svg.append(p); }, x = p => p.split(',')[0];
  for (const l of parts.filter(l => l.length > 1)) { add('area', `M${x(l[0])},100 L${l.join(' L')} L${x(l.at(-1))},100 Z`); add('edge', `M${l.join(' L')}`); }
  return svg;
}
function drawMachine(d) {
  const s = d.latest, g = s?.gpu ?? d.points.findLast(x => x.gpu)?.gpu, quiet = g && !s?.gpu; if (!s) return; drawn = d; const share = (x, all) => (x == null || !all ? null : (100 * x) / all), focus = document.activeElement?.dataset?.key;
  const gauge = (name, value, note, of) => h(`div.gauge${of(s) >= 90 ? '.hot' : ''}`, {}, h('header', {}, h('span', {}, name), h('b', {}, value)), curve(d, of), h('div.ends', {}, h('span', {}, SPANS[span][1]), h('span', {}, tr`jetzt`)), h('small', {}, note));
  machine.replaceChildren(h('div.boardhead', {}, h('h2', {}, tr`Rechner`), h('div.range', { role: 'group', 'aria-label': tr`Zeitraum der Kurven` }, Object.entries(SPANS).map(([k, [name]]) => h('button', { 'data-key': 'span' + k, 'aria-pressed': String(k === span), onclick: () => { localStorage.span = span = k; askMachine().catch(() => {}); } }, name)))), h('div.gauges', {},
    gauge('CPU', s.cpu == null ? '–' : `${s.cpu} %`, tr`alle Kerne zusammen`, x => x.cpu),
    gauge(tr`Arbeitsspeicher`, `${Math.round(share(s.ram, s.ramAll))} %`, tr`${gb(s.ram)} von ${gb(s.ramAll)} GB`, x => share(x.ram, x.ramAll)),
    g && gauge('GPU', quiet || g.load == null ? '–' : `${g.load} %`, quiet ? tr`antwortet gerade nicht` : [g.name.replace(/^NVIDIA (GeForce )?/, ''), g.temp != null && `${g.temp} °C`, g.watt != null && `${Math.round(g.watt)} W`].filter(Boolean).join(' · '), x => x.gpu?.load ?? null),
    g?.total && gauge(tr`GPU-Speicher`, quiet ? '–' : `${Math.round(share(g.used, g.total))} %`, tr`${gb(g.used * 2 ** 20)} von ${gb(g.total * 2 ** 20)} GB`, x => share(x.gpu?.used, x.gpu?.total)))); machine.hidden = false;
  if (focus?.startsWith('span')) machine.querySelector(`[data-key="${focus}"]`)?.focus({ preventScroll: true });
}
async function askMachine() { const want = span, r = await fetch('/api/last?zeit=' + want); if (!r.ok) throw 0; const d = await r.json(); if (want === span) drawMachine(d); }
/** the past for the timetable, as far back as it shows; at once when the range changes, else once in five minutes */
let day = null, dayFor = null;
async function fetchDay() {
  const wanted = () => (RANGES[range].days ? 'woche' : 'tag'), want = wanted(); try { const r = await fetch('/api/last?zeit=' + want); if (!r.ok) return; const d = await r.json(); if (want !== wanted()) return; const other = dayFor !== want; day = d; dayFor = want; if (other && state && machine.isConnected && !holding()) render(); } catch { /* the curve stays as it was */ }
}
async function askDay() { await fetchDay(); setTimeout(askDay, 5 * MIN); }
async function watchMachine() {
  let wait = machine.isConnected || document.hidden ? (span === 'live' ? 2000 : 5000) : 300; if (!document.hidden && machine.isConnected) try { await askMachine(); } catch { machine.hidden = !drawn; wait = 10000; }
  setTimeout(watchMachine, wait);
}
const home = () => { const halts = state.issues.filter(i => i.level === 'halt'); return [...headline(), readouts(), halts.length > 0 && h('ul.issues', {}, halts.map(i => issue(i))), machine, live(), board(), ahead()]; };

/* ---------- costs ---------- */
function costPage() {
  const c = state.costs, share = Math.min(100, (100 * c.used) / c.limit), months = [...new Set([c.month, ...c.agents.flatMap(a => Object.keys(a.months))])].sort().reverse().slice(0, 6), name = m => new Date(m + '-15').toLocaleDateString(LOCALE, { month: 'short', year: 'numeric' }), sum = m => c.agents.reduce((t, a) => t + (a.months[m] ?? 0), 0);
  const n = new Date(now()), days = new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate();
  return [h('h1.headline', {}, tr`Kosten`), h('p.sub', {}, tr`${money(c.used)} von ${c.limit} $ in diesem Monat, Tag ${n.getDate()} von ${days}.`),
    h(`div.budget.${c.state}`, { role: 'img', 'aria-label': tr`${Math.round(share)} % der Monatsgrenze` }, h('i', { style: { width: share + '%' } }), h('u')), h('p.dim', {}, tr`Listenpreis ist ein Rechenwert; beim Max-Plan zahlst du ihn nicht einzeln. Ab 80 % kommt eine Warnung, bei 100 % starten die Nachtagenten nicht mehr.`), c.state !== 'ok' && h('div.buttons', {}, raise()),
    h('section', {}, h('h2', {}, tr`Je Agent und Monat`), h('div.wide', {}, h('table.costs', {}, h('thead', {}, h('tr', {}, h('th', {}, tr`Agent`), months.map(m => h('th', {}, name(m))))),
      h('tbody', {}, c.agents.map(a => h('tr', {}, h('th', { scope: 'row' }, h('a', { href: link(a), 'data-key': 'cost' + a.id }, full(a))), months.map(m => h('td', {}, a.months[m] ? money(a.months[m]) : '–'))))),
      h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, tr`Zusammen`), months.map(m => h('td', {}, money(sum(m)))))))), h('p.dim', {}, tr`Gezählt sind alle aufgezeichneten Läufe.`))];
}

/* ---------- log ---------- */
function logPage(q) {
  const kind = q.get('art') ?? '', who = q.get('agent') ?? '', fine = q.get('schritte') === '1', go = more => { const p = new URLSearchParams(q); for (const [k, v] of Object.entries(more)) if (v) p.set(k, v); else p.delete(k); location.replace(`#/log${String(p) ? '?' + p : ''}`); };
  const word = { good: 'ok', problem: tr`Fehler`, none: tr`leer`, you: tr`du`, empty: tr`nichts`, step: tr`Schritt`, back: tr`zurück` };
  let all = state.news.map(e => ({ ...e, id: e.agent, who: e.group ? full(e) : e.name }));
  if (fine) all.push(...state.agents.flatMap(a => a.runs.flatMap(r => (r.steps ?? []).filter(s => s.done !== false).map(s => ({ t: s.t, id: a.id, agent: a.id, run: r.id, who: full(a), outcome: s.ok ? 'step' : 'back', text: [`${a.steps.find(x => x.id === s.step)?.name ?? s.step}${s.round > 1 ? ` #${s.round}` : ''}`, s.start && s.t - s.start > 999 ? long(s.t - s.start) : '', s.cost != null ? money(s.cost) : '', s.text].filter(Boolean).join(' · ') })))));
  all = all.filter(e => (!who || e.id === who) && (!kind || (kind === 'fehler' ? ['problem', 'none', 'back'].includes(e.outcome) : e.outcome === 'you'))).sort((a, b) => b.t - a.t); const shown = all.slice(0, 300), rows = []; let last = '';
  for (const e of shown) { const d = dayOf(e.t); if (d !== last) rows.push(h('li.day', {}, new Date(e.t).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' }))); last = d; rows.push(h('li.o-' + e.outcome, {}, h(e.agent ? 'a' : 'div', { href: e.agent ? link(e.agent, e.run ? { lauf: e.run } : {}) : null }, h('time', {}, stamp(e.t)), h('b', {}, word[e.outcome] ?? e.outcome), h('span.from', {}, e.who), h('span.what', {}, short(e.text, 420))))); }
  const chip = (label, on, more) => h('button', { 'aria-pressed': String(on), 'data-key': 'chip' + label, onclick: () => go(more) }, label), select = h('select', { 'aria-label': tr`Agent`, 'data-key': 'logagent', onchange: e => go({ agent: e.target.value }) }, h('option', { value: '' }, tr`Alle Agenten`), state.agents.map(a => h('option', { value: a.id }, full(a)))); select.value = who;
  const issues = state.issues.filter(i => !who || i.agent === who);
  return [h('h1.headline', {}, tr`Log`), h('section', {}, h('h2', {}, tr`Meldungen`), issues.length ? h('ul.issues', {}, issues.map(i => issue(i))) : h('p.empty-note', {}, tr`Keine Meldungen.`)),
    h('section', {}, h('div.boardhead', {}, h('h2', {}, tr`Verlauf`), h('div.range', { role: 'group', 'aria-label': tr`Art` }, chip(tr`Alles`, !kind, { art: '' }), chip(tr`Fehler§Filter`, kind === 'fehler', { art: 'fehler' }), chip(tr`Von dir`, kind === 'du', { art: 'du' })), h('div.range', {}, chip(tr`Einzelne Schritte`, fine, { schritte: fine ? '' : '1' })), select),
      rows.length ? h('ol.stream', {}, rows) : h('p.empty-note', {}, tr`Dazu gibt es keine Einträge.`), all.length > shown.length && h('p.note', {}, tr`Die neuesten ${shown.length} von ${all.length} Einträgen.`))];
}

/* ---------- one agent ---------- */
function agentPage(id, q) {
  const a = state.agents.find(x => x.id === id); if (!a) return [h('h1', {}, tr`Diesen Agenten gibt es nicht.`), h('p', {}, h('a', { href: '#/leitstand' }, tr`Zum Leitstand`))];
  const run = a.runs.find(r => r.id === q.get('lauf')) ?? a.runs.findLast(r => r.steps?.length) ?? a.runs.findLast(r => r.outcome !== 'empty') ?? a.runs.at(-1), step = a.steps.find(s => s.id === q.get('schritt')) ?? a.steps.find(s => s.id === (run?.current ?? run?.failedAt)) ?? a.steps.find(s => s.kind === 'claude' && run?.steps?.some(x => x.step === s.id)) ?? a.steps.find(s => s.kind === 'claude') ?? a.steps[0];
  const go = more => { const p = Object.fromEntries(q); location.replace(link(a, { ...p, ...more })); }, reached = run?.reached ? a.steps.findIndex(s => s.id === run.reached) : null;
  const flow = a.steps.map((s, i) => {
    const all = run?.steps?.filter(c => c.step === s.id) ?? [], calls = all.filter(c => c.cost != null), now = run?.current === s.id, took = all.reduce((t, c) => t + (c.start ? c.t - c.start : 0), 0), failed = run?.failedAt === s.id, last = i === a.steps.length - 1;
    return h(`button.step${last ? '.last' : ''}${reached != null && i > reached ? '.unreached' : ''}${failed ? '.failed' : ''}${now ? '.now' : ''}`, { 'data-key': 'step' + s.id, 'aria-pressed': String(s === step), onclick: () => go({ schritt: s.id }) }, h('span.node.' + s.kind, {}, icon(s.kind)), h('span', {}, h('b', {}, s.name), h('small', { style: { display: 'block' } }, now ? since(all.at(-1)?.start ?? run.start) : failed ? tr`Hier war Schluss` : calls.length ? `${calls.length > 1 ? calls.length + tr` Aufrufe, ` : ''}${money(calls.reduce((t, c) => t + c.cost, 0))}` : took > 1000 ? long(took) : { claude: tr`Claude`, script: tr`Skript`, human: tr`Du` }[s.kind])));
  });
  let until = -1; a.steps.forEach((s, i) => { const b = a.steps.findIndex(x => x.id === s.retryTo), deep = b >= 0 && b < until; if (b >= 0) until = i; if (b >= 0) flow.splice(i + 1, 0, h(deep ? 'div.retry.deep' : 'div.retry', { style: { 'grid-column': `${b + 1} / ${i + 2}`, '--span': i - b + 1 } }, h('span', {}, tr`bei Mängeln zurück`))); });
  return [h('a.back', { href: '#/leitstand' }, tr`← Leitstand`),
    h('div.agenthead', {}, h('div', {}, h('h1', {}, full(a)), h('p.sub', {}, a.purpose), h('div.status', {}, lamp(a.lamp.kind), h('b', {}, a.lamp.text), a.paused ? tr`Startet erst wieder, wenn du ihn fortsetzt.` : a.schedule === tr`kein Zeitplan` ? tr`Startet nur von Hand.` : `${a.idle ? tr`Startet zwar` : tr`Läuft`} ${a.schedule}${a.idle ? tr`, tut aber nichts` : a.next[0] ? tr`, wieder ${when(a.next[0])}` : ''}.`), controls(a)), h('dl.stats', {}, a.stats.map(s => h('div', {}, h('dt', {}, s.label), h('dd', {}, s.value))))),
    state.issues.some(i => i.agent === a.id) && h('ul.issues', {}, state.issues.filter(i => i.agent === a.id).map(i => issue(i, true))),
    a.steps.length > 0 && h('section', {}, h('h2', {}, run?.steps ? tr`Ablauf, Lauf von ${when(run.start)}` : tr`Ablauf`), h('div.flowbox', {}, run?.running && run.current && nowLine(a, run), h('div.flow', { style: { '--n': a.steps.length } }, flow), h('div.kinds', {}, h('span', {}, h('i.claude'), tr`Claude entscheidet`), h('span', {}, h('i'), tr`festes Skript`), h('span', {}, h('i.human'), tr`du entscheidest`)))),
    h('div.detail', {}, h('div', {}, a.own && resultPanel(a, run), step && stepPanel(a, step, run), run && runPanel(run)), h('div', {}, a.plan && planList(a), a.chart && chart(a.chart), runList(a, run, go), a.files.length > 0 && h('section', {}, h('h2', {}, tr`Dateien`), h('ul.paths', {}, a.files.map(f => h('li', {}, f)))), h('section', {}, h('h2', {}, tr`Windows-Aufgabe`), h('p.paths', {}, a.taskName), h('p.paths.note', {}, a.action))))];
}
function stepPanel(a, s, run) {
  const calls = run?.steps?.filter(c => c.step === s.id) ?? [];
  return h('section', {}, h('h2', {}, s.name), h('p', {}, s.text), calls.map(c => h('div.call', {}, h('header', {}, h('b', {}, `${s.kind === 'claude' ? tr`Aufruf` : tr`Durchgang`} ${c.round}`), h('span', {}, c.done === false ? tr`läuft seit ${when(c.start)}` : tr`fertig ${when(c.t)}`), c.start && c.done !== false && h('span', {}, tr`Dauer ${long(c.t - c.start)}`), c.tokens != null && h('span', {}, tr`${c.tokens.toLocaleString(LOCALE)} Tokens geschrieben`), c.cost != null && h('span', {}, tr`Listenpreis ${money(c.cost)}`), c.model && h('span', {}, c.model)), c.text && h('p', {}, c.text), c.trace?.length > 0 && h('details.prompt', {}, h('summary', {}, tr`${c.trace.length} Schritte von Claude`), h('pre', { tabindex: 0 }, c.trace.map(t => `${new Date(t.t).toLocaleTimeString(LOCALE)}  ${t.text}`).join('\n'))), c.sent && run.rid && sentBox(a, run, s, c))),
    s.prompts && [h('p.note', {}, tr`Das sind die Vorlagen aus dem Quelltext. Blaue Stellen füllt der Agent bei jedem Lauf. Ausgefüllt stehen sie bei jedem aufgezeichneten Lauf oben unter „Abgeschickter Prompt“.`), promptBox(a, s)]);
}
/** the template split into text and ${…}, which may be nested */
function marked(s) {
  const out = []; let at = 0;
  for (let i = s.indexOf('${'); i >= 0; i = s.indexOf('${', at)) { let depth = 0, j = i + 1; for (; j < s.length; j++) { if (s[j] === '{') depth++; else if (s[j] === '}' && !--depth) break; } out.push(s.slice(at, i), h('mark', {}, s.slice(i, j + 1))); at = j + 1; }
  return [...out, s.slice(at)];
}
function promptBox(a, s) {
  const key = `${a.id}/${s.id}`, box = h('div'), fill = list => box.replaceChildren(...list.map((p, i) => h('details.prompt', { open: i === 0 && list.length <= 2 }, h('summary', {}, p.title), h('pre', { tabindex: 0 }, marked(p.text)))));
  if (prompts.has(key)) fill(prompts.get(key)); else fetch('/api/prompts/' + key).then(r => { if (!r.ok) throw 0; return r.json(); }).then(p => { prompts.set(key, p); fill(p); }).catch(() => box.replaceChildren(h('p', {}, tr`Die Prompts ließen sich nicht laden.`)));
  return box;
}
const runs = new Map();
/** what was really sent and answered, fetched when it is wanted */
function sentBox(a, run, s, c) {
  const make = (name, field) => { const pre = h('pre', { tabindex: 0 }, tr`Lade …`); return h('details.prompt', { ontoggle: async e => { if (!e.target.open) return; const key = `${a.id}/${run.rid}`; try { if (!runs.has(key) || run.running) runs.set(key, await fetch('/api/run/' + key).then(r => { if (!r.ok) throw 0; return r.json(); })); pre.textContent = runs.get(key).steps.find(x => x.step === s.id && x.round === c.round)?.[field] || '(leer)'; } catch { pre.textContent = tr`Das ließ sich nicht laden.`; } } }, h('summary', {}, name), pre); };
  return [make(tr`Abgeschickter Prompt`, 'prompt'), c.done !== false && make(tr`Antwort von Claude`, 'answer')];
}
/** a report in Markdown, built as elements: headings, lists, bold, code, web links */
function inline(s) { return s.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s)>\]]+)/).map((t, i) => { if (!(i % 2)) return t; const m = /^\[([^\]]+)\]\((.+)\)$/.exec(t); return t.startsWith('**') ? h('strong', {}, t.slice(2, -2)) : t.startsWith('`') ? h('code', {}, t.slice(1, -1)) : h('a', { href: m ? m[2] : t, target: '_blank', rel: 'noopener noreferrer' }, m ? m[1] : t); }); }
function report(md) {
  const out = []; let list = null, para = null;
  for (const l of md.split('\n')) { let m; if ((m = /^#{1,6}\s+(.*)/.exec(l))) { out.push(h('h3', {}, inline(m[1]))); list = para = null; } else if ((m = /^\s*(?:[-*]|\d+[.)])\s+(.*)/.exec(l))) { if (!list) out.push(list = h(/^\s*\d/.test(l) ? 'ol' : 'ul')); list.append(h('li', {}, inline(m[1]))); para = null; } else if (!l.trim() || /^-{3,}$/.test(l)) list = para = null; else if (para) para.append(' ', ...inline(l)); else { out.push(para = h('p', {}, inline(l))); list = null; } }
  return out;
}
function resultPanel(a, run) {
  if (!run?.hasResult) return h('section', {}, h('h2', {}, tr`Bericht`), h('p.empty-note', {}, run?.running ? tr`Claude arbeitet noch.` : a.runs.length ? tr`Dieser Lauf hat keinen Bericht.` : tr`Noch kein Bericht. Mit „Jetzt starten“ probierst du den Agenten aus.`));
  const key = `${a.id}/${run.rid}`, box = h('div.report', {}, tr`Lade …`), fill = () => box.replaceChildren(...report(runs.get(key).result ?? '')); if (runs.get(key)?.end) fill(); else fetch('/api/run/' + key).then(r => r.json()).then(r => { runs.set(key, r); fill(); }).catch(() => { box.textContent = tr`Der Bericht ließ sich nicht laden.`; });
  return h('section', {}, h('h2', {}, tr`Bericht von ${when(run.start)}`), box);
}
const planList = a => h('section', {}, h('h2', {}, tr`Redaktionsplan`), a.plan.length ? h('ol.plan', { tabindex: 0 }, a.plan.map(t => h(`li${t.state === 'offen' ? '' : '.done'}`, { value: t.nr }, h('b', {}, t.title), h('small', {}, `${t.part}${t.state === 'offen' ? '' : ', ' + t.state}`), t.angle && h('p', {}, t.angle)))) : h('p.empty-note', {}, tr`Der Agent hat noch keinen Plan geschrieben.`));

const runPanel = r => h('section', {}, h('h2', {}, tr`Lauf von ${when(r.start)}`), h('div.status', {}, lamp(LAMP[r.outcome]), h('b', {}, WORD[r.outcome]), r.end ? tr`Dauer ${long(r.end - r.start)}` : tr`seit ${long(now() - r.start)}`, r.manual ? tr`, von Hand gestartet` : ''), r.title && h('p', {}, h('b', {}, r.title)), r.text && h('p', { style: { 'overflow-wrap': 'anywhere' } }, r.text),
  r.entries?.length > 0 && h('pre.log', { tabindex: 0 }, (r.hidden ? tr`(${r.hidden} ältere Zeilen ausgelassen)\n` : '') + r.entries.map(e => `${new Date(e.t).toLocaleTimeString(LOCALE)}  ${e.text}`).join('\n')));
const runList = (a, run, go) => h('section', {}, h('h2', {}, tr`Läufe`), a.runs.length ? h('ul.list.runs', { tabindex: 0, 'data-scroll': 'runs' }, a.runs.slice(-60).reverse().map(r => h('li', {}, h('button.row', { 'data-key': 'list' + r.id, 'aria-pressed': String(r === run), onclick: () => go({ lauf: r.id }) }, h('time', {}, when(r.start)), lamp(LAMP[r.outcome], WORD[r.outcome]), h('p', {}, r.title || r.text || WORD[r.outcome]))))) : h('p.empty-note', {}, tr`Noch kein Lauf.${a.next[0] ? tr` Der erste ist ${when(a.next[0])} geplant.` : ''}`));
function chart(c) {
  const max = Math.max(...c.bars.map(b => b.value), 0) || 1, name = b => (c.bars[0]?.time ? when(b.t) : new Date(b.t).toLocaleDateString(LOCALE, { day: 'numeric', month: MONTH })), value = b => b.value.toLocaleString(LOCALE, { minimumFractionDigits: c.digits, maximumFractionDigits: c.digits }) + (c.unit ? ' ' + c.unit : '');
  const wide = { width: `min(100%, ${c.bars.length * 42}px)` };
  return c.bars.length > 0 && h('section', {}, h('h2', {}, c.title), h('div.barends', {}, h('span', {}, tr`Höchstwert ${c.unit === '$' ? money(max) : value({ value: max })}`)), h('div.bars', { style: wide }, c.bars.map(b => h('button', { 'aria-label': `${name(b)}: ${value(b)}`, tip: () => [c.unit === '$' ? money(b.value) : value(b), name(b)] }, h('i', { style: { height: (b.value / max) * 100 + '%' } })))), h('div.barends', { style: wide }, h('span', {}, name(c.bars[0])), c.bars.length > 5 && h('span', {}, name(c.bars.at(-1)))));
}

/* ---------- posts ---------- */
function openPost(p) {
  dialog.replaceChildren(h('button.close', { onclick: () => dialog.close() }, tr`Schließen`), h('div.sheet', {}, h('div.media', { tabindex: p.media.length > 1 ? 0 : null }, p.media.map(m => (m.kind === 'video' ? h('video', { src: m.url, controls: true, poster: p.cover, preload: 'metadata' }) : h('img', { src: m.url, alt: '' })))),
    h('div', {}, h('h2', {}, p.title), h('p.sub', {}, line(p)), p.changed && h('p', {}, tr`So geht der Beitrag nicht online. Sieh dir die neue Fassung an und gib sie frei.`), p.media.length > 1 && h('p.note', {}, tr`${p.media.length} Bilder, seitlich blättern.`), p.links.map(l => h('p', {}, h('a', { href: /^https:\/\//.test(l.url ?? '') ? l.url : null, target: '_blank', rel: 'noopener' }, tr`Auf ${{ instagram: 'Instagram', bluesky: 'Bluesky', threads: 'Threads' }[l.channel] ?? l.channel} ansehen`))), p.note && h('p.note', {}, tr`Hinweis des Agenten: ${p.note}`), postButtons(p), h('pre', {}, p.text))));
  tip.hidden = true; dialog.showModal();
}
const line = p => (waits(p) && p.changed ? tr`Nach deiner Freigabe geändert.${p.slot ? tr` Vorgesehen: ${when(p.slot)}` : ''}` : p.planned ? tr`Geht ${goes(p.planned)} online: ${p.channels.join(', ')}` : p.posted ? tr`Online seit ${when(p.posted)}` : p.state === 'wartet' ? tr`Wartet auf deine Freigabe` : p.state === 'abgelehnt' ? tr`Abgelehnt` : p.state === 'freigegeben' ? tr`Freigegeben, Termin offen` : tr`Bitte nachsehen`);
function postsPage() {
  const all = allPosts(), sets = [[tr`Warten auf deine Freigabe`, waits, (a, b) => (a.slot ?? 0) - (b.slot ?? 0) || a.made - b.made, tr`Gerade wartet nichts. Neue Entwürfe kannst du hier oder in Telegram freigeben.`], [tr`Freigegeben und geplant`, p => p.state === 'freigegeben' && !p.changed, (a, b) => (a.planned ?? Infinity) - (b.planned ?? Infinity), tr`Kein Beitrag geplant.`], [tr`Bitte nachsehen`, p => ['unklar', 'geaendert'].includes(p.state)], [tr`Online`, p => p.state === 'gepostet', (a, b) => b.posted - a.posted], [tr`Abgelehnt`, p => p.state === 'abgelehnt']];
  return [h('h1.headline', {}, tr`Beiträge`), sets.map(([name, test, sort, none]) => { const list = all.filter(test); if (sort) list.sort(sort); return (list.length || none) && h('section', {}, h('h2', {}, name), list.length ? h('div.cards', {}, list.map(p => h('button.card', { 'data-key': 'card' + p.id, onclick: () => openPost(p) }, p.cover ? h('img', { src: p.cover, alt: '', loading: 'lazy' }) : p.media[0]?.kind === 'video' ? h('video', { src: p.media[0].url, preload: 'metadata', tabindex: -1 }) : h('span.nopic'), h('b', {}, p.title), waits(p) ? h('span.tag.todo', {}, p.changed ? tr`Neue Freigabe nötig` : tr`Freigabe nötig`) : p.state === 'freigegeben' && h('span.tag', {}, tr`✓ Freigegeben`), h('small', {}, `${p.agent.group}, ${p.format}`), h('small', {}, line(p))))) : h('p.empty-note', {}, none)); })];
}

/* ---------- making an agent ---------- */
const formPage = makerView({ h, act, lamp, link, when, report, toast, redraw: () => render(), reload: () => load(true), agents: () => state.agents, hold: on => { busy = on; } });

/* ---------- Claude Code ---------- */
const sessions = claudeView({ h, since, when, many, agent: l => { const a = state.agents.find(x => x.id === l.id); return a && { name: full(a), href: link(a), step: [a.steps.find(x => x.id === l.step)?.name, l.round > 1 && tr`Durchgang ${l.round}`].filter(Boolean).join(', ') }; } }), onClaude = () => /^#\/claude\b/.test(location.hash), onDesk = () => /^#\/leitstand\b/.test(location.hash) && !!talk?.sessions.some(s => s.agent); let talk = null, talkSeen = '', talkWrong = null;
/** often while the view is open, else only for the number in the menu */
async function askClaude() {
  clearTimeout(askClaude.timer);
  if (!document.hidden || !talk) {
    try { const r = await fetch('/api/claude'); if (!r.ok) throw new Error(await r.text()); talk = await r.json(); talkWrong = null; } catch (e) { talkWrong = e.message; }
    const n = sessions.waiting(talk), print = JSON.stringify([talk?.sessions, talk?.limits, talkWrong]); $('#asking').hidden = !n; $('#asking').textContent = n; if (talk) { const w = sessions.working(talk); active('#working', w, `${w} ${w === 1 ? tr`Sitzung arbeitet` : tr`Sitzungen arbeiten`}`); }
    if (print !== talkSeen) { talkSeen = print; if (onClaude() || onToday() || onDesk()) { if (holding()) load.late = true; else render(); } }
  }
  clearTimeout(askClaude.timer); askClaude.timer = setTimeout(askClaude, onClaude() || onDesk() ? 3000 : 15000);
}

/* ---------- today ---------- */
const svg = (tag, attrs = {}, ...kids) => { const [name, ...cls] = tag.split('.'), el = document.createElementNS('http://www.w3.org/2000/svg', name); if (cls.length) el.setAttribute('class', cls.join(' ')); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); el.append(...kids.flat(9).filter(k => k != null && k !== false)); return el; }, plain = s => { try { return decodeURIComponent(s); } catch { return s; } };
const diary = dayView({ h, when, now, ask, act, toast, again: () => render(), fresh: () => askToday(), hold: on => { busy = on; }, dialog, svg, narrow: () => matchMedia('(max-width: 720px)').matches }), /** the three pages that share what /api/heute tells */
  onToday = () => ['', 'gedaechtnis', 'tickets'].includes(location.hash.replace(/^#\/?/, '').split('?')[0].split('/')[0]); let today = null, todayWrong = null, todaySeen = '';
const wanting = () => [...allPosts().filter(waits).map(p => ({ text: p.title, note: tr`${p.agent.group}: Beitrag wartet auf deine Freigabe`, href: '#/beitraege' })), ...sessions.asking(talk).map(s => ({ text: s.name, note: tr`${s.project}: Sitzung wartet auf deine Antwort`, href: '#/claude', session: s.id })), ...state.issues.filter(i => i.level === 'halt').map(i => ({ text: i.title, note: i.name ?? 'Windows', href: '#/log' }))];
async function askToday() {
  clearTimeout(askToday.timer); if (!onToday()) return;
  try { const r = await fetch('/api/heute'); if (!r.ok) throw new Error(await r.text()); today = await r.json(); todayWrong = null; } catch (e) { todayWrong = e.message; }
  const print = JSON.stringify([today?.plan, today?.ticked, today?.planner.tasks, today?.planner.error, today?.answers, today?.jotted, today?.devops.tickets, today?.devops.flow, today?.devops.agent, today?.devops.pulls, today?.devops.error, todayWrong]); if (onToday() && print !== todaySeen) { todaySeen = print; if (holding()) load.late = true; else render(); }
  clearTimeout(askToday.timer); askToday.timer = setTimeout(askToday, document.hidden ? 5 * MIN : MIN);
}

/* ---------- the watcher ---------- */
const watcher = eyeView({ h, when, act, toast, ask, link, lamp, agent: id => { const a = state.agents.find(x => x.id === id); return a ? full(a) : id; }, fresh: () => askWatcher() }), onWatcher = () => /^#\/waechter\b/.test(location.hash); let notes = null, notesWrong = null, notesSeen = '';
async function askWatcher() {
  clearTimeout(askWatcher.timer); if (!onWatcher()) return;
  try { const r = await fetch('/api/waechter'); if (!r.ok) throw new Error(await r.text()); notes = await r.json(); notesWrong = null; } catch (e) { notesWrong = e.message; }
  const print = JSON.stringify([notes, notesWrong]); if (onWatcher() && print !== notesSeen) { notesSeen = print; if (holding()) load.late = true; else render(); } clearTimeout(askWatcher.timer); askWatcher.timer = setTimeout(askWatcher, 5000);
}
/** calm, looking at a run, has something to say, or: something is broken (that comes from the alarm rules, not from Claude) */
function drawEye() {
  const { about, open } = state.eye ?? { about: null, open: 0 }, bad = state.issues.some(i => i.level === 'halt' || i.level === 'warn'), el = $('#eye'), label = tr`Wächter: ${[bad && tr`es gibt eine Störung, sie steht im Log`, about && tr`sieht sich gerade an: ${about}`, open && (open === 1 ? tr`ein Vorschlag für dich` : tr`${open} Vorschläge für dich`)].filter(Boolean).join('; ') || tr`alles ruhig`}`;
  el.className = ['eye', bad && 'bad', about && 'looking', open && 'news'].filter(Boolean).join(' '); el.title = label; el.setAttribute('aria-label', label); $('#ideas').hidden = !open; $('#ideas').textContent = open;
}

/* ---------- the dashboard, and a telephone that may see it ---------- */
const deck = dashboard(), onPhone = () => /^#\/telefon\b/.test(location.hash); let phones = null, code = null, net = 0, phonesSeen = '';
/** always dark on white, whatever the page looks like: a camera has to read it */
function codePicture(rows) {
  const n = rows.length, el = svg('svg.qr', { viewBox: `-4 -4 ${n + 8} ${n + 8}`, role: 'img', 'aria-label': tr`QR-Code zum Verbinden`, 'shape-rendering': 'crispEdges' }, svg('rect', { x: -4, y: -4, width: n + 8, height: n + 8, fill: '#fff' }), svg('path', { fill: '#000', d: rows.map((row, y) => [...row].map((c, x) => (c === '1' ? `M${x},${y}h1v1h-1z` : '')).join('')).join('') })); return el;
}
async function askPhone() {
  clearTimeout(askPhone.timer); if (!onPhone()) { code = null; return; }
  try { const r = await fetch('/api/telefon'); if (!r.ok) throw 0; const p = await r.json(); if (code && (p.devices.length > (phones?.devices.length ?? 0) || !p.until)) { if (p.devices.length > (phones?.devices.length ?? 0)) toast(tr`Das Gerät ist verbunden.`); code = null; } phones = p; } catch { /* stays as it was */ }
  const print = JSON.stringify([phones, code?.until, net]); if (onPhone() && print !== phonesSeen) { phonesSeen = print; if (holding()) load.late = true; else render(); } askPhone.timer = setTimeout(askPhone, code ? 1500 : 5000);
}
function phonePage() {
  const p = phones, link = code?.links[net] ?? code?.links[0], show = async e => { const b = e.target; b.disabled = true; try { code = await act({ do: 'phonePair' }); net = 0; await askPhone(); render(); } catch (x) { toast(x.message, true); b.disabled = false; } };
  return [h('h1.headline', {}, tr`Telefon`), h('p.sub', {}, tr`Das Dashboard auf dem Telefon, solange es im selben WLAN ist wie dieser Rechner. Nur zum Ansehen: Von dort lässt sich nichts starten, freigeben oder ändern.`),
    h('section', {}, h('h2', {}, tr`Gerät verbinden`), code && link ? h('div.pair', {}, codePicture(link.qr), h('div', {}, h('p', {}, h('b', {}, tr`Lies den Code mit der Kamera des Telefons.`), tr` Er gilt einmal und bis `, clock(code.until), tr` Uhr.`), h('p.dim', {}, tr`Adresse: http://${link.address}:${p?.port ?? ''} (${link.name})`), code.links.length > 1 && [h('p.dim', {}, tr`Dieser Rechner hat mehrere Netze. Öffnet das Telefon die Seite nicht, nimm ein anderes:`), h('div.range', { role: 'group', 'aria-label': tr`Netz` }, code.links.map((l, i) => h('button', { 'data-key': 'net' + i, 'aria-pressed': String(i === net), onclick: () => { net = i; render(); } }, l.name)))], h('p.dim', {}, tr`Fragt Windows beim ersten Mal, ob Node.js im Netz erreichbar sein darf: für private Netze erlauben.`)))
      : [h('p', {}, tr`Der Code erscheint hier auf dem Bildschirm. Erst damit öffnet Stationmaster den Zugang.`), h('div.buttons', {}, h('button.btn.main', { 'data-key': 'pair', onclick: show }, tr`Code anzeigen`))]),
    h('section', {}, h('h2', {}, tr`Verbundene Geräte`), p?.devices.length ? h('ul.list', {}, p.devices.map(d => h('li', {}, h('div.row', {}, h('time', {}, tr`seit ${when(d.since)}`), h('span.pic', {}, lamp('ready')), h('div', {}, h('p', {}, d.name), h('small', {}, tr`zuletzt gesehen ${when(d.last)}`)), btn(tr`Trennen`, async () => { await ask({ title: tr`${d.name} trennen?`, text: tr`Das Gerät sieht das Dashboard nicht mehr, bis du es neu verbindest.`, ok: tr`Trennen`, body: { do: 'phoneDrop', id: d.id }, done: tr`${d.name} ist getrennt.` }); askPhone(); }, '', 'drop' + d.id))))) : h('p.empty-note', {}, tr`Noch kein Gerät. Solange keines verbunden ist und kein Code angezeigt wird, ist der Zugang geschlossen.`)),
    h('p.note', {}, tr`Die Verbindung im WLAN ist nicht verschlüsselt: Wer im selben Netz mitliest, kann sehen, was das Dashboard zeigt. Nimm sie nur im eigenen Netz. Auf dem Telefon lässt sich die Seite zum Startbildschirm hinzufügen.`)];
}

/* ---------- modules ---------- */
const extensions = moduleView({ h, lamp, btn: setUp, link, button: btn, ask: async o => { const ok = await ask(o); await askModule(ok); return ok; }, act, toast, fresh: () => askModule() }), onModule = () => /^#\/module\b/.test(location.hash); let parts = null, partsWrong = null;
/** at once: after a switch the page is drawn anew even if the cursor is still in the field */
async function askModule(once = false) { if (!onModule()) return; try { const r = await fetch('/api/module'); if (!r.ok) throw new Error(await r.text()); parts = await r.json(); partsWrong = null; } catch (e) { partsWrong = e.message; } if (onModule()) { if (!once && holding()) load.late = true; else render(); } }

/* ---------- productivity ---------- */
const product = productView({ h, when, again: () => render() }), onProduct = () => /^#\/produktivitaet\b/.test(location.hash); let output = null, outputWrong = null;
async function askProduct() {
  clearTimeout(askProduct.timer); if (!onProduct()) return;
  try { const r = await fetch('/api/produktivitaet'); if (!r.ok) throw new Error(await r.text()); output = await r.json(); outputWrong = null; } catch (e) { outputWrong = e.message; }
  if (onProduct()) { if (holding()) load.late = true; else render(); } clearTimeout(askProduct.timer); askProduct.timer = setTimeout(askProduct, 5 * MIN);
}
const online = () => state.agents.flatMap(a => a.posts.filter(p => p.state === 'gepostet').map(p => ({ t: p.posted, b: a.group })));

/* ---------- frame ---------- */
/** the green number in the menu: always there, quiet at zero */
const active = (id, n, label) => { const b = $(id); b.hidden = false; b.textContent = n; b.title = label; b.setAttribute('aria-label', label); b.classList.toggle('none', !n); };
function render() {
  if (!state) return; const [path, query] = location.hash.replace(/^#\/?/, '').split('?'), [view, id] = path.split('/'), key = document.activeElement?.dataset?.key, scroll = $('[data-scroll]')?.scrollTop, opened = [...document.querySelectorAll('details.prompt')].map(d => d.open), y = scrollY;
  tip.hidden = true; if (view === 'dashboard') { if (main.firstChild !== deck.el || main.childNodes.length > 1) main.replaceChildren(deck.el); deck.start(); } else { deck.stop(); main.replaceChildren(...(view === 'telefon' ? phonePage() : view === 'module' ? extensions(parts, partsWrong, state.agents) : view === 'agent' ? agentPage(id, new URLSearchParams(query)) : view === 'beitraege' ? postsPage() : view === 'neu' ? formPage(id) : view === 'log' ? logPage(new URLSearchParams(query)) : view === 'kosten' ? costPage() : view === 'produktivitaet' ? product(output, outputWrong, online()) : view === 'waechter' ? watcher(notes, notesWrong) : view === 'claude' ? sessions.page(talk, talkWrong) : view === 'leitstand' ? home() : diary(today, todayWrong, wanting(), view, path.split('/').slice(1).map(plain))).flat(3).filter(Boolean)); }
  const same = render.path === path, details = [...document.querySelectorAll('details.prompt')]; if (same) { if (render.query === query && details.length === opened.length) details.forEach((d, i) => { d.open = opened[i]; }); if (scroll && $('[data-scroll]')) $('[data-scroll]').scrollTop = scroll; if (key) document.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true }); scrollTo(0, y); tip.hidden = true; } else { scrollTo(0, 0); if (render.path !== undefined) main.focus({ preventScroll: true }); }
  const on = state.agents.filter(a => a.runs.some(r => r.running)).length; active('#running', on, `${on} ${on === 1 ? tr`Agent läuft` : tr`Agenten laufen§Zahl`}`);
  const w = allPosts().filter(waits).length; $('#waiting').hidden = !w; $('#waiting').textContent = w; const bad = state.issues.filter(i => i.level !== 'healed').length, log = $('#alertslog'), more = $('#alerts'); log.hidden = !bad; log.textContent = bad; log.title = bad === 1 ? tr`Eine Meldung im Log` : tr`${bad} Meldungen im Log`; more.hidden = !(bad + w); more.textContent = bad + w; more.title = [w && (w === 1 ? tr`ein Beitrag wartet auf deine Freigabe` : tr`${w} Beiträge warten auf deine Freigabe`), bad && (bad === 1 ? tr`eine Meldung im Log` : tr`${bad} Meldungen im Log`)].filter(Boolean).join(', ');
  $('[data-nav="tickets"]').hidden = state.on?.devops === false; drawEye(); render.path = path; render.query = query; for (const n of document.querySelectorAll('[data-nav]')) { if (n.dataset.nav === (view === 'agent' ? 'leitstand' : view)) n.setAttribute('aria-current', 'page'); else n.removeAttribute('aria-current'); } $('#more').classList.toggle('here', !!$('#more [aria-current]')); document.title = (state.agents.some(a => a.lamp.kind === 'halt') ? '● ' : '') + 'Stationmaster';
}
async function load(now_) {
  try {
    const r = await fetch('/api/state'); if (!r.ok) throw new Error(await r.text()); const s = await r.json(); offset = s.now - Date.now(); state = s; $('#date').textContent = new Date(now()).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
    const { now: _, at: __, key: ___, ...rest } = s, print = JSON.stringify(rest), minute = Math.floor(s.now / MIN), stale = location.hash.startsWith('#/leitstand') && load.minute !== minute; if (print !== seen || stale) { seen = print; load.minute = minute; if (now_ || render.path === undefined || !holding()) render(); else load.late = true; }
  } catch (e) { if (!state) main.replaceChildren(h('p.loading', {}, tr`Stationmaster antwortet nicht. ${e.message}`)); else $('#date').textContent = tr`Verbindung zu Stationmaster unterbrochen`; }
  clearTimeout(load.timer); load.timer = setTimeout(load, document.hidden ? 60000 : state?.agents.some(a => a.runs.some(r => r.running && r.current)) ? 4000 : 10000);
}
/** nothing jumps away under the pointer
    or while the user types, reads an opened prompt or decides */
const mic = dictation({ on: () => !!state?.hears, key: () => state.key, toast });
const holding = () => !tip.hidden || busy || mic.busy() || location.hash.startsWith('#/neu') || !!document.activeElement?.closest?.('.modform') || $('#confirm').open || document.activeElement?.matches?.('main select') || (/^(question|jot|topic|newtitle|newdue|why\d+)$/.test(document.activeElement?.dataset?.key ?? '') && !!document.activeElement.value) || !!main.querySelector('details.prompt[open] pre:hover'); setInterval(() => { if (load.late && !holding()) { load.late = false; render(); } }, 1000);
const tick = () => { $('#clock').textContent = new Date(now()).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit', second: '2-digit' }); for (const el of document.querySelectorAll('[data-since]')) el.textContent = hms(now() - Number(el.dataset.since)); }; tick(); setInterval(tick, 1000);
/* the menu closes when something is chosen, elsewhere clicked, or with Escape */
addEventListener('click', e => { const m = $('#more'); if (m.open && (!m.contains(e.target) || e.target.closest('a'))) m.open = false; }); addEventListener('keydown', e => { const m = $('#more'); if (e.key === 'Escape' && m.open) { m.open = false; m.querySelector('summary').focus(); } });
addEventListener('hashchange', render); addEventListener('hashchange', () => { if (onToday()) askToday(); if (onClaude()) askClaude(); if (onProduct()) askProduct(); if (onWatcher()) askWatcher(); if (onPhone()) askPhone(); askModule(); }); let sizing; addEventListener('resize', () => { clearTimeout(sizing); sizing = setTimeout(render, 150); }); addEventListener('scroll', () => { tip.hidden = true; }, true);
dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); }); dialog.addEventListener('close', () => dialog.replaceChildren());
load(); setTimeout(watchMachine, 300); askDay(); askClaude(); askProduct(); askToday(); askWatcher(); askPhone(); askModule();
