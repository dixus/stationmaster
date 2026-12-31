// Sends one mail or one Teams message in the person's name, through Microsoft Graph. Only the button on the page "Heute" gets here, after the person has seen recipient and text; no agent may import this.
// The sign-in is its own, apart from the one that reads mail (wissen/post.mjs), and lies encrypted for this Windows user in senden.dat in the data folder.
//   node server/senden.mjs anmelden    sign in once in the browser
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { entry, markSent } from './heute.mjs';
import { DATA, SENDING } from './ort.mjs';
import { lock, unlock } from './tresor.mjs';
import { mark as close, markReply, one } from '../wissen/eingang.mjs';
import { tr } from '../public/sprache.js';

const KEPT = join(DATA, 'senden.dat'), NEEDS = ['Mail.Send', 'Chat.Create', 'ChatMessage.Send', 'User.ReadBasic.All'], SCOPE = [...NEEDS.map(s => 'https://graph.microsoft.com/' + s), 'openid', 'offline_access'].join(' ');
// (tests put a stand-in on this computer in the place of Microsoft, never another address)
const STAND = /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.ZENTRALE_GRAPH ?? '') ? process.env.ZENTRALE_GRAPH : null, GRAPH = STAND ?? 'https://graph.microsoft.com/v1.0', AGAIN = 'node server/senden.mjs anmelden';
export { lock, unlock };
async function store(refresh) { mkdirSync(DATA, { recursive: true }); writeFileSync(KEPT + '.neu', await lock(refresh)); renameSync(KEPT + '.neu', KEPT); }

