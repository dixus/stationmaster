// node --test: speech becomes text. The listener is a stand-in that answers with the length of what it heard.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import test from 'node:test';
import { dictate, HEARS, listener, Unheard } from '../server/diktat.mjs';
import { insert } from '../public/diktat.js';

const EAR = `let b = Buffer.alloc(0); console.log('{"ready":true}'); process.stdin.on('data', d => { b = Buffer.concat([b, d]); while (b.length >= 4 && b.length >= 4 + b.readUInt32LE(0)) { const n = b.readUInt32LE(0); b = b.subarray(4 + n); if (n === 6) process.exit(1); if (n !== 10) console.log(JSON.stringify(n === 8 ? { error: 'x' } : { text: String(n) })); } }).on('end', () => process.exit(0));`;
const make = more => { let n = 0; const l = listener({ start: () => { n++; return spawn(process.execPath, ['-e', EAR], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }); }, ...more }); return { ...l, starts: () => n }; }, gone = async l => { for (let i = 0; i < 200 && l.awake(); i++) await new Promise(ok => setTimeout(ok, 25)); };

test('one listener hears all, one recording after the other, and each gets its own words', async () => { const l = make(); l.wake(); assert.deepEqual(await Promise.all([2, 4, 70000].map(n => l.hear(Buffer.alloc(n)))), ['2', '4', '70000']); assert.equal(l.starts(), 1); l.stop(); });
test('a listener that breaks off or stays silent says so, and the next recording gets a new one', async () => {
  const l = make({ patience: 4000 }); await assert.rejects(l.hear(Buffer.alloc(8)), Unheard); await assert.rejects(l.hear(Buffer.alloc(6)), /abgebrochen/); await gone(l); assert.equal(await l.hear(Buffer.alloc(2)), '2'); await assert.rejects(l.hear(Buffer.alloc(10)), Unheard); await gone(l); assert.equal(await l.hear(Buffer.alloc(4)), '4'); assert.equal(l.starts(), 3); l.stop();
  const none = listener({ start: () => spawn('gibt-es-nicht.exe', [], { stdio: ['pipe', 'pipe', 'ignore'] }) }); await assert.rejects(none.hear(Buffer.alloc(2)), /nicht gestartet/);
});
test('it goes after a pause and comes back', async () => { const l = make({ pause: 300 }); assert.equal(await l.hear(Buffer.alloc(2)), '2'); await gone(l); assert.equal(l.awake(), false); assert.equal(await l.hear(Buffer.alloc(4)), '4'); assert.equal(l.starts(), 2); l.stop(); });
test('without an entry in the settings nothing is started', async () => { assert.equal(HEARS, false); await assert.rejects(dictate(Buffer.alloc(0)), /keine Spracherkennung/); });
test('the words go to the cursor and stay within the field', () => {
  const field = (value, maxLength = -1) => ({ value, maxLength, told: 0, setRangeText(t, a, b) { this.value = this.value.slice(0, a) + t + this.value.slice(b); }, dispatchEvent() { this.told++; } });
  const go = (value, words, a, b, max) => { const f = field(value, max), all = insert(f, words, a, b); assert.equal(f.told, 1); return [f.value, all]; };
  assert.deepEqual(go('', 'Hallo Welt.'), ['Hallo Welt.', true]); assert.deepEqual(go('Eins', 'zwei'), ['Eins zwei', true]); assert.deepEqual(go('Eins drei', 'zwei', 5, 5), ['Eins zwei drei', true]); assert.deepEqual(go('Eins alt, drei', 'zwei', 5, 8), ['Eins zwei, drei', true]); assert.deepEqual(go('abc', 'defgh', 3, 3, 6), ['abc de', false]);
});
