// The view "Claude Code": all open sessions, what they do and what waits for the user. Text from transcripts is only ever set as text.
import { tr, LOCALE } from './sprache.js';
const SVG = 'http://www.w3.org/2000/svg';
// The operator, drawn for this page: o lamp, # body, e eyes, l and r arms, f feet.
const BODY = ['.....oo.....', '.....##.....', '..########..', '..#......#..', '..#.e..e.#..', '..#......#..', '..########..', '....####....', 'll.######.rr', '.l.######.r.', '...######...', '...ff..ff...'];
const TOOL = { shell: ['#....', '.#...', '#....', '.....', '..###'], read: ['##.##', '#.#.#', '#.#.#', '#.#.#', '##.##'], write: ['...##', '..###', '.###.', '##...', '#....'], web: ['.###.', '#.#.#', '#####', '#.#.#', '.###.'], agent: ['.###.', '.#.#.', '.###.', '#####', '.#.#.'], ask: ['.###.', '...#.', '..#..', '.....', '..#..'], think: ['.....', '.....', '#.#.#', '.....', '.....'] };

export function figure(status, kind) {
  const svg = document.createElementNS(SVG, 'svg'), groups = {}; svg.setAttribute('viewBox', '0 0 19 12'); svg.setAttribute('class', `figure ${status}`); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('shape-rendering', 'crispEdges');
  const draw = (map, dx, dy, name) => map.forEach((row, y) => [...row].forEach((c, x) => { if (c === '.') return; const cls = name ?? { o: 'light', '#': 'body', e: 'eyes', l: 'left', r: 'right', f: 'feet' }[c], g = groups[cls] ??= svg.appendChild(document.createElementNS(SVG, 'g')); g.setAttribute('class', cls); const p = document.createElementNS(SVG, 'rect'); for (const [k, v] of Object.entries({ x: x + dx, y: y + dy, width: 1, height: 1 })) p.setAttribute(k, v); g.append(p); }));
  draw(BODY, 0, 0); if (TOOL[kind]) draw(TOOL[kind], 13.5, 3, 'tool'); return svg;
}

