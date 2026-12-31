// What came with a mail, made readable: text out of Word, Excel, PowerPoint and plain files on this computer, PDF and pictures as they are for the model.
// Written by strangers: nothing is run, no link is followed, no archive is unpacked but the Office formats, and only up to a limit. Nothing is saved to disk.
import { inflateRawSync } from 'node:zlib';
import { hide } from '../server/claude.mjs';
import { tr } from '../server/worte.mjs';

export const MOST = 8e6, LETTERS = 60000; const ROOM = 3e7, FEW = 6, ALL = 12e6;
const ext = name => /\.([a-z0-9]{1,5})$/i.exec(String(name ?? '').trim())?.[1].toLowerCase() ?? '';
const KINDS = { pdf: 'PDF', docx: 'Word', docm: 'Word', xlsx: 'Excel', xlsm: 'Excel', pptx: 'PowerPoint', pptm: 'PowerPoint', png: 'Bild', jpg: 'Bild', jpeg: 'Bild', gif: 'Bild', webp: 'Bild', txt: 'Text', csv: 'Text', md: 'Text', htm: 'Text', html: 'Text', ics: 'Text' };
/** the attachments as Graph lists them → [{ id, name, size, kind, why }]; why: the reason it is not read. Small pictures in the text are logos and left out */
export function listed(all) {
  let used = 0, n = 0;
  return all.filter(a => !a.isInline || (/^image\//i.test(a.contentType ?? '') && a.size > 60000)).map(a => {
    const mail = /itemAttachment$/.test(a['@odata.type'] ?? ''), kind = mail ? 'E-Mail' : /fileAttachment$/.test(a['@odata.type'] ?? '') ? KINDS[ext(a.name)] ?? (a.isInline ? 'Bild' : null) : null;
    const why = !kind ? tr`Diese Art von Datei wird nicht geöffnet.` : a.size > MOST ? tr`Zu groß.` : n >= FEW || used + a.size > ALL ? tr`Zu viele Anhänge.` : ''; if (!why) { n++; used += a.size; }
    return { id: a.id, name: hide(String(a.name || tr`Ohne Namen`)).replace(/\s+/g, ' ').slice(0, 120), size: a.size, kind: kind ?? 'Datei', why };
  });
}

