// The Windows task of a built-in agent: what is started and when stands in its checked-in profile ("setup"), nothing of it comes from the page.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, TELEGRAM } from './ort.mjs';

/** what aufgabe.ps1 is told, or null for an agent that is not set up here */
export function registration(p, telegram = TELEGRAM) {
  const s = p?.setup; if (!s || p.plugin || p.own || !/^[a-z]+\/[a-z]+\.mjs$/.test(s.script) || !existsSync(join(ROOT, s.script)) || !(s.args ?? []).every(a => /^[a-z0-9]+$/.test(a))) return null;
  // (only the agents that send messages get the file with the access, and it is named, never read here)
  const access = s.telegram && telegram ? `"--env-file=${telegram.replaceAll('/', '\\')}" ` : '';
  return { do: 'register', name: p.task, folder: ROOT, argument: `--headless "${process.execPath}" ${access}"${join(ROOT, s.script)}"${(s.args ?? []).map(a => ' ' + a).join('')}`, schedule: s.schedule, hours: s.hours ?? 1 };
}
