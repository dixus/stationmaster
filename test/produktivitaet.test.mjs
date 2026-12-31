import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { ownDays } from '../public/produktiv.js';
import { byHand, daysFor, hours, messages, ownPart, pieces, RULES, stock, tradeOf } from '../server/produktivitaet.mjs';

const dir = mkdtempSync(join(tmpdir(), 'leistung-')); after(() => rmSync(dir, { recursive: true, force: true }));
const REPOS = [{ name: 'Team', regeln: [['\\.FrontEnd/|StartPage/', 'frontend']] }, { name: 'Produkt', regeln: [['^site/video', 'video'], ['^site/', 'marketing']] }, { name: 'Buch', regeln: [['^site/src/scene', 'grafik']] }, { name: 'Hilfe', regeln: [['^(content|messages)/', 'doku']] }, { name: 'Agent', regeln: [['', 'ki']] }], repo = n => REPOS.find(r => r.name === n);
test('every file belongs to one trade, generated ones to none', () => {
  const is = (r, p, g) => assert.equal(tradeOf(p, repo(r)), g, p);
  is('Team', 'Systeme/StartPage/src/themes/generated/theme.base.css', null); is('Team', 'Systeme/A/package-lock.json', null); is('Team', 'Systeme/Laden.FrontEnd/src/a.spec.ts', 'test'); is('Team', 'Systeme/Laden.FrontEnd/src/a.ts', 'frontend'); is('Team', 'Systeme/ApiGateway/A.cs', 'backend');
  is('Produkt', 'site/preise.html', 'marketing'); is('Produkt', 'infra/main.bicep', 'betrieb'); is('Buch', 'site/src/scene/CosmicWeb.ts', 'grafik'); is('Hilfe', 'content/de/a.mdx', 'doku'); is('Agent', 'lauf.mjs', 'ki');
  for (const r of REPOS) for (const [, g] of [...(r.regeln ?? []), ...RULES.allgemein]) assert.ok(RULES.gebiete[g], g);
});
test('work is put together by day and trade; moved, binary and huge files do not blow it up', () => {
  const p = pieces('@2026-12-01\n\n10\t6\tapi/src/{alt => neu}/a.ts\n-\t-\tbild.png\n@2026-12-01\n48\t0\tapi/src/b.ts\n99999\t0\tapi/src/c.md\n', { name: 'x' });
  assert.deepEqual(p.work, [{ d: '2026-12-01', g: 'backend', lines: 64 }, { d: '2026-12-01', g: 'doku', lines: RULES.hoechstensZeilenJeDatei }]); assert.deepEqual(p.commits, { '2026-12-01': 2 });
});
test('effort grows with the root and has a limit', () => { assert.equal(daysFor(64) * 8, 1); assert.equal(daysFor(256) * 8, 2); assert.equal(daysFor(1e9), RULES.hoechstensTageJePaket); });
test('finished code of a new project: no tests, texts, data or Claude setup', () => {
  const counts = ['origin/main:api/src/a.ts:100', 'origin/main:web/src/[id]/b.tsx:50', 'origin/main:api/test/a.test.ts:900', 'origin/main:site/x.js:70', 'origin/main:web/src/styles.css:400', 'origin/main:api/package-lock.json:9000', 'origin/main:.claude/hooks/h.js:300', ''].join('\n');
  assert.equal(stock(counts, repo('Produkt')), 150);
  const { zeilenJePersonenjahr: lines, noetigerAnteil: share, tageJePersonenjahr: year } = RULES.neubau; assert.equal(byHand(lines / share, []), year);
  assert.equal(byHand(0, [{ g: 'video', lines: 4096 }, { g: 'backend', lines: 4096 }]), 1);
});
test('own part of a team project: added minus deleted code, never below nothing', () => {
  const log = '@2026-12-01 1\n\n150\t50\tSysteme/{Alt => Neu}/A.cs\n900\t0\tSysteme/A.Tests/Tests/B.cs\n-\t-\tbild.png\n500\t0\tdocs/x.md\n';
  assert.equal(ownPart(log, repo('Team')), Math.round(100 * RULES.neubau.codeJeZeile)); assert.equal(ownPart('@2026-12-01 1\n0\t9\tA.cs\n', repo('Team')), 0);
});
test('own days: a small fix is not a whole day, a long day not more than one', () => {
  const t = +new Date('2026-12-01T08:00') / 1000, r = { gap: 120, start: 60 }, h = 3600; assert.equal(ownDays([t], r), 1 / 8); assert.equal(ownDays([t + h, t], r), 2 / 8);
  assert.equal(ownDays([t, t + 24 * h, t + 48 * h], r), 3 / 8); assert.equal(ownDays(Array.from({ length: 14 }, (_, i) => t + i * h), r), 1);
});
test('hours: close messages are one stretch, breaks do not count', () => {
  const t = +new Date('2026-12-01T10:00'), m = 60000, h = hours([[t, 'A'], [t + 10 * m, 'A'], [t + 15 * m, 'B'], [t + 300 * m, 'A']]); const of = b => h.find(x => x.b === b).h; assert.equal(of('A'), Math.round((5 + 10 + 5) / 60 * 100) / 100); assert.equal(of('B'), 0.08);
});
test('only what the user wrote themselves, read on from where it stopped', async () => {
  const f = join(dir, 'a.jsonl'), row = (min, more = {}) => JSON.stringify({ parentUuid: null, isSidechain: false, type: 'user', message: { content: 'geheim "origin":{"kind":"human"} ä' }, timestamp: `2026-12-01T10:${min}:00.000Z`, origin: { kind: 'human' }, entrypoint: 'claude-vscode', ...more }) + '\n';
  writeFileSync(f, row('01') + row('02', { origin: { kind: 'peer' } }) + row('03', { entrypoint: 'sdk-cli' }) + row('04').slice(0, 60)); const a = await messages(f); assert.equal(a.times.length, 1);
  appendFileSync(f, row('04').slice(60) + row('05')); const b = await messages(f, a.at); assert.deepEqual(b.times.map(t => new Date(t).getUTCMinutes()), [4, 5]);
});
