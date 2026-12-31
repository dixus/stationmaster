// What Stationmaster can do beyond its base, whether it is switched on, and what is missing. For the page "Module"; it tells no addresses, keys or paths.
import { existsSync } from 'node:fs';
import { CLI } from './neu.mjs';
import { AI, FIELDS, MAIL, ON, planned, SETTINGS, SWITCHES } from './ort.mjs';
import { signedIn } from '../wissen/post.mjs';
import { ready } from '../wissen/vektoren.mjs';
import { tr } from '../public/sprache.js';

/** who reads personal text: the own models, Claude Code, or nobody */
export const reader = (ai = AI, claude = existsSync(CLI)) => (ai ? (ai.endpoint ? 'azure' : null) : claude ? 'claude' : null);

/** maySend: is somebody signed in for sending? Told by the server, this file does not know the way out */
export async function modules(maySend = false) {
  const claude = existsSync(CLI), meaning = await ready(), split = !!SETTINGS.memory?.own, cloud = !!(process.env.OneDriveConsumer || (split && process.env.OneDriveCommercial));
  const { wanted, entered, pending } = planned();
  const m = (id, name, on, what, how, note = '') => ({ id, name, on, what, how: on || entered[id] ? '' : how, note, ...(SWITCHES.includes(id) ? { wanted: wanted[id], entered: entered[id], fields: entered[id] ? [] : FIELDS[id] ?? [] } : {}) });
  return { pending, reader: reader(AI, claude), list: [
    m('claude', 'Claude Code', claude, tr`Führt deine Agenten aus und wertet Texte aus, wenn kein eigenes Azure eingerichtet ist.`, tr`Claude Code installieren und einmal anmelden.`),
    m('ki', tr`Eigene KI in Azure`, ON.ki, tr`Persönliche Texte gehen nur an deine Modelle in Azure statt an Claude.`, AI ? tr`Der Eintrag „azure.ki“ stimmt nicht. Bis dahin wird nichts Persönliches ausgewertet.` : tr`„azure.ki“ eintragen. Ohne eigene Modelle übernimmt Claude Code.`),
    m('planner', 'Microsoft Planner', ON.planner, tr`Deine Aufgaben kommen aus dem Planner statt aus der eigenen Liste.`, tr`„aufgaben.planner“ eintragen: die Kennung deines Plans. Nötig sind Python, die Azure CLI (az login) und die Spalten In Arbeit, Nächste, Wartet, Backlog und Erledigt.`),
    m('devops', 'Azure DevOps', ON.devops, tr`Tickets und Pull Requests, dazu die Agenten, die Tickets prüfen und umsetzen.`, tr`„devops.organisation“ und „devops.projekt“ eintragen.`),
    m('mail', tr`Gesendete Mails`, ON.mail, tr`Das Gedächtnis merkt sich, was du per Mail geschrieben hast.`, tr`„post.mandant“ und „post.app“ eintragen.`, ON.mail && !signedIn() ? tr`Eingetragen, aber noch nicht angemeldet: node wissen/post.mjs anmelden` : ''),
    m('eingang', tr`Posteingang`, ON.eingang, tr`Zeigt auf „Heute“, welche Mails auf dich warten, und entwirft Antworten.`, MAIL?.inbox ? (AI ? tr`„azure.ki“ stimmt nicht, deshalb wird keine Mail ausgewertet.` : tr`„azure.ki“ eintragen oder mit „post.claude“: true erlauben, dass Claude deine Mails liest.`) : tr`„post.eingang“ auf true setzen.`, ON.eingang && !AI ? tr`Claude liest hier deine Mails. PDF und Bilder in Anhängen bleiben ungelesen.` : ''),
    m('senden', tr`Senden`, ON.senden, tr`Verschickt E-Mails und Teams-Nachrichten, die du einzeln bestätigst.`, tr`„senden.mandant“ und „senden.app“ eintragen, mit einer eigenen App.`, ON.senden && !maySend ? tr`Eingetragen, aber noch nicht angemeldet.` : ''),
    m('bedeutung', tr`Suche nach Bedeutung`, meaning, tr`Findet auch, was mit anderen Worten gesagt wurde. Ohne sie sucht das Gedächtnis nach Wörtern.`, tr`Ollama installieren und „ollama pull embeddinggemma“ ausführen.`),
    m('diktat', tr`Diktat`, ON.diktat, tr`Ein Mikrofon in den Textfeldern. Die Aufnahme bleibt auf diesem Rechner.`, tr`„diktat.python“ und „diktat.modell“ eintragen.`),
    m('telegram', 'Telegram', ON.telegram, tr`Schickt dir Morgenbericht, Ausfälle und Ergebnisse aufs Telefon.`, tr`„telegram“ eintragen: der ganze Pfad der Datei mit dem Zugang zu deinem Bot.`),
    m('sicherung', tr`Sicherung in OneDrive`, cloud, tr`Legt einmal am Tag eine verschlüsselte Kopie des Gedächtnisses ab.`, tr`OneDrive auf diesem Rechner anmelden.`),
  ] };
}
