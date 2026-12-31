# Ticket-Agenten

Zwei Agenten räumen nachts deine offenen Tickets in Azure DevOps auf.

| Uhrzeit | Agent | Was er tut |
|---|---|---|
| 3:00 | **Ticket-Prüfer** (`lauf.mjs`) | vergleicht jedes Ticket mit dem Code, schließt Erledigtes und Überholtes, stellt Fragen, sagt, was bereit zur Umsetzung ist |
| 4:00 | **Ticket-Umsetzer** (`umsetzen.mjs`) | setzt bis zu zwei bereite Tickets um und legt sie als Pull Request im Entwurf vor |

Welche Repositorys es gibt, wie sie gebaut werden und was dort geschützt ist, beschreibt ein Plugin (siehe `docs/handbuch.md`, Abschnitt „Plugins“). Ohne Beschreibung tun die Agenten nichts. Alles steht auf der Seite „Tickets“ unter „Ticket-Agenten“, eine kurze Meldung kommt ohne Ton per Telegram.

**Der Kreislauf:** Du beantwortest eine Frage auf der Seite → die Antwort steht als Kommentar im Ticket → in der nächsten Nacht wird es neu bewertet und, wenn alles klar ist, umgesetzt → du mergst → der Prüfer schließt das Ticket.

## Sofort statt nachts

- **Jetzt umsetzen lassen** (bereite Tickets): Der Umsetzer beginnt sofort mit genau diesem Ticket, auch wenn schon vier Pull Requests warten oder er daran gescheitert ist. Die Seite schreibt nur die Nummer nach `daten/ticket-umsetzer/wunsch.json` und startet die Windows-Aufgabe.
- **In Claude Code öffnen:** ein Terminal im Ordner des Repositorys, der Auftrag ist eingetragen, aber nicht abgeschickt. Für alles, wobei du mitreden willst.
- **Auftrag kopieren:** derselbe Text zum Einfügen, zum Beispiel in VS Code.

## Prüfer

| Urteil | Folge |
|---|---|
| Bereit zur Umsetzung | geht an den Umsetzer |
| Rückfrage nötig | Fragen und Antwortfeld auf der Seite, oder mit eigenem Kommentar schließen, dazu ein Vorschlag für einen besseren Tickettext |
| Vermutlich schon umgesetzt, überholt | ein zweiter Claude versucht, das zu widerlegen; erst dann schließt der Agent mit Kommentar |
| Code fertig, noch bei dir | umgesetzt oder überholt, aber ein Mensch muss noch etwas tun, zum Beispiel rechtlich prüfen; bleibt offen und steht mit dem Restpunkt in einer eigenen Liste |
| Empfehlung: schließen | es fehlt noch etwas, lohnt sich aber nicht mehr; der Kommentar liegt bereit, du bestätigst oder klickst „Behalten“. Allein schließt der Agent hier nie |
| Nichts für den Agenten | bleibt bei dir |

- **Rückfragen auf dem Handy** (`telefon.mjs`): Nach dem Lauf kommen bis zu fünf neue Rückfragen mit Titel und Frage per Telegram. Antworte mit der Nummer davor, etwa „7282 Ja, beide Sprachen“; das wird ein Kommentar im Ticket. Wurde das Ticket inzwischen neu bewertet, wird die Antwort abgelehnt. Sicherheits- und Kundentickets stehen nur auf der Seite, Sprachnachrichten gelten nicht als Antwort.
- **Nie allein geschlossen** werden Sicherheits- und Kundentickets, Tickets mit einem Restpunkt für einen Menschen, Tickets mit Zweifeln aus der Gegenprüfung und Tickets, die sich seit der Prüfung geändert haben. Du kannst sie auf der Seite schließen.
- **Lohnt es noch?** Ein eigener Durchgang (`nutzen.md`) zerlegt jedes offene Ticket in Teile und sucht, was den Zweck heute schon erfüllt, doppelt wäre oder einer späteren Entscheidung widerspricht. Fehlt höchstens ein kleinerer Teil, empfiehlt der Agent das Schließen und nennt, was dabei wegfällt. Vorher muss der Durchgang die Begründung und jede Frage der Bewertung mit Beleg beantworten. Bleibt davon etwas offen, gibt es keine Empfehlung zum Schließen, und Urteil und Fragen bleiben stehen. Fehler, Sicherheit und Kundentickets sind ausgenommen.
- **Nie „bereit“** sind Tickets zu Sicherheit, Rechten, Anmeldung, Datenbank, Infrastruktur, Abrechnung und Datenschutz (`regeln.mjs`).
- **Nicht angesehen** werden Epics und alles, woran schon gearbeitet wird.
- **Neu bewertet** wird bei Änderungen am Ticket oder an seinen Pull Requests, sonst alle zwei Wochen.
- **Grenzen:** 40 $ und 45 Minuten je Lauf, höchstens 25 geschlossene Tickets.

## Umsetzer

1. Claude ändert Dateien in einer eigenen Kopie, ohne Internet und ohne etwas auszuführen.
2. Das Skript prüft die Änderung: keine geschützten Dateien, keine Zugangsdaten, höchstens 25 Dateien und 900 Zeilen (`auftraege.mjs`).
3. Bau und Tests laufen in Docker ohne Netz, ohne Zugriff auf den Rechner und ohne Anmeldungen (`container.mjs`). Pakete kommen nur nach dem Stand des Hauptzweigs hinein. Es zählen nur Fehler, die der Hauptzweig nicht selbst hat.
4. Ein zweiter Claude sieht die Änderung durch. Schwere Mängel gehen zurück, höchstens vier Anläufe. Schwer ist auch, wenn etwas, das Ticket, Doku oder Zusammenfassung zusagen, auf einem normalen Bedienweg nicht wirkt. Leichte Mängel stehen im Pull Request.
5. Pull Request im Entwurf. **Mergen und ausliefern kann der Agent nicht.**

- **Selbst entschieden:** Kleine technische Fragen, die sich leicht umkehren lassen, entscheidet er allein. Der Pull Request nennt sie und wie man es anders macht. Gehört eine davon dir, ist das für die Durchsicht ein schwerer Mangel.
- Warten vier seiner Pull Requests auf dich, setzt er nichts Neues um.
- Gescheitertes versucht er erst wieder, wenn sich das Ticket ändert.
- **Grenzen:** 40 $ und 2,5 Stunden je Nacht, dazu die Monatsgrenze von Stationmaster.
- Docker muss laufen, sonst meldet er das und setzt nichts um.

## Von Hand

```
node tickets/lauf.mjs --probe                # bewerten, nichts schließen, Meldung nur anzeigen
node tickets/lauf.mjs --probe --nur=7282     # ein Ticket
node tickets/umsetzen.mjs --probe --nur=7282 # alles bis vor den Pull Request
```

Bei eigenem `ZENTRALE_DATEN` den langen Pfad angeben, nicht `KIM~1`: Claude ändert dort sonst keine Dateien.

Daten: `daten/tickets/` (Urteile, Geschlossenes) und `daten/ticket-umsetzer/` (Aufträge, Läufe). Windows-Aufgaben: „Tickets pruefen“ und „Tickets umsetzen“.