const SIGN = join(DATA, 'signatur.html'), LOGO = join(DATA, 'signatur.png'), designed = () => (existsSync(SIGN) ? readFileSync(SIGN, 'utf8').trim() : '');
/** a designed signature as plain text, for the look before sending */
export const flat = html => html.replace(/\s+/g, ' ').replace(/<br\s*\/?>|<\/(div|p|tr|td|table)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').split('\n').map(l => l.trim()).filter(Boolean).join('\n');
const plainly = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** text and signature as Microsoft wants them. With signatur.html in the data folder the mail goes out designed, its picture as "cid:logo"; what the person wrote stays text */
export function letter(text) {
  const html = designed(), below = SENDING?.signature; if (!html) return { body: { contentType: 'Text', content: below ? `${text}\n\n${below}` : text } };
  const logo = html.includes('cid:logo'); if (logo && !existsSync(LOGO)) throw new Error(tr`Das Bild der Signatur fehlt (signatur.png im Datenordner).`);
  return { body: { contentType: 'HTML', content: `<html><body><div style="font-family:Aptos,Calibri,Helvetica,sans-serif; font-size:11pt; color:rgb(0,0,0)">${plainly(text).replace(/\n/g, '<br>')}</div><br>${html}</body></html>` }, ...(logo ? { attachments: [{ '@odata.type': '#microsoft.graph.fileAttachment', name: 'logo.png', contentType: 'image/png', contentId: 'logo', isInline: true, contentBytes: readFileSync(LOGO).toString('base64') }] } : {}) };
}
/** what the page needs to know: can it send, and what goes below a mail */
export const sending = () => ({ ready: !!STAND || (!!SENDING && existsSync(KEPT)), signature: flat(designed()) || (SENDING?.signature ?? '') });
const login = (path, body) => fetch(`https://login.microsoftonline.com/${SENDING.tenant}/oauth2/v2.0/${path}`, { method: 'POST', body: new URLSearchParams({ client_id: SENDING.app, ...body }), signal: AbortSignal.timeout(30000) }).then(r => r.json());
const need = () => { if (!SENDING) throw new Error(tr`In einstellungen.json fehlt „senden“ (mandant und app).`); };
export async function signIn(tell) {
  need(); const d = await login('devicecode', { scope: SCOPE }); if (!d.device_code) throw new Error(d.error_description ?? tr`Anmeldung nicht möglich.`); tell(d);
  for (const end = Date.now() + d.expires_in * 1000; Date.now() < end;) {
    await new Promise(r => setTimeout(r, (d.interval ?? 5) * 1000)); const t = await login('token', { grant_type: 'urn:ietf:params:oauth:grant-type:device_code', device_code: d.device_code });
    if (t.refresh_token) { await store(t.refresh_token); return; } if (t.error !== 'authorization_pending' && t.error !== 'slow_down') throw new Error(t.error_description ?? t.error);
  }
  throw new Error(tr`Die Anmeldung wurde nicht rechtzeitig bestätigt.`);
}
let held = null, asking = null;
/** a short-lived key and whose it is; both stay in memory */
async function key() {
  if (STAND) return { token: 'test', me: '00000000-0000-4000-8000-000000000001' }; if (held?.until > Date.now()) return held;
  asking ??= (async () => {
    need(); if (!existsSync(KEPT)) throw new Error(tr`Zum Senden noch nicht angemeldet (${AGAIN}).`);
    const t = await login('token', { grant_type: 'refresh_token', refresh_token: await unlock(readFileSync(KEPT)), scope: SCOPE }); if (!t.access_token || !t.id_token) throw new Error(tr`Die Anmeldung zum Senden gilt nicht mehr (${AGAIN}). ${t.error ?? ''}`.trim());
    if (t.refresh_token) await store(t.refresh_token); held = { token: t.access_token, me: JSON.parse(Buffer.from(t.id_token.split('.')[1], 'base64url')).oid, until: Date.now() + (t.expires_in - 300) * 1000 }; return held;
  })().finally(() => { asking = null; });
  return asking;
}
/** open: nobody knows whether it went out */
class Unclear extends Error {}
async function graph(method, path, body, once = false) {
  const { token } = await key(); let r;
  try { r = await fetch(GRAPH + path, { method, headers: { authorization: `Bearer ${token}`, prefer: 'IdType="ImmutableId"', ...(body ? { 'content-type': 'application/json' } : { consistencylevel: 'eventual' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(30000) }); }
  catch { throw new (once ? Unclear : Error)(tr`Microsoft 365 hat nicht geantwortet.`); }
  if (r.ok) return r.status === 202 || r.status === 204 ? null : r.json().catch(() => null);
  if (once && r.status >= 500) throw new Unclear(tr`Microsoft 365 meldet einen Fehler.`); const e = await r.json().catch(() => null); throw new Error(tr`Microsoft 365 lehnt ab: ${String(e?.error?.message ?? r.status).slice(0, 200)}`);
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, ADDRESS = /^[^\s@<>"',;:()[\]\\]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
const person = u => ({ id: u.id, name: String(u.displayName ?? ''), mail: u.mail ?? null });
/** colleagues whose name fits */
export async function people(q) {
  const words = String(q ?? '').replace(/["\\]/g, ' ').trim().slice(0, 60); if (words.length < 2) return [];
  return ((await graph('GET', `/users?$search=${encodeURIComponent(`"displayName:${words}"`)}&$select=id,displayName,mail&$top=8`))?.value ?? []).map(person);
}
/** the addresses a person typed, or a reason why not */
export function addresses(text) { const list = [...new Set(String(text ?? '').split(/[;,]/).map(s => s.trim()).filter(Boolean))]; if (!list.length) throw new Error(tr`Der Empfänger fehlt.`); if (list.length > 10) throw new Error(tr`Höchstens zehn Empfänger.`); const bad = list.find(a => a.length > 200 || !ADDRESS.test(a)); if (bad) throw new Error(tr`„${bad.slice(0, 60)}“ ist keine E-Mail-Adresse.`); return list; }

const going = new Set();
/** one draft of today, once. b: { key, made, kind, to, name, subject, text } as the person has just confirmed it; to: addresses for a mail, the id of a colleague for a chat. It is written down before it goes, so that a crash cannot send it twice */
export async function send(b) {
  if (!sending().ready) throw new Error(tr`Senden ist noch nicht eingerichtet (${AGAIN}).`);
  const id = String(b.key ?? ''), { f } = entry(id), kind = f.help?.kind, text = String(b.text ?? '').replace(/\r\n/g, '\n').trim(), subject = String(b.subject ?? '').replace(/\s+/g, ' ').trim();
  if (!['mail', 'chat'].includes(kind) || kind !== b.kind || !f.draft || f.draft.made !== b.made) throw new Error(tr`Der Entwurf wurde seitdem geändert, bitte neu ansehen.`); if (f.sent?.draft === f.draft.made || going.has(id)) throw new Error(tr`Dieser Entwurf ist schon verschickt.`);
  if (!text) throw new Error(tr`Der Text fehlt.`); if (text.length > 10000 || subject.length > 250) throw new Error(tr`Das ist zu lang.`);
  going.add(id);
  try {
    let go, to;
    if (kind === 'mail') {
      const list = addresses(b.to); if (!subject) throw new Error(tr`Der Betreff fehlt.`); to = list.join(', '); const written = letter(text);
      await key(); go = () => graph('POST', '/me/sendMail', { message: { subject, ...written, toRecipients: list.map(address => ({ emailAddress: { address } })) } }, true);
    } else {
      if (!UUID.test(String(b.to ?? ''))) throw new Error(tr`Bitte einen Kollegen aus der Liste wählen.`); const { me } = await key(), u = person(await graph('GET', `/users/${b.to}?$select=id,displayName,mail`)); if (u.name !== b.name) throw new Error(tr`Der Empfänger stimmt nicht mehr, bitte neu wählen.`); if (u.id === me) throw new Error(tr`Das bist du selbst.`); to = u.name;
      const member = x => ({ '@odata.type': '#microsoft.graph.aadUserConversationMember', roles: ['owner'], 'user@odata.bind': `https://graph.microsoft.com/v1.0/users('${x}')` });
      // (Teams gives back the chat the two already have)
      const chat = await graph('POST', '/chats', { chatType: 'oneOnOne', members: [member(me), member(u.id)] }); if (!chat?.id) throw new Error(tr`Der Chat ließ sich nicht öffnen.`); go = () => graph('POST', `/chats/${encodeURIComponent(chat.id)}/messages`, { body: { contentType: 'text', content: text } }, true);
    }
    const mark = { draft: f.draft.made, t: Date.now(), to }; markSent(id, { ...mark, unclear: true });
    try { await go(); } catch (e) { if (e instanceof Unclear) throw new Error(tr`${e.message} Ob die Nachricht rausging, ist unklar. Bitte in ${kind === 'mail' ? tr`Outlook unter „Gesendete Elemente“` : 'Teams'} nachsehen.`); markSent(id, null); throw e; }
    markSent(id, mark); return tr`${kind === 'mail' ? tr`E-Mail` : tr`Teams-Nachricht`} zu „${f.title}“ gesendet`;
  } finally { going.delete(id); }
}
/** the answer to a received mail, once, to the address the page showed. b: { id, made, to, text } */
export async function reply(b) {
  if (!sending().ready) throw new Error(tr`Senden ist noch nicht eingerichtet (${AGAIN}).`);
  const m = one(b.id), id = `mail ${m.doc}`, text = String(b.text ?? '').replace(/\r\n/g, '\n').trim();
  if (!m.draft || m.draft.made !== b.made) throw new Error(tr`Der Entwurf wurde seitdem geändert, bitte neu ansehen.`); if (m.sent?.draft === b.made || going.has(id)) throw new Error(tr`Dieser Entwurf ist schon verschickt.`);
  if (b.to !== m.reply) throw new Error(tr`Der Empfänger stimmt nicht mehr, bitte neu ansehen.`); const [address] = addresses(m.reply); if (!text) throw new Error(tr`Der Text fehlt.`); if (text.length > 10000) throw new Error(tr`Das ist zu lang.`);
  going.add(id);
  try {
    const written = letter(text); await key(); const sent = { draft: b.made, t: Date.now(), to: address }; markReply(m.doc, { ...sent, unclear: true });
    try { await graph('POST', `/me/messages/${encodeURIComponent(m.mid)}/reply`, { message: { toRecipients: [{ emailAddress: { address } }], ...written } }, true); }
    catch (e) { if (e instanceof Unclear) throw new Error(tr`${e.message} Ob die Antwort rausging, ist unklar. Bitte in Outlook unter „Gesendete Elemente“ nachsehen.`); markReply(m.doc, null); throw e; }
    markReply(m.doc, sent); close(m.doc, 'beantwortet'); return tr`E-Mail beantwortet`;
  } finally { going.delete(id); }
}

if (process.argv[1] === import.meta.filename) {
  if (process.argv[2] === 'anmelden') { await signIn(d => console.log(tr`Öffne ${d.verification_uri} und gib den Code ${d.user_code} ein.`)); console.log(tr`Angemeldet.`); } else console.log(AGAIN);
}
