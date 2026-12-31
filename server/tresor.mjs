// Encrypts sign-ins for this Windows user (DPAPI, tresor.ps1). Another account or another computer cannot open them; programs under this account could.
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { tr } from '../public/sprache.js';

const vault = (mode, buffer) => new Promise((ok, no) => {
  const p = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(import.meta.dirname, 'tresor.ps1'), '-Mode', mode], { windowsHide: true, timeout: 30000 }); let out = '';
  p.stdout.on('data', d => { out += d; }); p.stderr.resume(); p.on('error', no); p.on('close', c => (c || !out ? no(new Error(tr`Die Anmeldung ließ sich nicht ver- oder entschlüsseln.`)) : ok(Buffer.from(out.trim(), 'base64')))); p.stdin.on('error', () => {}); p.stdin.end(buffer.toString('base64'));
});
/** encrypted for this Windows user, and back */
export const lock = text => vault('zu', Buffer.from(text, 'utf8')), unlock = async buffer => (await vault('auf', buffer)).toString('utf8');
