// Making and changing an agent. A new one in three steps: say what it should do, answer what Claude asks back, look at a trial run and switch it on.
import { tr } from './sprache.js';
const BLANK = { name: '', group: tr`Eigene`, purpose: '', prompt: '', rights: 'web', model: 'sonnet', budget: 1, folder: '', remember: true, schedule: { kind: 'daily', time: '07:00', days: [1], minutes: 60 }, hint: '', wish: '', step: 1, questions: [], answers: [], change: '', tried: null, expert: false };
const IDEAS = [
  [tr`Nachrichten beobachten`, tr`Jeden Morgen: Was gibt es Neues zu meinem Thema?`, tr`Such jeden Morgen um 7 Uhr nach Neuigkeiten zu meinem Thema und sag mir, was sich geändert hat und warum es wichtig ist.`],
  [tr`Mitbewerber ansehen`, tr`Jede Woche: Was hat sich auf ihren Webseiten getan?`, tr`Schau jeden Montag nach, was sich auf den Webseiten unserer wichtigsten Mitbewerber getan hat: Preise, Angebote, Ankündigungen.`],
  [tr`Termine finden`, tr`Messen, Vorträge und Fristen in deiner Branche`, tr`Such jede Woche nach neuen Messen, Vorträgen und Fristen, die für unsere Branche wichtig sind, und nenn mir Datum, Ort und Link.`],
  [tr`Ausschreibungen finden`, tr`Neue Aufträge und Förderprogramme, die passen`, tr`Such jeden Morgen nach neuen öffentlichen Ausschreibungen und Förderprogrammen, die zu uns passen, und nenn mir Frist und Link.`],
  [tr`Ordner zusammenfassen`, tr`Was steht in den Unterlagen, was ist offen?`, tr`Lies jeden Freitagnachmittag einen Ordner mit Unterlagen und fass zusammen, was neu ist, was offen ist und was ich entscheiden muss.`],
  [tr`Protokolle auswerten`, tr`Aufgaben und Zusagen aus Besprechungen sammeln`, tr`Lies jeden Abend einen Ordner mit Besprechungsprotokollen und führ dort eine Liste aller Aufgaben und Zusagen: wer, was, bis wann.`],
];
const DAYS = [tr`So`, tr`Mo`, tr`Di`, tr`Mi`, tr`Do`, tr`Fr`, tr`Sa`], STEPS = [tr`Beschreiben`, tr`Rückfragen`, tr`Ausprobieren und einschalten`];
const MAY = { web: tr`Er sucht im Internet. Deine Dateien sieht er nicht.`, read: tr`Er liest nur in diesem Ordner. Er ändert nichts und geht nicht ins Internet.`, edit: tr`Er liest und ändert Dateien in diesem Ordner. Ins Internet geht er nicht.`, none: tr`Er denkt nur nach. Weder Dateien noch Internet.` };
/** what the outcome of a trial depends on */
const essence = f => JSON.stringify([f.prompt.trim(), f.rights, f.model, f.folder, Number(f.budget)]);

