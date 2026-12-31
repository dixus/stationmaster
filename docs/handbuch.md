# Handbuch von Stationmaster

Englisch: [handbook.md](handbook.md)

Zeigt alle geplanten Agenten auf diesem Rechner: was sie gerade tun, was sie getan haben, was als Nächstes kommt und welche Prompts dahinterstehen.

Von hier aus lassen sie sich auch starten, pausieren und anlegen, und Beiträge lassen sich freigeben. Die Agenten laufen über die Windows-Aufgabenplanung und brauchen Stationmaster nicht.

## Starten

`stationmaster.cmd` doppelklicken. Der Server läuft danach unsichtbar weiter (http://stationmaster.localhost:4820, nur von diesem Rechner erreichbar; das Dashboard auf Wunsch auch vom [Telefon](#telefon)) und fragt die Aufgabenplanung nur ab, solange die Seite offen ist. Die Auslastung misst er alle 15 Sekunden und hält Minutenwerte für 30 Tage in `daten/last.jsonl`, auch wenn die Seite zu ist. Voraussetzung: Node 24, keine weiteren Pakete.

Autostart bei jeder Windows-Anmeldung: `powershell -ExecutionPolicy Bypass -File autostart-an.ps1` (Ende: `autostart-aus.ps1`).

Tests: `npm test`

## Grundversion und Module

Die Grundversion braucht Windows, Node 24 und Claude Code: Leitstand, eigene Agenten, Kosten, Wächter, Dashboard, „Heute“ mit einer eigenen Aufgabenliste (`aufgaben.json` im Datenordner), Ideen und das Gedächtnis mit Wortsuche. Alles Weitere sind Module, die sich über `einstellungen.json` zuschalten lassen: Microsoft Planner, Azure DevOps mit den Ticket-Agenten, Mails, Senden, eigene KI in Azure, Suche nach Bedeutung, Diktat, Telegram und die Sicherung in OneDrive. Was aus ist, erscheint nicht auf der Seite.

Unter „Mehr“, „Module“ steht, was an ist, was für den Rest fehlt und welche mitgelieferten Agenten noch keine Windows-Aufgabe haben. „Einrichten“ legt sie an; was gestartet wird und wann, steht fest im Steckbrief (`setup`).

**Schalter:** Planner, DevOps, Mails, Posteingang, Senden, eigene KI, Diktat und Telegram lassen sich dort aus- und wieder einschalten. Ausgeschaltetes steht unter `aus` in `einstellungen.json`, die Angaben bleiben erhalten; der Stand davor liegt als `einstellungen.vorher.json` im Datenordner. Agenten, die das Modul brauchen, werden pausiert. Für die Seite gilt die Änderung nach einem Neustart (Knopf auf derselben Seite), für die Agenten ab dem nächsten Lauf. Kennungen von Planner, DevOps, Mail und Senden kann man auf der Seite eintragen. Pfade, Programme, die Adresse der eigenen KI, `post.claude` und Plugins trägt man nur von Hand ein.

Ohne eigene Modelle in Azure wertet Claude Code die Texte aus. Mails bekommt Claude nur, wenn `post.claude` das ausdrücklich erlaubt.

## Einrichten

`settings.example.json` nach `settings.json` kopieren und ausfüllen. Die Datei wird nicht eingecheckt und enthält keine Zugangsdaten. Nach einer Änderung Stationmaster neu starten.

Alle Felder gibt es auf Englisch und auf Deutsch (`server/feldnamen.mjs`), auch eine Datei `einstellungen.json` mit deutschen Namen gilt. Gibt es beide Dateien, zählt nur `settings.json`. Steht ein Feld in beiden Sprachen in der Datei, gilt keines von beiden. Dieses Handbuch nennt die deutschen Namen:

| Deutsch | Englisch |
|---|---|
| `sprache`, `ueber`, `daten`, `gruppen`, `verboten` | `language`, `about`, `data`, `groups`, `forbidden` |
| `devops`: `organisation`, `projekt` | `devops`: `organization`, `project` |
| `aufgaben.planner` | `tasks.planner` |
| `azure.ki`: `endpunkt`, `klein`, `gross` mit `modell`, `ein`, `aus` | `azure.ai`: `endpoint`, `small`, `large` mit `model`, `input`, `output` |
| `post`: `mandant`, `app`, `eingang`, `claude`, `monate` | `mail`: `tenant`, `app`, `inbox`, `claude`, `months` |
| `senden`: `mandant`, `app`, `signatur` | `sending`: `tenant`, `app`, `signature` |
| `diktat`: `python`, `modell`, `woerter` | `dictation`: `python`, `model`, `words` |
| `gedaechtnis`: `repos`, `ordner`, `privat` | `memory`: `repos`, `folders`, `private` |
| `plugins`: `ordner`, `agenten` | `plugins`: `folder`, `agents` |
| `aus`: `ki`, `eingang`, `senden`, `diktat` | `off`: `ai`, `inbox`, `sending`, `dictation` |

| Feld | Bedeutung |
|---|---|
| `sprache` | Sprache der Oberfläche, der Meldungen und der mitgelieferten Agenten samt Berichten: `en` (Vorgabe) oder `de`. Die Texte der anderen Sprachen stehen in `public/sprachen/` und `server/sprachen/`, lange Aufträge als `.en.md` neben dem deutschen |
| `name`, `ueber` | für wen die Agenten arbeiten und woran; steht so in den Prompts an Claude |
| `repos` | Ordner mit deinen Repositories |
| `daten` | Ganzer Pfad des Ordners für alles, was die Agenten schreiben, samt Gedächtnis (`wissen.db`). Am besten außerhalb des Repos. Leer: `daten/` im Repo. Beim Umziehen den Ordner bei gestopptem Stationmaster verschieben und die Arbeitskopien mit `git worktree repair` nachziehen |
| `gruppen` | Reihenfolge der Gruppen auf der Seite |
| `devops` | Organisation und Projekt in Azure DevOps; leer heißt: keine Tickets und Pull Requests |
| `aufgaben.planner` | Kennung deines Plans in Microsoft Planner. Leer: Stationmaster führt eine eigene Aufgabenliste. Der Plan braucht die Spalten In Arbeit, Nächste, Wartet, Backlog und Erledigt; gelesen wird er mit `server/planner.py` (Python) und der Anmeldung der Azure CLI |
| `telegram` | Ganzer Pfad der Datei mit dem Zugang zu deinem Bot (`HP_TELEGRAM_TOKEN`, `HP_TELEGRAM_CHAT`). Leer: Es gehen keine Nachrichten hinaus, und den Agenten „Alarm“ gibt es nicht |
| `azure.subscription` | Subscription, in der die Key Vaults liegen |
| `azure.ki` | Modelle im eigenen Azure für alles Persönliche: `endpunkt`, dazu `klein` und `gross` mit `modell`, `ein`, `aus` (Dollar je Million Token), siehe „Wohin die Texte gehen“. Fehlt der Eintrag, macht Claude alles |
| `post.mandant`, `post.app` | Mandant und App-Registrierung in Microsoft 365 für die gesendeten Mails (siehe „Gesendete Mails“). Leer: keine Mails |
| `post.eingang`, `post.claude`, `post.monate` | Posteingang mitlesen (`true`); ob Claude Mails lesen darf, wenn es keine eigenen Modelle gibt (`true`, sonst nein); wie viele Monate das Gedächtnis Mails behält |
| `senden.mandant`, `senden.app`, `senden.signatur` | Eigene App-Registrierung, mit der du von „Heute“ aus E-Mails und Teams-Nachrichten verschickst, und was unter jeder E-Mail steht (siehe „Senden“). Leer: kein Senden-Knopf |
| `gedaechtnis` | Was das Gedächtnis liest: `repos` nennt die Repositories, aus denen auch Dokumente und Commits kommen, `ordner` ordnet Ordner von Claude Code einem Projekt zu. Gespräche liest es aus allen Projekten, auch aus nicht genannten; ausschließen lassen sie sich auf der Seite. Fehlt der Abschnitt oder ist er fehlerhaft, liest es nichts. `privat` nennt die Projekte, die ins private OneDrive gesichert werden, alles andere geht dann ins Firmen-OneDrive (siehe „Sicherung“) |
| `diktat.python`, `diktat.modell`, `diktat.woerter` | Spracherkennung auf diesem Rechner (siehe „Sprechen statt tippen“). Leer: kein Mikrofon in den Textfeldern |
| `plugins` | Agenten aus anderen Ordnern, siehe [Plugins](#plugins) |
| `verboten` | Wörter, die nie in dieses Repository gelangen dürfen, zum Beispiel Firmen und Projekte. `npm test` sucht danach, ebenso nach deinem Namen und deinen Adressen |

Was für die Ansicht „Produktivität“ zählt, steht in `daten/messung.json` (`autor`, `seit`, `repos`, `einzeln`) und `daten/zuordnung.json` (Commits unter fremdem Namen). Ohne sie bleibt die Ansicht leer. Die allgemeinen Regeln stehen in `server/messung.json`.

## Ansichten

- **Heute** (Startseite): die Lage in Zahlen (ruhig, voll oder chaotisch, mit Aufschlüsselung der Punkte) und die Aufgaben nach Termin, ein Feld für Ideen, drei Schwerpunkte für den Tag mit Begründung und einem Vorschlag, was Claude dir abnehmen kann (E-Mail, Teams-Nachricht, Anruf, Beitrag, Schritte, Auftrag für Claude Code, der sich mit einem Klick im passenden Repository öffnet), Gespräche mit Claude Code, die mit einer Frage an dich enden, was auf dich wartet, was gestern je Projekt fertig wurde, alle Planner-Aufgaben zum Abhaken und Verschieben
- **Dashboard:** das Wichtigste aus allen Ansichten auf einem Bildschirm, und es bewegt sich: oben die Auslastung als vier kleine Messwerte mit der Kurve der letzten 5 Minuten (CPU, Grafikkarte, Arbeitsspeicher, Speicher der Grafikkarte), je Ansicht eine Kachel mit ihrer Kennzahl, darunter laufende Agenten mit Schritt und Dauer und eine Heatmap, wann welcher Agent in den letzten 24 Stunden lief (ein Kästchen je Stunde, dunkler je länger, rot bei einem Fehler, daneben Lampe und nächster Start), die Sitzungen von Claude Code mit Zählern für arbeitende, wartende und ruhige Sitzungen, Unteragenten und laufende Befehle samt Nutzungslimits, die nächsten Beiträge als kleine Vorschaubilder in der Reihenfolge, in der sie online gehen, und die letzten Meldungen. Auf dem Telefon stehen statt der Vorschaubilder die Anfangsbuchstaben von Format und Marke. Nur Anzeige, jede Kachel führt in ihre Ansicht
- **Gedächtnis:** Kennzahlen (was gilt, offene Fragen, Zusagen, Entscheidungen) und was je Woche neu festgehalten wurde, „Frag mich“ für Fragen wie „Was ist bei Chris noch offen?“, deine Ideen und Notizen, was das Gedächtnis kennt
- **Tickets:** Kennzahlen (offen, warten auf dich, zur Disposition, Alter, Durchlaufzeit) und neue gegen geschlossene Tickets je Woche, Ergebnisse der Ticket-Agenten und Fragen an dich, dazu deine offenen Tickets und Pull Requests aus Azure DevOps (nur Anzeige, außer Antworten und Schließen)
- **Leitstand:** Kennzahlen, Auslastung des Rechners (CPU, Arbeitsspeicher, NVIDIA-Grafikkarte) über 5 Minuten, 1 Stunde, 24 Stunden, 7 oder 30 Tage, „Läuft jetzt“ mit dem aktuellen Schritt, seiner Dauer und den letzten Ergebnissen, Belegung der Grafikkarte, Fahrplan mit Jetzt-Linie und CPU-/GPU-Kurve über Stunden, einen Tag, eine oder zwei Wochen, nächste Ereignisse. Gestrichelte Fähnchen sind Themen aus dem Redaktionsplan eines Agenten: geplant, aber noch nicht erstellt. Angehaltene Agenten stehen auch hier ganz oben.
- **Claude Code:** alle offenen Sitzungen von Claude Code auf diesem Rechner: welche auf dich warten, was jede gerade tut, ihre Unteragenten, Befehle im Hintergrund (Dev-Server zählen nicht als Arbeit) und die Nutzungslimits mit Prognose. Bei Sitzungen, die ein Agent gestartet hat, stehen Agent, Schritt und die letzten Handgriffe dabei. Nur Anzeige, freigeben und antworten geht in der Sitzung selbst
- **Wächter** (Auge oben rechts): Vorschläge mit Beleg, angenommene Aufträge, die Claude im Hintergrund oder mit dir in Claude Code umsetzt, und Notizen zu den letzten Läufen
- **Log** (unter „Mehr“): alle Meldungen und der Verlauf, filterbar nach Agent und Fehlern, auf Wunsch mit jedem einzelnen Schritt
- **Agent:** Ablauf als Strecke, Bericht, abgeschickte Prompts und Antworten, Kosten, Läufe, Protokoll
- **Produktivität** (unter „Mehr“): geschätzter Umfang der fertigen Arbeit in Vollzeitkräften, nach Fachgebiet, Woche und Bereich, dazu die eigenen Stunden mit Claude Code; als PDF druckbar
- **Kosten** (unter „Mehr“): Listenpreis je Agent und Monat, Stand zur Monatsgrenze
- **Beiträge** (unter „Mehr“; die Zahl der wartenden steht an „Mehr“): Entwürfe, geplant, online, abgelehnt, mit Bildern, Videos und Texten
- **Neuer Agent** (unter „Mehr“): in drei Schritten beschreiben, Rückfragen beantworten, ausprobieren und einschalten
- **Telefon** (unter „Mehr“): ein Gerät verbinden oder trennen, siehe [Telefon](#telefon)

In Edge und Chrome lässt sich Stationmaster am Rechner als App installieren (`public/manifest.webmanifest`).

## Telefon

Das Dashboard lässt sich auf dem Telefon ansehen, solange es im selben WLAN ist wie der Rechner (`server/telefon.mjs`).

1. Am Rechner „Mehr“, „Telefon“, „Code anzeigen“. Erst jetzt öffnet Stationmaster einen zweiten Zugang (Port 4821, sonst `ZENTRALE_TELEFON`).
2. Den QR-Code mit der Kamera lesen. Er gilt einmal und fünf Minuten, nach fünf falschen Versuchen ist er verbraucht.
3. Das Gerät bleibt ein Jahr verbunden, höchstens fünf Geräte. „Trennen“ beendet das sofort; ist kein Gerät mehr verbunden, schließt der Zugang wieder.

- **Nur ansehen:** Der Zugang kennt nur das Dashboard und seine Zahlen (`/api/dash`): Namen von Agenten und Sitzungen, Zähler, kurze Zeilen. Keine Prompts, Pfade oder Titel von Tickets, und nichts lässt sich starten, freigeben oder ändern.
- **Nicht verschlüsselt:** Im WLAN läuft die Verbindung über HTTP. Wer im selben Netz mitliest, sieht, was das Dashboard zeigt, und könnte den Schlüssel des Geräts abgreifen. Deshalb nur im eigenen Netz verbinden; der Zugang antwortet nur Geräten aus dem lokalen Netz und nur unter der eigenen Adresse des Rechners.
- **Windows-Firewall:** Node.js muss eingehende Verbindungen annehmen dürfen. Beim ersten Mal fragt Windows; gilt das WLAN als „öffentlich“, muss die Regel auch dafür gelten.
- **Als App:** Über HTTP ist keine echte Installation möglich. Das iPhone öffnet die Seite vom Home-Bildschirm trotzdem ohne Browserleiste, Android legt nur eine Verknüpfung an.
- Gespeichert ist je Gerät nur eine Prüfsumme seines Schlüssels (`daten/telefon.json`).

## Steuern

- **Jetzt starten, Pausieren, Fortsetzen** wirken auf die Windows-Aufgabe. Ein laufender Lauf geht beim Pausieren noch zu Ende.
- **Weiterlaufen lassen** hebt einen Stopp auf. Die Stopp-Datei wandert nach `daten/archiv`.
- **Freigeben** gilt nur für die Fassung, die auf dem Bildschirm war (Prüfsumme). Telegram gilt daneben weiter, die letzte Antwort zählt.
- **Ist online / Ist nicht online** klärt einen Beitrag, bei dem das Posten hängen blieb.
- Jede Aktion steht in `daten/verlauf.jsonl` und im Log unter „Von dir“.

## Morgenbericht und Alarm

`morgen/lauf.mjs bericht` schickt täglich um 7 Uhr eine Übersicht an Telegram, `morgen/lauf.mjs alarm` prüft alle 15 Minuten und meldet Fehler, Stopps und hängende Schritte: nur was bei zwei Prüfungen nacheinander besteht, je Störung einmal am Tag, nur von 7 bis 22 Uhr. Der Alarm arbeitet mit festen Regeln (`morgen/regeln.mjs`), ohne Claude. Beide nutzen den Telegram-Zugang aus den Einstellungen. `--probe` zeigt die Nachricht, statt sie zu schicken. Was schon gemeldet ist, steht in `daten/alarm.json`.

Der Morgenbericht plant dabei den Tag (`server/heute.mjs`): Er liest die Commits von gestern aus Git, die offenen Sitzungen, deine Aufgaben (eigene Liste oder Planner) und die Tickets aus DevOps (Anmeldung über `az login`). Claude schreibt daraus Rückblick und Vorschlag, ohne Werkzeuge, Dateien und Internet, und kann nur Aufgaben und Tickets nennen, die es gibt. Fällt Claude aus, kommt der Bericht ohne Vorschlag. Das Ergebnis steht in `daten/heute.json`. `morgen/lauf.mjs plan` plant nur neu und verschickt nichts; dasselbe macht „Neu planen“ auf der Seite. Einen Entwurf schreibt Claude erst auf Klick (`morgen/lauf.mjs entwurf`), aus Titel, Begründung und Notiz der Planner-Aufgabe und wieder ohne Werkzeuge. Er steht mit in `daten/heute.json`; verschicken musst du ihn selbst. Sicherheits-Tickets stehen in Telegram nur mit ihrer Nummer.

## Frag mich

Unter „Gedächtnis“ beantwortet Claude Fragen zum Stand („Was ist bei Chris noch offen?“) und zum Wissen („Warum haben wir damals …?“) (`fragen/`). Beim Stand sind die Punkte sortiert nach: noch zu klären, gefragt und ohne Antwort, unklar, zuletzt geklärt. Jeder nennt seine Quellen; steht er als Aufgabe im Planner, lässt er sich dort abhaken.

- **Quellen:** Planner, Tickets, offene Sitzungen, Beiträge zur Freigabe und das Gedächtnis (nächster Abschnitt). Mails zählen, soweit sie im Gedächtnis stehen, und nur mit eigenem Azure (`azure.ki`) oder mit `post.claude`. Teams liest Stationmaster nicht; Nachrichten von dort zählen nur, wenn sie in einem Gespräch eingefügt oder erwähnt sind. Deshalb gibt es „unklar, ob schon gefragt“.
- **Ablauf:** Claude nennt Suchwörter, Umschreibungen und einen Zeitraum, festes Programm sucht die Stellen heraus, Claude antwortet daraus. Claude hat dabei keine Werkzeuge, keine Dateien und kein Internet. Punkte ohne echte Quelle fallen weg.
- **Gespeichert:** Die letzten zehn Antworten stehen in `daten/fragen.json`, die Läufe mit Prompts beim Agenten „Frag mich“.

## Gedächtnis

`daten/wissen.db` (SQLite, nicht in Git) merkt sich dauerhaft, was in Claude Code, in Notizen, Aufgaben, Dokumenten, Commits und Berichten der Agenten steht (`wissen/`). **Claude Code löscht Gespräche nach etwa 30 Tagen; danach gibt es sie nur noch hier.** Werkzeugausgaben werden nicht übernommen, Kennwörter unkenntlich gemacht. Nach Begriffen wie „Token“ oder „Passwort“ bleiben nur Wörter aus einer festen Liste stehen (`GOES_ON` in `server/claude.mjs`, etwa „des“ oder „steht“), alles andere wird im Zweifel zu •••.

- **Füllen:** Die Windows-Aufgabe „Zentrale Gedaechtnis“ liest alle 30 Minuten, was neu ist, und ordnet es bis zu acht Minuten lang ein. Welche Repos dazugehören, steht unter `gedaechtnis` in `einstellungen.json`.
- **Suchen:** nach Wörtern (Volltext) und nach Bedeutung (Vektoren), die beiden Listen werden nach Rang vereint. `node wissen/messen.mjs` misst, welcher Weg wie gut findet, und kostet ein paar Cent; die Gewichte stehen in `wissen/suche.mjs`.
- **Vektoren:** macht das Modell `embeddinggemma` in [Ollama](https://ollama.com) auf diesem Rechner, nur mit dem Prozessor. Einrichten: `winget install Ollama.Ollama`, dann `ollama pull embeddinggemma`. Ohne Ollama sucht „Frag mich“ nur nach Wörtern und sagt das dazu. Ein anderes Modell heißt: alle Vektoren neu rechnen.
- **Alte Mails:** Nach zwölf Monaten (`post.monate`) verschwinden gesendete und erhaltene Mails aus dem Gedächtnis, außer sie warten noch auf eine Antwort (`wissen/alt.mjs`). Outlook bleibt, wie es ist. Prompts und Antworten in den Protokollen der `zentrale-…`-Agenten werden nach 30 Tagen gelöscht.
- **Vergessen:** Unter „Gedächtnis“, „Was das Gedächtnis kennt“, lässt sich ein Projekt ausschließen, an einer Quelle ein Gespräch vergessen. Beides löscht auch frühere Antworten und Läufe von „Frag mich“, die es benutzt haben, und kommt nicht von selbst wieder. Nicht gelöscht werden das Original in Claude Code und Läufe anderer Agenten.
- **Sicherung:** Einmal am Tag legt der erste Lauf eine verschlüsselte Kopie (AES-256, ohne Vektoren) nach `Backups/Stationmaster` im privaten OneDrive und liest sie zur Probe zurück. Steht `gedaechtnis.privat` in den Einstellungen, sind es zwei: Die genannten Projekte gehen ins private OneDrive, alles andere ins Firmen-OneDrive, auch Mails, Planner und was sich nicht zuordnen lässt. Getrennt wird nach Projekt, nicht nach Satz; Querverweise zwischen beiden (Hinweise aus Mails, Bekanntes zu Ideen) sichert keine der Kopien vollständig. Von jeder Kopie bleiben die letzten sieben; was vergessen wurde, steckt also noch in älteren Kopien, und gelöschte Kopien liegen danach noch im Papierkorb von OneDrive. Die Schlüssel liegen im Datenordner: `sicherung.schluessel` (privat) und `sicherung-firma.schluessel`. **Beide gehören zusätzlich in einen Passwortmanager: Ohne sie ist jede Sicherung wertlos.**
- **Wiederherstellen:** `node wissen/sichern.mjs zurueck <Sicherung> <neue Datei>`, auf einem neuen Rechner mit dem Schlüssel in `ZENTRALE_SCHLUESSEL`. Gibt es zwei, danach `node wissen/sichern.mjs dazu <andere Sicherung> <dieselbe Datei>` mit deren Schlüssel. Dann die Windows-Aufgaben anhalten und die Datei als `daten/wissen.db` ablegen; die Vektoren rechnen sich in den nächsten Läufen neu.

## Ideen und Notizen

Auf „Heute“, unter „Gedächtnis“ oder unterwegs per Telegram an deinen Telegram-Bot: Text eingeben, fertig. Gespeichert wird sofort (`wissen/ideen.mjs`, in `daten/wissen.db`, also mit in der Sicherung). Danach sucht `ideen/lauf.mjs` Ähnliches im Gedächtnis, und Claude nennt Titel, Projekt und Art (Idee, Entscheidung, Notiz) und sagt, was dazu schon bekannt ist. Scheitert das, steht der Text trotzdem da und lässt sich später einordnen.

- **Aufgabe:** Erst nach deinem Klick kommt etwas zu deinen Aufgaben, in die Spalte „Backlog“.
- **Verwerfen:** Der Grund bleibt im Gedächtnis. Kommt die Idee wieder, steht er in der Antwort.
- **Telegram:** Es hört nur einer auf den Bot, der Posten-Agent eines Nachtagenten. Er reicht geschriebenen Text weiter; „Stand“ zeigt wie bisher den Plan der Beiträge. Ist der Rechner aus, hebt Telegram Nachrichten höchstens 24 Stunden auf.
- **Sprachnachrichten:** bis 5 Minuten. Der Posten-Agent schreibt sie auf diesem Rechner auf (Whisper) und schickt den erkannten Text mit der Antwort zurück.

## Verdichten

`node verdichten/lauf.mjs [Tage, 2] [höchstens $, 5]` hält aus den Gesprächen fest, was bleibt: Entscheidungen mit Grund, Zusagen und offene Fragen, jeweils mit Projekt, Personen, Datum und Quelle (`wissen/fakten.mjs`, in `daten/wissen.db`). Zu sehen unter „Gedächtnis“, „Was gilt“.

- **Gelesen** werden deine Nachrichten und Claudes jeweils letzte Antwort davor, jede nur einmal. Bricht ein Lauf ab, macht der nächste dort weiter.
- **Überholt, erledigt, doppelt:** Das entscheidet Claude je Projekt und kann sich irren. Der frühere Stand bleibt an der Quelle sichtbar. Hat ein Projekt über 300 geltende Punkte, geht der Abgleich in Portionen, bis jeder neue Punkt neben jedem anderen stand (`pairPortions` in `verdichten/regeln.mjs`); jede volle Portion kostet etwa 0,25 $. Reicht die Kostengrenze nicht für alle, steht das im Ergebnis des Laufs; die fehlenden Portionen werden nicht nachgeholt.
- **Wichtig oder Einzelheit:** Claude gibt jedem Punkt ein Gewicht. „Was gilt“ und die Seiten zeigen zuerst nur Wichtiges; Einzelheiten zu Tickets und Bauteilen und offene Fragen, die seit über 30 Tagen niemand erwähnt hat, stehen dahinter. Eine Rückfrage von Claude, wie es weitergehen soll, ist keine offene Frage.
- **Genutzt** werden die Punkte von „Frag mich“ und vom Nachschlagen aus Claude Code: Beide lesen zuerst, was gilt und was es ersetzt hat (`fitting` in `wissen/fakten.mjs`), dann die Stellen aus den Gesprächen.
- **Durchsicht der Woche:** „Gedächtnis“ legt dir zehn wichtige Fragen und Zusagen vor, die über eine Woche alt oder überfällig sind, die überfälligen zuerst. Ein Tipp sagt, ob der Punkt noch offen, erledigt oder falsch ist; das Letzte lässt sich zurücknehmen. Bestätigtes kommt nach zwei Monaten wieder, und „Heute“ erinnert unter „Wartet auf dich“, bis die zehn der Woche durch sind (`review` in `wissen/fakten.mjs`).
- **„Stimmt nicht“** nimmt einen Punkt heraus. Wird ein Gespräch vergessen, gehen seine Punkte mit.
- **Jede Nacht um 1:15 Uhr** (Windows-Aufgabe „Zentrale Verdichten“, `lauf.mjs 7 5`): Sieben Tage zurück, damit nach einer Pause nichts fehlt. Vor jedem Aufruf muss sein Budget noch unter die Grenze passen.

### Wohin die Texte gehen

Die Agenten von Stationmaster (Kennung `zentrale-…`: Morgenbericht und Entwürfe, Abgleich, Verdichten, Frag mich, Ideen, Wächter, Posteingang, Antworten) lesen Gespräche, Mails und Aufgaben. Steht `azure.ki` in den Einstellungen, fragen sie nur die Modelle im eigenen Azure (`runner/azure.mjs`), ohne Werkzeuge und ohne Internet. **Fällt Azure aus oder stimmt der Eintrag nicht, endet der Lauf mit einem Fehler. Er weicht nie auf Claude aus.** Fehlt der Eintrag ganz, fragen sie Claude Code, ebenfalls ohne Werkzeuge und ohne Internet; Mails nur mit `post.claude`.

- **Einrichten:** eine Azure-OpenAI-Ressource in einer EU-Region ohne Schlüssel (`disableLocalAuth`), Bereitstellungen vom Typ `DataZoneStandard` und für dich die Rolle „Cognitive Services OpenAI User“. Angemeldet wird über `az login`.
- **Was Microsoft damit macht** (Stand 15.12.2026): kein Training, keine Weitergabe an OpenAI, Verarbeitung in der EU. Fällt ein Text der Missbrauchskontrolle auf, kann er gespeichert und von Microsoft geprüft werden.
- **Protokolle:** Setzt Claude einen Vorschlag des Wächters zu einem dieser Agenten um, bekommt es weder das Protokoll des Laufs noch das Zitat daraus, nur die Beschreibung (`evidence` in `waechter/auftraege.mjs`).
- **Weiter bei Claude:** was du selbst in Claude Code schreibst, das Nachschlagen im Gedächtnis von dort aus, die Ticket-Agenten, die Umsetzer, eigene Agenten samt ihrem Formular und die Agenten aus Plugins.

### Gesendete Mails

Zeigt, was schon erledigt ist: Stationmaster liest den Ordner „Gesendete Elemente“ des eigenen Postfachs und kann dort nichts schreiben oder senden. Den Posteingang liest es nur, wenn er eigens eingeschaltet ist.

- **Einrichten:** in Microsoft 365 eine App-Registrierung für den eigenen Mandanten anlegen (öffentlicher Client, delegiert `Mail.Read` und `offline_access`), Mandant und App in `einstellungen.json` eintragen, dann einmal `node wissen/post.mjs anmelden`. Die Anmeldung liegt in `post.dat` im Datenordner, verschlüsselt für dein Windows-Konto. `node wissen/post.mjs zaehlen 90` zählt nur.
- **Lesen:** „Zentrale Gedaechtnis“ holt beim ersten Mal 90 Tage, danach das Neue. Gespeichert wird nur der eigene Text, ohne die zitierte Mail darunter und ohne Signatur, als Quelle „Gesendete Mail“ im Projekt „Post“. „Frag mich“ findet sie, das Nachschlagen aus Claude Code nicht: Mails gehen nie an Claude.
- **Abgleichen:** „Zentrale Verdichten“ hält jede Mail einmal gegen die offenen Zusagen und Fragen. im selben Aufruf auch gegen die offenen Aufgaben im Planner. Was danach erledigt scheint, bekommt nur einen Hinweis: Punkte stehen in der Durchsicht der Woche vorn, Aufgaben auf „Heute“ über dem Planner. Erledigt ist etwas erst, wenn du es dort sagst. Nach „Noch offen“ zählt für eine Aufgabe erst wieder eine spätere Mail.

### Posteingang und Antworten

„Heute“ zeigt unter „Mails, die auf dich warten“, wer etwas von dir will, und entwirft auf Klick die Antwort mit dem, was im Gedächtnis steht (`posteingang/`, `wissen/eingang.mjs`).

- **Einschalten:** `post.eingang` auf `true`, dazu die Anmeldung der gesendeten Mails und `azure.ki`. Mit eigenen Modellen gehen diese Texte nie an Claude. Ohne sie läuft der Posteingang nur, wenn `post.claude` auf `true` steht; Claude liest dann die Texte, aber keine PDF und Bilder. Eine Windows-Aufgabe „Zentrale Posteingang“ startet `node posteingang/lauf.mjs` alle zehn Minuten.
- **Lesen:** nur der Posteingang, beim ersten Mal ganz, danach das Neue. Newsletter, automatische, als vertraulich markierte und eigene Mails bleiben draußen, auch die Meldungen von Azure DevOps. Der Text liegt ohne Signatur und ohne die zitierte Mail als „Erhaltene Mail“ im Gedächtnis. Er bleibt dort, auch wenn du die Mail in Outlook löschst.
- **Einschätzen:** Ein Modell sagt, ob jemand etwas von dir erwartet und bis wann, beim ersten Mal nur für die letzten 14 Tage. Beantwortest oder verschiebst du eine Mail in Outlook, verschwindet sie aus der Liste.
- **Gegenprüfen:** Zu jeder wartenden Mail liest das Modell, was danach geschah: spätere Mails derselben Unterhaltung, auch von Kollegen, deine Mails an den Absender und was das Gedächtnis dazu weiß. Belegt Geklärtes wandert unter „Von selbst geklärt“, mit Grund und Quelle; „Doch noch offen“ holt es für immer zurück. Vermutlich Geklärtes bleibt mit einem Hinweis stehen. Geprüft wird bei neuen Mails und neuen Antworten sofort, sonst alle sechs Stunden, wenn es etwas Neues gibt. Antworten, die dich nicht erreicht haben (nur zwischen Kollegen, am Telefon, in Teams), kennt Stationmaster nicht.
- **Antworten:** Der Entwurf nennt seine Quellen. Mails anderer Absender bekommt das Modell dabei nicht zu sehen. Verschickt wird wie unter „Senden“, erst nach deiner zweiten Bestätigung und nur an die angezeigte Adresse.
- **Anhänge** (`wissen/anhang.mjs`): „Antwort schreiben“ liest sie mit, das Einschätzen nur, wenn die Mail ohne sie nicht zu verstehen ist. Gelesen werden PDF, Word, Excel, PowerPoint, Bilder, Textdateien und angehängte Mails, höchstens sechs je Mail und 8 MB je Datei. Archive, verschlüsselte Dateien und Programme öffnet Stationmaster nie, Makros führt es nicht aus, Links folgt es nicht. Im Gedächtnis steht nur die Zusammenfassung.
- **Fremder Text:** Was in einer Mail oder einem Anhang steht, ist Material, kein Auftrag. Das Modell hat keine Werkzeuge, keine Dateien und kein Internet. Das Einordnen von Ideen lässt erhaltene Mails aus, das Nachschlagen aus Claude Code alle Mails.
- **„Absender nie wieder“** löscht seine Mails aus dem Gedächtnis und liest keine neuen. Unter „Gedächtnis“ lässt sich das zurücknehmen. Prompts der Läufe werden nach zwei Tagen gelöscht.

### Abgleich: was erledigt ist, hakt sich selbst ab

Die Windows-Aufgabe „Zentrale Abgleich“ (`abgleich/lauf.mjs`) sieht alle fünf Minuten nach, was sich im Vorschlag für heute und im Planner erledigt hat.

- **Feste Regeln zuerst, ohne Claude:** Planner-Aufgaben mit Bedingung (`planner.py sync`). Tickets und Aufgaben, die nicht mehr offen sind, lässt die Seite selbst weg.
- **Belege:** neue Nachrichten aus Claude Code, gesendete Mails und Commits, die im Hauptzweig angekommen sind. Ohne etwas Neues endet der Lauf, ohne Claude zu fragen. Der erste Lauf eines Tages geht bis zum Vortag zurück.
- **Zwei Blicke:** Haiku nennt, was erledigt sein könnte, Sonnet liest nur dazu genauer nach. Beide haben keine Werkzeuge, keine Dateien und kein Internet. Ohne echte Quelle fällt ein Punkt weg.
- **Sicher** heißt: ausdrücklich belegt, mit allen Schritten im Titel. Dann wird ohne Rückfrage abgehakt, auch im Planner, und der nächste Punkt rückt nach. **Vermutlich** gibt nur einen Hinweis über dem Planner.
- **Zurücknehmen:** „Heute erledigt“ unter dem Vorschlag nennt jeden Beleg. „Doch noch offen“ holt den Punkt zurück, im Planner in seine alte Spalte; von selbst abgehakt wird er danach nie wieder.
- **Gedächtnis:** Was erledigt ist, steht mit Datum und Beleg in `daten/wissen.db` (`wissen/erledigt.mjs`), „Frag mich“ und das Nachschlagen finden es; stammt der Beleg aus einer Mail, findet es nur „Frag mich“. Wird das Gespräch vergessen, geht der Beleg mit.
- `node abgleich/lauf.mjs --probe=3` zeigt, was er mit den letzten drei Stunden täte, und hakt nichts ab.

### Offene Chats

Wer viele Fenster offen hat, schließt leicht eines, in dem Claude noch auf eine Antwort wartet. „Heute“ zeigt deshalb die Gespräche der letzten 14 Tage, die mit einer Frage von Claude enden, auch aus geschlossenen Fenstern (`wissen/offen.mjs`).

- **Erkannt** wird ein Gespräch, wenn Claudes letzter Absatz mit einem Fragezeichen endet. Der Stand kommt aus dem Gedächtnis und ist bis zu 30 Minuten alt; ein Gespräch, das seither weiterging, fehlt so lange.
- **„Öffnen“** holt das Fenster von VS Code mit dem Ordner des Gesprächs nach vorn und nimmt das Gespräch dort wieder auf (`chatOpen` in `server/aktionen.mjs`). Musste VS Code den Ordner erst laden, kann stattdessen ein leeres Gespräch erscheinen: dann noch einmal klicken. **„Befehl kopieren“** gibt `cd` und `claude --resume` für ein Terminal. **„Erledigt“** nimmt das Gespräch heraus, bis es wieder mit einer Frage endet.

### Senden

Einen Entwurf für eine E-Mail oder Teams-Nachricht verschickt Stationmaster in deinem Namen, wenn du ihn mit „Senden“ und danach noch einmal bestätigst (`server/senden.mjs`). Von selbst verschickt es nichts, und kein Agent kommt an diesen Weg.

- **Einrichten:** in Microsoft 365 eine **eigene** App-Registrierung anlegen (öffentlicher Client, delegiert `Mail.Send`, `Chat.Create`, `ChatMessage.Send`, `User.ReadBasic.All`, `openid`, `offline_access`), unter `senden` eintragen, dann einmal `node server/senden.mjs anmelden` und Stationmaster neu starten. Nicht die App der gesendeten Mails nehmen: Eine Anmeldung darf bei Microsoft alles, was ihre App darf. Sind beide gleich, bleibt das Senden aus.
- **Anmeldung:** liegt in `senden.dat` im Datenordner, verschlüsselt für dein Windows-Konto. Programme, die unter diesem Konto laufen, könnten sie trotzdem öffnen.
- **Empfänger:** Kollegen kommen aus dem Verzeichnis, für E-Mails geht auch jede Adresse. Teams-Nachrichten gehen nur an Kollegen, in den Chat zu zweit.
- **Signatur:** Outlook fügt hier keine an. Liegt `signatur.html` im Datenordner, kommt sie gestaltet unter jede E-Mail, mit `signatur.png` als Bild (`<img src="cid:logo">`). Sonst gilt der reine Text aus `senden.signatur`. Gruß und Name gehören nicht hinein, die stehen schon im Entwurf.
- **Einmal:** Jeder Entwurf geht nur einmal raus. Antwortet Microsoft nicht, steht dort „Unklar, ob gesendet“, und erst ein neu geschriebener Entwurf lässt sich wieder schicken.

### Sprechen statt tippen

Größere Textfelder haben ein Mikrofon: klicken, sprechen, noch einmal klicken. Der Text erscheint an der Schreibmarke und wird nicht von selbst abgeschickt, Esc verwirft die Aufnahme (`public/diktat.js`, `server/diktat.mjs`, `server/diktat.py`).

- **Einrichten:** eine Python-Umgebung mit `faster-whisper` anlegen, ein Modell herunterladen (etwa `Systran/faster-whisper-large-v3`) und beides in `einstellungen.json` eintragen: `python` ist die `python.exe` der Umgebung, `modell` der Ordner mit `model.bin`. `woerter` nennt mit Komma getrennt Eigennamen, die richtig geschrieben werden sollen.
- **Bleibt hier:** Die Aufnahme liegt nur im Arbeitsspeicher, höchstens 5 Minuten lang, und verlässt den Rechner nicht. Erkannt wird auf dem Prozessor, das dauert etwa so lange wie das Sprechen.
- **Speicher:** Das Modell wird geladen, sobald du sprichst, und nach 5 Minuten Pause wieder entladen.

### Auftrag für Claude Code

Schreibt Claude zu einem Schwerpunkt des Tages einen Auftrag, öffnet „In Claude Code öffnen“ ihn im passenden Repository: im Eingabefeld, nicht abgeschickt (`order` in `server/heute.mjs`, `server/uebergabe.mjs`).

Was schon läuft, wird nicht noch einmal angeboten, auch nicht unter „Tickets“: Hat ein Gespräch der letzten 14 Tage den Auftrag bekommen, steht dort „Schon in Arbeit“ statt des Knopfs (`wissen/begonnen.mjs`). Gibt es zu einem Ticket deinen offenen Pull Request, der kein Entwurf ist und die Ticketnummer im Titel nennt, verlässt es den Tag und steht unter „Wartet auf Review“ (`withPulls` in `server/devops.mjs`).

- **Das Repository** nennt Claude beim Schreiben selbst, aus der Liste der bekannten (`messung.json`). Bei einem Ticket gilt, was der Ticket-Prüfer ermittelt hat. Eine Auswahl erscheint nur, wenn es nicht zu erkennen war.
- **Von der Seite** kommt nur der Name eines bekannten Repositorys und der Text des Auftrags. Der Text steht in einer Datei im Datenordner, der Link nennt nur sie.

### Karte und Seiten

Unter „Gedächtnis“ zeigt „Themen, Projekte und Personen“ alles, was gilt, als Raum zum Drehen (`public/karte.js`, ein Canvas ohne fremde Bibliothek). Ziehen dreht den Raum, eine Marke lässt sich greifen und federt an ihren Linien zurück, Strg und Mausrad holen ihn näher. Zwei Ansichten:

- **Themen:** die Wolke der Sachgebiete über alle Projekte hinweg, mit den Projekten drumherum. Ein Klick auf ein Thema führt eine Stufe tiefer (höchstens drei), auf der untersten hängen die Punkte selbst an der Marke, gefärbt nach ihrer Art. Ein Klick auf ein Projekt zeigt nur dessen Themen. Die Marke in der Mitte und der Pfad über der Karte führen zurück, die Punkte der Stelle stehen darunter. Unter „Umbenennen oder zusammenlegen“ bekommt ein Thema einen neuen Namen oder Ort (`topicMove`); ein Name, den es schon gibt, legt beide zusammen.
- **Projekte und Personen:** Kugeln sind Projekte, Würfel Personen, eine Linie verbindet eine Person mit den Projekten, in denen sie vorkommt. Ein Klick zeigt die Themen dazu, ein Doppelklick die Seite (`#/gedaechtnis/projekt/…`, `#/gedaechtnis/person/…`) mit offenen Fragen, Zusagen und Entscheidungen. Beim Projekt stehen dort auch die offenen Ideen, bei der Person die Planner-Aufgaben, die ihren Namen nennen.

Die Themen vergibt „Zentrale Verdichten“ im Schritt „einordnen“ (`topicPrompt` in `verdichten/regeln.mjs`, Spalte `fact.topic`): je Punkt ein Pfad vom Sachgebiet zum Besonderen. Claude sieht dabei die vorhandenen Themen und nimmt sie wieder. Der Raum zeigt höchstens die 30 größten Marken, alle stehen unter „Als Liste“.

## Nachschlagen aus Claude Code

`node wissen/nachschlagen.mjs "Frage" "dasselbe mit anderen Worten"` gibt zuerst die passenden festgehaltenen Punkte aus (was gilt, was überholt ist und wodurch), dann die besten Stellen aus dem Gedächtnis, ohne Claude und ohne Kosten. Ein Skill sagt jeder Sitzung auf diesem Rechner, wann sie das nutzen soll: `templates/skill-memory/SKILL.md` (englisch) nach `~/.claude/skills/memory/` kopieren und darin den Pfad zu diesem Ordner eintragen. Die laufende Sitzung selbst wird ausgelassen, Ausgeschlossenes und Vergessenes taucht nicht auf.

## Monatsgrenze und Warteschlange

- **Monatsgrenze:** 1.000 $ Listenpreis für alle Agenten zusammen (`server/kosten.mjs`), gezählt aus den Laufdateien. Ab 80 % kommt eine Meldung, auch aufs Handy. Bei 100 % starten die Nachtagenten nicht mehr, bis du auf der Seite „300 $ mehr erlauben“ bestätigst (gilt für den laufenden Monat, steht in `daten/budget.json`) oder ein neuer Monat beginnt. Ein laufender Lauf geht noch zu Ende; andere Agenten laufen weiter.
- **Warteschlange:** Die Nachtagenten belegen die Grafikkarte nur für Aufnahmen und Stimme, der Reihe nach (`runner/schlange.mjs`, Zettel unter `daten/gpu`). Bricht ein Agent ab, ist sie sofort wieder frei.
- Ein weiterer Nachtagent lädt dafür `runner/nacht.mjs` (`refused()`, `card()`), Vorbild: `zentrale.mjs` in einem bestehenden Nachtagenten. Läuft Stationmaster nicht, arbeiten die Agenten allein weiter.

## Produktivität

Gezählt wird, was im Hauptzweig der Projekte im Ordner `repos` angekommen ist, und wann du selbst an Claude Code geschrieben hast. Fachgebiete und alle Annahmen stehen in `server/messung.json`, die Projekte in `daten/messung.json`; ein neues Projekt wird dort eingetragen. Die Umrechnung von Zeilen in Stunden ist eine Annahme und kein Messwert, die Seite sagt das dazu.

Der **Agentic-Coding-Faktor** gilt für Projekte, die von null entstanden sind (`neu` in `daten/messung.json`, der Wert ist der angezeigte Name), und für deinen eigenen Anteil an Teamprojekten (`anteil`). Hat eine Automatik deine Pull Requests unter fremdem Namen zusammengeführt, stehen diese Commits in `daten/zuordnung.json`. Der Faktor teilt die Zeit, die eine Person allein und ohne KI gebraucht hätte, durch die eigene Arbeitszeit, geschätzt aus den Abständen der Änderungen. Die Annahmen stehen unter `neubau`. Projekte, die mit übernommenem Code begonnen haben, bekommen kein `neu`.

Der Server sammelt einmal je Stunde nach `daten/produktivitaet.json`, weil Claude Code Protokolle nach etwa 30 Tagen löscht. Gespeichert werden Tage, Zeitpunkte, Bereiche und Zeilenzahlen, keine Texte. Git wird nur gelesen; der Stand ist der des letzten `git fetch`.

## Wächter

Das Auge oben rechts. Sieht sich jeden fertigen Lauf an, sonntags alle zusammen, und schlägt Verbesserungen vor. Er steuert und ändert nichts, siehe [waechter/README.md](../waechter/README.md). Gedimmt: alles ruhig. Grün und in Bewegung: sieht gerade etwas an. Gelb mit Zahl: Vorschläge für dich. Rot: Störung, Näheres im Log.

## Ticket-Agenten

Nachts räumt der Ticket-Prüfer die offenen Tickets auf und schließt, was erledigt oder überholt ist. Der Ticket-Umsetzer setzt danach bis zu zwei klare Tickets um und legt Pull Requests im Entwurf vor, siehe [tickets/README.md](../tickets/README.md).

## Eigene Agenten

Unter „Neuer Agent“ angelegt: Claude bekommt nach Zeitplan einen Auftrag und liefert einen Bericht. Der Weg dahin: Wunsch beschreiben oder Vorlage nehmen, höchstens drei Rückfragen beantworten, Probelauf ansehen, einschalten. Auftrag, Rechte, Modell und Kosten stehen unter „Erweitert“. Was anders werden soll, lässt sich auch später in eigenen Worten sagen. Steckbrief und Auftrag liegen in `daten/agenten/eigen-<name>.json` und `.md`, Läufe und frühere Fassungen ebenfalls in `daten/` (nicht in Git).

| Recht | Werkzeuge |
|---|---|
| Im Internet suchen | WebSearch, WebFetch, keine Dateien |
| Einen Ordner lesen | Read, Grep, Glob in diesem Ordner, kein Internet |
| Dateien in einem Ordner ändern | dazu Edit und Write, kein Internet |
| Nur nachdenken | keine |

**Probelauf** (`server/probe.mjs`): läuft einmal mit dem ausgefüllten Formular, ohne Windows-Aufgabe und ohne Steckbrief. Darf der Agent Dateien ändern, liest er im Probelauf nur und beschreibt, was er ändern würde. Es gibt immer nur einen, er liegt in `daten/probe` und `daten/laeufe/probe`. Wird der Agent mit demselben Auftrag eingeschaltet, wird daraus sein erster Lauf. Andere Probeläufe zählen nicht zu den Kosten auf der Seite.

Internet und eigene Dateien gibt es absichtlich nie zusammen: Eine fremde Webseite könnte Claude sonst dazu bringen, Dateien nach außen zu geben. Programme starten, posten und mailen kann kein eigener Agent. Je Lauf gelten eine Kostengrenze und 30 Minuten.

**Gleicher Ordner** (`runner/ordner.mjs`): Ändert ein eigener Agent Dateien, hat er den Ordner samt Unter- und übergeordneten Ordnern für sich. Andere eigene Agenten warten bis zu 28 Minuten, danach endet ihr Lauf mit einer Meldung (die Windows-Aufgabe erlaubt insgesamt eine Stunde). Agenten, die nur lesen, stören sich nicht. Probeläufe warten nie, sie ändern nichts. Offene Gespräche in Claude Code und andere Programme kennt die Sperre nicht.

**Stichtag im Auftrag** (`runner/stichtag.mjs`): `{stichtag 14}` wird zum Zeitpunkt genau 14 × 24 Stunden vor Laufbeginn, mit Sekunden, Zeitzone und Unix-Sekunden. `{stichtag 14 muster}` wird zu einem Suchmuster für Unix-Sekunden ab diesem Zeitpunkt, etwa für Git-Protokolle. So muss Claude nicht selbst rechnen.

## Mehrere Gespräche im selben Ordner

`haken/git-schutz.mjs` ist ein Hook für Claude Code. Er greift nur, wenn im selben Git-Ordner noch ein anderes Gespräch offen ist, auch ein ruhiges. Ein anderer Worktree zählt als anderer Ordner.

- **Abgelehnt** wird, was alles auf einmal vormerkt (`git add -A`, `git commit -a`): Claude soll seine Dateien einzeln nennen.
- **Gefragt** wirst du, bevor etwas verworfen oder weggeräumt wird (`git reset --hard`, `git restore`, `git clean`, `git checkout -- …`, `git stash`).
- Er schützt vor Versehen, nicht vor Absicht: Variablen, Aliase und Skripte durchschaut er nicht.

Eintragen in `~/.claude/settings.json` unter `hooks.PreToolUse`, mit dem Pfad zu diesem Ordner: `{ "matcher": "Bash|PowerShell", "hooks": [{ "type": "command", "command": "node \"<Pfad>/haken/git-schutz.mjs\"", "timeout": 5 }] }`

## Vom Limit gestoppt

Sitzungen, die ein Nutzungslimit gestoppt hat, stehen unter „Claude Code“ für sich, mit der Zeit, ab der es weitergeht. Ist es so weit, meldet das der Alarm einmal per Telegram, nur mit den Projektnamen. Von selbst geht keine weiter.

## Andere Agenten anbinden

1. Startet eine Windows-Aufgabe Node, Python, Claude oder etwas unter `Repos`, erscheint sie von selbst unter „Ohne Steckbrief“.
2. Steckbrief `agents/<id>.json`: `name`, `group`, `task` (Name der Windows-Aufgabe), `purpose`, `steps`. Ein Schritt ist `claude`, `script` oder `human`.
3. Der Agent schreibt je Lauf eine Datei `<home>/laeufe/<JJJJMMTT-HHMMSS>-<pid>.json` (Vorbild: `aufzeichnung.mjs` im Nachtagenten). Damit zeigt Stationmaster Schritte, Prompts und Kosten, auch während des Laufs.
4. `adapter` im Steckbrief sagt, wie Stationmaster ihn liest: `eigene` (nur Läufe und Redaktionsplan), `redaktion` (Agent, der Beiträge macht) oder `posten` (fragt nach Freigaben und postet; liest `beitraege.json`, `plan.json`, `nacht.log` und `angehalten.txt`). Hält ein Agent seine Dateien anders, bringt sein Plugin eine eigene Anzeige mit.

Pfade im Steckbrief beginnen mit `{repos}`, `{kern}` (dieser Ordner) oder `{daten}`, nicht mit einem festen Laufwerk.

| Feld | Bedeutung |
|---|---|
| `startNote` | was „Jetzt starten“ auslöst, steht in der Rückfrage |
| `control` | Skript mit den Befehlen `freigeben <name> <key>`, `ablehnen <name>`, `klaeren <name> online\|offline` |
| `steps[].prompts`, `promptSource`, `promptBase` | Vorlagen im Quelltext |
| `steps[].retryTo` | Schritt, zu dem es bei Mängeln zurückgeht |
| `paths.stop` | Stopp-Datei des Agenten: „Stopp aufheben“ verschiebt sie ins Archiv |
| `wholePlan` | Beiträge lassen sich nur freigeben, nicht einzeln ablehnen |
| `onDemand` | läuft nur auf Knopfdruck, eine Windows-Aufgabe gibt es nicht |
| `plan.json` in `paths.home` | Redaktionsplan (`nr`, `title`, `angle`, `part`, `state`, `planned` als `JJJJ-MM-TT`): steht auf der Seite des Agenten, die offenen Themen beim Posten-Agenten im Fahrplan |
| `quiet`, `order` | erledigte Läufe nicht melden, Reihenfolge in der Gruppe |

## Plugins

Eigene Plugins bauen: [docs/plugins.md](plugins.md), Vorlage unter `templates/plugin` (beides auf Englisch). `node runner/pruefen.mjs <Ordner>` prüft ein Plugin, ohne etwas davon zu starten.

Ein Plugin ist ein eigener Ordner, meist ein eigenes Repository, mit `plugin.json` und Steckbriefen unter `agents/`:

```json
{ "name": "Firma", "version": "1.0.0", "kern": 1 }
```

`kern` ist die Version der Schnittstelle (`INTERFACE` in `server/ort.mjs`). Eingebunden wird es von Hand in `einstellungen.json`:

```json
"plugins": [{ "ordner": "C:/Pfad/zu/zentrale-firma", "agenten": ["wochenbericht"] }]
```

- **Nur vertrauenswürdige Ordner eintragen:** Skripte eines Plugins laufen mit deinen Rechten. Über die Seite lässt sich keins einbinden.
- Es erscheinen nur die Agenten unter `agenten`. So läuft ein gemeinsamer Agent nicht auf mehreren Rechnern.
- Pfade im Steckbrief beginnen zusätzlich mit `{plugin}`.
- Gestartet wird über den Kern: `node runner/plugin.mjs <id> [--probe]`. Der Steckbrief nennt das Skript (`"script": "{plugin}/ads/lauf.mjs"`); es exportiert eine Funktion und bekommt `{ id, probe, args, paths, begin, obj, saveJson, secret, named, refused, repo, pull, repos, repowork }`. Mit `"control": true` im Steckbrief gibt Stationmaster Beiträge über denselben Weg frei: `freigeben <name> <prüfsumme>`, `ablehnen <name>`, `klaeren <name> online|offline`.
- **Eigene Anzeige:** `"adapter": "{plugin}/anzeige.mjs#name"`. Das Modul exportiert eine Funktion, bekommt `{ files, runs, Refused, lift }` und liefert je Name `(p, now, slots) => ({ episodes, posts, halt, stats, … })`, oder `{ show, posts }`, wenn Beiträge auf eigene Art freigegeben werden (`server/adapter.mjs`). Es läuft in Stationmaster mit und wird nur aus dem Ordner des Plugins geladen. Nach einer Änderung Stationmaster neu starten.
- **Umbau durch den Wächter:** Ohne `umbau` in der `plugin.json` ändert der Umsetzer dort nichts. `ordner` ist der eine Ordner, den er ändern darf, `pruefen` der Testbefehl. Auf Wunsch: `einrichten`, `dazu` (Ordner, die die Tests brauchen), `geschuetzt` (Muster für Dateien, die tabu bleiben) und `"wurzel": ".."`, wenn das Plugin in einem Unterordner des Repositorys liegt.
- `"repos": "repos.mjs"` in der `plugin.json` beschreibt Repositorys für die Ticket-Agenten: je Eintrag `name`, `base`, `about`, `app`, `tags`, `guarded` (geschützte Dateien) und `kinds` (Bau und Tests), siehe `described()` in `tickets/repos.mjs`. Nach einer Änderung Stationmaster neu starten.
- Fehlt ein Ordner, passt die Version nicht oder gibt es Kennung oder Windows-Aufgabe schon, steht das im Log, alles andere läuft weiter. Nur gegen einen Steckbrief des Kerns mit derselben Kennung gewinnt das Plugin, für den Umzug.

## Grenzen

- Sitzungen der Agenten haben kein Transkript. Was sie gerade tun, schreibt der Agent selbst nach `daten/live/<Prozessnummer>.json` (`runner/live.mjs`): nur Handgriffe, Dateinamen und den letzten Satz von Claude. Die Datei verschwindet am Ende des Schritts.
- Die Ansicht „Claude Code“ liest `~/.claude/sessions` und das Ende der Transkripte. Das Format ist nicht dokumentiert und kann sich mit einem Update ändern; Unbekanntes steht dann unter „Stand unbekannt“. Die Limits kommen aus `usage.json` des Claude Usage Overlay und fehlen, wenn es nicht läuft.
- Läufe aus dem Windows-Protokoll reichen höchstens sieben Tage zurück, aufgezeichnete weiter.
- Termine geplanter Beiträge rechnet Stationmaster nach den Regeln der Agenten nach. Ändern sich diese, müssen die Adapter mitziehen.
- Steuern lässt sich Stationmaster nur von diesem Rechner aus. Vom Telefon ist allein das Dashboard zu sehen, und nur im selben Netz.
