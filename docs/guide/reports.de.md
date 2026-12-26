# Berichte

Turbo EA enthält ein leistungsstarkes **visuelles Berichtsmodul**, das die Analyse der Unternehmensarchitektur aus verschiedenen Perspektiven ermöglicht. Alle Berichte können mit ihren aktuellen Filtern und Anzeigeeinstellungen [zur Wiederverwendung gespeichert](saved-reports.md) werden.

![Verfügbare Berichte - Menü](../assets/img/de/09_berichte_menu.png)

## Kosten in Berichten { #costs-in-reports }

Ein Bericht zeigt die Kosten einer Karte nur Personen, die sie auf der Karte selbst sehen dürfen: Benutzern, deren Rolle `costs.view` besitzt, und den Inhabern einer [Stakeholder-Rolle](../admin/metamodel.md), die Kosten anzeigt. Für alle anderen werden die Kostenfelder von Karten und Beziehungen aus den Abhängigkeits- und Matrixberichten, der Capability-Heatmap, der Prozesslandkarte und den BPM-Matrizen ausgelassen; eine Summe zählt nur die Kosten, die Sie sehen dürfen, und das Filtern nach Kosten bleibt wirkungslos.

## Portfoliobericht

![Portfoliobericht](../assets/img/de/10_bericht_portfolio.png)

Der **Portfoliobericht** (**Berichte → Anwendungsportfolio**) zeigt Ihre Anwendungen als farbige Chips, gruppiert in Boxen. Zwei Auswahlen in der Werkzeugleiste steuern ihn:

- **Gruppieren nach** — ein beliebiges Einfachauswahl- oder Ja/Nein-Feld des Kartentyps (z. B. Geschäftskritikalität, TIME-Modell) oder ein verknüpfter Kartentyp (z. B. Organisation, Geschäftsfähigkeit). Jeder Wert wird zu einer Box mit einer Anzahl und einem Balken, der ihre Farbverteilung zeigt; Anwendungen ohne Wert landen in einer Box *Keinem … zugeordnet*.
- **Anwendungen einfärben nach** — ein beliebiges Auswahl-, Mehrfachauswahl- oder Ja/Nein-Feld (z. B. TIME-Modell) oder *Keine Farbe*.

Daneben befinden sich ein Feld **Suchen**, die einklappbaren Filter (**Verknüpft über**, **Tags**, **Felder**, **Beziehungs-Untertypen**), die Spaltenauswahl und der Umschalter **Diagrammansicht** / **Tabellenansicht**, der dieselben Karten als sortierbare Tabelle auflistet.

**Färben und Filtern nach Ja/Nein- und Mehrfachauswahlfeldern** — Jedes Auswahl-, Mehrfachauswahl- und Ja/Nein-Feld des Kartentyps kann die Karten färben und filtern — hier, im Flexiblen Portfolio, in der Fähigkeitenkarte (*Apps einfärben nach*), in der Datumsbereichsansicht des Lebenszyklusberichts und im Menü *Färben nach* eines Diagramms. Ein Ja/Nein-Feld erscheint als **Ja** und **Nein**, eine Karte mit mehreren Werten eines Mehrfachauswahlfelds als **Mehrere**, und eine Option, der ein Administrator keine Farbe gegeben hat, erhält in der Legende eine eigene Farbe statt des Graus von *Nicht gesetzt*. Ja/Nein-Felder können die Karten auch gruppieren — hier, in der Tabelle des Kostenberichts und im [Inventar](inventory.md); ein Mehrfachauswahlfeld nicht, weil eine Karte mit zwei Werten zu zwei Gruppen gehören würde.

**Filtern nach Subtyp** — Hat der Kartentyp Subtypen, beginnt die Filterzeile **Felder** mit einem Filter **Subtyp**. Wählen Sie einen oder mehrere Subtypen oder *(leer)* für die Karten ohne Subtyp. Der Filter wird mit dem Bericht gespeichert und von **Im Inventar anzeigen** übernommen.

Ein typischer Einsatz: nach **Geschäftskritikalität** gruppieren und nach **TIME-Modell** einfärben. Geschäftskritische Anwendungen mit *Migrieren* sind Ihre ersten Modernisierungsprioritäten, administrative Anwendungen mit *Eliminieren* oder *Migrieren* Ihre Kandidaten für Stilllegung und Konsolidierung. Das [EA-Einsteigerhandbuch](../beginners-guide/your-first-analysis.md) zeigt, wie Sie das TIME-Modell mit einer Berechnung aus den Eignungsbewertungen ableiten.

### KI-Portfolio-Erkenntnisse { #ai-portfolio-insights }

Wenn KI konfiguriert und Portfolio-Erkenntnisse von einem Administrator aktiviert sind, zeigt der Portfoliobericht eine Schaltfläche **KI-Erkenntnisse**. Ein Klick sendet eine Zusammenfassung der aktuellen Ansicht an den KI-Anbieter, der strategische Erkenntnisse über Konzentrationsrisiken, Modernisierungsmöglichkeiten, Lebenszyklus-Bedenken und Portfolio-Ausgewogenheit liefert. Das Erkenntnispanel ist zusammenklappbar und kann nach Änderung von Filtern oder Gruppierung neu generiert werden.

### Vom Bericht ins Inventar

