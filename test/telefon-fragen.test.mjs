// The checker's questions by Telegram, against stand-ins: nothing is sent, no ticket is touched.
import assert from 'node:assert/strict';
import test from 'node:test';
import { questions, reply } from '../tickets/telefon.mjs';
const V = o => ({ verdict: 'rueckfrage', title: 'Titel', made: 7, questions: ['Beide Sprachen?'], ...o });

test('asked once; security, customers and answered ones stay on the page', () => {
  const all = { 11: V(), 12: V({ secure: true, title: 'Luecke' }), 13: V({ customer: true }), 14: V({ answered: 1 }), 15: V({ verdict: 'mensch' }) }, q = questions(all);
  assert.match(q.text, /#11 Titel\nBeide Sprachen\?/); assert.doesNotMatch(q.text, /Luecke|#1[2-5]/); assert.deepEqual(q.asked, { 11: 7 }); assert.equal(questions(all, q.asked), null); assert.deepEqual(questions({ 11: V({ made: 8 }) }, q.asked).asked, { 11: 8 });
});
test('at most five, in one message, and only those count as asked', () => {
  const q = questions(Object.fromEntries(Array.from({ length: 9 }, (_, i) => [100 + i, V({ questions: Array(4).fill('x'.repeat(400)) })]))); assert.ok(q.text.length <= 4000); const n = Object.keys(q.asked).length; assert.ok(n >= 1 && n <= 5); assert.equal(q.text.match(/#\d+ /g).length, n);
});
test('the number in front leads to the ticket that was asked about, everything else is a note', async () => {
  const log = [], by = { asked: () => ({ 7282: 7, 7300: 7 }), verdicts: () => ({ 7282: V(), 7300: V({ answered: 1 }) }), answer: async b => { log.push(b); if (b.text === 'alt') throw new Error('neu bewertet'); } };
  assert.match(await reply('7282 Ja, beide', by), /steht im Ticket #7282/); await reply('#7282: Nein\nnur Deutsch', by); assert.deepEqual(log, [{ id: '7282', made: 7, text: 'Ja, beide' }, { id: '7282', made: 7, text: 'Nein\nnur Deutsch' }]);
  for (const t of ['2027 Messe planen', '7282', '72821 Ja', 'Idee zu 7282', '', undefined]) assert.equal(await reply(t, by), null, t); assert.match(await reply('7300 Ja', by), /schon geantwortet/); assert.match(await reply('7282 alt', by), /Nicht gespeichert, #7282: neu bewertet/); assert.equal(log.length, 3);
});
