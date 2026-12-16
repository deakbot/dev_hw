# Hot Wheels Verwaltung – Feldkatalog für die Eingabemasken

Stand: 16.12.2026
Zweck: Grundlage für das Datenmodell und die Editoren. Hier stehen keine Modelldaten aus fremden Quellen, nur die Merkmale, die es bei Hot Wheels gibt und die die Masken abbilden müssen. Alle Auswahllisten (Kategorien, Kollektionen, Serien, Unterserien, Error-Typen …) sind Stammdaten, die du selbst anlegst. Die Beispiele dienen nur der Orientierung.

Umsetzung im Schema: `pocketbase/pb_migrations/1797292800_init.js`.

---

## 1. Grundprinzip: drei Ebenen

| Ebene | Was es ist | Warum getrennt |
|---|---|---|
| **Einordnung** (Stammdaten) | Kategorie → Kollektion → Serie, frei angelegt | Es gibt keine fest vorgegebenen Reihen. Du baust die Struktur selbst. |
| **Release** | Das Produkt, wie Mattel es verpackt hat: Modell + Farbe + Deko + Karte | Farbvarianten teilen sich bei der Mainline dieselbe Kollektionsnummer, sind aber eigene Releases. |
| **Exemplar** | Dein physisches Stück | Mehrere Exemplare pro Release möglich. Zustand, Fotos, Kauf und **Error** gehören zum Exemplar, nicht zum Release. |

Anzahl = Zahl der Exemplare eines Releases (nicht als Feld gepflegt, sondern berechnet).

---

## 2. Einordnung (Stammdaten)

| Ebene | Felder | Beispiele zur Orientierung |
|---|---|---|
| **Kategorie / Linie** | Name, **Logo**, Farbe, Sortierung, Notiz | Mainline, Premium, Collectors (RLC), Elite 64, Monster Trucks, Multipacks |
| **Kollektion** | Name, **Logo**, Kategorie, Jahr (optional), Modelle in Kollektion (z. B. 5 oder 10), Standard-Kartenvorlage, für die Karte Bandfarbe, Schriftfarbe und Bandhintergrund (optional), Notiz | Mainline-Mini-Collections (z. B. HW J-Imports, Factory Fresh, Then and Now), Car Culture, Boulevard, Team Transport, Pop Culture, Fast & Furious Premium |
| **Serie** | Name, **Logo**, Kollektionen (optional, mehrere), Jahr (optional), Notiz | z. B. ein einzelnes Car-Culture-Set eines Jahrgangs (etwa „Japan Historics“), ein Mix/eine Welle |
| **Unterserie** | Name, **Logo**, Serien und/oder Kollektionen (optional, mehrere), Sortierung, Notiz | DC, Marvel, Warner Bros., Lucasfilm |

Logos (PNG, SVG, WebP, JPEG, max. 5 MB) gehören zum Stammdaten-Eintrag. Sie werden einmal gepflegt und erscheinen überall, wo der Eintrag verwendet wird: in der Einordnung des Release-Editors, in den Stammdaten-Listen und als Platzhalter auf den Karten im Card Designer.

Begriffe seit 16.12.2026: Kollektion (vorher Serie), Serie (vorher Unterserie), Unterserie (vorher Lizenzgeber), Modell (vorher Modellname), Jahresnr. 105/250 (vorher Kollektionsnr.), Kollektionsnr. 3/5 (vorher Nr. in Serie).

Verknüpfungen: Eine **Serie** kann zu mehreren Kollektionen gehören, eine **Unterserie** zu mehreren Serien und/oder Kollektionen (ohne eigene Kollektionen gelten die ihrer Serien). Einträge ohne Verknüpfung passen überall. Ein Release hat je eine Kollektion, Serie und Unterserie; eine Auswahl übernimmt die Eltern, wenn sie eindeutig sind. Marken entfallen (16.12.2026): Die Marke gehört zum Modell, z. B. „BATMAN: Classic TV Series“ als Modell.

Händler-Exclusives werden nicht erfasst (entfallen am 15.12.2026). Lackarten, Radtypen und Lagerorte entfallen (16.12.2026).

---

## 3. Release-Felder

### A – Identifikation
| Feld | Typ | Hinweis |
|---|---|---|
| Modell (Casting) * | Text | z. B. „'55 Chevy Bel Air Gasser“, „BATMAN: Classic TV Series“ |
| Jahr * | Zahl | Release-Jahr |
| Toy-Nr. / SKU | Text (5 Zeichen) | Mattel-Artikelnummer, z. B. HTB62. Steht als erste 5 Zeichen oben auf der Karte |
| Assortment-Nr. | Text, optional | z. B. L2593 (Mainline US), FLF56 (Team Transport) |
| Case / Mix | Buchstabe, optional | Mainline A–Q. Nur auf US-Karten ableitbar |
| Jahresnr. | Zahl + Gesamt | z. B. 58 / 250 |
| Kollektionsnr. | Zahl + Gesamt | z. B. 5 / 10. Chase bei Premium oft 0 / 5 |
| Variante | Zahl | 1 = Erstfarbe, 2 = 2. Farbe … |
| Neues Casting | Ja/Nein | „New Model“ im jeweiligen Jahr |

