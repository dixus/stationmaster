// Personal text goes to the company's Azure, against a stand-in on this computer.
if (!process.env.ZENTRALE_EINSTELLUNGEN) throw new Error('Bitte mit „npm test“ starten.');
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { plain, read } from '../runner/azure.mjs';
import { settings } from '../server/ort.mjs';
const root = mkdtempSync(join(tmpdir(), 'azure-')), got = []; let answers = [];
const stand = createServer((q, r) => { let t = ''; q.on('data', d => { t += d; }).on('end', () => { got.push({ url: q.url, auth: q.headers.authorization, body: JSON.parse(t) }); const [status, body, head = {}] = answers.shift() ?? [500, {}]; r.writeHead(status, { 'content-type': 'application/json', ...head }); r.end(JSON.stringify(body)); }); });
await new Promise(ok => stand.listen(0, '127.0.0.1', ok)); after(() => { stand.close(); rmSync(root, { recursive: true, force: true }); });
const ki = { endpunkt: `http://127.0.0.1:${stand.address().port}`, klein: { modell: 'k', ein: 1, aus: 2 }, gross: { modell: 'g', ein: 10, aus: 20 } }, good = [200, { model: 'g-1', usage: { prompt_tokens: 1000, completion_tokens: 100 }, choices: [{ finish_reason: 'stop', message: { content: '{"a":"b"}' } }] }];
/** an agent with this id asks one question → { say, step } */
const agent = (id, azure, model = 'sonnet') => new Promise(ok => {
  got.length = 0; const file = join(root, 'e.json'), data = join(root, 'd' + Math.random()); writeFileSync(file, JSON.stringify({ sprache: 'de', name: 'A', azure }));
  const code = `const { begin, obj } = await import('./runner/bericht.mjs'); const { step, ask, finish, go } = begin(${JSON.stringify(id)}, false); await go('T', async () => { const r = await step('s', async s => ask(s, 'FRAGE', obj({ a: { type: 'string', maxLength: 3 } }), { model: ${JSON.stringify(model)}, budget: 0.1, minutes: 1 })); finish('good', JSON.stringify(r)); }, { quiet: true });`;
  const p = spawn(process.execPath, ['--input-type=module', '-e', code], { cwd: join(import.meta.dirname, '..'), env: { ...process.env, ZENTRALE_EINSTELLUNGEN: file, ZENTRALE_DATEN: data, CLAUDE_EXE: join(root, 'gibtesnicht.exe') } }); p.on('close', () => { const dir = join(data, id, 'laeufe'), f = existsSync(dir) && readdirSync(dir)[0], run = f ? JSON.parse(readFileSync(join(dir, f), 'utf8')) : null; ok({ text: run?.text, step: run?.steps[0] }); });
});
test('the agents of Stationmaster ask Azure, with cost and record, the others still Claude', async () => {
  answers = [good]; const { text, step } = await agent('zentrale-x', { ki }); assert.equal(text, '{"a":"b"}'); assert.deepEqual([step.model, step.tokensIn, step.tokens, step.cost, step.prompt], ['g-1', 1000, 100, 0.012, 'FRAGE']);
  assert.equal(got[0].url, '/openai/v1/chat/completions'); assert.equal(got[0].auth, 'Bearer test'); assert.equal(got[0].body.model, 'g'); assert.equal(got[0].body.store, false); assert.equal(got[0].body.max_completion_tokens, 5000); assert.deepEqual(got[0].body.response_format.json_schema.schema.properties, { a: { type: 'string' } });
  answers = [good]; await agent('zentrale-x', { ki }, 'haiku'); assert.equal(got[0].body.model, 'k'); answers = [good]; assert.match((await agent('firma-x', { ki })).text, /Claude Code ist auf diesem Rechner nicht gefunden/); assert.equal(got.length, 0);
});
test('when Azure fails or the settings are odd, nobody else is asked', async () => {
  answers = [[400, { error: { code: 'content_filter' } }]]; assert.match((await agent('zentrale-x', { ki })).text, /Inhaltsfilter/); assert.equal(got.length, 1);
  assert.match((await agent('zentrale-x', { ki: { ...ki, endpunkt: 'https://evil.example' } })).text, /azure\.ki/); assert.equal(got.length, 0); assert.match((await agent('zentrale-x', {})).text, /Claude Code ist auf diesem Rechner nicht gefunden/);
});
test('too many questions at once: it waits and asks again', async () => { answers = [[429, {}, { 'retry-after': '1' }], good]; assert.equal((await agent('zentrale-x', { ki })).text, '{"a":"b"}'); assert.equal(got.length, 2); });
test('an answer that is cut off or refused is an error', () => {
  for (const [c, why] of [[{ finish_reason: 'length', message: { content: '{' } }, /zu lang/], [{ finish_reason: 'content_filter', message: {} }, /Inhaltsfilter/], [{ finish_reason: 'stop', message: { refusal: 'no' } }, /lehnt ab/], [{ finish_reason: 'stop', message: { content: 'x' } }, /brauchbare/]]) assert.throws(() => read(200, { choices: [c] }), why); assert.throws(() => read(403, { error: { message: 'no' } }), /HTTP 403.*no/);
});
test('only rules are taken out of the form, never a field of that name', () => assert.deepEqual(plain({ type: 'object', properties: { format: { type: 'array', maxItems: 3, items: { type: 'string', pattern: 'x' } } }, required: ['format'] }), { type: 'object', properties: { format: { type: 'array', items: { type: 'string' }, description: 'Höchstens 3 Einträge.' } }, required: ['format'] }));
test('the address can only be one of Azure', () => { const file = join(root, 's.json'), s = x => { writeFileSync(file, JSON.stringify({ azure: { ki: x } })); return settings(file); }; assert.equal(s({ ...ki, endpunkt: 'https://firma.openai.azure.com' }).ai.endpoint, 'https://firma.openai.azure.com'); for (const endpunkt of ['http://firma.openai.azure.com', 'https://x.openai.azure.com.evil.example', '']) { const r = s({ ...ki, endpunkt }); assert.equal(r.ai.endpoint, null); assert.equal(r.wrong.length, 1); } });
