// Orders that the user already handed to Claude Code: a conversation that begins with an order names its file (server/uebergabe.mjs). Read from the memory, so it counts only once the order was really sent.
import { open } from './speicher.mjs';
import { tr } from '../server/worte.mjs';

const DAYS = 14, FILE = /uebergaben\/(?:ticket|heute-\d{4}-\d\d-\d\d)-([\w-]+)\.md/g;
/** an entry of the day or a ticket the way the file name spells it */
const plain = key => String(key).replace(/[^\w-]/g, '');
/** → key => { title, t } of the conversation that works on it and was last used at t, or null. After two weeks without a word it no longer counts */
export function begun(now = Date.now(), days = DAYS) {
  const by = new Map(), rows = open().prepare("SELECT d.title, p.text, (SELECT max(t) FROM piece WHERE doc = d.id) AS t FROM piece p JOIN doc d ON d.id = p.doc WHERE d.kind = 'gespraech' AND p.me = 1 AND p.text LIKE '%uebergaben/%lies ihn zuerst%' ORDER BY t").all();
  for (const r of rows) if (r.t > now - days * 86400000) for (const [, key] of r.text.matchAll(FILE)) by.set(key, { title: r.title || tr`Ohne Namen`, t: r.t });
  return key => by.get(plain(key)) ?? null;
}
