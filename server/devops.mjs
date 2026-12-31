// The user's open tickets and pull requests in Azure DevOps, with the login of the Azure CLI. Reads; what it changes are tickets: closing one and adding a comment.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DEVOPS as ORG } from './ort.mjs';
import { tr } from '../public/sprache.js';

const APP = '499b84ac-1321-427f-aa17-267ca6975798', FRESH = 300000, OFF = !ORG || process.env.ZENTRALE_DEVOPS === 'aus', run = promisify(execFile);
const CLOSED = ['Closed', 'Done', 'Resolved', 'Removed'], FIELDS = ['System.Id', 'System.Title', 'System.State', 'System.WorkItemType', 'System.TeamProject', 'System.ChangedDate', 'System.CreatedDate'], PAST = ['System.State', 'System.CreatedDate', 'Microsoft.VSTS.Common.ClosedDate', 'Microsoft.VSTS.Common.StateChangeDate', 'System.ChangedDate'], DAY = 86400000, WEEKS = 12;
export const GROUPS = ['In Arbeit', 'Sicherheit', 'Fehler', 'Änderungen', 'Epics'];

/** a work item as the page shows it; group: what is being worked on comes first, whatever kind it is */
export function ticket({ fields: f }) {
  const kind = f['System.WorkItemType'], state = f['System.State'], id = f['System.Id'];
  const group = kind === 'Epic' ? 'Epics' : /^(doing|active|in progress|development finished)$/i.test(state) ? 'In Arbeit' : kind === 'SecurityEvent' ? 'Sicherheit' : /^(Issue|Bug)$/.test(kind) ? 'Fehler' : 'Änderungen';
  return { id: `#${id}`, title: String(f['System.Title']), state, group, security: kind === 'SecurityEvent', changed: Date.parse(f['System.ChangedDate']), made: Date.parse(f['System.CreatedDate']) || null, url: `${ORG}/${encodeURIComponent(f['System.TeamProject'])}/_workitems/edit/${Number(id)}` };
}
export async function ask(token, path, body) {
  const r = await fetch(ORG + path, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  if (!r.ok || !/json/.test(r.headers.get('content-type') ?? '')) throw new Error(tr`DevOps antwortet nicht wie erwartet (HTTP ${r.status}).`); return r.json();
}
/** a short-lived token; it stays in memory */
export const login = async () => (await run('cmd.exe', ['/d', '/c', `az account get-access-token --resource ${APP} --query accessToken -o tsv`], { windowsHide: true, timeout: 60000 })).stdout.trim();
export const readWorkItem = (token, id) => ask(token, `/_apis/wit/workitems/${Number(id)}?api-version=7.1`);
export async function commentWorkItem(token, id, comment) {
  if (OFF) throw new Error(tr`DevOps ist ausgeschaltet.`); const { fields: f } = await readWorkItem(token, id);
  return ask(token, `/${encodeURIComponent(f['System.TeamProject'])}/_apis/wit/workItems/${Number(id)}/comments?api-version=7.1-preview.4`, { text: comment });
}
/** rev: the version that was looked at; if somebody was faster, DevOps refuses and nothing changes */
export async function closeWorkItem(token, { id, rev, fields: f }, comment) {
  if (OFF) throw new Error(tr`DevOps ist ausgeschaltet.`);
  // (a security event ends in another state than a change request)
  const states = (await ask(token, `/${encodeURIComponent(f['System.TeamProject'])}/_apis/wit/workitemtypes/${encodeURIComponent(f['System.WorkItemType'])}/states?api-version=7.1`)).value, end = states.find(s => s.name === 'Closed') ?? states.find(s => s.category === 'Completed'); if (!end) throw new Error(tr`Kein Abschluss-Status gefunden`);
  const r = await fetch(`${ORG}/_apis/wit/workitems/${Number(id)}?api-version=7.1`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json-patch+json' }, body: JSON.stringify([{ op: 'test', path: '/rev', value: rev }, { op: 'add', path: '/fields/System.State', value: end.name }, { op: 'add', path: '/fields/System.History', value: comment }]), signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(tr`DevOps lehnt das Schließen ab (HTTP ${r.status})`);
}
const monday = t => { const d = new Date(t); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toLocaleDateString('sv-SE'); };
/** when a work item was made and, if it is finished, when that happened */
export const past = ({ fields: f }) => ({ made: Date.parse(f['System.CreatedDate']), shut: CLOSED.includes(f['System.State']) ? Date.parse(f['Microsoft.VSTS.Common.ClosedDate'] ?? f['Microsoft.VSTS.Common.StateChangeDate'] ?? f['System.ChangedDate']) : null });
/** new and finished tickets per week (Monday, local time), the running week last; days: how long the finished ones were open, the median */
export function flow(items, now = Date.now(), n = WEEKS) {
  const start = +new Date(monday(now) + 'T12:00'), weeks = Array.from({ length: n }, (_, i) => ({ w: monday(start - (n - 1 - i) * 7 * DAY), made: 0, shut: 0 })), at = new Map(weeks.map(x => [x.w, x])), took = [];
  for (const { made, shut } of items) { const a = at.get(monday(made)), b = shut && at.get(monday(shut)); if (a) a.made++; if (b) { b.shut++; took.push((shut - made) / DAY); } }
  took.sort((a, b) => a - b); return { weeks, days: took.length ? took[took.length >> 1] : null };
}
const batch = async (token, ids, fields) => { const parts = []; for (let i = 0; i < ids.length; i += 200) parts.push(ids.slice(i, i + 200)); return (await Promise.all(parts.map(ids => ask(token, '/_apis/wit/workitemsbatch?api-version=7.1', { ids, fields })))).flatMap(r => r.value); };
/** the last weeks of the tickets assigned to the user, open or not */
async function history(token) {
  const found = await ask(token, '/_apis/wit/wiql?api-version=7.1&$top=5000', { query: `SELECT [System.Id] FROM WorkItems WHERE [System.AssignedTo] = @Me AND [System.ChangedDate] >= @Today - ${WEEKS * 7 + 7} ORDER BY [System.ChangedDate] DESC` });
  return flow((await batch(token, found.workItems.map(w => w.id), PAST)).map(past));
}
/** every ticket with the user's open pull request that names it (#123 in the title), a finished one before a draft */
export const withPulls = (tickets, pulls) => tickets.map(t => { const own = pulls.filter(p => (String(p.title).match(/#\d+/g) ?? []).includes(t.id)), p = own.find(p => !p.draft) ?? own[0]; return p ? { ...t, pull: { id: p.id, url: p.url, draft: p.draft } } : t; });
/** the work is handed in: somebody else reads it now */
export const inReview = t => !!t.pull && !t.pull.draft;
/** the open tickets and pull requests, or a text that says why there are none. flow is null when the past cannot be read */
export async function readDevops() {
  if (OFF) return { tickets: [], pulls: [] };
  let token; try { token = await login(); } catch { return tr`DevOps nicht erreichbar: bitte einmal „az login“ ausführen.`; }
  try {
    const [found, me] = await Promise.all([ask(token, '/_apis/wit/wiql?api-version=7.1&$top=400', { query: `SELECT [System.Id] FROM WorkItems WHERE [System.AssignedTo] = @Me AND [System.State] NOT IN (${CLOSED.map(s => `'${s}'`).join(', ')}) ORDER BY [System.ChangedDate] DESC` }), ask(token, '/_apis/connectionData')]);
    const [rows, prs, weeks] = await Promise.all([batch(token, found.workItems.map(w => w.id), FIELDS), ask(token, `/_apis/git/pullrequests?searchCriteria.status=active&searchCriteria.creatorId=${encodeURIComponent(me.authenticatedUser.id)}&api-version=7.1`), history(token).catch(() => null)]);
    const pulls = prs.value.map(p => ({ id: `!${p.pullRequestId}`, title: p.title, repo: p.repository.name, draft: !!p.isDraft, made: Date.parse(p.creationDate), url: `${ORG}/${encodeURIComponent(p.repository.project.name)}/_git/${encodeURIComponent(p.repository.name)}/pullrequest/${Number(p.pullRequestId)}` }));
    return { flow: weeks, tickets: withPulls(rows.map(ticket).sort((a, b) => b.changed - a.changed), pulls), pulls };
  } catch (e) { return /^DevOps/.test(e.message) ? e.message : tr`DevOps nicht erreichbar.`; }
}
let cache = { data: null, at: 0, error: null }, reading = null; const gone = new Map();
/** closed just now: a reading that began earlier must not bring it back */
export function forget(id) { gone.set('#' + id, Date.now()); if (cache.data) cache = { ...cache, data: without(cache.data, 0) }; }
const without = (d, began) => ({ ...d, tickets: d.tickets.filter(t => !(gone.get(t.id) >= began)) });
export async function devops() {
  if (Date.now() - cache.at > FRESH) {
    const began = Date.now(); reading ??= readDevops().then(r => { cache = typeof r === 'string' ? { ...cache, at: Date.now(), error: r } : { data: without(r, began), at: Date.now(), error: null }; }).finally(() => { reading = null; });
    if (!cache.data) await reading;
  }
  return { tickets: [], pulls: [], ...cache.data, at: cache.at, error: cache.error, groups: GROUPS };
}
