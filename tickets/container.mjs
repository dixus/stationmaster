// Builds and tests changed code in Docker. The code a model wrote never runs on this computer itself: no folder of the host is mounted, and while it runs there is no network and no login.
// 1. the main branch as it is, with network, to install packages. 2. the same without network: what already fails there. 3. the changed code, without network.
import { spawn, spawnSync } from 'node:child_process';
import { tr } from '../server/worte.mjs';

const bare = s => s.replace(/\x1b\[[0-9;]*m/g, '');
/** the tests that failed, by name, and how many passed */
export function outcome(kind, code, out) {
  const text = bare(out), lines = text.split(/\r?\n/);
  if (kind === 'dotnet') return { built: code !== 90 && !/: error [A-Z]+\d+:/.test(text), failed: new Set(lines.map(l => /^\s+Failed (.+?) \[[^\]]*\]\s*$/.exec(l)?.[1]).filter(Boolean)), passed: [...text.matchAll(/Passed:\s+(\d+),/g)].reduce((n, m) => n + Number(m[1]), 0) };
  if (kind === 'vitest') return { built: !/error TS\d+|Application bundle generation failed/i.test(text) && /Tests\s+.*\d+ passed/.test(text), failed: new Set(lines.map(l => /^\s*FAIL\s+(.+?)\s*$/.exec(l)?.[1]).filter(Boolean)), passed: Number(/Tests\s+.*?(\d+) passed/.exec(text)?.[1] ?? 0) };
  if (kind === 'node') return { built: /^ℹ tests [1-9]/m.test(text), failed: new Set(lines.map(l => /^\s*✖ (.+?) \([\d.]+ms\)\s*$/.exec(l)?.[1]).filter(Boolean)), passed: Number(/^ℹ pass (\d+)/m.exec(text)?.[1] ?? 0) };
  return { built: code === 0, failed: new Set(), passed: 0 };
}
/** null if the change broke nothing, else what to tell Claude */
export function broken(kind, before, code, out) {
  const now = outcome(kind, code, out), end = bare(out).split(/\r?\n/), tail = n => end.slice(-n).join('\n').slice(-6000);
  if (!kind) return code === 0 ? null : tail(80);
  if (!now.built) return tr`Es lässt sich nicht bauen:\n${[...new Set(end.filter(l => /error/i.test(l)))].slice(0, 25).join('\n').slice(0, 6000) || tail(60)}`;
  const fresh = [...now.failed].filter(t => !before.failed.has(t));
  if (fresh.length) return tr`Diese Tests scheitern erst mit der Änderung:\n${fresh.slice(0, 20).map(t => { const i = end.findIndex(l => l.includes(t)); return end.slice(i, i + 12).join('\n'); }).join('\n').slice(0, 7000)}`;
  return now.passed + 5 < before.passed ? tr`Es liefen nur ${now.passed} statt ${before.passed} Tests erfolgreich durch.` : null;
}

const docker = (args, minutes, feed) => new Promise((ok, no) => {
  const name = `zentrale-ticket-${process.pid}-${Math.random().toString(36).slice(2, 8)}`, p = spawn('docker', ['run', '--rm', '-i', '--name', name, '--memory', '10g', '--cpus', '8', '--pids-limit', '4000', '--security-opt', 'no-new-privileges', ...args], { windowsHide: true }); let out = '', late = false;
  const timer = setTimeout(() => { late = true; spawnSync('docker', ['kill', name], { windowsHide: true }); }, minutes * 60000), keep = d => { out = (out + d).slice(-4e6); }; p.stdout.on('data', keep); p.stderr.on('data', keep);
  p.on('error', no); p.on('close', code => { clearTimeout(timer); if (late) no(new Error(tr`Die Prüfung im Container brauchte länger als ${minutes} Minuten.`)); else ok({ code, out }); });
  p.stdin.on('error', () => {}); if (feed) feed.pipe(p.stdin); else p.stdin.end();
});
// (what the package installation left in obj stays, or dotnet cannot build without network)
const EMPTY = 'find /work -mindepth 1 \\( -name node_modules -o -path /work/.tools -o -path "*/obj/project.assets.json" -o -path "*/obj/project.nuget.cache" -o -path "*/obj/*.nuget.*" \\) -prune -o -type f -print0 | xargs -0 -r rm -f';
/** one room per kind; tree(): a stream with the changed code as tar */
export async function room(kind, base) {
  const volume = `zentrale-ticket-${kind.key}-${process.pid}`, cache = kind.image.startsWith('mcr.microsoft.com/dotnet/') ? 'zentrale-nuget' : null, gone = () => spawnSync('docker', ['volume', 'rm', '-f', volume], { windowsHide: true });
  const inside = (command, { net = false, minutes, feed }) => docker([...(net ? [] : ['--network', 'none', '--cap-drop', 'ALL']), '-v', `${volume}:/work`, ...(cache ? ['-v', `${cache}:/root/.nuget${net ? '' : ':ro'}`] : []), '-e', 'CI=1', '-e', 'DOTNET_CLI_TELEMETRY_OPTOUT=1', '-w', '/work', kind.image, 'bash', '-c', command], minutes, feed);
  const put = feed => inside(`${EMPTY}; tar x --no-same-owner -C /work`, { minutes: 5, feed }).then(r => { if (r.code) throw new Error(tr`Der Code kam nicht im Container an: ${r.out.slice(-200)}`); });
  try {
    await put(base); const i = await inside(kind.install, { net: true, minutes: 15 }); if (i.code) throw new Error(tr`Die Pakete ließen sich nicht installieren (${kind.key}): ${bare(i.out).trim().slice(-300)}`);
    const first = await inside(kind.check, { minutes: 20 }), before = outcome(kind.compare, first.code, first.out); if (!before.built) throw new Error(tr`Der Hauptzweig besteht die Prüfung schon ohne Änderung nicht (${kind.key}): ${bare(first.out).trim().slice(-300)}`);
    return { before, gone, async check(tree) { await put(tree); const r = await inside(kind.check, { minutes: 20 }); return broken(kind.compare, before, r.code, r.out); } };
  } catch (e) { gone(); throw e; }
}
export const ready = () => spawnSync('docker', ['version', '--format', '{{.Server.Version}}'], { windowsHide: true, encoding: 'utf8', timeout: 20000 }).status === 0;
