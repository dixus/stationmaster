# Wächter

Sieht sich jeden fertigen Lauf der anderen Agenten an und schlägt vor, wie sie besser werden. Er **steuert nichts**: Fällt er aus, laufen alle Agenten normal weiter. Auf der Seite ist er das Auge oben rechts.

- **Nach jedem Lauf** (Windows-Aufgabe „Zentrale Waechter“, alle 10 Minuten): Ein Skript sucht neue fertige Läufe, in denen Claude gearbeitet hat oder etwas schiefging. Gibt es keine, endet es sofort. Sonst liest Claude das gekürzte Protokoll und schreibt eine Notiz, selten einen Vorschlag.
- **Sonntags ab 18 Uhr:** ein Blick auf alle Agenten der Woche, mit höchstens drei Vorschlägen.
- **Vorschläge:** höchstens drei sind zu sehen, weitere rücken nach. Jeder braucht ein wörtliches Zitat aus dem Protokoll; das Skript prüft es. Ähnliches zu früheren Vorschlägen fällt weg, auch zu abgelehnten.
- **Annehmen** zeigt einen fertigen Auftrag. „In Claude Code öffnen“ startet Claude Code im Projekt des Agenten, mit eingetragenem, aber nicht abgeschicktem Auftrag; kopieren geht auch. Der Wächter selbst ändert weder Prompts noch Code. Bitte vor dem Start lesen: Die Protokolle enthalten Texte aus dem Internet.
- **Im Hintergrund umsetzen** (`umsetzen.mjs`, Windows-Aufgabe „Waechter umsetzen“ ohne Zeitplan): Claude setzt den Auftrag ohne Fenster um, mehrere nacheinander. Es arbeitet in einer eigenen Kopie des zuletzt committeten Stands, ohne Internet und ohne Programme zu starten. Das Protokoll des Laufs, um den es geht, liegt ihm dabei zum Lesen bei (Kennwörter unkenntlich) und kommt nicht in die Änderung. Die Tests laufen in Docker ohne Netz, ein zweiter Claude sieht die Änderung durch. Danach steht sie auf der Seite.
- **Schon behoben:** Stellt Claude beim Umsetzen fest, dass der jetzige Code das Problem schon verhindert, verschwindet der Auftrag aus der Liste. Die Begründung steht noch eingeklappt darunter. Bricht es aus einem anderen Grund ab, bleibt der Auftrag stehen.
- **Übernehmen** legt genau die gezeigte Änderung als Commit in den Ordner des Agenten, ohne Push. Es lehnt ab, wenn der Agent gerade läuft, an denselben Dateien uncommittet gearbeitet wird oder der Code sich dort weiterentwickelt hat.
- **Veraltet:** Hat sich der Code seit der Umsetzung an denselben Stellen geändert, steht die Änderung unter „Veraltet“ (`outdated` in `auftraege.mjs`). „Neu umsetzen lassen“ verwirft die alte Fassung und setzt den Auftrag auf dem heutigen Stand neu um.
- **Gesperrt** für den Umsetzer sind Freigaben, Rechte, Zugänge, Paketdateien, Skripte der Windows-Aufgaben und der Wächter selbst (`PLACES` in `auftraege.mjs`). Das geht nur in Claude Code. Dort steht auch, für welche Ordner er arbeitet.
- **Rechte des Wächters:** Claude hat keine Werkzeuge, keine Dateien und kein Internet.
- **Grenze:** 20 $ Listenpreis im Monat (`LIMIT` in `regeln.mjs`), dazu die Monatsgrenze von Stationmaster. Danach sieht er nichts mehr an.
- **Nicht angesehen** werden Probeläufe, der Alarm, der Wächter selbst und Läufe ohne Aufzeichnung.

Daten in `daten/zentrale-waechter/`: `stand.json` schreibt der Wächter, `antworten.json` die Seite.

```
node waechter/lauf.mjs --probe           # neue Läufe ansehen, nichts merken
node waechter/lauf.mjs --probe --woche   # dazu den Wochenblick
node waechter/umsetzen.mjs --probe=<Vorschlag>   # umsetzen, Änderung nur nach daten/waechter-umsetzer/
```