export function makerView({ h, act, lamp, link, when, since, report, toast, redraw, reload, agents, hold }) {
  let form = null, trial = null, box = null, timer = 0;
  const field = (label, el, help) => h('label.field', {}, h('span', {}, label), el, help && h('small', {}, help)), wrong = () => h('p.wrong', { role: 'alert' });
  const pick = (name, options, value, on) => h('div.choice', { role: 'radiogroup', 'aria-label': name }, options.map(([v, label, text]) => { const r = h('input', { type: 'radio', name, value: v, 'data-key': name + v, onchange: on }); r.checked = v === value; return h('label', {}, r, h('span', {}, h('b', {}, label), text && h('small', {}, text))); }));
  const leave = () => { form = trial = null; clearTimeout(timer); };
  /** a button that works for a while: it says so, and a failure stays readable next to it */
  const worker = (label, wait, job, line, cls = '') => h('button.btn' + cls, { 'data-key': 'w' + label, onclick: async e => { const b = e.currentTarget; b.disabled = true; hold(true); b.textContent = wait; line.textContent = ''; try { await job(); } catch (x) { line.textContent = x.message; } finally { hold(false); b.disabled = false; b.textContent = label; } } }, label);
  const take = (f, d) => Object.assign(f, d, { questions: [], schedule: { ...f.schedule, ...d.schedule, time: d.schedule.time || '07:00', days: d.schedule.days?.length ? d.schedule.days : [1] } });
  const go = step => { form.step = step; redraw(); scrollTo(0, 0); };

  function look() {
    if (!box) return; const r = trial?.run, f = form, old = f.tried && f.tried !== essence(f);
    box.replaceChildren(...[
      trial?.running ? h('div.trial', { role: 'status' }, lamp('run', tr`läuft`), h('div', {}, h('b', {}, tr`Der Probelauf arbeitet `), r?.start && h('span', { 'data-since': Date.parse(r.start) }, ''), h('p.note', {}, tr`Meist dauert das ein paar Minuten, höchstens 30. Du kannst die Seite offen lassen und etwas anderes tun.`), r?.trace.length > 0 && h('ul.trialsteps', {}, r.trace.map(t => h('li', {}, t.replace(/^WebSearch:/, tr`Sucht:`).replace(/^(WebFetch|Read|Grep|Glob):/, tr`Liest:`))))))
      : f.tried && r?.outcome === 'good' ? [old && h('p.note', {}, tr`Du hast seitdem etwas geändert. Der Bericht zeigt noch den alten Stand.`), h('div.report', {}, report(r.result ?? ''))]
      : f.tried && r ? h('ul.issues', {}, h('li.issue.warn', {}, lamp('warn'), h('div', {}, h('strong', {}, r.outcome === 'stopped' ? tr`Abgebrochen` : tr`Das hat nicht geklappt`), h('p', {}, r.text))))
      : h('p.note', {}, tr`So siehst du vorher, was du bekommst. Der Agent wird dabei noch nicht eingeschaltet.`, f.rights === 'edit' && tr` Im Probelauf ändert er nichts, sondern beschreibt nur, was er ändern würde.`)].flat().filter(Boolean));
  }
  async function watch() {
    clearTimeout(timer); if (!form?.tried || !location.hash.startsWith('#/neu')) return;
    try { const r = await fetch('/api/probe'); if (!r.ok) throw 0; const was = trial?.running, print = JSON.stringify(trial); trial = await r.json(); if (was !== trial.running) return redraw(), trial.running && again(); if (print !== JSON.stringify(trial)) look(); } catch { /* the next look may work */ }
    again();
  }
  const again = () => { clearTimeout(timer); if (trial?.running) timer = setTimeout(watch, 2000); };

  const head = f => [h('a.back', { href: '#/leitstand' }, tr`← Leitstand`), h('h1.headline', {}, tr`Neuer Agent`), h('ol.path', {}, STEPS.map((s, i) => h('li', { 'aria-current': f.step === i + 1 && 'step', class: f.step > i + 1 && 'done' }, s)))];

  function first(f, set) {
    const line = wrong(), text = h('textarea', { 'data-key': 'fwish', rows: 4, 'aria-label': tr`Beschreibung`, placeholder: tr`Schreib es so, wie du es einem Kollegen sagen würdest.`, oninput: set('wish') }); text.value = f.wish;
    return [...head(f), h('section.wish', {}, h('h2', {}, tr`Was soll er für dich tun?`), text, line,
      h('div.buttons', {}, worker(tr`Weiter`, tr`Claude überlegt …`, async () => { const { draft } = await act({ do: 'draft', text: f.wish }); if (form !== f) return; const { questions, ...d } = draft; take(f, d); f.tried = trial = null; f.questions = questions; f.answers = questions.map(q => ({ question: q.question, answer: '' })); go(questions.length ? 2 : 3); }, line, '.main'), f.prompt && h('button.btn', { onclick: () => go(3) }, tr`Zurück zum Entwurf`)),
      h('h2', {}, tr`Oder nimm eine Vorlage`), h('div.ideas', {}, IDEAS.map(([name, about, wish]) => h('button.ideacard', { 'data-key': 'i' + name, onclick: () => { f.wish = wish; redraw(); document.querySelector('[data-key=fwish]')?.focus(); } }, h('b', {}, name), h('small', {}, about)))),
      h('p.note', {}, tr`Ein Agent kann im Internet suchen oder mit einem Ordner arbeiten, nicht beides zugleich. E-Mails, Kalender und Teams erreicht er nicht. Er arbeitet nur, wenn dieser Rechner an ist.`),
      h('button.idea', { onclick: () => { f.expert = true; go(3); } }, tr`Lieber alles selbst ausfüllen`))];
  }

  function second(f) {
    const line = wrong();
    return [...head(f), h('section.wish', {}, h('h2', {}, f.questions.length === 1 ? tr`Eine Frage noch` : tr`Kurz nachgefragt`), f.questions.map((q, i) => { const a = f.answers[i], own = h('input', { 'data-key': 'a' + i, maxlength: 600, 'aria-label': tr`Antwort: ${q.question}`, placeholder: q.options.length ? tr`oder eigene Antwort` : tr`Deine Antwort`, oninput: e => { a.answer = e.target.value; for (const b of e.target.closest('.asked').querySelectorAll('button')) b.setAttribute('aria-pressed', 'false'); } }); own.value = q.options.includes(a.answer) ? '' : a.answer; return h('div.asked', {}, h('p', {}, h('b', {}, q.question)), q.options.length > 0 && h('div.options', {}, q.options.map((o, n) => h('button.btn', { 'data-key': `o${i}-${n}`, 'aria-pressed': String(a.answer === o), onclick: () => { a.answer = a.answer === o ? '' : o; redraw(); } }, o))), own); }),
      line, h('div.buttons', {}, worker(tr`Weiter`, tr`Claude schreibt den Auftrag …`, async () => { const answers = f.answers.filter(a => a.answer.trim()); if (answers.length) { const { draft } = await act({ do: 'draft', text: f.wish, answers }); if (form !== f) return; const { questions: _, ...d } = draft; take(f, d); } go(3); }, line, '.main'), h('button.btn', { onclick: () => go(1) }, tr`Zurück`)), h('p.note', {}, tr`Was du offen lässt, entscheidet Claude selbst.`))];
  }

  function parts(f, set, a) {
    const plan = (k, again) => e => { f.schedule[k] = e.target.value; if (again) redraw(); }, input = (k, more = {}) => { const el = h('input', { 'data-key': 'f' + k, oninput: set(k), ...more }); el.value = f[k]; return el; }, area = (k, rows, more = {}) => { const el = h('textarea', { 'data-key': 'f' + k, rows, oninput: set(k), ...more }); el.value = f[k]; return el; };
    const time = () => { const t = h('input', { type: 'time', 'data-key': 'ftime', oninput: plan('time') }); t.value = f.schedule.time ?? '07:00'; return field(tr`Uhrzeit`, t); }, files = ['read', 'edit'].includes(f.rights), line = wrong();
    return {
      name: a ? field(tr`Name`, h('input', { value: a.name, disabled: true })) : field(tr`Name`, input('name', { maxlength: 40 })), group: field(tr`Gruppe`, input('group', { maxlength: 40 })), purpose: field(tr`Zweck`, input('purpose', { maxlength: 200 }), tr`Ein Satz, der im Leitstand steht.`), prompt: field(tr`Auftrag an Claude`, area('prompt', 16), tr`Dieser Text geht bei jedem Lauf an Claude. Datum und Regeln für den Bericht kommen automatisch dazu.`),
      when: [pick('kind', [['daily', tr`Täglich`], ['weekly', tr`An bestimmten Tagen`], ['every', tr`Mehrmals am Tag`], ['manual', tr`Nur von Hand`]], f.schedule.kind, plan('kind', true)),
        f.schedule.kind === 'daily' && time(), f.schedule.kind === 'weekly' && [h('div.days', { role: 'group', 'aria-label': tr`Wochentage` }, [1, 2, 3, 4, 5, 6, 0].map(d => h('button', { 'data-key': 'day' + d, 'aria-pressed': String((f.schedule.days ?? []).includes(d)), onclick: () => { const x = f.schedule.days ?? []; f.schedule.days = x.includes(d) ? x.filter(y => y !== d) : [...x, d]; redraw(); } }, DAYS[d]))), time()], f.schedule.kind === 'every' && field(tr`Abstand in Minuten`, (() => { const n = h('input', { type: 'number', min: 30, max: 1440, step: 30, 'data-key': 'fminutes', oninput: plan('minutes') }); n.value = f.schedule.minutes ?? 60; return n; })(), tr`Mindestens 30. Jeder Lauf verbraucht dein Claude-Kontingent.`)],
      rights: pick('rights', [['web', tr`Im Internet suchen`, tr`Kein Zugriff auf deine Dateien.`], ['read', tr`Einen Ordner lesen`, tr`Ändert nichts, kein Internet.`], ['edit', tr`Dateien in einem Ordner ändern`, tr`Liest, schreibt und überschreibt dort, kein Internet.`], ['none', tr`Nur nachdenken`, tr`Weder Dateien noch Internet.`]], f.rights, set('rights', true)),
      folder: files && [field(tr`Ordner`, input('folder', { placeholder: tr`C:\\Users\\…\\Documents\\Protokolle` }), tr`Alles darin gehört dazu, auch Unterordner.`), h('div.buttons', {}, worker(tr`Ordner auswählen`, tr`Fenster ist offen …`, async () => { const { folder } = await act({ do: 'folder' }); if (folder && form === f) { f.folder = folder; redraw(); } }, line)), line],
      claude: [pick('model', [['haiku', 'Haiku', tr`schnell und sparsam`], ['sonnet', 'Sonnet', tr`für das meiste`], ['opus', 'Opus', tr`für Schwieriges`]], f.model, set('model')), field(tr`Kostengrenze je Lauf in Dollar`, input('budget', { type: 'number', min: 0.05, max: 20, step: 0.05 }), tr`Gerechnet zum Listenpreis. Ist sie erreicht, bricht der Lauf ab.`), h('label.check', {}, (() => { const c = h('input', { type: 'checkbox', onchange: set('remember') }); c.checked = f.remember; return c; })(), tr`Den letzten Bericht mitgeben, damit er nur Neues meldet`)],
      change: () => { const say = wrong(), text = area('change', 2, { 'aria-label': tr`Was soll anders sein?`, placeholder: tr`Zum Beispiel: kürzer, nur Deutschland, mit Links` }); return [text, say, h('div.buttons', {}, worker(tr`Claude ändert es`, tr`Claude ändert den Auftrag …`, async () => { if (!f.change.trim()) throw new Error(tr`Schreib kurz dazu, was anders sein soll.`); const { name, group, purpose, prompt, rights, model, schedule } = f, { draft } = await act({ do: 'draft', text: f.wish, change: f.change, now: { name, group, purpose, prompt, rights, model, schedule } }); if (form !== f) return; const { questions: _, ...d } = draft; take(f, a ? { ...d, name } : d); f.change = ''; redraw(); toast(a ? tr`Geändert, aber noch nicht gespeichert.` : tr`Geändert. Mit einem neuen Probelauf siehst du das Ergebnis.`); }, say))]; },
    };
  }
  const body = f => { const { name, group, purpose, prompt, rights, model, budget, folder, remember, schedule } = f; return { name, group, purpose, prompt, rights, model, budget, folder, remember, schedule }; };
  const warn = f => f.hint && h('ul.issues', {}, h('li.issue.warn', {}, lamp('warn'), h('div', {}, h('strong', {}, tr`Bitte prüfen`), h('p', {}, f.hint.replace(/^Bitte prüfen:\s*/i, '')))));

  function third(f, set) {
    const p = parts(f, set), line = wrong(), bad = wrong(), run = trial?.running, files = !!p.folder; box = h('div.trialbox', {}); look();
    const tryIt = worker(f.tried ? tr`Noch einmal ausprobieren` : tr`Jetzt ausprobieren`, tr`Startet …`, async () => { await act({ ...body(f), do: 'try' }); f.tried = essence(f); trial = { running: true, run: null }; redraw(); again(); }, line, f.tried ? '' : '.main');
    const on = worker(f.schedule.kind === 'manual' ? tr`Anlegen` : tr`Einschalten`, tr`Einen Moment …`, async () => { const r = await act({ ...body(f), do: 'create' }); leave(); await reload(); location.hash = link(r.agent); toast(f.schedule.kind === 'manual' ? tr`Angelegt. Mit „Jetzt starten“ arbeitet er los.` : tr`Eingeschaltet. Er arbeitet ab jetzt nach Plan.`); }, bad, f.tried && !run ? '.main' : '');
    return [...head(f), warn(f), h('div.formgrid', {},
      h('section', {}, h('h2', {}, tr`Das tut er`), p.name, f.purpose && h('p', {}, f.purpose), h('p.note', {}, MAY[f.rights]), p.folder,
        h('h2', {}, tr`Probelauf`), box, line, h('div.buttons', {}, run ? h('button.btn', { 'data-key': 'stop', onclick: async e => { e.currentTarget.disabled = true; try { await act({ do: 'tryStop' }); } catch (x) { toast(x.message, true); } await watch(); } }, tr`Abbrechen§Probelauf`) : tryIt),
        !run && f.prompt && [h('h2', {}, tr`Soll etwas anders sein?`), p.change()]),
      h('section', {}, h('h2', {}, tr`Wann`), p.when)),
      h('details.prompt.expert', { open: f.expert, ontoggle: e => { f.expert = e.currentTarget.open; } }, h('summary', {}, tr`Erweitert: Auftrag, Rechte, Modell und Kosten`), h('div.formgrid', {}, h('section', {}, p.prompt, p.purpose, p.group), h('section', {}, h('h2', {}, tr`Was er darf`), p.rights, h('h2', {}, 'Claude'), p.claude))),
      bad, h('div.buttons', {}, on, h('button.btn', { onclick: () => go(1) }, tr`Zurück zur Beschreibung`), h('a.btn', { href: '#/leitstand', onclick: leave }, tr`Verwerfen`))];
  }

  function change(f, set, a) {
    const p = parts(f, set, a), bad = wrong(), v = a.own.versions; box = null;
    const save = worker(tr`Änderungen speichern`, tr`Einen Moment …`, async () => { await act({ ...body(f), do: 'save', agent: a.id }); leave(); await reload(); location.hash = link(a.id); toast(tr`Geändert. Gilt ab dem nächsten Lauf.`); }, bad, '.main');
    return [h('a.back', { href: link(a) }, `← ${a.name}`), h('h1.headline', {}, tr`${a.name} bearbeiten`), warn(f), h('section.wish', {}, h('h2', {}, tr`Was soll anders werden?`), p.change()),
      h('div.formgrid', {}, h('section', {}, h('h2', {}, tr`Auftrag`), h('div.two', {}, p.name, p.group), p.purpose, p.prompt,
        v.length > 0 && h('details.prompt', {}, h('summary', {}, tr`Frühere Fassungen (${v.length})`), v.map(x => h('div.version', {}, h('div.buttons', {}, h('span', {}, tr`bis ${when(x.t)}§Fassung`), h('button.btn', { onclick: () => { f.prompt = x.prompt; redraw(); toast(tr`Übernommen, aber noch nicht gespeichert.`); } }, tr`Übernehmen§Fassung`)), h('pre', {}, x.prompt))))),
      h('section', {}, h('h2', {}, tr`Wann`), p.when, h('h2', {}, tr`Was er darf`), p.rights, p.folder, h('h2', {}, 'Claude'), p.claude)), bad, h('div.buttons', {}, save, h('a.btn', { href: link(a), onclick: leave }, tr`Abbrechen`))];
  }

  return id => {
    const a = id ? agents().find(x => x.id === id && x.own) : null; if (id && !a) return [h('h1', {}, tr`Diesen Agenten kannst du hier nicht bearbeiten.`)];
    if (!form || form.id !== (id ?? null)) { leave(); form = a ? { ...BLANK, id, name: a.name, group: a.group, purpose: a.purpose, prompt: a.own.prompt.trim(), ...a.own.runner, schedule: { ...BLANK.schedule, ...a.own.runner.schedule } } : { ...BLANK, id: null, schedule: { ...BLANK.schedule } }; }
    const f = form, set = (k, all) => e => { f[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; if (all) redraw(); };
    if (a) return change(f, set, a); if (trial?.running) again(); return f.step === 1 ? first(f, set) : f.step === 2 ? second(f) : third(f, set);
  };
}
