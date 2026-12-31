// The page of a paired telephone: the dashboard and a clock, nothing to press.
import { dashboard } from './dash.js';
import { tr, LOCALE } from './sprache.js';
const main = document.querySelector('#main'), note = text => { const p = document.createElement('p'); p.className = 'loading'; p.textContent = text; main.replaceChildren(p); };
const board = dashboard({ links: false, gone: text => note(text || tr`Dieses Gerät ist nicht mehr verbunden.`) });
main.replaceChildren(board.el); board.start();
const tick = () => { document.querySelector('#clock').textContent = new Date(board.now()).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit', second: '2-digit' }); }; tick(); setInterval(tick, 1000);
