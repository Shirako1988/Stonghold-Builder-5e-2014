# D&D Stronghold Builder 2.4

[App öffnen](https://shirako1988.github.io/Stonghold-Builder-5e-2014/)

Verwaltung von Festungen, Bauprojekten, Personal, Wirtschaft und Verzauberungen für die bestehende 5e-2014-Kampagne. Die bisherigen Kataloge und Spielstanddaten bleiben erhalten.

## Spielstände und Sicherungen

- Alte JSON-Spielstände lassen sich über **Spielstand importieren** weiterverwenden. Bei gleichem Namen entsteht ein zusätzlicher Spielstand.
- Vorhandene Browserstände werden beim ersten Start automatisch übernommen. Ihre bisherigen localStorage-Einträge werden dabei nicht verändert oder gelöscht. Die unveränderten Daten vor der Übernahme lassen sich über **Originalsicherung** herunterladen.
- Neue Speicherung erfolgt atomar in IndexedDB. Der Status oben zeigt, ob die letzte Änderung gespeichert wurde. Bei einem Speicherfehler bleibt die App bedienbar und der aktuelle Stand kann als JSON gesichert werden.
- **JSON-Backup** sichert den aktiven Stand, **Alle sichern** alle Spielstände. Kartenbilder, Zeichnungen, Pins, Aufträge und Rückgängig-Schritte sind enthalten. Kampagnendaten werden nicht an einen Server übertragen.
- Die letzten **52 simulierten Wochen** lassen sich rückgängig machen. Das Ereignisprotokoll bleibt erhalten. Bestehende Historien bis zu dieser Grenze werden übernommen.
- Gleichzeitige Änderungen aus mehreren App-Fenstern werden vor dem Überschreiben abgefangen. Im betroffenen Fenster den eigenen Stand als JSON sichern und anschließend neu laden.
- Spielstände gehören zum Browserprofil und zur Website-Adresse. Ein Browserwechsel oder das Löschen der Website-Daten erfordert eine JSON-Sicherung zur Wiederherstellung.

Der unveränderte Quellcode vor Version 2.0 liegt im [Sicherungsbranch](https://github.com/Shirako1988/Stonghold-Builder-5e-2014/tree/backup/original-vor-ueberarbeitung-2026-12-11), Commit `2d7227a8b98f692f7c4642c64fc44a5f1ef21ce8`. Persönliche Spielstände gehören nicht ins Repository.

## Änderungen

Version 2.4 nimmt Freiwilligenpauschalen und Reittierunterhalt vom SV-Rabatt aus. Nur reguläre Gehälter werden reduziert; als Freiwillige markierte eigene Reittiere werden dabei einmal als Reittier gezählt. Der Sozial-Tab und der Druckbericht zeigen die getrennten Kosten. Der frühere Hausregelvergleich wurde entfernt. Bestehende Spielstände, verbuchtes Gold und Rückgängig-Historien bleiben erhalten; die Änderung wirkt auf künftige Wochenabrechnungen.

Vor Version 2.4 wurde Version 2.3 unter `backup/version-2.3-vor-sv-kosten` gesichert.

Version 2.3 zeigt Namen bei Fertigungsaufträgen und nutzt die Arbeitszeit jedes einzelnen Arbeitsplatzes. Ein eigener Auftrag nimmt nur dessen kommerziellen Output aus den Industrieeinnahmen und der Warenversorgung der Läden. Ohne Auftrag wird die besetzte Stelle automatisch wieder gewerblich genutzt. Wochen werden hinsichtlich der Eigenarbeit tageweise abgerechnet; Abbrüche löschen bereits geleistete Arbeit nicht aus der Bilanz.

**Loop** wiederholt einen Auftrag. Der erste Durchlauf bleibt wie bisher manuell bezahlt; jeder weitere Durchlauf wird bei seinem tatsächlichen Start aus der Schatzkammer bezahlt. Bei Geldmangel stoppt die Schleife und der Arbeitsplatz wird wieder gewerblich verfügbar. Ein späterer Geldeingang startet die Schleife nicht ungefragt neu. Fertige Stücke können auch während einer weiteren Wiederholung abgeholt werden. Andere vorgemerkte Aufträge werden vor der nächsten Wiederholung erledigt.

Köche und Stallmeister können unter **Bau & Aufträge** pro Arbeitsplatz zwischen interner Versorgung und Gewerbe aufgeteilt werden. Alte Küchen behalten ihre bisherige Nutzung. Bestehende Ställe dienen zunächst der eigenen Versorgung, damit vorhandene Reittiere ihre Stellplätze behalten.

Die aktive Gehaltsregel lautet jetzt **×4, höchstens 75% Rabatt, Militärwert ohne Mauern**. Mauern zählen weiterhin vollständig zur Verteidigung. Bei Vergleichswert null gilt: positiver SV → 75%, sonst 0%. Seit Version 2.4 gilt der Rabatt ausschließlich für reguläre Gehälter; Freiwilligenpauschalen und Reittierunterhalt werden vollständig bezahlt. Vergangene Buchungen und gespeichertes Gold werden beim Laden nicht neu berechnet.

Vor Version 2.3 wurde Version 2.2 unter `backup/version-2.2-vor-auftraegen` gesichert.

Version 2.2 ergänzt in allen zehn Bereichen eine kompakte Ergebnisübersicht und aufklappbare Rechenregeln. Baukosten, Festungswerte, laufende Erträge, tatsächliche Ausgaben und Angriffschance sind klarer getrennt. Lange Gebäudelisten scrollen mit der Seite. Der Verzauberungskatalog zeigt zunächst 24 Treffer und lässt sich schrittweise erweitern; Suche und Filter erfassen weiterhin alle 136 Einträge. Fertigungsaufträge haben ausdrücklich beschriftete Felder.



Version 2.1 verbessert die Belegungsanzeige im Personal-Tab: Jede Unterkunft trennt festes Personal, Freiwillige und sofort freie Betten. Zusätzlich wird gezeigt, wie viele neue Personen nach einer möglichen Umverteilung der Freiwilligen unterbringbar sind. Diese Möglichkeiten teilen sich die freien Betten und sind daher nicht addierbar. Fehlende Unterkünfte werden ausdrücklich ausgewiesen. Die Spielregeln und gespeicherten Personalzuweisungen bleiben erhalten.

Handbuch und Design haben eigene beschriftete Schaltflächen neben dem Titel. Küchen nutzen eine klare Auswahl zwischen Personalversorgung (SV und Nahrung) und Handelsproduktion (IV).

- Begrenzte, kompakte Rückgängig-Historie und fehlertolerante Speicherung statt überlaufender localStorage-Ablage.
- Unabhängige Spielstandkopien; Personal bleibt bei Abriss, Zuweisung und Zusammenführung im richtigen Spielstand.
- Baufortschritt wird zentral nach Datum berechnet. Beim Nachholen mehrerer Wochen zählt jede Anlage erst ab ihrem tatsächlichen Fertigstellungstermin.
- Gemeinsame Berechnung für Vorschau und Wochenbuchung, einschließlich Tavernenbesetzung und Kapellenlimit.
- Importprüfung vor der Übernahme; ungültige Dateien verändern vorhandene Spielstände nicht.
- Diskreter W100 von 1 bis 100, kalenderbasierte Wochen ohne Sommerzeitfehler und neu geplante Folgeaufträge nach Abbruch.
- Sichere Textausgabe beim Drucken; Kartenbilder sind pro Spielstand gespeichert und Teil des Exports.
- Besser lesbare helle und dunkle Oberfläche, vier sichtbare Festungswerte, ausdrückliche Mauerbeiträge und getrennte Spalten für Baupreis und Basiswert.

Mauern waren bereits im Militärwert enthalten. Die neue Übersicht macht die Rechnung sichtbar: Gebäude + Mauern + militärische Verzauberungen, danach Schaden und Wertmodifikatoren.

## Entwicklung und Tests

Benötigt Node.js 20 oder neuer. Die veröffentlichte App läuft ohne Buildschritt als statische Website. React und CSS werden lokal mitgeliefert; es gibt keine CDN-Abhängigkeit im normalen Betrieb.

```sh
npm ci
npm run build
npm test
python -m http.server 8770 --bind 127.0.0.1
```

Anschließend `http://127.0.0.1:8770/` öffnen. `npm run build` erzeugt `styles.css`, kopiert die gepinnten React-Bibliotheken und prüft die Syntax der Inline-Skripte.

Die Tests verwenden synthetische Spielstände und fake-indexeddb. Sie prüfen 49 Fälle, darunter Berechnungen, Migration, Export/Import, Historie, Speicherfehler, parallele Fenster, Kopiersicherheit, Bauzeiten, Kalendergrenzen, die flexible Unterbringung von Freiwilligen und die unverbindliche Gehaltsvorschau. Ein lokales Kampagnenbackup kann zusätzlich über `STRONGHOLD_BACKUP_PATH` eingebunden werden; es wird nicht veröffentlicht. Der optionale Referenzstand muss die im Regressionstest dokumentierten Vergleichswerte enthalten.

```powershell
$env:STRONGHOLD_BACKUP_PATH='D:/Pfad/zum/Referenzbackup.json'
npm test
```

Die Tests ergänzen die manuelle Prüfung im internen Browser. Mobilgeräte und andere Browser benötigen eigene Geräteprüfungen.
