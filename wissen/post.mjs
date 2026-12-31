// The person's mail: what was sent and, if the settings say so, what came in (wissen/eingang.mjs). Read through Microsoft Graph with a sign-in of its own that may only read. Nothing is written, sent or deleted there.
// The sign-in lies in post.dat in the data folder, encrypted for this Windows user, and never leaves this computer.
//   node wissen/post.mjs anmelden      sign in once in the browser
//   node wissen/post.mjs zaehlen 90    how much was sent in the last 90 days; no text leaves this computer
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA, MAIL } from '../server/ort.mjs';
import { lock, unlock } from '../server/tresor.mjs';
import { tr } from '../server/worte.mjs';

const KEPT = join(DATA, 'post.dat'), PLAIN = join(DATA, 'post.json'), SCOPE = 'https://graph.microsoft.com/Mail.Read offline_access', GRAPH = 'https://graph.microsoft.com/v1.0';
const login = (path, body) => fetch(`https://login.microsoftonline.com/${MAIL.tenant}/oauth2/v2.0/${path}`, { method: 'POST', body: new URLSearchParams({ client_id: MAIL.app, ...body }) }).then(r => r.json());
/** false: no mail here, or nobody signed in yet */
export const signedIn = () => !!MAIL && (existsSync(KEPT) || existsSync(PLAIN));
/** the sign-in, encrypted. The file it once lay in as plain text goes only after the new one could be read back */
export async function store(refresh) { const next = `${KEPT}.${process.pid}`; writeFileSync(next, await lock(refresh)); if ((await unlock(readFileSync(next))) !== refresh) { rmSync(next); throw new Error(tr`Post: Die Anmeldung ließ sich nicht verschlüsselt ablegen.`); } renameSync(next, KEPT); rmSync(PLAIN, { force: true }); }
export async function kept() { if (existsSync(KEPT)) return unlock(readFileSync(KEPT)); if (!existsSync(PLAIN)) throw new Error(tr`Post: noch nicht angemeldet (node wissen/post.mjs anmelden).`); const { refresh } = JSON.parse(readFileSync(PLAIN, 'utf8')); await store(refresh); return refresh; }
const need = () => { if (!MAIL) throw new Error(tr`Post: In einstellungen.json fehlt „post“ (mandant und app).`); };

/** sign in at the browser with a code. `tell` gets the address and the code, → when it is done */
export async function signIn(tell) {
  need(); const d = await login('devicecode', { scope: SCOPE }); if (!d.device_code) throw new Error(tr`Post: ${d.error_description ?? tr`Anmeldung nicht möglich.`}`); tell(d);
  for (const end = Date.now() + d.expires_in * 1000; Date.now() < end;) {
    await new Promise(r => setTimeout(r, (d.interval ?? 5) * 1000)); const t = await login('token', { grant_type: 'urn:ietf:params:oauth:grant-type:device_code', device_code: d.device_code });
    if (t.refresh_token) { await store(t.refresh_token); return; } if (t.error !== 'authorization_pending' && t.error !== 'slow_down') throw new Error(tr`Post: ${t.error_description ?? t.error}`);
  }
  throw new Error(tr`Post: Die Anmeldung wurde nicht rechtzeitig bestätigt.`);
}
async function token() {
  need(); const refresh = await kept();
  const t = await login('token', { grant_type: 'refresh_token', refresh_token: refresh, scope: SCOPE }); if (!t.access_token) throw new Error(tr`Post: Die Anmeldung gilt nicht mehr (node wissen/post.mjs anmelden). ${t.error ?? ''}`);
  if (t.refresh_token && t.refresh_token !== refresh) await store(t.refresh_token); return t.access_token;
}

/** where what somebody else wrote begins in a mail: the quoted mail below an answer */
const QUOTED = /^(-{2,} ?(Ursprüngliche Nachricht|Original Message|Weitergeleitete Nachricht|Forwarded message).*|_{10,}\s*|(Von|From): .+\n(Gesendet|Sent|Datum|Date): .*|Am .+ schrieb .+:\s*|On .+ wrote:\s*)$/im;
const BYE = /^(Mit freundlichen Grüßen|Mit freundlichem Gruß|Viele Grüße|Beste Grüße|Liebe Grüße|Herzliche Grüße|Schöne Grüße|Gruß|Grüße|VG|LG|MfG|Best regards|Kind regards|Regards)(?!\p{L})[^\n]{0,40}$/imu;
/** only what the person wrote: without the quoted mail below, without the signature after the greeting, without empty lines in rows */
export const own = text => { const s = String(text ?? '').replace(/\r/g, ''), at = s.search(QUOTED), mine = at < 0 ? s : s.slice(0, at), bye = BYE.exec(mine); return (bye ? mine.slice(0, bye.index + bye[0].length) : mine).replace(/\n{3,}/g, '\n\n').trim(); };
const who = list => (list ?? []).map(r => r.emailAddress?.name || r.emailAddress?.address).filter(Boolean);
/** one mail as the memory reads it */
export const mail = m => ({ id: m.id, thread: m.conversationId, t: Date.parse(m.sentDateTime), subject: m.subject ?? '', to: who(m.toRecipients), cc: who(m.ccRecipients), text: own(m.body?.content) });

