// What the implementer decides without Claude: which ticket is next, whether a change stays within its limits, and how branch, commit and pull request are called.
import { guarded, REPOS } from './repos.mjs';
import { stamp } from './regeln.mjs';
import { tr } from '../server/worte.mjs';
export const MOST_OPEN = 4, PER_NIGHT = 2, FILES = 25, LINES = 900;
const EMOJI = { feat: '✨', fix: '🐛', docs: '📝', refactor: '♻️', test: '✅', chore: '🔧', perf: '⚡️', style: '🎨' }, SIZE = { klein: 0, mittel: 1 };
export const TYPES = Object.keys(EMOJI);

/** ready tickets, bugs and small ones first. book: what was tried; the same state of a ticket is tried once, and never again after the pull request was down. asked: only this one, because it was asked for; then what went wrong before does not count */
export function next(tickets, verdicts, book, asked = null) {
  return tickets.filter(t => { const v = verdicts[t.id], was = book.filter(b => b.id === t.id); return v?.verdict === 'machbar' && !v.secure && v.stamp === stamp(t) && (!asked || t.id === asked) && !was.some(b => b.state === 'offen' || (!asked && (b.state === 'abgelehnt' || b.stamp === v.stamp))); })
    .sort((a, b) => (b.group === 'Fehler') - (a.group === 'Fehler') || (SIZE[verdicts[a.id].size] ?? 2) - (SIZE[verdicts[b.id].size] ?? 2) || Number(a.id) - Number(b.id));
}
const SECRET = /-----BEGIN [A-Z ]*PRIVATE KEY|AccountKey=[A-Za-z0-9+/=]{20}|\b(sk|ghp|xox[bp])[-_][A-Za-z0-9-]{20}|(password|passwort|secret|api[_-]?key)["']?\s*[:=]\s*["'][^"'\s]{12,}["']/i;
const plus = diff => diff.split('\n').filter(l => /^\+(?!\+\+ )/.test(l));
/** a protected file or credentials: no second attempt, the run ends here */
export const grave = (repo, files, diff, no = f => guarded(repo, f)) => files.some(no) || plus(diff).some(l => SECRET.test(l));
/** why a change must not become a pull request, or null */
export function outside(repo, files, diff, no = f => guarded(repo, f)) {
  const bad = files.find(no); if (bad) return tr`Die Änderung berührt eine geschützte Datei: ${bad}`; if (!files.length) return tr`Es wurde nichts geändert.`; if (files.length > FILES) return tr`Die Änderung berührt ${files.length} Dateien, erlaubt sind ${FILES}.`;
  const added = plus(diff), n = added.length + diff.split('\n').filter(l => /^-(?!-- )/.test(l)).length; if (n > LINES) return tr`Die Änderung hat ${n} Zeilen, erlaubt sind ${LINES}.`;
  if (/^(GIT binary patch|Binary files )/m.test(diff)) return tr`Die Änderung enthält eine Binärdatei.`; if (added.some(l => SECRET.test(l))) return tr`In der Änderung steht etwas, das wie Zugangsdaten aussieht.`; return null;
}
const words = s => String(s).normalize('NFKD').replace(/[^A-Za-z0-9 ]+/g, ' ').trim().split(/\s+/).filter(Boolean), pascal = w => w.map(x => x[0].toUpperCase() + x.slice(1)).join('');
/** the first line of a commit, under 72 characters */
export function heading(a, tail = '') {
  const kind = TYPES.includes(a.typ) ? a.typ : 'chore', scope = String(a.bereich).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20) || 'app', head = `${EMOJI[kind]} ${kind}(${scope}): `, plain = String(a.betreff).replace(/\s+/g, ' ').replace(/#\d+/g, '').trim().replace(/\.$/, ''), room = 71 - head.length - tail.length;
  return head + (plain.length > room ? plain.slice(0, room + 1).replace(/\s+\S*$/, '') : plain) + tail;
}
export function names(t, a) {
  const type = t.group === 'Fehler' ? 'Bug' : t.tags.includes('Feature') ? 'Feature' : 'Improvement', app = REPOS[t.repo].app, where = typeof app === 'function' ? app(t) : app;
  return { branch: `${t.id}.${type}.${where}.${pascal(words(a.betreff).slice(0, 5)) || 'Change'}`, message: heading(a, ` #${t.id}`) };
}
const list = l => l.map(x => `- ${x}`).join('\n'), flat = s => String(s ?? '').replace(/\s+/g, ' ').trim();
/** small things the implementer decided alone, and how to take them back */
const decided = a => (a.entschieden ?? []).filter(e => flat(e.frage) && flat(e.wahl)).slice(0, 5).map(e => `${flat(e.frage)} ${flat(e.wahl)}${flat(e.zurueck) ? tr` Anders machen: ${flat(e.zurueck)}` : ''}`);
/** what the reviewer reads: with the summary, because it has to hold what that promises */
export const reading = (task, about, a, diff) => tr`${task}\n${about}\n\nZUSAMMENFASSUNG (vom Umsetzer, steht so im Pull Request)\n${a.zusammenfassung}${decided(a).length ? tr`\n\nSELBST ENTSCHIEDEN (vom Umsetzer)\n${list(decided(a))}` : ''}\n\nDIFF\n${diff.slice(0, 120000)}`;
/** what the review leads to. → { wrong, left }: wrong goes back to the implementer, empty if nothing is serious; left are the small things for the pull request */
export function reviewed(found) {
  const hard = found.filter(m => m.stufe === 'schwer').map(m => m.text); return { wrong: hard.length ? tr`Bei der Durchsicht gefunden:\n${list(hard)}` : '', left: found.filter(m => m.stufe !== 'schwer').map(m => m.text) };
}
export const description = (t, v, a, checks, left) => tr`${a.zusammenfassung}\n\n**Fertig, wenn**\n${list(v.done)}\n\n**Geprüft:** ${checks}. Ein zweiter Claude hat die Änderung durchgesehen.${left.length ? tr`\n\n**Kleinigkeiten aus der Durchsicht**\n${list(left)}` : ''}${decided(a).length ? tr`\n\n**Selbst entschieden**\n${list(decided(a))}` : ''}${a.pruefen.length ? tr`\n\n**Bitte besonders ansehen**\n${list(a.pruefen)}` : ''}\n\nVom Ticket-Agenten umgesetzt, ohne dass ein Mensch dabei war. Nicht im Browser ausprobiert.\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)`;
export const changelog = (t, branch, a) => `# ${branch}\n\n**Ticket:** [#${t.id}](${t.url})\n\n## Summary\n\n${a.zusammenfassung}\n`;