/** the files in a zip whose names are asked for. want: name → true. Stops at the limit, whatever the archive claims */
export function unzip(buf, want) {
  let end = buf.length - 22; while (end >= 0 && end > buf.length - 65600 && buf.readUInt32LE(end) !== 0x06054b50) end--; if (end < 0 || buf.readUInt32LE(end) !== 0x06054b50) throw new Error(tr`Die Datei ist beschädigt oder mit einem Passwort geschützt.`);
  const out = new Map(); let at = buf.readUInt32LE(end + 16), room = ROOM;
  for (let n = buf.readUInt16LE(end + 10); n > 0 && at + 46 <= buf.length && buf.readUInt32LE(at) === 0x02014b50; n--) {
    const how = buf.readUInt16LE(at + 10), size = buf.readUInt32LE(at + 20), len = buf.readUInt16LE(at + 28), name = buf.toString('utf8', at + 46, at + 46 + len), from = buf.readUInt32LE(at + 42); at += 46 + len + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
    if (!want(name)) continue; const start = from + 30 + buf.readUInt16LE(from + 26) + buf.readUInt16LE(from + 28), raw = buf.subarray(start, start + size);
    let data; if (how === 0) data = raw; else if (how === 8) try { data = inflateRawSync(raw, { maxOutputLength: room }); } catch (e) { throw new Error(e.code === 'ERR_BUFFER_TOO_LARGE' ? tr`Entpackt ist die Datei zu groß.` : tr`Die Datei ist beschädigt.`); } else continue;
    room -= data.length; if (room <= 0) throw new Error(tr`Entpackt ist die Datei zu groß.`); out.set(name, data.toString('utf8'));
  }
  return out;
}
const chars = s => s.replace(/&#x([0-9a-f]{1,6});/gi, (_, h) => safe(parseInt(h, 16))).replace(/&#(\d{1,7});/g, (_, d) => safe(Number(d))).replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'), safe = c => { try { return String.fromCodePoint(c); } catch { return ''; } };
const tidy = s => s.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim(), number = f => Number(/(\d+)\.xml$/.exec(f)?.[1] ?? 0);
/** paragraphs of Word (w:) or PowerPoint (a:) */
const runs = (xml, p) => tidy(chars(xml.replace(/<w:(del|instrText)\b[\s\S]*?<\/w:\1>/g, '').replace(new RegExp(`</${p}:tc>`, 'g'), ' | ').replace(new RegExp(`</${p}:(p|tr)>|<${p}:br\\b[^>]*/?>`, 'g'), '\n').replace(new RegExp(`<${p}:tab\\b[^>]*/>`, 'g'), ' ').replace(/<[^>]+>/g, '')));
export const web = html => tidy(chars(html.replace(/<(script|style|head)\b[\s\S]*?<\/\1>/gi, '').replace(/\s+/g, ' ').replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n').replace(/<\/t[dh]>/gi, ' | ').replace(/<[^>]+>/g, '')));
const word = buf => { const z = unzip(buf, n => n === 'word/document.xml' || n === 'word/footnotes.xml'); return [...z.values()].map(x => runs(x, 'w')).join('\n\n'); };
const slides = buf => [...unzip(buf, n => /^ppt\/slides\/slide\d+\.xml$/.test(n))].sort((a, b) => number(a[0]) - number(b[0])).map(([, x], i) => tr`Folie ${i + 1}\n${runs(x, 'a')}`).join('\n\n');
function sheets(buf) {
  const z = unzip(buf, n => /^xl\/(workbook|sharedStrings|styles)\.xml$|^xl\/worksheets\/sheet\d+\.xml$/.test(n)), tag = (s, t) => s.match(new RegExp(`<${t}\\b[^>]*?(?:/>|>[\\s\\S]*?</${t}>)`, 'g')) ?? [], attr = (s, a) => new RegExp(`^<[^>]*?\\s${a}="([^"]*)"`).exec(s)?.[1];
  const words = tag(z.get('xl/sharedStrings.xml') ?? '', 'si').map(s => tag(s.replace(/<rPh\b[\s\S]*?<\/rPh>/g, ''), 't').map(t => chars(t.replace(/<[^>]+>/g, ''))).join('')), names = tag(z.get('xl/workbook.xml') ?? '', 'sheet').map(s => chars(attr(s, 'name') ?? ''));
  // (a date is a number of days with a format that shows a day)
  const css = z.get('xl/styles.xml') ?? '', own = new Map(tag(css, 'numFmt').map(f => [attr(f, 'numFmtId'), attr(f, 'formatCode') ?? ''])), dates = tag(/<cellXfs\b[\s\S]*?<\/cellXfs>/.exec(css)?.[0] ?? '', 'xf').map(x => { const i = attr(x, 'numFmtId'), f = own.get(i); return f ? /[dy]/i.test(f.replace(/"[^"]*"|\[[^\]]*\]|&quot;.*?&quot;/g, '')) : (i >= 14 && i <= 17) || i === '22'; });
  return [...z].filter(([n]) => n.startsWith('xl/worksheets/')).sort((a, b) => number(a[0]) - number(b[0])).map(([, x], i) => tr`Tabelle ${names[i] ?? i + 1}\n${tag(x, 'row').map(r => tag(r, 'c').map(c => {
    const v = /<v>([\s\S]*?)<\/v>/.exec(c)?.[1], t = attr(c, 't'); if (t === 's') return words[Number(v)] ?? ''; if (t === 'inlineStr') return tag(c, 't').map(y => chars(y.replace(/<[^>]+>/g, ''))).join(''); if (v == null) return '';
    return !t && dates[Number(attr(c, 's') ?? 0)] && v > 0 && v < 2958466 ? new Date(Math.round((Number(v) - 25569) * 86400000)).toISOString().slice(0, 10) : chars(v); }).join(' | ').replace(/( \| )+$/, '')).filter(Boolean).join('\n')}`).join('\n\n');
}
const PICTURE = [['89504e47', 'png'], ['ffd8ff', 'jpeg'], ['47494638', 'gif'], ['52494646', 'webp']];
/** one attachment with its content as Graph gives it → { text, cut } or { part } for the model; an error says why not */
export function readable(f, a) {
  if (f.kind === 'E-Mail') { const i = a.item ?? {}, from = i.from?.emailAddress; const t = tr`Von: ${from?.name ?? ''} <${from?.address ?? ''}>\nBetreff: ${i.subject ?? ''}\n\n${i.body?.contentType === 'text' ? i.body.content : web(i.body?.content ?? '')}`; return { text: hide(t).slice(0, LETTERS), cut: t.length > LETTERS }; }
  const buf = Buffer.from(a.contentBytes ?? '', 'base64'); if (!buf.length) throw new Error(tr`Der Inhalt fehlt.`); if (buf.length > MOST * 1.1) throw new Error(tr`Zu groß.`);
  if (f.kind === 'PDF') { if (buf.toString('latin1', 0, 1024).indexOf('%PDF-') < 0) throw new Error(tr`Das ist keine PDF-Datei.`); return { part: { type: 'file', file: { filename: 'anhang.pdf', file_data: `data:application/pdf;base64,${buf.toString('base64')}` } } }; }
  if (f.kind === 'Bild') { const p = PICTURE.find(([m]) => buf.toString('hex', 0, 4).startsWith(m)); if (!p) throw new Error(tr`Das ist kein lesbares Bild.`); return { part: { type: 'image_url', image_url: { url: `data:image/${p[1]};base64,${buf.toString('base64')}` } } }; }
  const t = f.kind === 'Word' ? word(buf) : f.kind === 'Excel' ? sheets(buf) : f.kind === 'PowerPoint' ? slides(buf) : /^html?$/.test(ext(f.name)) ? web(buf.toString('utf8')) : buf.toString('utf8'); if (!t.trim()) throw new Error(tr`Darin steht kein Text.`);
  return { text: hide(t).slice(0, LETTERS), cut: t.length > LETTERS };
}