/** all sent mail since `since`, oldest last. `get` can be replaced for tests */
export async function sent(since, get = null) {
  const key = get ? null : await token(), list = [];
  get ??= url => fetch(url, { headers: { authorization: `Bearer ${key}`, prefer: 'outlook.body-content-type="text"' } }).then(async r => { if (!r.ok) throw new Error(tr`Post: Graph antwortet mit ${r.status}.`); return r.json(); });
  for (let url = `${GRAPH}/me/mailFolders/sentitems/messages?$select=id,conversationId,subject,sentDateTime,toRecipients,ccRecipients,body&$filter=${encodeURIComponent(`sentDateTime ge ${new Date(since).toISOString()}`)}&$orderby=${encodeURIComponent('sentDateTime desc')}&$top=50`; url;) { const page = await get(url); list.push(...page.value.map(mail)); url = page['@odata.nextLink']; }
  return list;
}
const reader = async () => { const key = await token(); return url => fetch(url, { headers: { authorization: `Bearer ${key}`, prefer: 'IdType="ImmutableId", outlook.body-content-type="text"' }, signal: AbortSignal.timeout(60000) }).then(async r => { if (!r.ok) throw new Error(tr`Post: Graph antwortet mit ${r.status}.`); return r.json(); }); };
async function pages(get, folder, select, field, since, top) { get ??= await reader(); const list = []; for (let url = `${GRAPH}/me/mailFolders/${folder}/messages?$select=${select}&$filter=${encodeURIComponent(`${field} ge ${new Date(since).toISOString()}`)}&$orderby=${encodeURIComponent(`${field} desc`)}&$top=${top}`; url;) { const page = await get(url); list.push(...page.value); url = page['@odata.nextLink']; } return list; }
/** what came into the inbox since then, as Graph tells it. The ids stay the same when a mail is moved */
export const received = (since, get = null) => pages(get, 'inbox', 'id,conversationId,subject,receivedDateTime,from,replyTo,toRecipients,body,webLink,internetMessageHeaders', 'receivedDateTime', since, 50);
/** what was written in a conversation after that moment, by anyone, in any folder, oldest first → [{ id, t, name, text }] */
export async function since(thread, t, get = null) {
  const r = await (get ?? await reader())(`${GRAPH}/me/messages?$filter=${encodeURIComponent(`conversationId eq '${thread.replaceAll("'", "''")}'`)}&$select=id,receivedDateTime,from,isDraft,body&$top=50`);
  return r.value.filter(m => !m.isDraft && Date.parse(m.receivedDateTime) > t + 1000).map(m => ({ id: m.id, t: Date.parse(m.receivedDateTime), name: m.from?.emailAddress?.name || m.from?.emailAddress?.address || tr`Unbekannt`, text: own(m.body?.content) })).sort((a, b) => a.t - b.t);
}
/** what came with a mail, without the contents, and one of them with its content. An attached mail is opened as well */
export const attachments = async (id, get = null) => (await (get ?? await reader())(`${GRAPH}/me/messages/${encodeURIComponent(id)}/attachments?$select=id,name,contentType,size,isInline`)).value;
export const attachment = async (id, file, isMail = false, get = null) => (get ?? await reader())(`${GRAPH}/me/messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(file)}${isMail ? '?$expand=microsoft.graph.itemattachment/item' : ''}`);
/** the ids that are still in the inbox */
export const present = async (since, get = null) => new Set((await pages(get, 'inbox', 'id', 'receivedDateTime', since, 500)).map(m => m.id));
/** when the person last wrote in each conversation, and from which addresses. → { threads, me } */
export async function answered(since, get = null) { const threads = new Map(), me = new Set(); for (const m of await pages(get, 'sentitems', 'conversationId,sentDateTime,from', 'sentDateTime', since, 500)) { threads.set(m.conversationId, Math.max(threads.get(m.conversationId) ?? 0, Date.parse(m.sentDateTime))); const a = m.from?.emailAddress?.address; if (a) me.add(a.toLowerCase()); } return { threads, me: [...me] }; }
/** how much there is: mails, letters of own text, the people written to most often */
export function count(list) {
  const to = new Map(); for (const m of list) for (const p of m.to) to.set(p, (to.get(p) ?? 0) + 1);
  return { mails: list.length, empty: list.filter(m => m.text.length < 40).length, letters: list.reduce((a, m) => a + m.text.length, 0), threads: new Set(list.map(m => m.thread)).size, to: [...to].sort((a, b) => b[1] - a[1]).slice(0, 12) };
}

if (process.argv[1] === import.meta.filename) {
  const [what, days = '90'] = process.argv.slice(2);
  if (what === 'anmelden') { await signIn(d => console.log(tr`Öffne ${d.verification_uri} und gib den Code ${d.user_code} ein.`)); console.log(tr`Angemeldet.`); }
  else if (what === 'zaehlen') { const c = count(await sent(Date.now() - Number(days) * 864e5)); console.log(tr`${c.mails} Mails in ${c.threads} Unterhaltungen, ${c.empty} fast leer, ${c.letters} Zeichen eigener Text (etwa ${Math.round(c.letters / 3.5 / 1000)} Tsd. Token).`); for (const [p, n] of c.to) console.log(`  ${n}  ${p}`); }
  else console.log('node wissen/post.mjs anmelden | zaehlen [Tage]');
}
