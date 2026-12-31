// Starts the server anew: waits until the old one (its process id is the argument) has let go of the port. Only ever called by the server itself.
import { spawn } from 'node:child_process';
import { join } from 'node:path';
const old = Number(process.argv[2]), gone = () => { try { process.kill(old, 0); return false; } catch { return true; } };
if (!Number.isInteger(old) || old <= 0) process.exit(1);
for (let i = 0; i < 100 && !gone(); i++) await new Promise(r => setTimeout(r, 100));
spawn(process.execPath, [join(import.meta.dirname, 'index.mjs')], { cwd: join(import.meta.dirname, '..'), detached: true, windowsHide: true, stdio: 'ignore' }).unref();