export function claudeView({ h, since, when, many, agent }) {
  const count = (n, one, more) => { const s = many(n, one, more); return s[0].toUpperCase() + s.slice(1); };
  const works = s => s.status === 'busy' || (s.status === 'idle' && (s.agents.length > 0 || (s.jobs ?? []).some(j => !j.server))), waits = s => s.status === 'waiting';
  const reason = s => (s.doing?.kind === 'ask' ? s.doing.text : s.permission ? tr`Wartet auf deine Freigabe` : tr`Wartet auf deine Antwort`);
  const doing = d => [h('p.does', {}, d.text, d.more > 0 && h('span.dim', {}, tr` und ${d.more === 1 ? tr`ein weiterer Schritt` : d.more + tr` weitere Schritte`}`)), d.detail && h('p.detail1', {}, d.detail)];

  function helper(a) {
    return h('li', {}, figure('helper', a.doing?.kind ?? 'think'), h('div', {}, h('p', {}, h('b', {}, a.task || a.type), ' ', since(a.since)), h('small', {}, [a.type, a.model.replace(/^claude-/, ''), a.doing?.text ?? tr`Denkt nach`].filter(Boolean).join(' · '))));
  }
  const job = j => h('li', {}, figure('helper', 'shell'), h('div', {}, h('p', {}, h('b', {}, j.text), ' ', since(j.since)), h('small', {}, [j.server ? tr`Server im Hintergrund` : tr`Befehl im Hintergrund`, j.detail].filter(Boolean).join(' · '))));
  /** a Claude that one of the agents started: whose it is, at which step, and what it did last */
  const last = a => [h('p.dim', {}, [`${a.calls} ${a.calls === 1 ? tr`Schritt§klein` : tr`Schritte`}`, a.changed > 0 && tr`${a.changed} ${a.changed === 1 ? tr`Datei` : tr`Dateien§klein`} geändert`].filter(Boolean).join(', ')), a.recent.length > 0 && h('ol.lately', { 'aria-label': tr`Zuletzt§Sitzung` }, a.recent.toReversed().map(r => h('li', {}, h('time', {}, new Date(r.t).toLocaleTimeString(LOCALE)), h('span', {}, r.text, r.detail && h('span.dim', {}, ` ${r.detail}`)))))];
  function card(s) {
    const mine = s.agent && agent(s.agent);
    const wait = waits(s), own = s.status !== 'idle', d = s.doing, jobs = s.jobs ?? [], begun = own ? s.since : (s.agents[0] ?? jobs.find(j => !j.server))?.since;
    return h(`article.session${wait ? '.waits' : ''}`, {}, figure(wait ? 'waiting' : 'busy', wait ? 'ask' : own ? d?.kind ?? 'think' : s.agents.length ? 'agent' : 'shell'),
      h('div.what', {}, h('header', {}, h('h3', {}, mine ? h('a', { href: mine.href, 'data-key': 'mine' + s.id }, mine.name) : s.name), h('span.dim', { title: s.folder }, mine ? [mine.step, s.project].filter(Boolean).join(' · ') : s.project), s.background && h('span.tag', {}, tr`Hintergrund`), s.twice && h('span.tag', { title: tr`Dieses Gespräch ist in mehreren Terminals geöffnet. Gezeigt wird das zuletzt benutzte.` }, tr`Doppelt geöffnet`), begun && since(begun)),
        s.agent?.text && h('p', {}, s.agent.text),
        wait ? [h('p.does', {}, reason(s)), d && (d.kind === 'ask' ? d.detail && h('p.detail1', {}, d.detail) : [h('p', {}, d.text), d.detail && h('p.detail1', {}, d.detail)])] : own ? (d ? doing(d) : h('p.does', {}, tr`Denkt nach`, h('i.cursor'))) : h('p.does', {}, s.agents.length ? tr`Unteragenten arbeiten im Hintergrund` : tr`Ein Befehl läuft im Hintergrund`),
        s.say && h('p.say', {}, s.say), s.agent && last(s.agent)),
      s.agents.length > 0 && h('ul.helpers', { 'aria-label': tr`Unteragenten` }, s.agents.map(helper)),
      jobs.length > 0 && h('ul.helpers', { 'aria-label': tr`Befehle im Hintergrund` }, jobs.map(job)));
  }
  function limit(l) {
    const level = l.over ? '' : l.used >= 100 ? '.full' : l.used >= 90 || l.out ? '.near' : '', value = `${l.used.toLocaleString(LOCALE, { maximumFractionDigits: 1 })} %`;
    const note = l.over ? tr`Inzwischen zurückgesetzt, neuer Wert folgt.` : l.used >= 100 ? tr`Aufgebraucht.` : l.out ? tr`Reicht beim bisherigen Tempo nur bis ${when(l.out)}.` : l.sure ? tr`Reicht beim bisherigen Tempo bis zum Zurücksetzen.` : tr`Für eine Prognose ist es noch zu früh.`;
    return h(`div.limit${level}`, {}, h('header', {}, h('span', {}, l.name), h('b', {}, l.over ? '–' : value)), h('div.fill', { role: 'img', 'aria-label': `${l.name}: ${l.over ? tr`zurückgesetzt` : value}` }, h('i', { style: { width: (l.over ? 0 : Math.min(100, l.used)) + '%' } })), h('small', {}, l.over ? '' : tr`Neu ab ${when(l.reset)}`), h('small', {}, note));
  }
  const limitsPart = l => h('section', {}, h('h2', {}, tr`Nutzungslimits`), l?.rows.length ? [h('div.limits', {}, l.rows.map(limit)), h('p.note', {}, tr`Stand ${when(l.at)}${l.old ? tr`, also veraltet. Läuft das Claude Usage Overlay noch?` : tr`, aus dem Claude Usage Overlay.`}`)] : h('p.empty-note', {}, tr`Keine Werte. Sie kommen aus dem Claude Usage Overlay; ist es gestartet?`));

  function page(data, wrong) {
    if (!data) return [h('h1.headline', {}, 'Claude Code'), h('p.sub', {}, wrong ? tr`Die Sitzungen ließen sich nicht lesen. ${wrong}` : tr`Lese die Sitzungen …`)];
    const all = data.sessions, waiting = all.filter(waits), busy = all.filter(works), odd = all.filter(s => s.status === 'unknown'), stopped = all.filter(s => s.limit && !works(s)), quiet = all.filter(s => s.status === 'idle' && !works(s) && !s.limit);
    const first = !data.found ? tr`Claude Code ist auf diesem Rechner nicht zu finden.` : waiting.length ? tr`${count(waiting.length, tr`Sitzung wartet`, tr`Sitzungen warten`)} auf dich.`.replace(/^Ein /, tr`Eine `) : busy.length ? `${count(busy.length, tr`Sitzung arbeitet`, tr`Sitzungen arbeiten`)}.`.replace(/^Ein /, tr`Eine `) : tr`Gerade arbeitet keine Sitzung.`;
    return [h('h1.headline', {}, first), h('p.sub', {}, tr`Am Arbeiten: ${busy.length}, wartet auf dich: ${waiting.length}, offen und ruhig: ${quiet.length}${stopped.length ? tr`, vom Limit gestoppt: ${stopped.length}` : ''}.${wrong ? tr` Die Anzeige ist gerade nicht aktuell.` : ''}`),
      limitsPart(data.limits),
      waiting.length > 0 && h('section', {}, h('h2', {}, tr`Wartet auf dich`), waiting.map(card), h('p.note', {}, tr`Antworten kannst du nur in der Sitzung selbst.`)),
      stopped.length > 0 && h('section', {}, h('h2', {}, tr`Vom Limit gestoppt`), rows(stopped, goesOn), h('p.note', {}, tr`Von selbst geht keine weiter. Schreib in der Sitzung „weiter“, sobald das Limit zurückgesetzt ist.`)),
      h('section', {}, h('h2', {}, tr`Arbeitet gerade`), busy.length ? busy.map(card) : h('p.empty-note', {}, tr`Gerade arbeitet keine Sitzung.`)),
      odd.length > 0 && h('section', {}, h('h2', {}, tr`Stand unbekannt`), h('p.note', {}, tr`Diese Angabe von Claude Code kennt Stationmaster nicht. Vielleicht hat ein Update das Format geändert.`), rows(odd)),
      quiet.length > 0 && h('section', {}, h('h2', {}, tr`Offen, aber ruhig`), rows(quiet))];
  }
  const goesOn = s => (s.limit.free ? tr`Kann weitergehen, das Limit ist zurückgesetzt.` : s.limit.until ? tr`Geht ab ${when(s.limit.until)} weiter.` : tr`Wann es weitergeht, sagt Claude Code nicht.`);
  const rows = (list, tell = s => s.say) => h('ul.quiet', {}, list.map(s => h('li', {}, h('time', {}, s.last ? when(s.last) : '–'), h('span.dim', { title: s.folder }, s.project), h('div', {}, h('b', {}, s.name), tell(s) && h('small', {}, tell(s))))));
  return { page, asking: data => data?.sessions.filter(waits) ?? [], working: data => data?.sessions.filter(works).length ?? 0, waiting: data => data?.sessions.filter(waits).length ?? 0 };
}