### B – Einordnung
| Feld | Typ |
|---|---|
| Kategorie, Kollektion, Serie, Unterserie | Verknüpfung zu Stammdaten. Die Listen zeigen nur Passendes, eine Auswahl übernimmt die Eltern (Unterserie → Serie → Kollektion → Kategorie) |
| Packungstyp | Auswahl: Single, 2-Pack, 3-Pack, 5-Pack, Multipack, Team Transport (Auto + Transporter), Box-Set |
| Teil von | Verknüpfung zu einem Multipack-/Set-Release, optional |

### C – Seltenheit
| Feld | Typ | Hinweis |
|---|---|---|
| Status | Auswahl, fest | Normal · **TH** · **STH** · Chase · Limitiert |
| Auflage | Zahl, optional | bei nummerierten Editionen (RLC u. Ä.) |
| Real Riders | Ja/Nein | Gummireifen |
| Metal/Metal | Ja/Nein | Karosserie und Bodenplatte aus Metall (typisch Premium) |

### D – Aussehen
| Feld | Typ | Beispiele |
|---|---|---|
| Karosseriefarbe | Text | „Spectraflame Purple“ |
| Deko / Tampo | Text | Beschreibung der Bedruckung |
| Bodenplatte | Farbe + Material (Metal / Plastic) | „Black / Plastic“ |
| Fenster | Text | Clear, Smoke, Blue tint |
| Innenraum | Text | Farbe |
| Herstellungsland | Text | Malaysia, Thailand … |
| Base-Code | Text | Datumscode auf der Bodenplatte (Buchstabe + Woche) |
| Maßstab | Auswahl, Standard 1:64 | 1:18, 1:24, 1:43, 1:50, 1:87 |

### E – Karte
| Feld | Typ | Hinweis |
|---|---|---|
| Kartentyp | Auswahl | US Long Card · International Long Card · Short Card · Box/Fensterbox · Acryl/Clamshell · ohne |
| Kartenvorlage | Verknüpfung Card Designer | Standard kommt aus der Kollektion, beim Release überschreibbar |
| Anpassungen | JSON | Abweichungen von der Vorlage für dieses Release |

### F – Sonstiges
Notizen, Tags.

---

## 4. Exemplar-Felder

| Feld | Typ | Hinweis |
|---|---|---|
| Verpackung | Auswahl | Originalverpackt · geöffnet · lose |
| Zustand Karte | Auswahl | Mint, Near Mint, Gut, Beschädigt |
| Zustand Auto | Auswahl | wie oben |
| **Error** | Ja/Nein | |
| Error-Typen | Mehrfachauswahl (Stammdaten) | siehe Liste unten |
| Error-Beschreibung | Text | sichtbaren Befund beschreiben |
| Fotos | eigene Collection `item_photos` mit Rolle | Front, Rückseite, Detail, Error, lose |
| Seriennummer | Text, optional | bei nummerierten Editionen, z. B. „0200 of 4500“ |
| Kaufdatum, Preis, Bezugsquelle | Datum, Betrag, Text | |
| Notiz | Text | |

**Startliste Error-Typen** (frei erweiterbar):
- Räder gemischt oder falscher Radtyp
- Tampo fehlt (ganz oder teilweise)
- Tampo verschoben oder kopfüber
- Bodenplatte unvernietet oder doppelt vernietet
- Fehlende Teile (Achse, Fenster, Innenraum)
- Lackfehler / falscher Farbton
- Falsches Auto auf der Karte bzw. falscher Blister
- Auto kopfüber oder falsch herum eingelegt

---

## 5. Hilfetexte für TH / STH / Chase

- **Treasure Hunt (TH):** Seit 2013 stecken THs in den normalen Mini-Collections statt in einer eigenen Kollektion. Erkennbar am Kreis-Flammen-Symbol auf dem Auto. Auf der Karte steht hinter dem Auto eine **silberne** Flamme.
- **Super Treasure Hunt (STH):** Aufgewertete Version eines normalen Mainline-Autos mit Spectraflame-Lack, Real Riders und „TH“-Schriftzug auf dem Auto. Auf der Karte steht eine **goldene** Flamme.
- **Premium-Chase:** Car Culture hat seit 2022 Chase-Autos, nummeriert als 0/5. Bis 2025 waren sie meist schwarz, 2026 satin-gold mit Jubiläumslogo. Boulevard hat laut Bericht von 2026 keinen Chase.
- **Mainline-Nummerierung:** 250 nummerierte Autos pro Jahr. Farbvarianten behalten die Nummer. THs und Händler-Exclusives tragen ebenfalls Nummern. Mini-Collections umfassen 5–10 Modelle.

