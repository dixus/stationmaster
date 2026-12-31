// The map of the memory and the pages of one project or person. No browser: the page is drawn into plain objects.
import assert from 'node:assert/strict';
import test from 'node:test';
import { cloud, graph, net, seed, settle, step, unview, view } from '../public/karte.js';
import { dayView } from '../public/heute.js';
const F = (id, o = {}) => ({ id, topic: [], doc: 1, n: 0, t: Date.UTC(2026, 11, 20 + (id % 9)), art: 'entscheidung', text: `Punkt ${id}.`, why: '', people: [], who: '', due: '', state: 'gilt', next: null, place: 'Alpha', name: 'Gespräch', ...o });
const LIST = [F(1, { people: ['Eva Muster'] }), F(2, { art: 'frage', people: ['Eva Muster'], who: 'Eva Muster', text: 'Stimmt Eva zu?' }), F(3, { place: 'Beta', art: 'zusage', who: 'Otto', due: '2027-01-05', text: 'Otto liefert.' }), F(4, { place: 'Beta', people: ['<b>Kim</b>'] }), F(5, { state: 'ueberholt', next: 1, text: 'Früher galt etwas anderes.' })];

test('the map counts what counts, and a person is only who is named as one', () => {
  const g = graph(LIST.filter(f => f.state === 'gilt')), of = k => g.nodes.find(n => n.key === k);
  assert.deepEqual([of('projekt:Alpha').n, of('projekt:Alpha').open, of('projekt:Beta').n, of('person:Eva Muster').n, of('person:Eva Muster').open], [2, 1, 2, 2, 1]); assert.equal(of('person:Otto'), undefined);
  assert.deepEqual(g.links.map(l => `${l.a}|${l.b}|${l.n}`).sort(), ['projekt:Alpha|person:Eva Muster|2', 'projekt:Beta|person:<b>Kim</b>|1']);
});
test('the cloud goes one step deeper each time: topics with the projects around, then what hangs on a topic, at last the points', () => {
  const T = (id, place, topic, o = {}) => F(id, { place, topic, ...o }), live = [T(1, 'Alpha', ['Betrieb', 'Zertifikate']), T(2, 'Alpha', ['Betrieb', 'Zertifikate'], { art: 'frage' }), T(3, 'Beta', ['Betrieb', 'Domains']), T(4, 'Beta', ['Betrieb']), T(5, 'Beta', ['Preise'], { people: ['Eva'] }), T(6, 'Beta', ['Preise']), T(7, 'Alpha', [])], kinds = { entscheidung: 'Entscheidung', zusage: 'Zusage', frage: 'Offene Frage' };
  const top = cloud(live, { path: [], by: null }, kinds); assert.deepEqual(top.nodes.map(n => `${n.key} ${n.n} ${n.open}`), ['projekt:Beta 4 0', 'thema:Betrieb 4 1', 'projekt:Alpha 2 1', 'thema:Preise 2 0']); assert.deepEqual(top.links.map(l => `${l.a}|${l.b}|${l.n}`).sort(), ['thema:Betrieb|projekt:Alpha|2', 'thema:Betrieb|projekt:Beta|2', 'thema:Preise|projekt:Beta|2']); assert.deepEqual(top.loose.map(f => f.id), [7]);
  const one = cloud(live, { path: ['Betrieb'], by: null }, kinds); assert.deepEqual(one.nodes.map(n => `${n.key} ${n.n}`), ['hub 4', 'thema:Zertifikate 2', 'thema:Domains 1']); assert.ok(one.nodes[0].hub && one.links.every(l => l.a === 'hub')); assert.deepEqual(one.links.map(l => l.n), [2, 1]); assert.deepEqual(one.loose.map(f => f.id), [4]); assert.notEqual(one.set, top.set);
  const leaf = cloud(live, { path: ['Betrieb', 'Zertifikate'], by: null }, kinds); assert.deepEqual(leaf.nodes.map(n => `${n.key} ${n.kind} ${n.tone ?? ''}`), ['hub thema ', 'punkt:1 punkt 0', 'punkt:2 punkt 2']); assert.equal(leaf.topics.length, 0);
  const mine = cloud(live, { path: [], by: { kind: 'projekt', name: 'Beta' } }, kinds); assert.deepEqual(mine.nodes.map(n => `${n.kind}:${n.name} ${n.n}`), ['projekt:Beta 4', 'thema:Betrieb 2', 'thema:Preise 2']); assert.deepEqual(cloud(live, { path: ['Preise'], by: { kind: 'person', name: 'Eva' } }, kinds).list.map(f => f.id), [5]);
  const g = graph(live); assert.deepEqual(net(g).nodes, g.nodes); assert.equal(net(g).set, 'netz');
});
test('the balls come to rest apart, in a room wider than high, and the picture is the same every time', () => {
  const nodes = [], links = []; for (let i = 0; i < 20; i++) nodes.push({ key: `projekt:P${i}`, kind: 'projekt', name: `Projekt ${i}`, n: 200 - i * 9, open: i % 3 }); for (let i = 0; i < 10; i++) { nodes.push({ key: `person:M${i}`, kind: 'person', name: `Mensch ${i}`, n: 90 - i * 8, open: 0 }); links.push({ a: `projekt:P${i}`, b: `person:M${i}`, n: i + 1 }, { a: 'projekt:P19', b: `person:M${i}`, n: 1 }); }
  const b = settle(seed(nodes), links), again = settle(seed(nodes), links); assert.deepEqual(b, again); assert.ok(b.every(p => [p.x, p.y, p.z].every(Number.isFinite)));
  for (const [i, p] of b.entries()) for (const q of b.slice(i + 1)) assert.ok(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > p.r + q.r, `${p.key} lies in ${q.key}`);
  assert.ok(Math.max(...b.map(p => Math.abs(p.y))) < Math.max(...b.map(p => Math.hypot(p.x, p.z))) * 0.7, 'flat enough for a wide sheet'); assert.deepEqual(seed([]), []);
});
test('a held ball stays in the hand and pulls the one on its line along', () => {
  const nodes = [{ key: 'a', kind: 'projekt', name: 'A', n: 9, open: 0 }, { key: 'b', kind: 'person', name: 'B', n: 4, open: 0 }], links = [{ a: 'a', b: 'b', n: 1 }], b = settle(seed(nodes), links), by = new Map(b.map(p => [p.key, p])), [one, two] = b, was = two.x;
  one.x += 300; for (let i = 0; i < 200; i++) step(b, links, by, one); assert.equal(one.vx, 0); assert.ok(two.x > was + 100, 'the other one follows'); const far = one.x; for (let i = 0; i < 400; i++) step(b, links, by); assert.ok(one.x < far - 100, 'let go, it comes back');
});
test('what is nearer looks bigger, and a pull on the sheet moves the ball just that far', () => {
  const cam = { yaw: 0.7, pitch: -0.4, zoom: 1, far: 900 }, flat = { yaw: 0, pitch: 0, zoom: 1, far: 900 }; assert.ok(view({ x: 0, y: 0, z: 200 }, flat).s > view({ x: 0, y: 0, z: -200 }, flat).s);
  const p = { x: 40, y: -30, z: 120 }, v = view(p, cam); for (const c of [cam, { ...cam, tall: true }]) { const from = view(p, c), [x, y, z] = unview(30, -12, from.s, c), w = view({ x: p.x + x, y: p.y + y, z: p.z + z }, c); assert.ok(Math.abs(w.x - from.x - 30) < 1e-6 && Math.abs(w.y - from.y + 12) < 1e-6 && Math.abs(w.z - from.z) < 1e-6); }
  const round = view(p, { ...cam, yaw: cam.yaw + 2 * Math.PI }); assert.ok(Math.abs(round.x - v.x) < 1e-6 && Math.abs(round.y - v.y) < 1e-6);
});

