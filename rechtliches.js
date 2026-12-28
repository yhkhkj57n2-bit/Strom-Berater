// Impressum und Datenschutz. Name, Anschrift und E-Mail stehen nicht hier, sondern in betreiber.json. Diese Datei füllt
// werkzeuge/impressum.py beim Ausliefern aus dem GitHub-Secret IMPRESSUM, damit sie nicht in der Projekthistorie landen.
import { SPEICHER } from "./abgleich.js";
const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const link = (u, t) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`;
// Ohne Secret (Nutzung nur in der Familie) gibt es kein Impressum, und der Datenschutz kommt ohne Kontaktdaten aus.
export const hatKontakt = (b) => !!(b?.name || b?.email || b?.anschrift?.length);
export const vollstaendig = (b) => !!b?.name && Array.isArray(b.anschrift) && b.anschrift.length > 1 && !!b.email && !b.fehlt?.length;

function kontakt(b) {
  if (!b) return `<p class="leise">Die Angaben werden geladen …</p>`;
  const z = [b.name, ...(b.anschrift ?? [])].filter(Boolean).map(esc), fehlt = b.fehlt ?? ["Name", "Anschrift", "E-Mail"];
  return `${vollstaendig(b) ? "" : `<div class="hinweis" id="entwurf"><b>Entwurf</b><p>Es fehlt noch: ${esc(fehlt.join(", "))}. Bitte die App erst weitergeben, wenn hier alles steht.</p></div>`}
  ${z.length ? `<address>${z.join("<br>")}</address>` : ""}${b.email ? `<p>E-Mail: <a href="mailto:${esc(b.email)}">${esc(b.email)}</a></p>` : ""}${b.telefon ? `<p>Telefon: ${esc(b.telefon)}</p>` : ""}`;
}

export const impressum = (b) => `<section class="kopf"><h1>Impressum</h1></section><section class="innen text">
  <h2>Anbieter dieser App</h2>${kontakt(b)}
  <h2>Worum es geht</h2><p>Der Strom-Berater ist ein privates, kostenloses Projekt ohne Werbung. Er gehört zu keinem Stromanbieter und keinem Netzbetreiber.</p>
  <h2>Ohne Gewähr</h2><p>Die Prognosen sind Schätzungen und können deutlich danebenliegen. Auch bei Steuern, Umlagen und Netzentgelten sind Fehler möglich. Verbindlich sind dein Stromvertrag und das Preisblatt deines Netzbetreibers.</p>
  <h2>Quellen und Lizenzen</h2><ul>
  <li>Börsenpreise und Marktdaten: Bundesnetzagentur | ${link("https://www.smard.de", "SMARD.de")}, Lizenz ${link("https://creativecommons.org/licenses/by/4.0/deed.de", "CC BY 4.0")}. Die App rechnet daraus Endpreise und Prognosen.</li>
  <li>Wetter: ${link("https://www.dwd.de", "Deutscher Wetterdienst")} über ${link("https://brightsky.dev", "Bright Sky")}. Die App bildet daraus Mittelwerte.</li>
  <li>Frühere Wettervorhersagen für den Rückblick: ${link("https://open-meteo.com", "Open-Meteo.com")}, Lizenz ${link("https://creativecommons.org/licenses/by/4.0/deed.de", "CC BY 4.0")}</li>
  <li>Netzentgelte: Preisblätter der Netzbetreiber, zum großen Teil aus der offenen Sammlung ${link("https://github.com/MaStr/dynamic_energy_fees", "dynamic_energy_fees")}, ${link("https://github.com/yhkhkj57n2-bit/Strom-Berater/blob/main/LIZENZEN.md", "MIT-Lizenz")}</li>
  <li>Schriften: Red Hat Text und Red Hat Display, ${link("https://github.com/yhkhkj57n2-bit/Strom-Berater/blob/main/schrift/LIZENZ-OFL.txt", "SIL Open Font License 1.1")}</li></ul></section>`;

export const datenschutz = (b, abgleich = !!SPEICHER) => `<section class="kopf"><h1>Datenschutz</h1><p>Deine Angaben bleiben auf deinem Gerät${abgleich ? ", solange du den Abgleich mit anderen Geräten nicht einschaltest" : ""}. Die App hat kein Nutzerkonto, keine Werbung, keine Cookies und keine Auswertung deines Verhaltens.</p></section><section class="innen text">
  ${hatKontakt(b) ? `<h2>Wer verantwortlich ist</h2>${kontakt(b)}` : ""}
  <h2>Was auf deinem Gerät gespeichert wird</h2><p>Die App speichert, was du selbst einträgst: Postleitzahl, Netzbetreiber, Stromtarif, Angaben zu Auto, Photovoltaik und Stromverbrauch, Akkustand und geplante Fahrten. Dazu kommt eine Kopie der App mit den letzten Preisen, damit sie auch ohne Internet öffnet.</p>
  <p>Diese Daten liegen im Speicher deines Browsers. ${abgleich ? "Ohne den Abgleich werden sie nicht übertragen. Ich kann sie in keinem Fall sehen." : "Sie werden nicht übertragen, und ich kann sie nicht sehen."} Alle Berechnungen laufen auf deinem Gerät. Die Speicherung ist nötig, damit die App so funktioniert, wie du sie nutzen möchtest (§ 25 Abs. 2 Nr. 2 TDDDG).</p>
  <p><b>Löschen:</b> Unter <a href="#angaben">Angaben</a> entfernt „Alle Angaben löschen“ deine Einträge samt Fahrten${abgleich ? " von diesem Gerät" : ""}. Willst du auch die Kopie der App entfernen, lösche das Symbol vom Home-Bildschirm und in den Einstellungen deines Browsers die Daten dieser Website.</p>
  ${abgleich ? `<h2>Abgleich zwischen deinen Geräten</h2><p>Der Abgleich ist ausgeschaltet, bis du ihn unter <a href="#angaben">Angaben</a> einschaltest. Dann überträgt die App deine Angaben, den Akkustand, den Ladeplan und deine Fahrten in einen Online-Speicher, damit deine anderen Geräte sie holen können.</p>
  <p>Die Daten werden vorher auf deinem Gerät verschlüsselt. Der Schlüssel entsteht aus deinem Code und verlässt das Gerät nicht. Im Speicher liegen nur der verschlüsselte Text, eine zufällige Nummer und der Zeitpunkt der letzten Änderung. Weder ich noch der Betreiber des Speichers können den Inhalt lesen.</p>
  <p>Der Speicher ist die Firebase Realtime Database von Google (Google LLC, 1600 Amphitheatre Parkway, Mountain View, CA 94043, USA), Speicherort Belgien. Bei jedem Abgleich erhält Google technisch bedingt deine IP-Adresse. Dabei können Daten in die USA gelangen. Mehr dazu steht in den ${link("https://firebase.google.com/support/privacy?hl=de", "Datenschutzhinweisen von Firebase")}. Rechtsgrundlage ist, dass du diese Funktion selbst einschaltest und nutzen möchtest (Art. 6 Abs. 1 Buchstabe b DSGVO).</p>
  <p><b>Löschen:</b> „Überall beenden und online löschen“ entfernt die Daten sofort aus dem Speicher. Solange du das nicht tust, bleiben sie dort liegen.</p>` : ""}
  <h2>Was beim Abruf der App passiert</h2><p>Die App liegt bei GitHub Pages, einem Dienst von GitHub (GitHub B.V., Prins Bernhardplein 200, 1097 JB Amsterdam, Niederlande, und GitHub, Inc., 88 Colin P. Kelly Jr. St., San Francisco, CA 94107, USA). Beim Öffnen und beim Holen neuer Preise schickt dein Gerät dorthin die üblichen technischen Daten: IP-Adresse, Zeitpunkt, abgerufene Datei und Angaben zu Browser und Betriebssystem. Ohne sie lässt sich die App nicht ausliefern.</p>
  <p>GitHub speichert nach ${link("https://docs.github.com/de/pages/getting-started-with-github-pages/what-is-github-pages", "eigenen Angaben")} die IP-Adressen der Besucher aus Sicherheitsgründen. Ich habe auf diese Daten keinen Zugriff. Wie lange GitHub sie aufbewahrt, richtet sich nach dem Zweck und legt GitHub selbst fest. Mehr dazu steht in der ${link("https://docs.github.com/de/site-policy/privacy-policies/github-general-privacy-statement", "Datenschutzerklärung von GitHub")}.</p>
  <p>Rechtsgrundlage ist mein berechtigtes Interesse, die App zuverlässig und sicher bereitzustellen (Art. 6 Abs. 1 Buchstabe f DSGVO). Dabei können Daten in die USA gelangen. GitHub ist nach eigenen Angaben unter dem Datenschutzrahmen EU-USA zertifiziert (Angemessenheitsbeschluss, Art. 45 DSGVO).</p>
  <p>Weitere Server ruft die App ${abgleich ? "ohne eingeschalteten Abgleich " : ""}nicht auf. Preise, Wetter und Schriften kommen von derselben Adresse wie die App.</p>
  <h2>Mikrofon, Zwischenablage und Links</h2><p>Die App greift nicht auf dein Mikrofon zu. Wenn du über deine Tastatur diktierst, verarbeitet der Anbieter der Tastatur deine Sprache, auf dem iPhone also Apple. In die Zwischenablage schreibt die App nur, wenn du auf „Angaben kopieren“${abgleich ? " oder „Code kopieren“" : ""} tippst. Links zu anderen Seiten, etwa zu Preisblättern, werden erst beim Antippen geöffnet. Dort gelten die Regeln des jeweiligen Anbieters.</p>
  ${hatKontakt(b) ? `<h2>Wenn du mir schreibst</h2><p>Dann nutze ich deine E-Mail-Adresse und deine Nachricht nur, um dir zu antworten, und lösche beides, wenn dein Anliegen erledigt ist und keine gesetzliche Pflicht zum Aufbewahren besteht. Rechtsgrundlage ist mein berechtigtes Interesse, Anfragen zu beantworten (Art. 6 Abs. 1 Buchstabe f DSGVO).</p>` : ""}
  <h2>Deine Rechte</h2><p>Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Datenübertragbarkeit (Art. 15 bis 20 DSGVO). ${hatKontakt(b) ? "Schreib dafür einfach an die Adresse oben." : "Sprich mich dafür einfach an."} Du kannst dich außerdem bei einer Datenschutzaufsichtsbehörde beschweren, zum Beispiel bei der an deinem Wohnort.</p>
  <div class="hinweis"><b>Dein Widerspruchsrecht</b><p>Du kannst der Verarbeitung, die auf einem berechtigten Interesse beruht, jederzeit aus Gründen widersprechen, die sich aus deiner besonderen Situation ergeben (Art. 21 DSGVO).</p></div>
  <p>Du musst keine Angaben machen, ohne sie rechnet die App mit Beispielwerten. Automatisierte Entscheidungen oder Profile über dich gibt es nicht.</p><p class="leise klein">Stand: Dezember 2026</p></section>`;
