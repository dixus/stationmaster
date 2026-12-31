// Reads tickets with everything the checker needs. Only GET requests besides the search that server/devops.mjs already does.
import { ask, login, readDevops } from '../server/devops.mjs';
import { plain } from './regeln.mjs';
import { repoOf } from './repos.mjs';
import { tr } from '../server/worte.mjs';

const name = who => who?.displayName ?? tr`Unbekannt`, cut = (s, n) => (s.length > n ? s.slice(0, n) + tr`\n[gekürzt]` : s);
/** The open tickets of the person, as far as a repository belongs to them. branches: { repository: names of branches with work that is not in main } */
export async function readTickets(branches = {}) {
  const all = await readDevops(); if (typeof all === 'string') throw new Error(all); const token = await login();
  const one = async t => {
    const id = t.id.slice(1), w = await ask(token, `/_apis/wit/workitems/${id}?$expand=relations&api-version=7.1`), f = w.fields, tags = String(f['System.Tags'] ?? '').split(';').map(x => x.trim()).filter(Boolean);
    const refs = (w.relations ?? []).filter(r => r.attributes?.name === 'Pull Request').map(r => decodeURIComponent(r.url).split('/').at(-1)).filter(x => /^\d+$/.test(x));
    const pulls = await Promise.all(refs.map(async n => { const p = await ask(token, `/_apis/git/pullrequests/${n}?api-version=7.1`); return { id: n, status: p.status, repo: p.repository.name, title: p.title, closed: p.closedDate?.slice(0, 10) ?? null, text: cut(String(p.description ?? ''), 3000) }; }));
    const notes = f['System.CommentCount'] ? (await ask(token, `/${encodeURIComponent(f['System.TeamProject'])}/_apis/wit/workItems/${id}/comments?api-version=7.1-preview.4`)).comments ?? [] : [];
    const o = { id, title: t.title, kind: f['System.WorkItemType'], group: t.group, url: t.url, changed: t.changed, tags, pulls,
      text: cut([f['System.Description'], f['Microsoft.VSTS.TCM.ReproSteps'], f['Microsoft.VSTS.Common.AcceptanceCriteria']].map(plain).filter(Boolean).join('\n\n'), 15000), comments: notes.slice(-10).map(c => `${name(c.createdBy)}: ${cut(plain(c.text), 1500)}`) };
    o.repo = repoOf(o); o.branches = (branches[o.repo] ?? []).filter(b => b.startsWith(`${id}.`)); return o;
  };
  const out = []; for (let i = 0; i < all.tickets.length; i += 8) out.push(...await Promise.all(all.tickets.slice(i, i + 8).map(one))); return out.filter(t => t.repo);
}