const h = (tag, props, ...kids) => ({ tag, props, kids }), text = x => (Array.isArray(x) ? x.map(text).join(' ') : x?.kids ? text(x.kids) : typeof x === 'string' ? x : ''), links = x => (Array.isArray(x) ? x.flatMap(links) : x?.kids ? [...(x.props?.href ? [x.props.href] : []), ...links(x.kids)] : []);
const DATA = { plan: null, planner: { tasks: [{ id: 't1', title: 'Vertrag: Eva fragen', bucket: 'Nächste', due: '2027-01-04' }, { id: 't2', title: 'Evaluation schreiben', bucket: 'Backlog' }, { id: 't3', title: 'Musterbrief an Otto', bucket: 'Backlog' }] }, answers: [], jotted: { list: [{ id: 1, title: 'Idee für Alpha', text: 'Idee für Alpha', place: 'Alpha', art: 'idee', state: 'offen', made: 5, sorted: 6 }, { id: 2, title: 'Verworfen', text: 'x', place: 'Alpha', art: 'idee', state: 'verworfen', made: 5, sorted: 6 }], arts: { idee: 'Idee' }, places: ['Alpha'] }, devops: { tickets: [], pulls: [], groups: [], agent: null } };
async function pages() {
  const was = globalThis.fetch; globalThis.fetch = async () => ({ ok: true, json: async () => ({ kinds: { entscheidung: 'Entscheidung', zusage: 'Zusage', frage: 'Offene Frage' }, list: LIST }) });
  let drawn = 0; const page = dayView({ h, when: () => 'heute', now: () => Date.UTC(2026, 11, 29), again: () => { drawn++; } }), draw = (...sub) => page(DATA, null, [], 'gedaechtnis', sub);
  assert.match(text(draw('projekt', 'Alpha')), /Lese/); for (let i = 0; i < 50 && !drawn; i++) await new Promise(r => setTimeout(r, 5)); globalThis.fetch = was; return draw;
}
test('a project page sorts what counts, links its people and shows its open ideas', async () => {
  const draw = await pages(), a = draw('projekt', 'Alpha'), seen = text(a);
  assert.match(seen, /eine offene Frage, eine Entscheidung\. Zuletzt: .*Beteiligt:\s+Eva Muster.*Offene Fragen \(1\).*Stimmt Eva zu\?.*Entscheidungen \(1\).*Punkt 1\..*Ideen und Notizen \(1\).*Idee für Alpha.*Gilt nicht mehr \(1\).*überholt: Früher galt etwas anderes\./s); assert.doesNotMatch(seen, /Verworfen|Otto liefert/);
  assert.ok(links(a).includes('#/gedaechtnis/person/Eva%20Muster')); assert.ok(!links(a).includes('#/gedaechtnis/projekt/Alpha'), 'no link to itself');
  assert.match(text(draw('projekt', 'Gibt es nicht')), /nichts festgehalten/);
});
test('a person page finds the tasks that name the person, by whole words only', async () => {
  const draw = await pages(), p = draw('person', 'Eva Muster'), seen = text(p);
  assert.match(seen, /Projekte:\s+Alpha.*Offene Fragen \(1\).*Aufgaben mit diesem Namen \(1\).*Vertrag: Eva fragen.*Entscheidungen \(1\)/s); assert.doesNotMatch(seen, /Evaluation|Musterbrief|Idee für Alpha/); assert.ok(links(p).includes('#/gedaechtnis/projekt/Alpha'));
});
test('the memory page shows the map, and a name with markup stays text in a link that cannot break out', async () => {
  const draw = await pages(), m = draw(), seen = text(m); assert.match(seen, /Projekte und Personen.*Als Liste.*Alpha.*2, 1 offen.*Was gilt \(4\)/s);
  assert.ok(links(m).includes('#/gedaechtnis/person/%3Cb%3EKim%3C%2Fb%3E')); assert.match(text(draw('person', '<b>Kim</b>')), /<b>Kim<\/b>.*Entscheidungen \(1\)/s);
});
test('the memory page starts with numbers and charts', async () => {
  const seen = text((await pages())()); assert.match(seen, /Was gilt \d+ dazu \d+ Einzelheiten.*Offene Fragen \d+.*Zusagen \d+.*Neu festgehalten je Woche.*Was gilt, je Projekt.*Frag mich/s);
});
test('"Heute" starts with how much pulls at the user, and says what the points are made of', async () => {
  const was = globalThis.fetch; globalThis.fetch = async () => ({ ok: false, status: 500, text: async () => 'x' }); const now = new Date('2026-12-30T10:00:00').getTime(), page = dayView({ h, when: () => 'heute', now: () => now, again: () => {} });
  const T = (id, bucket, due = null) => ({ id, title: 'Aufgabe ' + id, bucket, due }), tasks = [T('a', 'Nächste', '2026-12-20'), T('b', 'Nächste', '2027-01-04'), T('c', 'Nächste'), T('d', 'Nächste'), T('e', 'Wartet', '2026-12-30'), T('f', 'Backlog', '2027-06-01')];
  const draw = (tasks, wanting = []) => text(page({ plan: null, planner: { tasks }, columns: ['Nächste', 'Wartet', 'Backlog'], devops: { tickets: [], pulls: [], groups: [], agent: { work: [], closed: [], now: null } } }, null, wanting));
  const seen = draw(tasks); await new Promise(r => setTimeout(r, 5)); globalThis.fetch = was;
  // (late 1 × 3, the task to chase 1 × 2, due soon 2 × 1, undated in "Nächste" 2 × 0,5)
  assert.match(seen, /Lage Ruhig 8 Punkte.*Überfällig 1 .*Fällig in 7 Tagen 2 .*Warten auf dich 1 .*Offene Aufgaben 6 2 ohne Termin.*Überfällige Aufgaben: 1 × 3 +3.*„Nächste“ ohne Termin: 2 × 0,5 +1.*überfällig +1 in 7 Tagen +2 in 8 bis 28 Tagen +0 später +1 ohne Termin +2/s);
  assert.match(draw([...tasks, ...Array.from({ length: 6 }, (_, i) => T('x' + i, 'Nächste', '2026-12-01'))]), /Lage Chaotisch 26 Punkte/); assert.match(draw([]), /Lage Ruhig 0 Punkte/);
});
