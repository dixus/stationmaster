// The page "Module": what is switched on, what the rest lacks, and the built-in agents that have no Windows task yet. A switch changes the settings file; it counts for the page after a restart. Paths, programs and plugins are only ever entered by hand.
import { tr } from './sprache.js';
const LABEL = { 'aufgaben.planner': () => tr`Kennung des Plans`, 'devops.organisation': () => tr`Organisation`, 'devops.projekt': () => tr`Projekt§DevOps`, 'post.mandant': () => tr`Mandant (Kennung)`, 'post.app': () => tr`App (Kennung)`, 'senden.mandant': () => tr`Mandant (Kennung)`, 'senden.app': () => tr`App (Kennung)` };
export const moduleView = ({ h, lamp, btn, link, button, ask, act, toast, fresh }) => {
const typed = {};
/** what else happens when a module goes off */
const loss = m => ({ ki: tr`Danach wertet Claude Code deine persönlichen Texte aus, auch die der Agenten beim nächsten Lauf. Mails liest Claude nur, wenn du das in der Datei erlaubt hast.`, planner: tr`„Heute“ zeigt dann die eigene Liste. Im Planner ändert sich nichts.`, mail: tr`Auch der Posteingang geht damit aus. Was das Gedächtnis schon weiß, bleibt.` }[m.id] ?? '');
const turn = (m, on, values) => ask({ title: on ? tr`${m.name} einschalten?` : tr`${m.name} ausschalten?`, text: on ? tr`Die Seite zeigt es nach einem Neustart von Stationmaster. Pausierte Agenten setzt du danach selbst fort.` : [loss(m), tr`Deine Angaben bleiben erhalten. Agenten, die das Modul brauchen, werden pausiert. Die Seite zeigt es nach einem Neustart von Stationmaster.`].filter(Boolean).join(' '), ok: on ? tr`Einschalten` : tr`Ausschalten`, body: { do: 'module', id: m.id, on, values }, done: tr`Gespeichert.` });
const form = m => { const mine = typed[m.id] ??= {}; return h('form.modform', { onsubmit: async e => { e.preventDefault(); if (await turn(m, true, { ...mine })) delete typed[m.id]; } }, m.fields.map(f => h('input', { 'data-key': 'mod' + f, 'aria-label': LABEL[f](), placeholder: LABEL[f](), value: mine[f] ?? '', maxlength: 200, autocomplete: 'off', spellcheck: 'false', oninput: e => { mine[f] = e.target.value; } })), h('button.btn', { type: 'submit' }, tr`Einschalten`)); };
const control = m => (m.wanted === undefined ? null : m.wanted ? button(tr`Ausschalten`, () => turn(m, false), '', 'mod' + m.id) : m.entered ? button(tr`Einschalten`, () => turn(m, true), '.main', 'mod' + m.id) : null);
const said = m => (m.wanted === undefined || m.wanted === m.on ? (m.on ? tr` an` : tr` aus`) : m.wanted ? tr` an nach dem Neustart` : tr` aus nach dem Neustart`);
/** the server comes back with another key; the page has to be loaded anew for it */
async function restart(e) {
  const b = e.currentTarget; b.disabled = true; b.textContent = tr`Startet neu …`; let old;
  try { old = (await (await fetch('/api/state')).json()).key; await act({ do: 'restart' }); } catch (x) { toast(x.message, true); b.disabled = false; b.textContent = tr`Jetzt neu starten`; return; }
  for (let i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 500)); try { const r = await fetch('/api/state'); if (r.ok && (await r.json()).key !== old) return location.reload(); } catch { /* not back yet */ } }
  toast(tr`Stationmaster meldet sich nicht zurück. Starte es von Hand mit stationmaster.cmd.`, true); fresh();
}
return (data, wrong, agents) => {
  const open = agents.filter(a => a.setup), row = m => h('li', {}, h('div.module', {}, h('span.pic', {}, lamp(m.on ? 'ready' : 'off')), h('div', {}, h('p', {}, h('b', {}, m.name), h('span.dim', {}, said(m))), h('p', {}, m.what), m.how && h('small', {}, m.how), m.note && h('small.wrong', {}, m.note), m.fields?.length > 0 && form(m)), control(m)));
  const on = data?.list.filter(m => m.on) ?? [], off = data?.list.filter(m => !m.on) ?? [];
  return [h('h1.headline', {}, tr`Module`), h('p.sub', {}, tr`Die Grundversion braucht nur Node und Claude Code. Alles hier schaltest du bei Bedarf dazu.`),
    wrong && h('p.wrong', {}, tr`Das ließ sich nicht lesen. ${wrong}`), !data && !wrong && h('p.loading', {}, tr`Sehe nach, was eingerichtet ist …`),
    data && h('p', {}, { azure: tr`Persönliche Texte wertet dein eigenes Azure aus, Claude bekommt sie von den Agenten von Stationmaster nicht.`, claude: tr`Persönliche Texte wertet Claude Code aus.` }[data.reader] ?? tr`Zurzeit wertet niemand Texte aus: Es fehlt Claude Code oder eine richtige Angabe zu Azure.`),
    data?.pending && h('div.restart', { role: 'status' }, h('p', {}, tr`Die Einstellungen sind geändert. Sie gelten nach einem Neustart, die Seite ist dabei ein paar Sekunden weg.`), h('button.btn.main', { 'data-key': 'restart', onclick: restart }, tr`Jetzt neu starten`)),
    open.length > 0 && h('section', {}, h('h2', {}, tr`Agenten zum Einrichten (${open.length})`), h('p.note', {}, tr`Sie gehören zu Stationmaster und laufen erst, wenn du sie einrichtest. Dabei entsteht eine Windows-Aufgabe, die du jederzeit pausieren kannst.`), h('ul.list', {}, open.map(a => h('li', {}, h('div.module', {}, h('span.pic', {}, lamp('off')), h('div', {}, h('p', {}, h('a', { href: link(a) }, h('b', {}, a.name)), h('span.dim', {}, ` ${a.setup}`)), h('p', {}, a.purpose)), btn(a)))))),
    on.length > 0 && h('section', {}, h('h2', {}, tr`Eingeschaltet (${on.length})`), h('ul.list', {}, on.map(row))),
    off.length > 0 && h('section', {}, h('h2', {}, tr`Ausgeschaltet (${off.length})`), h('p.note', {}, tr`Wo kein Feld und kein Knopf steht, trägst du die Angaben von Hand in die Datei einstellungen.json ein oder installierst das Genannte.`), h('ul.list', {}, off.map(row)))];
};
};