Ein Klick auf eine Gruppe öffnet eine Seitenleiste mit den Karten der Gruppe. Deren Schaltfläche **Im Inventar anzeigen** öffnet das Inventar genau auf diesem Ausschnitt. Ist der Bericht nach einem eigenen Feld des Kartentyps gruppiert, kommt das Inventar nach demselben Feld gruppiert an: die angeklickte Gruppe ist ausgeklappt, alle anderen sind eingeklappt (die Anzahlen bleiben sichtbar), und Suche, Untertyp-, Attribut-, Beziehungs-, Tag- und Stakeholder-Filter des Berichts werden übernommen — bereit für „alle auswählen“ und die [Massenbearbeitung](inventory.md#mass-edit). Nicht übernommen werden Filter nach Beziehungs-Untertypen, Text-, Zahl- und Datumsbedingungen sowie das Datum der Zeitachse, ebenso wenig eine Stakeholder-Auswahl, wenn Sie nicht sehen dürfen, wer Karten zugewiesen ist. Bei Gruppierung nach einem verknüpften Kartentyp (etwa Organisation) kommt das Inventar stattdessen auf diese verknüpfte Karte gefiltert an. Bei aktiven *verschachtelten Gruppen* ist die Schaltfläche ausgeblendet: Für einen aufsummierten Teilbaum gibt es keinen einzelnen Inventarfilter.

### Filter einklappen

Die Zeile **Filter** lässt sich einklappen: Ein Klick auf ihre Kopfzeile blendet die Filtersteuerelemente aus und gibt dem Diagramm den vertikalen Platz zurück. Die Einstellung wird zusammen mit der übrigen Konfiguration des Berichts gespeichert, sodass ein Bericht wieder so öffnet, wie Sie ihn verlassen haben. Auch im eingeklappten Zustand zeigt die Kopfzeile weiterhin an, wie viele Filter aktiv sind, und **Alle löschen** bleibt erreichbar — ein eingeklappter Bereich verbirgt niemals die Tatsache, dass die Daten gefiltert sind.

### Nach Stakeholdern filtern {: #stakeholder-filter }

Die Zeile **Stakeholder** filtert Karten danach, wer eine Stakeholder-Rolle auf ihnen innehat, zum Beispiel „Executive Sponsor ist Anna, Ben oder Carla“. Sie hat ein Auswahlfeld pro Rolle des Kartentyps (die ersten beiden werden angezeigt, die übrigen hinter einem Chip **+N weitere**); jedes listet die Personen, die diese Rolle auf mindestens einer Karte im Bericht innehaben. Wählen Sie mehrere Personen, um die Karten zu behalten, bei denen eine von ihnen die Rolle innehat, oder **(leer)**, um die Karten zu behalten, bei denen niemand sie innehat. Auswahlen in verschiedenen Rollen müssen alle zutreffen. Die Zeile wird nur Personen angezeigt, die sehen dürfen, wer einer Karte zugewiesen ist, und sie liest immer die heutigen Zuweisungen, auch wenn der Portfolio-Bericht mit der Zeitachse in der Zeit vor- oder zurückbewegt wird. Eine in einem gespeicherten Bericht ausgewählte Person, die die Rolle nicht mehr innehat, bleibt im Auswahlfeld, damit die Auswahl sichtbar ist und entfernt werden kann. Der Stakeholder-Filter eines gespeicherten Berichts oder eines geteilten Links wird für Leser ohne die Berechtigung, zu sehen, wer Karten zugewiesen ist, ignoriert; speichert ein solcher Leser den Bericht, bleibt der Filter darin erhalten.

### Felder zum Filtern hinzufügen {: #add-filter }

Die Zeile **Felder** zeigt die Auswahl- und Ja/Nein-Felder des Kartentyps. Ein Administrator kann einen Abschnitt von Feldern mit **Aus Filtern ausgeblendet** im [Karten-Layout-Editor](../admin/metamodel.md) abschalten, was nützlich ist, wenn ein Typ viele Felder hat, nach denen selten gefiltert wird. Diese Felder werden nicht angezeigt, sind aber nicht verschwunden: Der gestrichelte Chip **Filter hinzufügen** am Ende der Zeile öffnet eine nach Abschnitten gruppierte Liste aller Felder, die die Zeile noch nicht zeigt. Geben Sie in das Suchfeld ein, um ein Feld nach seinem eigenen Namen oder dem Namen seines Abschnitts zu finden; die besten Treffer stehen oben. Mit Pfeiltasten und Eingabetaste oder per Klick auf ein Feld fügen Sie es der Zeile hinzu.

- Ein ergänztes Feld erhält eine kleine Schaltfläche **×**. Sie entfernt die Zeile und löscht die darin gewählten Werte.
- **Alle löschen** löscht die Werte, behält aber die ergänzten Felder, sodass Sie sofort neue Werte wählen können.
- Die ergänzten Felder werden mit dem Bericht gemerkt: Sie kehren beim erneuten Öffnen zurück und werden in einem gespeicherten Bericht abgelegt. **Auf Standard zurücksetzen** und die Wahl eines anderen Kartentyps setzen die Zeile auf die Standardfelder des Typs zurück.
- Ein Feld mit einem Wert wird immer angezeigt, auch aus einem ausgeblendeten Abschnitt, sodass ein gespeicherter Bericht nie nach etwas filtert, das Sie nicht sehen.
- Der Chip erscheint nur, wenn noch ein Feld zum Hinzufügen übrig ist.

**Filter hinzufügen** listet auch die Text-, Zahlen- und Datumsfelder des Typs auf, die standardmäßig nie angezeigt werden. Jede Art erhält ein eigenes Steuerelement:

| Feldtyp | Steuerelement | Behält die Karten, … |
|---------|---------------|----------------------|
| Text, mehrzeiliger Text, URL | ein Suchfeld | deren Wert den eingegebenen Text enthält, ohne Beachtung der Groß-/Kleinschreibung |
| Zahl, Prozentsatz, Kosten | ein Feld **von** und ein Feld **bis** | deren Wert zwischen den beiden Zahlen liegt, beide eingeschlossen; lassen Sie eines leer für „mindestens“ oder „höchstens“ |
| Datum | ein Datum **von** und ein Datum **bis** | deren Datum zwischen den beiden Tagen liegt, beide eingeschlossen; lassen Sie eines leer für „am oder nach“ oder „am oder vor“ |

Eine Karte ohne Wert in diesem Feld passt nicht zu einem Text-, Zahlen- oder Datumsfilter. Der Bericht wird während der Eingabe eingegrenzt; ein Datum wird angewendet, sobald Sie sein Feld verlassen. Diese Filter werden in der Kopfzeile mitgezählt, im Kopf eines Ausdrucks oder Exports benannt (zum Beispiel *Code: enthält „ORG-12“*), von **Alle löschen** gelöscht und wie jeder andere mit dem Bericht gespeichert.

Kostenfelder werden nur Personen angeboten, die Kosten sehen dürfen. Ein gespeicherter Bericht oder ein geteilter Link mit einem Kostenfilter schränkt für jemanden ohne diese Berechtigung nichts ein, und der Filter wird ihm weder angezeigt noch mitgezählt. **Im Inventar anzeigen** im Portfolio-Bericht lässt Text-, Zahlen- und Datumsfilter weg, ebenso wie Beziehungs-Untertypen, weil das Inventar dafür keine Entsprechung hat.

Der Portfolio-, der Flexible-Portfolio-, der Fähigkeitenkarten- und der Lebenszyklus-Bericht, das [PPM-Board](ppm.md) und der Filterdialog der Web-Portale bieten alle **Filter hinzufügen**.

### Zeitreise { #time-travel }

Der Zeitleistenregler trägt dieselben Transformationsinstrumente wie der [Abhängigkeitsbericht](#dependencies-report): Markierungen an jedem Datum, an dem eine Anwendung live geht (blau) oder ausscheidet (rot), Chips, die die sich ändernden Anwendungen benennen, solange der Regler auf einer Markierung steht, Pfeiltasten, die von Änderung zu Änderung springen, und Chips, die beim Blick nach vorn die Transformation zusammenfassen („+4 kommen hinzu · −7 scheiden aus“ — auch in den Kopfzeilen von Druck und Export enthalten). Ein Klick auf eine Markierung oder einen Chip hebt die Anwendungen hervor, die sich dort ändern — der Rest der Ansicht wird abgeblendet, während sie pulsieren, und eine Anwendung, die zum gewählten Datum bereits verschwunden ist, wird nur für die Dauer des Pulsierens eingeblendet und danach wieder ausgeblendet.

Auch die eigenen [Lebenszyklus-Daten](card-details.md#when-a-relation-applies) einer Beziehung zählen. Überall, wo eine Anwendung nach einer verbundenen Karte eingeordnet oder gefiltert wird – Gruppierung nach Organisation oder Capability, Beziehungsfilter, Färbung nach einem Beziehungswert, die Gruppenspalte der Tabelle –, werden nur die zum gewählten Datum geltenden Beziehungen gelesen. Eine Anwendung, die eine Organisation ab 2027 nutzt, steht ab 2027 unter dieser Organisation und davor weiter unter ihren anderen Gruppen im Bericht. Solange der Bericht nach einer verbundenen Karte gruppiert ist, ist die Zeitleiste außerdem dort markiert, wo diese Beziehungen beginnen (blau) oder enden (rot), gezählt als Beziehungen statt als Anwendungen.

## Flexibles Portfolio

![Flexibles Portfolio — Datenobjekt-Portfolio gruppiert nach Anwendung, gefärbt nach Datensensibilität](../assets/img/de/57_bericht_flexibles_portfolio.png)

Das **Flexible Portfolio** verwendet dieselben Bedienelemente wie das Anwendungsportfolio, ergänzt um einen **Kartentyp**-Auswähler oben in der Symbolleiste. Damit lassen sich Portfolios aus Geschäftsfähigkeiten, Initiativen, IT-Komponenten oder jedem anderen sichtbaren Kartentyp mit derselben Gruppierungs-, Färbungs- und Filterlogik analysieren.

Der Screenshot oben zeigt einen typischen Anwendungsfall: Wählen Sie **Datenobjekt** als Kartentyp, **Gruppieren nach → Anwendung**, um zu sehen, welche Anwendung welche Daten besitzt, und **Färben nach → Datensensibilität**, um auf einen Blick zu erkennen, wo vertrauliche Daten liegen.

Beim Wechsel des Kartentyps werden die Auswahl für Gruppierung, Färbung und Filter zurückgesetzt (sie verweisen auf Feldschlüssel, die im neuen Typ nicht existieren), und der Bericht wird mit den Feldern, Beziehungen und Tags des gewählten Typs neu geladen. Der Bericht nutzt dieselbe Berechtigung wie das Anwendungsportfolio (`reports.portfolio`) und wird unabhängig davon gespeichert.

### Beziehungs-Untertypen

Wenn die Beziehungen einer Karte einen «Typ»-Wert tragen — etwa den **Verwendungstyp** (Eigentümer / Benutzer / Stakeholder) bei Beziehungen Organisation→Anwendung oder den **Unterstützungstyp** bei Beziehungen Anwendung→Geschäftsfähigkeit — können Sie die Karten danach einfärben und filtern. **Gruppieren Sie den Bericht nach dem verbundenen Kartentyp**, um sie zu nutzen (z. B. *Gruppieren nach → Organisation*, um den *Verwendungstyp* freizuschalten): Der Untertyp erscheint dann unter der Gruppe **Beziehungs-Untertypen** in der Auswahl *Einfärben nach* sowie als eigene Filterzeile. Da jede Karte unter einer verbundenen Karte angezeigt wird, wird sie nach *dieser* Beziehung eingefärbt — eine Anwendung, die *Benutzer* einer Organisation ist, erscheint dort als Benutzer, auch wenn sie einer anderen gehört.

### Unterkarten einbeziehen

Hat ein verknüpfter Kartentyp eine Hierarchie (etwa Business Capability oder Organisation), trägt die Zeile **Verknüpft über** einen Schalter **Unterkarten einbeziehen**. Ist er eingeschaltet, erfasst eine Auswahl auch alles darunter: Eine übergeordnete Fähigkeit findet dann die Karten, die mit einer ihrer Unterfähigkeiten verknüpft sind, und übergeordnete Karten ohne eigene direkte Verknüpfung lassen sich ebenfalls auswählen. Der Schalter wird mit dem Bericht gespeichert und gilt auch im Lebenszyklus-Bericht. Solange er eine Auswahl erweitert, ist die Schaltfläche **Im Inventar anzeigen** im Gruppenfenster ausgeblendet, weil das Inventar nur nach direkten Verknüpfungen filtert.

### Verschachtelte Gruppen

Beim Gruppieren nach einem verknüpften Kartentyp mit Hierarchie (z. B. Geschäftsfähigkeit oder Organisation) erscheint neben der Auswahl *Gruppieren nach* ein Schalter **Verschachtelte Gruppen**. Aktivieren Sie ihn, um die Gruppen als ineinander verschachtelte Boxen entlang der Eltern-Kind-Hierarchie des verknüpften Typs darzustellen — wie in der Fähigkeitskarte. Die Auswahl **Anzeigetiefe** steuert, wie viele Ebenen aufgeklappt werden: Jede Karte erscheint unter ihrer tiefsten sichtbaren Gruppe, und Gruppen unterhalb der Tiefengrenze rollen ihre Karten in den nächsten sichtbaren Vorfahren hoch. Zweige ohne Karten werden ausgeblendet.

### Spaltenanzahl wählen

Das Kartenraster in den Berichten **Portfolio**, **Flexibles Portfolio**, **Fähigkeitskarte** und **Prozesslandkarte** hat eine **Spaltenauswahl** in der Werkzeugleiste — drei Schaltflächen für eine, zwei oder drei Spalten. Wählen Sie weniger Spalten, wenn die Karten viele Informationen enthalten und breit genug zum Lesen sein sollen; wählen Sie drei, um mehr von der Landschaft auf einmal zu sehen. Die Auswahl wird pro Bericht gespeichert, wird in einem [gespeicherten Bericht](saved-reports.md) mitgeführt und beim Drucken oder Exportieren verwendet. Schmale Bildschirme reduzieren weiterhin von selbst auf eine oder zwei Spalten. Die Auswahl wirkt sich nach unten aus: Jede Ebene unterhalb der ersten erhält eine Spalte weniger. Bei einer Spalte steht Ebene 2 dreispaltig und Ebene 3 zweispaltig, bei drei Spalten bleibt alles darunter gestapelt und in voller Breite. Eine Ebene reduziert sich weiterhin selbst, wenn eine Karte wirklich zu schmal dafür ist.

## Fähigkeitskarte

Ein Klick auf eine Fähigkeit öffnet ein Seitenpanel mit allen Anwendungen ihres Teilbaums. Auf der untersten Ebene bietet das Panel **In Inventar anzeigen**, was zu den damit verknüpften Anwendungen führt.


![Geschäftsfähigkeitskarte](../assets/img/de/11_faehigkeiten_karte.png)

Die **Fähigkeitskarte** zeigt eine hierarchische **Heatmap** der Geschäftsfähigkeiten der Organisation. Jeder Block repräsentiert eine Fähigkeit, mit:

- **Hierarchie** — Hauptfähigkeiten enthalten ihre Unterfähigkeiten
- **Heatmap-Einfärbung** — Blöcke werden basierend auf einer ausgewählten Metrik eingefärbt (z.B. Anzahl unterstützender Anwendungen, durchschnittliche Datenqualität oder Risikoniveau)
- **Zum Erkunden klicken** — Klicken Sie auf eine beliebige Fähigkeit, um in deren Details und unterstützende Anwendungen einzutauchen

**Auf bestimmte Fähigkeiten eingrenzen** — Standardmäßig zeigt die Karte alle Fähigkeiten. Über den Fähigkeits-Chip in der Symbolleiste öffnen Sie eine Auswahl und wählen eine oder mehrere Fähigkeiten aus; die Karte zeigt dann nur diese und alles darunter. Unterfähigkeiten werden automatisch einbezogen — die Auswahl einer obersten Fähigkeit liefert also ihren gesamten Zweig. Die **Anzeigetiefe** zählt ab den ausgewählten Fähigkeiten, *Ebene 2* bedeutet also stets zwei Stufen unterhalb dessen, was Sie gerade betrachten. Der Bereich wird mit dem Bericht gespeichert, sodass ein gespeicherter Bericht wieder im selben Zweig öffnet.

**Zeitreise** — Der Zeitleistenregler trägt dieselben Transformationsinstrumente wie der [Abhängigkeitsbericht](#dependencies-report): Markierungen an jedem Datum, an dem eine Anwendung live geht (blau) oder ausscheidet (rot), Chips, die die sich ändernden Anwendungen benennen, solange der Regler auf einer Markierung steht, Pfeiltasten, die von Änderung zu Änderung springen, und Chips, die beim Blick nach vorn die Transformation zusammenfassen (auch in den Kopfzeilen von Druck und Export enthalten). Ein Klick auf eine Markierung oder einen Chip hebt die Änderung hervor: Bei eingeschaltetem **Anwendungen anzeigen** pulsieren die Chips der sich ändernden Anwendungen, während der Rest abgeblendet wird, und eine Anwendung, die zum gewählten Datum bereits verschwunden ist, wird nur für die Dauer des Pulsierens eingeblendet; ist der Schalter aus, fällt das Schlaglicht auf die Fähigkeitsblöcke, die die sich ändernden Anwendungen enthalten — blau, wo Anwendungen nur hinzukommen, rot, wo sie nur ausscheiden, violett, wo beides geschieht. Eine Anwendung steht nur dann unter einer Capability, wenn die Beziehung zwischen beiden zum gewählten Datum nach ihren eigenen [Lebenszyklus-Daten](card-details.md#when-a-relation-applies) gilt: Eine Anwendung, die eine Capability ab 2027 unterstützt, erscheint ab 2027 darunter, und eine, deren Verbindung beendet ist, verlässt sie, obwohl die Anwendung selbst noch live ist. Zahlen und Kosten folgen – **Gleichmäßig aufteilen** verteilt die Kosten einer Anwendung nur auf die Capabilities, die sie zu diesem Datum unterstützt –, und eine beginnende oder endende Verbindung wird in der Zeitleiste als Beziehung markiert, nicht als Anwendung.

**Zuordnung der Gesamtkosten** — Mit der Metrik **Gesamtkosten** zählt eine Anwendung, die mehrere Fähigkeiten unterstützt, bei jeder davon in voller Höhe (**Vollständig**) oder wird gleichmäßig auf sie aufgeteilt (**Gleichmäßig aufteilen**). Unterfähigkeiten werden in ihre übergeordneten Fähigkeiten aufgerollt, ohne eine Anwendung doppelt zu zählen. Das Auswahlfeld **Zuordnung** erscheint neben der Heatmap-Metrik nur für Gesamtkosten und wird mit dem Bericht gespeichert.

**Filter einklappen** — Die Zeile **Anwendungsfilter** lässt sich einklappen; ein Klick auf ihre Kopfzeile gibt den Platz wieder frei. Der Zustand wird mit dem Bericht gespeichert, die Anzahl der aktiven Filter bleibt auf der eingeklappten Kopfzeile sichtbar, und **Alle löschen** bleibt erreichbar, ohne vorher aufklappen zu müssen.

## Lebenszyklus-Bericht {: #lifecycle-report }

![Lebenszyklus-Bericht](../assets/img/de/12_lebenszyklus.png)

Der **Lebenszyklus-Bericht** zeigt eine **Zeitleisten-Visualisierung** darüber, wann Technologiekomponenten eingeführt wurden und wann ihre Stilllegung geplant ist. Kritisch für:

- **Stilllegungsplanung** — Sehen, welche Komponenten sich dem Lebensende nähern
- **Investitionsplanung** — Lücken identifizieren, wo neue Technologie benötigt wird
- **Migrationskoordination** — Überlappende Einführungs- und Auslaufperioden visualisieren

Komponenten werden als horizontale Balken dargestellt, die ihre Lebenszyklusphasen umspannen: Planung, Einführung, Aktiv, Auslauf und Lebensende.

**Lebenszyklen der Beziehungen** — Hat eine Karte Beziehungen mit eigenen Daten (siehe [Wann eine Beziehung gilt](card-details.md#when-a-relation-applies)), erscheinen neben ihrem Namen ein Pfeil und eine Zahl. Ein Klick auf den Pfeil listet diese Beziehungen unter der Karte auf: Jede Zeile beginnt mit dem Namen der anderen Karte, darunter steht das Verb der Beziehung, und sie zeichnet die eigenen Phasen der Beziehung als schmaleren Balken auf derselben Zeitachse – geplante Beziehungen liegen nach heute, beendete sind ausgegraut. Ein Klick auf eine Beziehungszeile öffnet die andere Karte. Die Schaltfläche in der Kopfzeile der Namensspalte öffnet oder schließt alle Karten auf einmal; Karten sind standardmäßig eingeklappt, und welche Sie geöffnet haben, wird mit dem Bericht gespeichert. Das funktioniert bei *Alle Typen* ebenso wie bei einem gewählten Kartentyp, und eine Karte ohne eigene Daten wird aufgeführt, wenn sie datierte Beziehungen hat – so sehen Sie zum Beispiel, ab wann jede Organisation eine Anwendung nutzt. In der Tabellenansicht hat jede Karte mit datierten Beziehungen denselben Pfeil, und die geöffneten Beziehungen erscheinen als eigene Zeilen mit dem Typ der anderen Karte, dem Hinweis, ob die Beziehung heute *In Kraft*, *Geplant* oder *Beendet* ist, und ihren fünf Daten. Ausdrucke und Folienexporte zeigen die geöffneten Zeilen; der Excel-Export der Tabellenansicht listet jede als *andere Karte · Verb* unter ihrer Karte auf. Die Zahl neben dem Namen einer Karte zählt ihre datierten Beziehungen – beim Darüberfahren erscheint der vollständige Satz. In der Datumsbereichsansicht werden keine Beziehungszeilen angezeigt. Aufgeführt werden nur Beziehungen, deren andere Karte Sie sehen dürfen.

![Lebenszyklus-Bericht mit datierten Beziehungen unter ihren Karten](../assets/img/de/105_lebenszyklus_beziehungen.png)

**Auf bestimmte Karten eingrenzen** — Sobald ein Kartentyp gewählt ist, öffnet der Chip daneben eine Auswahl: Wählen Sie eine oder mehrere Karten, und die Zeitachse zeigt nur diese und alles darunter. Unterkarten werden automatisch einbezogen. Solange *Alle Typen* eingestellt ist, bleibt der Chip deaktiviert, da eine Eingrenzung eine einzelne Hierarchie benötigt.

**Filtern** — Sobald ein Kartentyp gewählt ist, bietet der Bericht dieselbe **Filter**-Zeile wie das **Flexible Portfolio**: verknüpfte Karten (mit *Unterkarten einbeziehen*), [Stakeholder](#stakeholder-filter), Tags, den Untertyp der Karte und ihre Auswahlfelder sowie Beziehungs-Untertypen, dazu ein Suchfeld. Verschiedene Filter wirken zusammen (eine Karte muss alle erfüllen), die innerhalb eines Filters gewählten Werte sind Alternativen. Eine Beschriftung zeigt, wie viele Karten passen, und **Alle löschen** entfernt jeden Filter und behält dabei die Felder, die Sie [der Zeile hinzugefügt](#add-filter) haben. Die Filter werden mit dem Bericht gespeichert und im Kopf eines Ausdrucks oder Exports einzeln genannt, damit das Publikum weiß, was die Zeitachse umfasst. Der Stakeholder-Filter eines gespeicherten Berichts oder eines geteilten Links wird für Leser ohne die Berechtigung, zu sehen, wer Karten zugewiesen ist, ignoriert; speichert ein solcher Leser den Bericht, bleibt der Filter darin erhalten. Wählen Sie zum Beispiel Ihre operativen Fähigkeiten mit eingeschaltetem *Unterkarten einbeziehen* und den Tag *Eigenentwicklung*, um nur die selbst entwickelten Anwendungen hinter dem Kerngeschäft zu besprechen — ein Spesenwerkzeug wie Concur bleibt im Inventar, verschwindet aber aus dieser Ansicht. Bei *Alle Typen* stehen die Filter nicht zur Verfügung, da sie die Felder, Beziehungen und Tags eines einzelnen Kartentyps lesen.

**Sortieren** — Das Menü **Sortieren nach** ordnet Zeitachse und Tabelle gleichermaßen: nach Name, Typ, Untertyp, aktueller Phase, einem Phasendatum (Planung, Einführung, Aktiv, Auslauf, End of Life) oder einem Einfachauswahlfeld des Kartentyps wie der Geschäftskritikalität, das der Reihenfolge seiner Optionen folgt statt dem Alphabet. In der Datumsbereichsansicht stehen stattdessen Start- und Enddatum sowie das Farbfeld zur Wahl. Der Pfeil daneben wechselt zwischen aufsteigend und absteigend; Karten ohne Wert stehen immer am Ende, gleich in welcher Richtung. Ein Klick auf eine Spaltenüberschrift der Tabelle sortiert auf dieselbe Weise. Die Sortierung wird mit dem Bericht gespeichert, und jede Sortierung außer nach Name erscheint im Exportkopf.

## Abhängigkeitsbericht { #dependencies-report }

![Abhängigkeitsbericht](../assets/img/de/13_abhaengigkeiten.png)

Der **Abhängigkeitsbericht** visualisiert **Verbindungen zwischen Komponenten** als Netzwerkgraph. Knoten repräsentieren Karten und Kanten repräsentieren Beziehungen. Funktionen:

- **Tiefensteuerung** — Begrenzen Sie, wie viele Sprünge vom Zentralknoten angezeigt werden (BFS-Tiefenbegrenzung)
- **Typfilterung** — Nur bestimmte Kartentypen anzeigen und in der [Layered Dependency View](#layered-dependency-view) ganze Kartentypen oder Beziehungstypen ausblenden
- **Interaktive Erkundung** — Klicken Sie auf einen beliebigen Knoten, um den Graph auf diese Karte zu zentrieren
- **Auswirkungsanalyse** — Den Wirkungsradius von Änderungen an einer bestimmten Komponente verstehen
- **Zeitreise** — Sobald Sie eine Karte zentriert haben (oder zur Tabellenansicht gewechselt sind), ziehen Sie den Zeitleistenregler, um die Landschaft zu einem beliebigen Datum zu sehen. Karten, die noch nicht live sind, werden ausgeblendet — eine Karte tritt an ihrem **Aktiv**-Datum in die Landschaft ein; liegt dieses Datum noch in der Zukunft oder fehlt es ganz, bleibt die Karte in der Standardansicht verborgen. Karten, die zwischen heute und einem zukünftigen Datum **hinzukommen**, sind an diesem Datum schlicht Teil der Landschaft — sie tragen nur einen violetten Rahmen und keine Kennzeichnung, denn die Zeitreise zeigt den Zustand, wie er sein wird. **Ausgemusterte** Karten bleiben zu jedem Datum nach ihrer Ausmusterung abgeblendet und mit *AUSGEMUSTERT* gekennzeichnet im Diagramm — so zeigt eine Transformation, was sie entfernt und was sie belässt. Der Schalter **Ausgemusterte Karten beibehalten** in der Werkzeugleiste blendet sie aus, sodass nur die zum gewählten Datum aktiven Karten zu sehen sind. Sein Gegenstück **Geplante Karten einblenden** zeigt Karten, die noch nicht begonnen haben — abgeblendet und mit *KOMMEND* gekennzeichnet — zu jedem Datum vor ihrem Start, sodass auch die Gegenwarts- oder Vergangenheitsansicht zeigt, was kommt. Die Zeitleiste ist mit jedem Datum markiert, an dem Karten des angezeigten Diagramms live gehen (blau) oder ausscheiden (rot); ein Klick auf eine Markierung springt direkt zu dieser Änderung, und mit den Pfeilen neben dem Regler springen Sie von Änderung zu Änderung. Solange der Regler auf einer Markierung steht, werden die gezählten Karten als Chips unterhalb der Markierungen benannt, gruppiert hinter einem **+** für die Karten, die live gehen, und einem **−** für die ausscheidenden — jeder Chip trägt die Farbe seines Kartentyps, und ein Klick hebt genau diese eine Karte hervor. Jede Markierung ist blau, wenn dort nur Karten live gehen, rot, wenn nur ausgeschieden wird, und violett, wenn beides geschieht. Liegen Änderungen dicht beieinander, fasst die Zeitleiste sie zu einer Markierung zusammen — breiter gezeichnet und mit dem abgedeckten Zeitraum beschriftet; eine Karte, die darin live geht und wieder ausscheidet, wird auf beiden Seiten genannt. Die Pfeile behandeln eine zusammengefasste Markierung als einen einzigen Halt: Ein Druck springt über alles hinweg, was sie abdeckt, statt die dahinterliegenden Daten einzeln abzuschreiten. Steht der Regler auf einer zusammengefassten Markierung, zeigt die Landschaft den Stand am **Ende** ihres Zeitraums — alles, was sie abdeckt, ist eingetreten — und die Datumsangabe neben dem Regler nennt diesen Zeitraum statt eines einzelnen Tages. Ein Klick — und ebenso ein Sprung mit den Pfeilen — hebt zugleich die beteiligten Karten hervor: Die Zeichenfläche wird kurz abgeblendet, während sie in der Farbe der Markierung pulsieren; eine ausscheidende Karte, die durch **Ausgemusterte Karten beibehalten** ausgeblendet ist, wird nur für die Dauer des Pulsierens eingeblendet. Beim Blick nach vorn fassen Chips über dem Regler die Transformation zusammen (+4 kommen hinzu · −7 scheiden aus). Beziehungen zu ausgemusterten Karten werden rot gestrichelt dargestellt — die Abhängigkeiten, die die Transformation kappt — und solange der Regler auf einer Markierung steht, bleiben die dort ausgemusterten Karten im Diagramm — abgeblendet und mit *AUSGEMUSTERT* gekennzeichnet — selbst wenn **Ausgemusterte Karten beibehalten** aus ist. Die verbleibenden Karten werden dort gekennzeichnet, wo sich ihre Verbindungen ändern: ein rotes Symbol für eine gekappte Verbindung, wenn dort ein Nachbar ausgemustert wird, ein blaues, wenn dort einer live geht, und beide, wenn beides geschieht. Die Markierung trägt sie: Verlässt man sie, verschwinden sie, sodass eine einzelne Ausmusterung ihre Nachbarn nicht mehr zu jedem späteren Datum kennzeichnet. Der Regler wirkt auf alle Ansichten, und das Datum wird mit dem Bericht gespeichert.

    Eine Beziehung mit eigenen [Lebenszyklus-Daten](card-details.md#when-a-relation-applies) entscheidet, ob die **Karte**, zu der sie führt, aus Sicht der zentrierten Karte Teil der Ansicht ist. Eine Karte, die die Ansicht nur über zum gewählten Datum nicht geltende Beziehungen erreicht, wird genau wie eine Karte behandelt, die selbst zu diesem Datum geplant oder ausgemustert ist: Wird sie nur über noch nicht begonnene Beziehungen erreicht (oder über solche mit einem Planungs- oder Einführungsdatum, aber ohne Aktiv-Datum, die also nie begonnen haben), ist sie eine kommende Karte – ausgeblendet, sofern **Geplante Karten einblenden** nicht eingeschaltet ist, dann abgeblendet und mit *KOMMEND* gekennzeichnet; wird sie nur über beendete Beziehungen erreicht – ab ihrem End-of-Life-Datum –, ist sie eine ausgemusterte Karte, ausgeblendet, sofern **Ausgemusterte Karten beibehalten** nicht eingeschaltet ist, dann abgeblendet und mit *AUSGEMUSTERT* gekennzeichnet. Eine Karte, die über mindestens eine geltende Beziehung erreicht wird, ist schlicht vorhanden, und eine Beziehung ohne Daten gilt immer. Das Prinzip ist relativ zur zentrierten Karte: Eine Anwendung, die eine Organisation erst 2027 nutzen wird, ist in der Ansicht dieser Organisation heute ausgeblendet, bleibt aber von jeder Karte aus sichtbar, mit der sie heute in einer geltenden Beziehung steht. Weiter entfernte Karten – die Nachbarn einer aufgeklappten Karte – sind nicht stärker vorhanden als die Karte, über die sie erreicht werden, sowohl in der Layered Dependency View als auch im Baum. Die Linie zu einer abgeblendeten Karte wird verblasst gezeichnet, in eigener Farbe (violett für noch nicht begonnen, grau für beendet) und mit eigenem Strichmuster; beim Überfahren steht *Geplant · ab …* oder *Beendet …*. Auf der Zeitleiste markiert eine Beziehung, die eine Karte in die Ansicht bringt, diese Karte an ihrem Startdatum als **live gehend** – in den Chips der Markierung genannt, davor *KOMMEND* –, und das Ende der letzten Beziehung, die eine Karte erreicht, markiert die Karte als **ausscheidend**; solange Sie auf dieser Markierung stehen, bleibt die Karte abgeblendet und mit *AUSGEMUSTERT* gekennzeichnet im Diagramm, auch bei ausgeschaltetem **Ausgemusterte Karten beibehalten**, und verschwindet, sobald Sie weitergehen. Nur eine Beziehung, die zwischen zwei Karten beginnt oder endet, die beide in der Ansicht bleiben, wird als Beziehung statt als Karte gezählt und gibt diesen beiden Karten an der Markierung das Symbol für gewonnene oder verlorene Verbindung.

Welche Karte Sie ins Zentrum stellen, entscheidet, wie viel Sie sehen — die Auswahl listet deshalb je Typ die am besten vernetzten Karten zuerst. Eine Fähigkeit ist meist die aufschlussreichste Wahl: Sie ist der einzige Kartentyp, der in einem Schritt sowohl die darüberliegenden Ziele als auch die darunterliegenden Anwendungen erreicht. Die Auswahl listet **jede Karte des Bestands** — archivierte ausgenommen — unabhängig davon, auf welchem Datum die Zeitleiste steht: hier wählen Sie aus, was Sie ansehen möchten, und der Regler ist in diesem Schritt ausgeblendet. Eine bereits ausgeschiedene Karte oder eine noch nicht gestartete lässt sich also weiterhin ins Zentrum stellen. Karten, die **zum heutigen Tag** (nicht zum Datum der Zeitleiste) ihr End-of-Life erreicht haben, tragen die Markierung *AUSGESCHIEDEN* samt End-of-Life-Datum; der Schalter **End-of-Life ausblenden** neben den Typ-Chips blendet sie aus. Sobald Sie eine Karte ins Zentrum gestellt haben, wechseln Sie über das Auswahlfeld **Zentrieren auf** in der Werkzeugleiste zu einer anderen: diese Liste ist **alphabetisch**, denn dann kennen Sie die gesuchte Karte bereits — die beiden Sortierungen unterscheiden sich mit Absicht.

### Layered Dependency View (geschichtete Abhängigkeitsansicht) { #layered-dependency-view }

![Layered Dependency View](../assets/img/de/13b_abhaengigkeiten_c4.png)

Wechseln Sie über die Ansichtsmodus-Schaltflächen in der Symbolleiste zur **Layered Dependency View**. Dies ist die hauseigene Notation von Turbo EA, um Abhängigkeiten zwischen Karten über die vier EA-Ebenen hinweg darzustellen — inspiriert vom Schichtenprinzip von ArchiMate und der „Good Defaults"-Philosophie des C4-Modells, aber von beiden zu unterscheiden. Sie kann über das Menü **Ansichtsoptionen** auch in [ArchiMate-Notation](#archimate-notation) gezeichnet werden. Dieselbe Ansicht wird auf der Kartendetailseite (zeigt die unmittelbare Abhängigkeits-Nachbarschaft der Karte) und im [TurboLens-Architect](turbolens.md#architecture-ai)-Wizard wiederverwendet, sodass Abhängigkeiten überall gleich aussehen.

**Das Diagramm lesen**

- **Geschichtete Swimlanes** — Karten werden nach Architekturebene (Strategie & Transformation, Geschäftsarchitektur, Anwendung & Daten, Technische Architektur) in gestrichelten Grenzrechtecken in fester Reihenfolge gruppiert.
- **Typ-farbige Knoten mit Symbolen** — Jeder Knoten ist nach seinem Kartentyp eingefärbt und zeigt das Symbol des Kartentyps in seiner oberen linken Ecke, sodass Typen auch ohne Farbe auf einen Blick erkennbar sind.
- **Gerichtete, beschriftete Kanten** — Kanten folgen der Beziehungsrichtung des Metamodells (Quelle → Ziel) und tragen die Vorwärtsbeschriftung der Beziehung (z. B. *verwendet*, *unterstützt*, *läuft auf*). Wenn eine Beziehung mit einem Wert qualifiziert ist (etwa einem Unterstützungstyp *Führend*), erscheint dieser in Klammern hinter der Beschriftung — zum Beispiel *unterstützt [Führend]*.
- **Vorgeschlagene Karten** — Im TurboLens-Architect-Wizard haben noch nicht festgeschriebene Karten einen gestrichelten Rand und ein grünes **NEU**-Abzeichen.

**Erkunden und navigieren**

- **Schwenken, Zoomen, Minimap** — Ziehen Sie die Leinwand zum Schwenken, scrollen Sie zum Zoomen und nutzen Sie die Minimap, um große Diagramme zu navigieren.
- **Klicken zum Inspizieren** — Klicken Sie auf einen beliebigen Knoten, um das Kartendetail-Seitenpanel zu öffnen.
- **Neu zentrieren** — Mit Umschalt+Klick oder langem Drücken auf eine Karte zentrieren Sie das Diagramm auf sie; die Symbolleisten-Schaltflächen **Zurück zur Kartenauswahl**, **Vorherige Karte** und **Nächste Karte** durchlaufen Ihren Navigationsverlauf.
- **Hervorhebungsmodus** — Fahren Sie mit der Maus über eine Karte, um ihre Verbindungen hervorzuheben; aktivieren Sie auf Touch-Geräten den **Hervorhebungsmodus** im Bedienfeld, um stattdessen per Tippen hervorzuheben.
- **Erweiterungsmodus** — Aktivieren Sie den **Erweiterungsmodus** im Bedienfeld und klicken Sie dann auf eine Karte, um bei Bedarf alle ihre Beziehungen anzuzeigen. Die Karte, auf die das Diagramm zentriert ist, trägt einen doppelten Rahmen in der Farbe ihres Kartentyps, jede erweiterte Karte einen dünneren — so bleibt Ihr Bezugspunkt sichtbar, während das Diagramm wächst.
- **Übergeordnetes anzeigen / Untergeordnete anzeigen** — Zwei gezielte Alternativen zum Erweiterungsmodus. Aktivieren Sie **Übergeordnetes anzeigen** (Pfeil nach oben) oder **Untergeordnete anzeigen** (Pfeil nach unten) im Bedienfeld und klicken Sie dann auf eine Karte, um nur ihr übergeordnetes Hierarchieelement oder ihre direkten untergeordneten Elemente zum Diagramm hinzuzufügen. Angezeigte Karten bleiben im Diagramm — so können Sie übergeordnete und untergeordnete Elemente kombinieren — und werden beim erneuten Zentrieren oder Zurücksetzen der Ansicht entfernt.
- **Kein Zentralknoten erforderlich** — Im Abhängigkeitsbericht zeigt die Layered Dependency View alle Karten an, die dem aktuellen Typfilter entsprechen, sodass Sie nicht zuerst eine Startkarte auswählen müssen.

**Die Ansicht anpassen** (über die Symbolleiste)

- **Auf Karte anzeigen** — Eine eigene Schaltfläche in der Symbolleiste (das Augensymbol) listet als **Kontrollkästchen** alles auf, was eine Karte anzeigen kann: das **Typ**-Label, den **Untertyp**, den **Alias** (nur auf Karten, die einen haben), einen **Lebenszyklus-Statuspunkt** und jedes verfügbare **Attributfeld**, jeweils unter dem Kartentyp eingeordnet, zu dem es gehört. Die ersten beiden angekreuzten Zeilen erscheinen auf der Karte selbst, in der Reihenfolge, in der das Menü sie auflistet — das Typ-Label zählt als eine der beiden —, der vollständige Satz im Tooltip. Ein Abzeichen an der Schaltfläche zählt, was gerade angezeigt wird. Die Auswahl bleibt zwischen Besuchen erhalten und wird von **Diagramm erstellen** übernommen: Ein aus diesem Bericht erzeugtes DrawIO-Diagramm öffnet sich mit denselben Zeilen, ausgewählt über dasselbe Menü — dort mit allen, da eine Diagrammform mitwächst, ein Berichtsknoten aber nicht. Auf dem Smartphone öffnet sich die Liste im Vollbild. **Alle löschen** entfernt sämtliche Häkchen auf einmal.
- **Ansicht filtern** — Die Trichter-Schaltfläche öffnet ein einziges Menü, das festlegt, was das Diagramm überhaupt zeichnet, in zwei Abschnitten. Ein Abzeichen auf der Schaltfläche zählt alles, was in beiden gerade ausgeblendet ist. Auf einem Smartphone öffnet sich das Menü als Vollbild-Sheet mit beiden Abschnitten. Die Auswahl wird zwischen Besuchen gespeichert.
    - **Kartentypen** listet jeden Kartentyp im Diagramm mit der Anzahl seiner Karten auf. Entfernen Sie das Häkchen bei einem Typ, um dessen Karten und alle daran hängenden Beziehungen aus der Ansicht zu nehmen — nützlich, wenn Sie lesen möchten, wie Anwendungen von IT-Komponenten abhängen, ohne die Fähigkeiten, die daran hängen. Die zentrierte Karte wird immer angezeigt, unabhängig von ihrem Typ.
    - **Beziehungstypen** listet darunter jeden im Diagramm gezeichneten Beziehungstyp auf, benannt nach seinem Verb und den beiden Kartentypen, die er verbindet (zum Beispiel *nutzt · Anwendung → IT-Komponente*), mit der Anzahl seiner Linien. Entfernen Sie das Häkchen bei einem Typ, um dessen Linien aus der Ansicht zu nehmen — nützlich, wenn Sie nur lesen möchten, wie Anwendungen auf IT-Komponenten laufen, ohne die Fähigkeiten, die sie unterstützen. Eine Karte, die nur über die ausgeblendeten Linien mit der zentrierten Karte verbunden war, verlässt die Ansicht ebenfalls, samt allem, was nur sie verbunden hat; eine Karte, die über beibehaltene Beziehungstypen weiterhin mit der zentrierten Karte verbunden ist, bleibt, und eine Karte, die von vornherein nicht mit ihr verbunden war (zum Beispiel weil der Abschnitt **Kartentypen** die Karte dazwischen ausgeblendet hat), bleibt unverändert. Die zentrierte Karte wird immer angezeigt. Der Abschnitt erscheint nur, wenn das Diagramm Linien enthält.

    In beiden Abschnitten bleibt ein ausgeblendeter Eintrag in der Liste, damit Sie ihn zurückholen können, die Abschnittsüberschrift zählt, was dieser Abschnitt ausblendet, und das eigene **Alle anzeigen** des Abschnitts stellt alles in diesem Abschnitt wieder her, ohne den anderen anzutasten. Jeder Abschnitt zählt, was in der Ansicht ist, bevor sein eigener Filter greift; eine Anzahl kann daher höher sein als das Gezeichnete — das Ausblenden eines Beziehungstyps kann Karten entfernen, die **Kartentypen** noch zählt, und eine Linie, deren Karte mit ihnen die Ansicht verlässt, wird unter ihrem Beziehungstyp weiterhin gezählt. Das Menü gehört zur Layered Dependency View und gilt daher überall, wo die Ansicht erscheint: in diesem Bericht, im Abschnitt „Abhängigkeiten“ der Karte, im TurboLens-Architect-Assistenten und in einer gespeicherten TurboLens-Bewertung sowie auf jeder Erweiterungsseite, die die Ansicht einbettet. Die Baum- und Tabellenansichten dieses Berichts werden nicht gefiltert. Bleibt durch die Filter nichts zu zeichnen übrig, bietet die leere Ansicht **Alle anzeigen** an, das jeden Kartentyp und Beziehungstyp wiederherstellt.
- **Notation** — Wählen Sie, wie die Ansicht gezeichnet wird: **Standardnotation** (Standard), die eigenen farbigen Karten und beschrifteten Pfeile von Turbo EA, oder **ArchiMate-Notation**, die jede Karte und Beziehung, deren Typ eine ArchiMate®-Zuordnung hat, als dieses ArchiMate-Element bzw. diese ArchiMate-Beziehung zeichnet — siehe [ArchiMate-Notation](#archimate-notation) unten. Die Auswahl steht ganz oben im Menü **Ansichtsoptionen**, wird mit den anderen Ansichtsoptionen in Ihrem Browser gespeichert und gilt überall, wo die Layered Dependency View erscheint: in diesem Bericht, im Abschnitt „Abhängigkeiten“ einer Karte und in den Ansichten des TurboLens Architect. In einem gespeicherten Bericht wird sie nicht abgelegt.
- **Kartenlogos anzeigen** — Eine Karte mit eigenem Logo zeigt es in der oberen linken Ecke, das Kartentyp-Symbol als kleines Abzeichen darüber — so bleibt sowohl erkennbar, um welches Produkt es sich handelt, als auch um welchen Kartentyp. Standardmäßig aktiv; im Menü **Ansichtsoptionen** ausschalten für ein schmuckloses Diagramm. Karten ohne Logo — und alle Karten eines Typs, für den ein Administrator Logos deaktiviert hat — sehen so oder so unverändert aus. Logos werden in Bildexporte übernommen.
- **End-of-Life-Karten anzeigen** — Verbundene Karten, die **zum auf der Zeitleiste gewählten Datum** das Ende der Lebensdauer erreicht haben, werden standardmäßig ausgeblendet, damit das Diagramm fokussiert bleibt; aktivieren Sie diese Umschaltung (im Menü **Ansichtsoptionen**), um sie wieder einzublenden. Die zentrierte Karte wird immer angezeigt, auch wenn sie selbst End of Life ist.
- **Beziehungen bündeln** — In einem dichten Diagramm kann jede einzeln gezeichnete Linie die Form der Landschaft verdecken. Aktivieren Sie dies im Menü **Ansichtsoptionen**, um die verbundenen Karten in Kästen zusammenzufassen und zwischen zwei Kästen eine einzige Verbindung zu zeichnen, beschriftet mit der Anzahl der Beziehungen, für die sie steht: Die Zahl sitzt in einer Plakette auf der Linie, und die Linie wird umso kräftiger gezeichnet, je mehr Beziehungen sie trägt — so ist das Gewicht einer Abhängigkeit auf einen Blick erkennbar. Wählen Sie, was die Kästen sind: **Nach Ebene**, **Nach Kartentyp** (ein Kasten je Typ, etwa *Anwendungen (8)*) oder **Nach Untertyp**. Beziehungen zwischen zwei Karten desselben Kastens bleiben darin gezeichnet, und die zentrierte Karte steht weiterhin für sich — so sehen Sie auf einen Blick, wie sie sich zu jedem Teil der Landschaft verhält. Solange Beziehungen gebündelt sind, werden die vier Ebenen-Spuren beiseitegelassen und die Kästen danach platziert, was sie verbindet — das hält die Verbindungen kurz, statt sie über die gesamte Diagrammhöhe laufen zu lassen; **Nach Ebene** holt die Ebenen zurück. Fahren Sie über eine Verbindung, um die gebündelten Beziehungen aufzulisten, oder über eine Karte, um nur deren eigene hervorzuheben. Die Kästen lassen sich wie die Ebenen-Spuren verschieben, ihre Karten wandern mit. **Diagramm erstellen** funktioniert auch in einer gebündelten Ansicht — mit einem Hinweis, den es zuerst gibt, siehe unten.
- **Beziehungsbeschriftungen anzeigen** — Das Verb jeder Beziehung (*unterstützt*, *nutzt*, …) wird auf ihrer Linie angezeigt. Standardmäßig aktiv; im Menü **Ansichtsoptionen** ausschalten, um dichte Landschaften aufgeräumter darzustellen. Linien und Pfeilspitzen zeigen weiterhin, was womit und in welcher Richtung verbunden ist.
- **Beziehungswerte anzeigen** — Viele Beziehungen lassen sich mit einem Wert qualifizieren (z. B. *unterstützt* eine Anwendung eine Fähigkeit als *Führend*, *Unterstützend* oder *Keine Unterstützung*). Ist die Option aktiv (Standard), erscheinen diese Werte in Klammern neben der Beziehungsbeschriftung (*unterstützt [Führend]*) und werden in Bildexporten mit ausgegeben. Schalten Sie sie im Menü **Ansichtsoptionen** aus, um die Ansicht aufzuräumen; Beziehungen ohne Wert bleiben so oder so unverändert. Angehakte Ja/Nein-Angaben werden ebenfalls aufgeführt, sodass eine *CRUD*-Beziehung als *CRUD [Erstellen · Lesen]* erscheint – nur mit den angehakten Feldern. Ist eine Beschriftung für eine Zeile zu lang, wird sie auf einer zweiten Zeile fortgesetzt – die Werte unter dem Verb –, statt abgeschnitten zu werden.
- **Linienstil** — Wählen Sie, wie Verbindungslinien im Ruhezustand gezeichnet werden: **durchgezogen**, **gepunktet**, **gestrichelt** (Standard) oder **lang gestrichelt**, über das Menü **Ansichtsoptionen**. Beim Überfahren wird eine Linie immer durchgezogen dargestellt, und eine getrennte Abhängigkeit behält ihre eigenen Striche. In der **ArchiMate**-Notation gilt der Linienstil nur für Beziehungen ohne ArchiMate-Zuordnung: Eine als ArchiMate-Beziehung gezeichnete Linie behält immer die eigene Linie dieser Beziehung.
- **Nicht geltende Beziehungen** – Eine Beziehung kann eigene [Lebenszyklus-Daten](card-details.md#when-a-relation-applies) tragen. Zum Datum, für das die Ansicht gezeichnet wird – in diesem Bericht das Datum der Zeitleiste, überall sonst heute –, blendet eine nicht geltende Beziehung die **Karte** aus, zu der sie führt, aus Sicht der zentrierten Karte, sofern nicht eine andere geltende Beziehung diese Karte erreicht: Die Karte wird wie eine geplante oder ausgemusterte Karte behandelt. Der Abhängigkeiten-Abschnitt der Karte zeigt die Landschaft von heute, eine solche Karte ist dort also schlicht nicht vorhanden; dieser Bericht zeigt sie abgeblendet und gekennzeichnet, wenn sein Schalter **Geplante Karten einblenden** oder **Ausgemusterte Karten beibehalten** sie behält. Die Linie zu einer solchen Karte wird verblasst gezeichnet – in Violett mit Strich-Punkt-Muster, wenn die Beziehung noch nicht begonnen hat, in Grau mit feinen Punkten, wenn sie beendet ist –, unabhängig vom Linienstil; beim Überfahren steht *Geplant · ab …* oder *Beendet …* vor ihrer Beschreibung. **Diagramm erstellen** übernimmt die gezeichneten Karten und Linien.
- **Neu anordnen** — Ziehen Sie eine Karte, um sie innerhalb ihrer Ebene zu verschieben, oder ziehen Sie ein ganzes **Ebenen-Rechteck**, um es mit all seinen Karten zu verschieben. **Ansicht zurücksetzen** (in der linken Symbolleiste) stellt die automatische Anordnung wieder her und verwirft alle Erkundungen. Ein Ebenen-Rechteck wächst von selbst, wenn Sie eine Karte gegen seinen Rand ziehen, sodass sich eine Karte über das ursprüngliche Ende des Rechtecks hinaus verschieben lässt. Es schrumpft wieder, wenn Sie die Karte zurückziehen, aber nie unter seine ursprüngliche Größe. Die Kästen von **Beziehungen bündeln** wachsen und schrumpfen auf dieselbe Weise mit. **Diagramm erstellen** übernimmt jedes Rechteck in seiner aktuellen Größe, und **Ansicht zurücksetzen** stellt die automatischen Größen wieder her.
- **Hintergrund** — Wechseln Sie den Leinwandhintergrund zwischen Raster, Punkten und ohne.
- **Exportieren und Vollbild** — Exportieren Sie das Diagramm als **PNG** oder **SVG** oder öffnen Sie es im **Vollbild**.
- **Diagramm erstellen** — Wandeln Sie die aktuelle Ansicht in ein neues, bearbeitbares Diagramm im [Diagramm-Modul](diagrams.md) um. Karten, Beziehungen und die vier Architektur-Ebenen werden nachgebildet, und jede Form bleibt mit ihrer Inventarkarte verknüpft. Auch die Verbindungsführung wird übernommen: Linien behalten die Knicke und Anschlusspunkte, die der Bericht berechnet hat, sodass das Diagramm so aussieht wie der Bericht, statt von Grund auf neu geroutet zu werden. Die Schaltfläche bietet zwei Notationen. Die **Standardnotation** zeichnet Karten und Linien so wie der Bericht. Die **ArchiMate-Notation** zeichnet jede Karte, deren Kartentyp (oder Untertyp) einem ArchiMate®-Element zugeordnet ist, als ArchiMate-4-Form dieses Elements in der Farbe seiner Ebene und jede Linie, deren Beziehungstyp zugeordnet ist, als diese ArchiMate-Beziehung, ohne das Verb; eine Karte oder ein Beziehungstyp ohne Zuordnung behält das Standardaussehen, und die Ebenenbahnen, Kästen und Verbindungen sind in beiden gleich. Die Wahl ist unabhängig von der auf dem Bildschirm gezeigten **Notation**: Beide Ansichten bieten beide Notationen an. Sie werden nach einem Namen gefragt und gelangen anschließend direkt zum neuen Diagramm, das in der gewählten Notation geöffnet wird. Verfügbar für Benutzer, die Diagramme erstellen dürfen. Aus einer Ansicht mit eingeschaltetem **Beziehungen bündeln** wird jeder Kasten im Diagramm zu einem Container mit seinen Karten darin — weiterhin mit dem Inventar verknüpft —, während die Verbindungen zwischen Kästen als Dekoration mit den heutigen Zahlen gezeichnet werden: Sie folgen dem Inventar nicht, lassen sich nicht synchronisieren und werden bei geänderten Beziehungen nicht markiert. Ein Dialog sagt das, bevor Sie nach dem Namen gefragt werden.

![Nach Kartentyp gebündelte Beziehungen](../assets/img/de/13c_abhaengigkeiten_aggregiert.png)

#### ArchiMate-Notation {: #archimate-notation }

![Die Layered Dependency View in ArchiMate-Notation](../assets/img/de/13d_abhaengigkeiten_archimate.png)

Ist im Menü **Ansichtsoptionen** die **Notation** auf **ArchiMate-Notation** gesetzt, zeichnet die Layered Dependency View die Landschaft so wie ein [ArchiMate®-Diagramm](diagrams.md#archimate-notation) – überall dort, wo das Metamodell festlegt, wie:

- **Karten als ArchiMate-Elemente.** Eine Karte, deren Kartentyp – oder Untertyp – im [Metamodell](../admin/metamodel.md#archimate-mapping) einem ArchiMate-Element zugeordnet ist, wird als dieses ArchiMate-4-Element in der Farbe ihrer Ebene gezeichnet: in derselben Form und Farbe, die ein ArchiMate-Diagramm im Diagramm-Modul verwendet. Die Karte behält ihren Namen und die unter **Auf Karte anzeigen** gewählten Textzeilen, zeigt das Symbol des Elements in ihrer oberen rechten Ecke und den Lebenszyklus-Statuspunkt in ihrer oberen linken Ecke (auch in Sprachen mit Schreibrichtung von rechts nach links, da die Form nicht gespiegelt wird) und trägt weder Logo noch Kartentyp-Symbol – die Form sagt, welche Art von Ding die Karte ist. Die Formen behalten ihre hellen Füllungen und dunklen Texte auch im dunklen Design.
- **Zeitleisten-Zustände am Umriss.** Auf der Zeitleiste nimmt der Umriss des Elements selbst die Zustandsfarbe an: durchgezogen für eine Karte, die an der gewählten Marke live geht, lang gestrichelt für eine geplante oder ausgemusterte; eine vorgeschlagene Karte im TurboLens-Architect-Wizard hat einen lang gestrichelten Umriss. Die Abzeichen (*NEU*, *KOMMEND*, *AUSGEMUSTERT*, …) und das Abblenden bleiben wie in der Standardnotation.
- **Beziehungen als ArchiMate-Beziehungen.** Eine Beziehung, deren Beziehungstyp einer ArchiMate-Beziehung zugeordnet ist, wird mit den Linienenden und Strichen dieser Beziehung gezeichnet (Bedienung, Realisierung, Zuordnung, Zugriff, Fluss, Auslösung, …) und zeigt kein Verb; fahren Sie mit der Maus über die Linie, um sie zu lesen, zusammen mit der Flussrichtung der Beziehung, wenn sie eine hat und die Beziehung nicht *Fluss* ist. Die eigenen Striche der Beziehung haben immer Vorrang vor dem **Linienstil** und vor den Strichen einer nicht geltenden Beziehung, sodass sich eine geplante, beendete oder getrennte Beziehung weiterhin an ihrer Farbe und ihrem Verblassen erkennen lässt. Ein Beziehungstyp, der *Fluss* zugeordnet ist, zeigt in die Richtung, in die die eigene Flussrichtung der Beziehung verläuft.
- **Alles andere bleibt, wie es ist.** Ein Karten- oder Beziehungstyp ohne ArchiMate-Zuordnung, die Linien zwischen über- und untergeordneten Karten, die Ebenen-Spuren und, bei eingeschaltetem **Beziehungen bündeln**, die Kästen und gebündelten Verbindungen sehen genau so aus wie in der Standardnotation, Verben eingeschlossen.

Ein Administrator ordnet Kartentypen, Untertypen und Beziehungstypen in der [ArchiMate®-Zuordnung](../admin/metamodel.md#archimate-mapping) des Metamodells zu. **Diagramm erstellen** bietet weiterhin beide Notationen an, ganz gleich, welche auf dem Bildschirm zu sehen ist.

## Kostenbericht { #cost-report }

![Kostenbericht](../assets/img/de/34_bericht_kosten.png)

Der **Kostenbericht** bietet eine finanzielle Analyse Ihrer Technologielandschaft:

- **Treemap-Ansicht** — Verschachtelte Rechtecke, nach Kosten dimensioniert, mit optionaler Gruppierung (z.B. nach Organisation oder Fähigkeit)
- **Balkendiagramm-Ansicht** — Kostenvergleich über Komponenten hinweg
- **Kartentyp** — Wählen Sie, um welchen Kartentyp der Bericht aufgebaut wird (Anwendung, IT-Komponente, Anbieter, …).

Aufgelistet und gezählt werden nur Karten, deren Kosten Sie sehen dürfen. Das ist von Bedeutung, wenn Ihrer Rolle **Anzeigen** für einen Kartentyp verweigert ist und eine Stakeholder-Rolle einzelne Karten davon öffnet: Eine Karte, deren Kosten diese Rolle nicht anzeigt, fehlt in der Liste, in den Gruppen und in den Summen.

### Geschäftsjahr

Kosten sind jährlich, daher zeigt der Bericht sie für **das aktuelle Geschäftsjahr** — ein Chip in der Werkzeugleiste nennt es, zum Beispiel **Aktuelles Geschäftsjahr: GJ 2026** (oder *GJ 2025–2026*, wenn Ihr Geschäftsjahr nicht im Januar beginnt). Die Jahreskosten einer Karte zählen **in voller Höhe**, wenn das aktuelle Geschäftsjahr zwischen dem liegt, in dem die Karte **Aktiv** wird, und dem, in das ihr **End of Life** fällt, beide eingeschlossen. Nichts wird anteilig verrechnet: Eine Anwendung, die im November ausläuft, trägt in diesem Jahr noch ihre vollen Jahreskosten. Eine Karte, deren End of Life in einem früheren Geschäftsjahr lag, zählt nicht mit.

Fehlende Lebenszyklusdaten werden wie in den Zeitreise-Berichten gelesen:

- **Kein Aktiv-Datum, aber ein Planungs- oder Einführungsdatum** — die Karte ist noch geplant und zählt nicht.
- **Kein End-of-Life-Datum** — die Karte zählt ab dem Jahr, in dem sie aktiv wird.
- **Überhaupt keine Lebenszyklusdaten** — die Karte zählt.

Die Regel gilt für alles auf der Seite — die Summen, die Treemap, die Tabelle, **Kostenquellen**-Aggregationen (eine ausgelaufene IT-Komponente zählt nicht mehr zur Summe ihrer Anwendung) und Drilldowns —, und das Geschäftsjahr wird im Berichtskopf gedruckt. Eine Auswahl anderer Jahre gibt es nicht: Eine Karte trägt einen einzigen Jahreswert, und echte Kosten ändern sich von Jahr zu Jahr, sodass dieselbe Zahl für ein anderes Jahr in die Irre führen würde. In welchem Monat das Geschäftsjahr beginnt, legt ein Administrator unter [Einstellungen → Allgemein](../admin/settings.md) fest.

**Initiativen mit PPM-Budget- oder Kostenpositionen.** Die Felder **Budget** und **Ist-Kosten** einer Initiative enthalten die Summe ihrer [PPM](ppm.md)-Positionen über alle Geschäftsjahre, daher liest der Bericht sie nicht als Kosten eines einzelnen Jahres. Hat eine Initiative Budgetpositionen, zählt ihr Budget nur mit den Positionen des aktuellen Geschäftsjahres; hat sie Kostenpositionen, zählen ihre Ist-Kosten nur mit den im aktuellen Geschäftsjahr datierten Positionen. Eine Kostenposition ohne Datum gehört zu keinem Geschäftsjahr und bleibt unberücksichtigt. Die Regel gilt überall, wo das Feld gelesen wird — bei der Initiative selbst, bei einer **Kostenquelle**-Aggregation auf Geschäftsfähigkeiten oder Anwendungen und bei **Gleichmäßig aufteilen**, das den Wert des Jahres teilt. Fallen einige ihrer Positionen in andere Geschäftsjahre, ergänzen die Tabelle und der Treemap-Tooltip einen Hinweis — *Aus PPM-Positionen · zählt nur GJ 2026 · … über alle Jahre* — mit dem Jahr und der Summe aller ihrer Positionen über alle Jahre; bei **Gleichmäßig aufteilen** in einer Detailansicht wird diese Summe genauso aufgeteilt wie der Wert des Jahres. Eine Initiative ohne Positionen dieser Art zählt den auf der Karte gespeicherten Wert unverändert. Ist das PPM-Modul aktiv und wurde der Wert auf der Karte eingetippt, weist ein anderer Hinweis darauf hin: Es ist ein Wert über alle Jahre, der in voller Höhe zählt, und das Hinzufügen von PPM-Positionen würde ihn pro Geschäftsjahr zählen. Ein Wert, den ein berechnetes Feld schreibt, erhält keinen Hinweis und wird unverändert übernommen — er kann bereits der Wert des Jahres sein, zum Beispiel bei einer Formel über `ppm.byYear` (siehe [Berechnungen](../admin/calculations.md)). Bei aktivem PPM-Modul heißen die beiden Felder in den Auswahllisten **Kostenfeld** und **Kostenquelle** **Budget (PPM)** und **Ist-Kosten (PPM)**. Jedes Hilfesymbol und jeder Hinweis auf der Seite öffnet sich per Tipp ebenso wie beim Überfahren, und ein Tipp auf einen Hinweis neben dem Namen einer Karte öffnet die Karte nicht. Die Karte selbst zeigt weiterhin diese Summe über alle Jahre. Die Lebenszyklusregel oben entscheidet weiterhin, ob eine Initiative überhaupt zählt.

### Kostenquelle

Sobald der gewählte Kartentyp mindestens eine Beziehung zu einem Typ besitzt, der ein Kostenfeld trägt, erscheint neben **Kartentyp** ein **Kostenquelle**-Auswahlfeld. Damit legen Sie fest, woher die Zahlen stammen:

- **Direkt (dieser Kartentyp)** — Standard; summiert das Kostenfeld auf den angezeigten Karten selbst. Verwenden Sie dies, wenn Sie *Anwendungen* oder *IT-Komponenten* unmittelbar betrachten möchten.
- **Aus verknüpften Karten aggregieren** — Wählen Sie einen oder mehrere Einträge der Form `Typ · Feld` (z. B. `Anwendung · Jährliche Gesamtkosten`, `IT-Komponente · Jährliche Gesamtkosten`). Der Wert pro Primärkarte ergibt sich dann als Summe dieses Feldes über alle verknüpften Karten.

Das Auswahlfeld ist eine **Mehrfachauswahl**, sodass eine einzige Auswertung mehrere verknüpfte Typen kombinieren kann. Beispiel: Beim Anbieter **Microsoft** zeigen `Anwendung · Jährliche Gesamtkosten` und `IT-Komponente · Jährliche Gesamtkosten` zusammen das Gesamtbild des Anbieters — Teams, M365, Azure und weitere von Microsoft bereitgestellte Komponenten — als eine einzige Zahl.

#### Zuordnung: Vollständig oder Gleichmäßig aufteilen

Innerhalb eines Rechtecks wird nichts doppelt gezählt:

- Jeder Eintrag ist ein eindeutiges Paar aus `(Zieltyp, Kostenfeld)` — die Liste bietet jedes Paar genau einmal an, auch wenn mehrere Beziehungstypen denselben Zieltyp erreichen.
- Innerhalb eines Paares trägt eine Karte, die über mehrere Beziehungstypen verknüpft ist, ihre Kosten dennoch nur einmal bei.

Über Rechtecke hinweg kann eine verknüpfte Karte mit mehreren der angezeigten Karten verknüpft sein — eine Initiative, die zwei Fähigkeiten verbessert, eine IT-Komponente, die drei Anwendungen dient. Das Auswahlfeld **Zuordnung** neben der Kostenquellen-Auswahl legt fest, wie eine solche Karte gezählt wird:

- **Vollständig** (Standard) — die gesamten Kosten der verknüpften Karte zählen bei jeder angezeigten Karte, mit der sie verknüpft ist. Das ist eine Wirkungsansicht: Jedes Rechteck zeigt, wie viel Geld an dieser Karte hängt. Die Kennzahl **Gesamtkosten** zählt dennoch jede verknüpfte Karte nur einmal und ist daher nicht die Summe der Rechtecke; eine Beschriftung darunter weist darauf hin. Ein Rechteck, dessen Quellen mit anderen Karten geteilt werden, nennt deren Anzahl in seinem Tooltip, und die Tabelle markiert es mit einem Link-Symbol.
- **Gleichmäßig aufteilen** — die Kosten der verknüpften Karte werden durch die Anzahl der in Betrieb befindlichen Karten des angezeigten Typs geteilt, mit denen sie verknüpft ist. Eine Initiative über 50.000, die zwei Fähigkeiten verbessert, trägt zu jeder 25.000 bei, sodass die Rechtecke zusammen die Summe ergeben.

Der Anteil ist eine Eigenschaft der Landschaft, nicht der Ansicht: Wenn Sie den Bericht auf wenige Karten eingrenzen oder in ein Rechteck hineinzoomen, ändert er sich nicht. Karten, die Sie nicht sehen dürfen, zählen nie mit — weder als Kostenquelle noch bei der Anzahl, durch die Kosten geteilt werden. Die Auswahl wird mit dem Bericht gespeichert.

Ein kleines **Hilfesymbol (?)** neben dem Auswahlfeld erklärt beim Überfahren mit der Maus die beiden Zuordnungsoptionen.

Die Optionsliste wird aus Ihrem Metamodell erzeugt — Beziehungstypen und Kostenfelder werden zur Laufzeit ermittelt, sodass jeder neu angelegte benutzerdefinierte Kartentyp oder jede neue Beziehung automatisch zu einer gültigen Kostenquelle wird.

### In ein Rechteck hineinzoomen

Sobald mindestens eine Kostenquelle aktiv ist, sind die Treemap-Rechtecke **anklickbar**. Ein Klick ersetzt das Diagramm durch die Aufschlüsselung der Kosten dieses Rechtecks — die zugeordneten Karten, die zu seiner Aufrollung beigetragen haben, dimensioniert nach ihren direkten Kosten. Über dem Diagramm erscheint ein Breadcrumb, z. B. **Alle Anwendungen › NexaCore ERP**; klicken Sie auf ein beliebiges Segment, um nach oben zurückzunavigieren.

- **Eine Kostenquelle aktiv** — der Drilldown zeigt eine Treemap der verknüpften Karten (z. B. zeigt ein Klick auf *NexaCore ERP* mit angehakter `IT-Komponente · Jährliche Gesamtkosten` die mit NexaCore ERP verknüpften IT-Komponenten, dimensioniert nach ihren Jahreskosten).
- **Mehrere Kostenquellen aktiv** — der Drilldown zeigt **eine Treemap pro Quelle nebeneinander** (eine Spalte auf schmalen Anzeigen, zwei auf breiten). Jedes Panel hat seine eigene Überschrift, seinen eigenen Gesamtbetrag und seinen eigenen `% des Gesamtwerts` im Tooltip — so behalten unterschiedliche Kartentypen ihre eigene Skala, anstatt in ein einziges Diagramm gequetscht zu werden.

Bei **Gleichmäßig aufteilen** zeigen die Karten im Drilldown ihren Anteil an dem Rechteck, auf das Sie geklickt haben, sodass die Panel-Summe den Kosten dieses Rechtecks entspricht.

Die Kostenquellen-Auswahl und andere Filter bleiben beim Drilldown erhalten, und die Drilldown-Ebene ist Teil der gespeicherten Berichtskonfiguration — wer einen Bericht im hineingezoomten Zustand speichert, öffnet ihn direkt auf dieser Ebene wieder. Wenn **keine** Kostenquelle aktiv ist, öffnet ein Klick auf ein Rechteck stattdessen das Karten-Seitenpanel (es gibt nichts aufzuschlüsseln).

**Auf bestimmte Karten eingrenzen** — Der Chip neben der Kartentyp-Auswahl öffnet eine Auswahl: Wählen Sie eine oder mehrere Karten, und Treemap, Summen und Tabelle zeigen nur diese und alles darunter. Während Sie in ein Rechteck hineingezoomt haben, wird der Chip ausgeblendet, da eine Detailansicht bereits zu einem anderen Kartentyp gewechselt ist; verlassen Sie sie, ist die Eingrenzung weiterhin aktiv.

## Matrixbericht

![Matrixbericht](../assets/img/de/35_bericht_matrix.png)

Der **Matrixbericht** erstellt ein **Kreuzreferenzraster** zwischen zwei Kartentypen. Zum Beispiel:

- **Zeilen** — Anwendungen
- **Spalten** — Geschäftsfähigkeiten
- **Zellen** — Zeigen an, ob eine Beziehung besteht (und wie viele)

Dies ist nützlich zur Identifizierung von Abdeckungslücken (Fähigkeiten ohne unterstützende Anwendungen) oder Redundanzen (Fähigkeiten, die von zu vielen Anwendungen unterstützt werden).

Verwenden Sie den Schalter **Nicht verknüpfte Karten ausblenden**, um Zeilen und Spalten für Karten ohne Beziehungen auszublenden, sodass nur Karten angezeigt werden, die an mindestens einer Beziehung beteiligt sind. Die vollständige Ansicht mit allen Karten bleibt die Standardeinstellung.

### Was eine Zelle zeigt

Die Steuerung **Zellenanzeige** bietet vier Optionen:

- **Vorhanden (Punkt)** — ein Punkt überall dort, wo eine Beziehung besteht.
- **Anzahl (Heatmap)** — wie viele Beziehungen es gibt, nach Dichte eingefärbt.
- **Werte (Kürzel)** — ein farbcodierter Buchstabe je Beziehungswert, mit einer Legende über dem Raster. Am besten für große Matrizen.
- **Werte (Beschriftungen)** — die Wertenamen vollständig. Die Spalten werden breiter, daher eignet sich das für kleinere Matrizen.

Buchstaben und Namen stammen aus den Attributen, die Ihre Beziehungstypen deklarieren, in Ihrer eigenen Sprache. Eine CRUD-Beziehung liest sich als `C R U D`; eine Eigentumsbeziehung zeigt ihre eigenen Werte. Fügen Sie im [Metamodell](../admin/metamodel.md) einem Beziehungstyp einen Wert hinzu, erscheint er hier ohne weitere Einrichtung. Eine eingeklappte Gruppenzelle zeigt immer eine Anzahl, da sie viele verschiedene Werte umfassen kann — klappen Sie eine Ebene aus, um sie zu sehen.

Eine Karte mit untergeordneten Elementen kann auch eigene Beziehungen haben. In diesem Fall erhält sie direkt unter ihrer Gruppenüberschrift eine eigene Zeile (bzw. Spalte) mit der Beschriftung **(selbst)**, damit diese Beziehungen einen Platz haben und nicht zwischen der übergeordneten Karte und ihren untergeordneten Elementen verloren gehen. Klappen Sie die Ebene ein, werden sie zusammen mit denen der untergeordneten Elemente in der Gruppenzelle gezählt.

### Nach Beziehung filtern

Die Filterleiste über dem Raster grenzt die Matrix auf die Beziehungen ein, die Sie interessieren:

- **Beziehungstyp** — wenn die beiden Kartentypen in beide Richtungen verbunden sind.
- **Richtung** — ob die Zeilenkarte Quelle oder Ziel der Beziehung ist.
- **Werte** — ein Filter je Attribut, das die Beziehungstypen deklarieren, einschließlich «(leer)» für Beziehungen, bei denen der Wert nie gesetzt wurde.

Beim Filtern leeren sich die Zellen der Karten, die nicht mehr passen; der Schalter **Nicht passende Karten ausblenden** lässt dann nur die passenden übrig. Einige Beispiele:

- Anwendung × Datenobjekt, gefiltert auf *Anlegen* — welche Anwendungen das führende System für ein Datenobjekt sind.
- Anwendung × Schnittstelle, nach Richtung gefiltert — wer eine Schnittstelle bereitstellt und wer sie konsumiert.
- Organisation × Anwendung, gefiltert auf *Eigentümer* — die Eigentümerlandkarte, ohne dass die Nutzer sie überladen.

### Abdeckungslücken finden

Zwei Kacheln zählen die Karten je Achse, die überhaupt keine Beziehung haben. **Nur Lücken anzeigen** reduziert das Raster auf genau diese — die Fähigkeiten, die niemand unterstützt, die Datenobjekte, die niemand pflegt.

### Sich in einer großen Matrix zurechtfinden

**Zeile suchen** und **Spalte suchen** filtern die Achsen nach Namen; ein übergeordnetes Element bleibt sichtbar, wenn eines seiner untergeordneten Elemente passt. Die Tauschschaltfläche in der Titelleiste vertauscht die beiden Achsen.

### Exportieren

Der Excel-Export erzeugt zwei Blätter: das Raster wie auf dem Bildschirm und eine Zeile je Beziehung mit ihren Werten in Spalten — das Blatt zum Pivotieren. Der PowerPoint-Export erfasst das Bild.

**Beide Achsen eingrenzen** — Jede Achse hat ihren eigenen Chip neben ihrer Typ-Auswahl, sodass Sie *diese Fähigkeiten × diese Anwendungen* abfragen können. Die Kennzahlen über dem Raster folgen der Eingrenzung, sodass die Zahlen immer das Gezeigte beschreiben. Ein Wechsel des Kartentyps einer Achse löscht deren Eingrenzung; beim Transponieren tauschen die beiden Eingrenzungen mit den Achsen.

## Datenqualitätsbericht { #data-quality-report }

![Datenqualitätsbericht](../assets/img/de/33_bericht_datenqualitaet.png)

Der **Datenqualitätsbericht** ist ein **Vollständigkeits-Dashboard**, das zeigt, wie gut Ihre Architekturdaten ausgefüllt sind. Basierend auf den Wichtigkeiten, die in der Registerkarte **Datenqualität** jedes Kartentyps konfiguriert sind (jedes Feld sowie die integrierten Faktoren Beschreibung, Lebenszyklus, Pflichtbeziehungen, Pflicht-Tags und Stakeholder):

- **Gesamtbewertung** — Durchschnittliche Datenqualität über alle Karten
- **Nach Typ** — Aufschlüsselung, die zeigt, welche Kartentypen die beste/schlechteste Vollständigkeit haben
- **Einzelne Karten** — Liste der Karten mit der niedrigsten Datenqualität, priorisiert zur Verbesserung

Karten mit einem leeren **Pflichtfeld** oder erforderlichen integrierten Attribut oder einer erforderlichen Stakeholder-Rolle, die niemand innehat, erhalten immer **0 %** — die gewichtete Berechnung greift erst wieder, wenn alle erforderlichen Angaben ausgefüllt sind — die Liste der schlechtesten Werte zeigt also genau die Karten, deren Pflichtangaben noch fehlen.

### In eine Zahl hineinnavigieren

Jede Kennzahl im Bericht ist ein Einstiegspunkt, nicht nur eine Anzeige:

- **Klicken Sie auf ein Balkensegment** in *Vollständigkeit nach Typ* — rechts öffnet sich ein Panel mit den Karten dieses Typs in diesem Band (Vollständig, Teilweise oder Minimal).
- **Klicken Sie auf einen Balken** in *Durchschnittliche Vollständigkeit nach Typ* oder auf eine Zeile in der Tabellenansicht, um alle Karten dieses Typs aufzulisten.
- **Klicken Sie auf die Kachel Verwaist oder Veraltet**, um die Karten hinter dieser Zahl aufzulisten.

Klicken Sie im Panel auf eine Karte, um deren Detailbereich zu öffnen, oder auf **In Inventar anzeigen**, um im [Inventar](inventory.md) weiterzuarbeiten — dieses erscheint nach Datenqualität gruppiert, mit dem angeklickten Band aufgeklappt und den übrigen daneben eingeklappt, sodass Sie sofort mit der Korrektur beginnen können. Die Panels Verwaist und Veraltet führen in den passenden Inventarfilter — über alle Kartentypen hinweg.

Den Abschluss bildet das Diagramm **End-of-Life-Abdeckung**: für Anwendungen und IT-Komponenten, wie viele ein von endoflife.date verknüpftes, ein von Hand erfasstes oder gar kein Lebensende haben. Klicken Sie auf ein Segment, um die dahinterliegenden Karten aufzulisten; aus dem Panel **Nicht erfasst** öffnet **In Inventar anzeigen** genau diese Komponenten im [Inventar](inventory.md), wo Sie sie über den Filter **Lebensende** abarbeiten.

## End-of-Life-Bericht (EOL)

![End-of-Life-Bericht](../assets/img/de/32_bericht_eol.png)

Der **EOL-Bericht** zeigt den Supportstatus von Technologieprodukten, die über die Funktion [EOL-Administration](../admin/eol.md) verknüpft sind:

- **Statusverteilung** — Wie viele Produkte Unterstützt, EOL nähert sich oder Lebensende sind
- **Zeitleiste** — Wann Produkte den Support verlieren werden
- **Risikopriorisierung** — Fokus auf geschäftskritische Komponenten, die sich dem EOL nähern
- **Quelle** — Jeder Eintrag stammt von endoflife.date, aus einem Ihrer [eigenen EOL-Produkte](../admin/eol.md) (gekennzeichnet als **Eigenes Produkt**) oder aus einem von Hand eingetragenen End-of-Life-Datum (gekennzeichnet als **Manuell**). Der Filter **Quelle** schränkt den Bericht auf eine davon ein.
- **Keine EOL-Daten** — Karten eines Typs, der das Lebensende verfolgt (Anwendungen und IT-Komponenten, sofern ein Administrator das nicht [geändert](../admin/eol.md#lebensende-bei-anderen-kartentypen) hat), die weder mit endoflife.date (oder einem eigenen EOL-Produkt) verknüpft sind noch ein eigenes Lebensende-Datum haben. Sie erscheinen mit dem Status **Keine EOL-Daten**; ein Klick auf die gleichnamige Kachel zeigt nur diese, ein zweiter Klick blendet die übrigen wieder ein. Ein von Hand im Lebenszyklus gepflegtes Datum zählt als erfasst, sodass eine bereits bewertete Komponente hier nicht erneut auftaucht.

## Gespeicherte Berichte

![Galerie gespeicherter Berichte](../assets/img/de/36_gespeicherte_berichte.png)

Speichern Sie jede Berichtskonfiguration für schnellen späteren Zugriff. Gespeicherte Berichte enthalten eine Miniaturvorschau und können in der gesamten Organisation geteilt werden.

## Berichte exportieren

Jeder Bericht unterstützt **Als Excel exportieren (.xlsx)** und **Als PowerPoint exportieren (.pptx)** über das **⋮**-Menü in der Titelleiste (neben Drucken und Link kopieren); der [Initiativbericht](ppm.md#initiative-report) bietet nur PowerPoint.

- **Excel** — Erzeugt ein Arbeitsblatt pro aktuell angezeigter Datentabelle, mit automatisch dimensionierten Spalten sowie erhaltener Währungs- und Zahlenformatierung. Wechseln Sie vor dem Export zur **Tabellenansicht**, um die zugrunde liegenden Zeilen zu erfassen.
- **PowerPoint** — Erstellt eine Präsentation, deren erste Folie Berichtstitel, Erstellungszeitpunkt, aktiven Filterüberblick und das Live-Diagramm in Präsentationsqualität kombiniert. Bei Berichten mit langen Diagrammen (etwa Portfoliobericht, Fähigkeitskarte, Lebenszyklus-Bericht und Datenqualitätsbericht) wird ein Diagramm, das nicht auf eine Folie passt, auf weiteren Folien fortgesetzt, zwischen Zeilen aufgeteilt; die Datentabellen selbst gehen in den Excel-Export.

Während ein Export erstellt wird, zeigt die **⋮**-Schaltfläche einen Ladeindikator; schlägt er fehl, weist eine Meldung darauf hin, und Sie können es erneut versuchen.

Beim Export aktive Filter- und Gruppierungseinstellungen werden auf der Titelfolie bzw. in der Kopfzeile festgehalten, sodass Exporte selbsterklärend bleiben.

## Prozesskarte

Die **Prozesskarte** visualisiert die Geschäftsprozesslandschaft der Organisation als strukturierte Karte und zeigt Prozesskategorien (Management, Kern, Unterstützung) und ihre hierarchischen Beziehungen.

**Auf bestimmte Prozesse eingrenzen** — Der Chip neben *Anzeigetiefe* öffnet eine Auswahl: Wählen Sie einen oder mehrere Prozesse, und die Karte zeigt nur diese und alles darunter. Teilprozesse werden automatisch einbezogen, und die **Anzeigetiefe** zählt ab Ihrer Auswahl. Das Hineinzoomen per Klick funktioniert weiterhin — nun innerhalb der Eingrenzung. Dies ist ein anderes Bedienelement als die Zeile **Bereich** darunter, die nach verknüpfter Organisation oder Geschäftskontext filtert.
