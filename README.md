# Strom-Berater

Web-App fürs iPhone: Strompreis-Prognose für die nächsten 5 Tage, umgerechnet auf den eigenen Endpreis mit Steuern, Netzentgelten, Umlagen und § 14a. Sie findet die günstigsten Zeiten, um das Elektroauto für geplante Fahrten zu laden, und prüft laufend, wie gut die Prognose war.

**Stand:** Testbetrieb. Alle Angaben ohne Gewähr. Gilt nur für Deutschland (Preiszone DE-LU).

## Auf dem iPhone einrichten

1. Adresse der App in Safari öffnen.
2. Auf „Teilen“ tippen und „Zum Home-Bildschirm“ wählen.
3. Die App vom Home-Bildschirm öffnen und unter „Angaben“ die eigenen Werte eintragen.

Die Angaben bleiben auf dem Gerät. Es gibt keine Anmeldung. Auf Wunsch gleicht die App sie verschlüsselt zwischen mehreren Geräten ab.
Jeder Endpreis hat eine feste Farbe: bis 0 ct blau, darüber über Türkis zu Grün, ab 25 ct gelb, ab 31 ct orange, ab 40 ct rot, ab 60 ct lila. Die Übergänge sind fließend.
In Worten heißt das: bis 0 ct kostenlos, bis 12,5 ct sehr günstig, bis 25 ct günstig, bis 31 ct akzeptabel, ab 31 ct teuer, ab 40 ct sehr teuer.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `index.html`, `stil.css`, `app.js` | Oberfläche |
| `rechnen.js` | Endpreis, Ladeplan, Auswertung der Prognose |
| `sonne.js` | Ertrag der eigenen Photovoltaikanlage, Verbrauch von Haushalt und Wärmepumpe, Heimspeicher |
| `angaben.js` | Fragen der Seite „Angaben“ |
| `netzbetreiber.js` | Netzentgelte je Netzbetreiber und Jahr, erzeugt von `werkzeuge/netzbetreiber.py` |
| `rechtliches.js` | Impressum und Datenschutzerklärung, ohne Kontaktdaten |
| `abgleich.js` | Verschlüsselter Abgleich zwischen den eigenen Geräten |
| `farben.js` | Feste Farbskala für den Endpreis |
| `sw.js` | Letzter Stand ohne Internet |
| `werkzeuge/prognose.py` | Holt Preise und Wetter, rechnet die Prognose |
| `werkzeuge/boerse.py` | Holt die Börsenpreise aus zwei Quellen. Es gilt die, die einen Tag zuerst hat |
| `werkzeuge/gebiete.py` | Wetterpunkte für die Sonnenvorhersage je zweistelligem Postleitzahlgebiet |
| `daten/` | Aktuelle Preise und Archiv der Prognosen |
| `.github/workflows/aktualisieren.yml` | Rechnet um 4:00, 13:30 und 14:30 Uhr neu und liefert die App aus |
| `werkzeuge/faellig.py` | Prüft, ob ein Rechenlauf fällig ist oder fehlende Börsenpreise jetzt da sind |

### Impressum

Name, Anschrift und E-Mail stehen im GitHub-Secret `IMPRESSUM`, eine Angabe je Zeile. Beim Ausliefern schreibt `werkzeuge/impressum.py` sie in `betreiber.json`. So landen sie auf der Seite, aber nicht in der Projekthistorie. Ohne das Secret zeigt die App kein Impressum. Das passt nur, solange sie allein in der Familie genutzt wird. Wer die App öffentlich anbietet, legt ein eigenes Secret an und prüft die Datenschutzerklärung.

### Abgleich zwischen Geräten

Der Abgleich braucht eine Firebase Realtime Database (kostenloser Tarif, Standort `europe-west1`) mit den Regeln aus `werkzeuge/firebase-regeln.json`. Ihre Adresse steht als `SPEICHER` in `abgleich.js` und in der Inhaltsrichtlinie (`Content-Security-Policy`) von `index.html`. Ist sie leer, fehlt der Abschnitt in der App. In der Datenbank liegt je Gerätegruppe ein verschlüsselter Text unter einer Nummer, die sich nur aus dem Code errechnen lässt.

### Netzentgelte erneuern

Einmal im Jahr, wenn im Dezember die endgültigen Preisblätter erschienen sind, und noch einmal, wenn vorläufige Werte ersetzt wurden. Die Schritte stehen am Anfang von `werkzeuge/netzbetreiber.py`. Das Skript prüft jeden Wert gegen die Regeln der Bundesnetzagentur und schreibt bei einem Fehler nichts.

Tests: `npm test` für die Rechnungen, `python3 -m unittest discover -s tests` für Zeitplan und Abruf der Preise, `npm run test:browser` für die Bedienung (braucht Playwright).

## Quellen

- Börsenpreise: Bundesnetzagentur | SMARD.de, CC BY 4.0, abgerufen bei SMARD und bei [Energy-Charts](https://www.energy-charts.info) (Fraunhofer ISE), das dieselben Preise unter derselben Lizenz weitergibt
- Wetter: Deutscher Wetterdienst über Bright Sky
- Frühere Wettervorhersagen für den Rückblick: Open-Meteo.com, CC BY 4.0, kostenlos nur für nicht kommerzielle Nutzung
- Netzentgelte: Preisblätter der Netzbetreiber, zum großen Teil aus der Sammlung [dynamic_energy_fees](https://github.com/MaStr/dynamic_energy_fees) (MIT-Lizenz), der Rest selbst übernommen (`werkzeuge/netzbetreiber_eigene.json`). Lizenztext in `LIZENZEN.md`
- Schriften: Red Hat Text und Red Hat Display, SIL Open Font License 1.1