---

## 6. Card Designer – Eingaben

**Kartentypen und Case-Codes:** L2593 = US Long Card, C4982 = International Long Card, 5785 = Short Card. Internationale Karten und Short Cards haben keinen Case-Buchstaben im Code.

**Felder einer Vorlage:**
- Name, gültig für Jahr(e) / Kategorie / Kartentyp
- Maße (mm) und Ausrichtung. Export in Originalgröße: PNG mit 300 dpi, PDF in exakten mm
- Hintergrund (Bild/Farbe), Logos
- Elemente: Text, Bild, Form, jeweils mit Position, Größe, Drehung, Schrift, Farbe
- Platzhalter, die beim Release automatisch befüllt werden: `{modell}`, `{kollektion}`, `{kollektionsnr}`, `{jahresnr}`, `{toy_nr}`, `{jahr}`
- TH-Flamme automatisch je Status (silber bei TH, gold bei STH)
- Fotobereich (Blister), in dem das Autofoto sitzt

- Logos aus der Einordnung als Platzhalter: `{logo_kategorie}`, `{logo_kollektion}`, `{logo_serie}`, `{logo_unterserie}`

**Pro Release:** Vorlage übernehmen und einzelne Elemente verschieben, ein- oder ausblenden (gespeichert als Anpassungen).

**Kartenvorschau:** Beim Speichern rendert der Card Designer die Karte als Bild (`releases.card_preview`). Die Galerie zeigt diese Karten. Ein Release ohne Vorschau wird mit seiner Standard-Vorlage gerendert.

---

## 7. Suche und Filter

- **Live-Suche** (Debounce ca. 300 ms) über Modell, Toy-Nr., Kollektion, Kategorie, Farbe, Deko, Notizen
- **Filter:** Kategorie, Kollektion, Serie, Jahr (Bereich), Status (TH/STH/Chase/Limitiert), Unterserie, Packungstyp, Kartentyp, Real Riders, Land, Verpackt/Lose, Error (ja/nein, Typ), Duplikate (mehr als 1 Exemplar), mit/ohne Foto, Kaufdatum/Preis (Bereich)
- Filter im URL halten, damit Ansichten als Lesezeichen gespeichert werden können
- Exemplar-Filter beziehen sich auf **ein** Exemplar: „lose“ + „Error“ findet Releases mit einem losen Error-Exemplar, nicht eines losen und eines anderen mit Error. Preis- und Datumsfilter übergehen Exemplare ohne Angabe
- Umsetzung: `web/src/lib/library.ts`, Kennzahlen je Release in der View `release_stats`

---

## Quellen

- Hot Wheels Wiki – Treasure Hunts 2026: https://hotwheels.fandom.com/wiki/2026_Treasure_Hunts_Series
- Hot Wheels Wiki – Liste 2024 nach Serie: https://hotwheels.fandom.com/wiki/List_of_2024_Hot_Wheels_(by_Series)
- Hot Wheels Wiki – Toy Number auf der Karte: https://hotwheels.fandom.com/wiki/File:Snake_Casting_numbers.jpg
- Hot Wheels Wiki – Errors: https://hotwheels.fandom.com/wiki/Errors
- hwtreasure – FAQ: https://www.hwtreasure.com/frequently-asked-questions/
- hwtreasure – Mainline-Case-Codes: https://www.hwtreasure.com/how-to-identify-hot-wheels-mainline-cases/
- modelmatic – Case-Codes: https://modelmatic.uk/blogs/blog/hot-wheels-mainline-case-code
- hobbyDB – Mainline-Serie: https://www.hobbydb.com/marketplaces/hobbydb/subjects/mainline-series
- hobbyDB – Klassifizierung: https://help.hobbydb.com/support/solutions/articles/36000111355/thumbs_down
- sdrock – Car-Culture-Chase: https://www.sdrock.com/ministries/wheels/hwpremiumchases
- Orange Track Diecast – Car Culture Chase 2026: https://orangetrackdiecast.com/2026/01/08/hot-wheels-2026-car-culture-thrill-climbers-q-case-report/
- autoevolution – Boulevard ohne Chase: https://www.autoevolution.com/news/hot-wheels-unboxing-10-premium-collectibles-i-bought-in-june-2026-271583.html
- Lamley Group – Händler-Exclusives: https://lamleygroup.com/2018/09/25/dont-forget-walgreens-has-its-hot-wheels-exclusive-too/
- Mattel Creations – Red Line Club FAQ: https://creations.mattel.com/pages/hot-wheels-membership-faqs
