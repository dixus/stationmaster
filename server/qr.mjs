// A QR code for a short text, without a library: bytes, error correction level M, versions 1 to 9 (up to 180 bytes).
// → rows of '1' (dark) and '0'; null if the text is too long.

/** per version: check bytes per block, then [blocks, data bytes] once or twice */
const BLOCKS = [null, [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]], [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]]];
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46]];
const MASKS = [(r, c) => (r + c) % 2 === 0, r => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0, (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0];

const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
/** the check bytes of one block (Reed-Solomon) */
export function check(data, n) {
  let gen = [1];
  for (let i = 0; i < n; i++) { const next = new Array(gen.length + 1).fill(0); gen.forEach((g, j) => { next[j] ^= g; next[j + 1] ^= mul(g, EXP[i]); }); gen = next; }
  const rest = new Array(n).fill(0);
  for (const d of data) { const f = d ^ rest.shift(); rest.push(0); for (let j = 0; j < n; j++) rest[j] ^= mul(gen[j + 1], f); }
  return rest;
}
const sizes = v => BLOCKS[v].slice(1).flatMap(([count, size]) => Array(count).fill(size));

/** all bytes in the order they are drawn: data of the blocks interleaved, then their check bytes */
function codewords(bytes, v) {
  const each = sizes(v), all = each.reduce((a, b) => a + b, 0), bits = [], put = (value, n) => { for (let i = n - 1; i >= 0; i--) bits.push((value >> i) & 1); };
  put(4, 4); put(bytes.length, 8); for (const b of bytes) put(b, 8); put(0, Math.min(4, all * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let i = 0; data.length < all; i++) data.push(i % 2 ? 0x11 : 0xec);
  let at = 0; const blocks = each.map(n => data.slice(at, at += n)), checks = blocks.map(b => check(b, BLOCKS[v][0])), out = [];
  for (let i = 0; i < Math.max(...each); i++) for (const b of blocks) if (i < b.length) out.push(b[i]);
  for (let i = 0; i < BLOCKS[v][0]; i++) for (const c of checks) out.push(c[i]);
  return out;
}

function draw(words, v, mask) {
  const n = 17 + 4 * v, dark = Array.from({ length: n }, () => new Array(n).fill(false)), fixed = Array.from({ length: n }, () => new Array(n).fill(false));
  const set = (x, y, on) => { if (x < 0 || y < 0 || x >= n || y >= n) return; dark[y][x] = !!on; fixed[y][x] = true; };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d !== 2 && d !== 4); }
  const at = ALIGN[v], last = at.length - 1;
  at.forEach((cx, i) => at.forEach((cy, j) => { if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
  // (level M is 0, so the five bits are the mask alone)
  let rest = mask; for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537); const format = ((mask << 10) | rest) ^ 0x5412, bit = i => (format >>> i) & 1;
  for (let i = 0; i <= 5; i++) set(8, i, bit(i)); set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i)); for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i)); set(8, n - 8, true);
  if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const info = (v << 12) | r; for (let i = 0; i < 18; i++) { const on = (info >>> i) & 1, a = n - 11 + (i % 3), b = Math.floor(i / 3); set(a, b, on); set(b, a, on); } }
  let i = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < n; step++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = ((right + 1) & 2) === 0, y = up ? n - 1 - step : step; if (fixed[y][x]) continue;
      const on = i < words.length * 8 && ((words[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; dark[y][x] = on !== MASKS[mask](y, x);
    }
  }
  return dark;
}
/** how hard a pattern is to read: long runs and blocks of one colour count against it */
function penalty(m) {
  const n = m.length; let p = 0;
  for (let y = 0; y < n; y++) for (const line of [m[y], m.map(r => r[y])]) { let run = 1; for (let x = 1; x <= n; x++) { if (x < n && line[x] === line[x - 1]) run++; else { if (run >= 5) p += run - 2; run = 1; } } }
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) if (m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3;
  return p;
}

export function qr(text) {
  const bytes = [...Buffer.from(String(text), 'utf8')], v = BLOCKS.findIndex(b => b && sizes(BLOCKS.indexOf(b)).reduce((a, c) => a + c, 0) - 2 >= bytes.length); if (v < 1) return null;
  const words = codewords(bytes, v), best = MASKS.map((_, k) => draw(words, v, k)).map(m => ({ m, p: penalty(m) })).sort((a, b) => a.p - b.p)[0].m;
  return best.map(row => row.map(on => (on ? '1' : '0')).join(''));
}
