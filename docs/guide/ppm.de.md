# Projektportfoliomanagement (PPM)

Das **PPM**-Modul bietet eine vollständige Lösung für das Projektportfoliomanagement zur Verfolgung von Initiativen, Budgets, Risiken, Aufgaben und Zeitplänen. Es integriert sich direkt mit dem Kartentyp Initiative, um jedes Projekt mit Statusberichten, Kostenverfolgung und Gantt-Visualisierung anzureichern.

!!! note
    Das PPM-Modul kann von einem Administrator in den [Einstellungen](../admin/settings.md) aktiviert oder deaktiviert werden. Wenn deaktiviert, sind PPM-Navigation und -Funktionen ausgeblendet.

!!! tip
    Der Plan eines Projekts (Arbeitspakete, Meilensteine, Aufgaben und Abhängigkeiten, mit ihren externen Referenzen), Statusberichte, Risiken und Aufgabenkommentare lassen sich auch über den [MCP-Server](../admin/mcp.md#available-capabilities) von einem KI-Assistenten lesen und pflegen, mit denselben Berechtigungen `ppm.view` / `ppm.manage`. Jede Änderung wird zuerst als Vorschau gezeigt; Arbeitspakete, Aufgaben, Berichte und Risiken werden nur hier gelöscht.

## Portfolio-Dashboard

![PPM Portfolio-Dashboard](../assets/img/de/40_ppm_portfolio.png)

Das **Portfolio-Dashboard** ist der Haupteinstiegspunkt für PPM. Es bietet:

- **KPI-Leiste** — Die Anzahl der Initiativen, ihr Gesamtbudget (sofern Ihnen Kosten angezeigt werden) und wie viele beim Zeitplan Im Plan, Gefährdet oder Nicht im Plan sind. Die Werte folgen dem Portfolio: Die Suche, die Subtyp-Auswahl und der Abschnitt **Filter** grenzen sie auf die Initiativen ein, die Sie gerade betrachten
- **Gantt-Übersicht** — Zeitbalken mit Start- und Enddaten jeder Initiative und RAG-Gesundheitsindikatoren

### Gruppierung und Filterung

Verwenden Sie die Symbolleiste, um:

- **Gruppieren nach** jedem verknüpften Kartentyp (z. B. Organisation, Plattform). Eine Initiative, die mit mehreren Karten dieses Typs verknüpft ist – etwa zwei Anwendungen –, wird in jeder ihrer Gruppen aufgeführt und zählt in den Summen jeder Gruppe mit; die KPI-Leiste zählt sie weiterhin nur einmal
- **Gruppieren nach** einem Untertyp der Initiative (z. B. Programm), aufgeführt in einem zweiten Abschnitt desselben Menüs, um jedes Programm mit allen Initiativen darunter zu sehen (siehe unten)
- **Filtern nach Subtyp** (Idee, Programm, Projekt, Epic)
- **Suchen** nach Initiativname
- **Hierarchie anzeigen** – die Initiativen jeder Gruppe unter ihrer übergeordneten Initiative einrücken (siehe unten)
- **Nach Untertyp untergliedern** – jede Gruppe nach Untertyp aufteilen (siehe unten)

Diese Einstellungen bleiben in der URL erhalten, sodass eine Seitenaktualisierung Ihre aktuelle Ansicht beibehält und ein geteilter Link dasselbe Portfolio öffnet. Das Portfolio merkt sich außerdem seine Suche, Gruppierung, den Subtyp, die Hierarchie-Einstellungen und die Filter in Ihrem Browser und stellt sie wieder her, wenn Sie zurückkehren – über das PPM-Menü oder mit dem Zurück-Pfeil, nachdem Sie eine Initiative geöffnet haben. Ein Link mit eigenen Einstellungen öffnet sich mit diesen, und sie werden zu den gemerkten Einstellungen. Das Symbol **Auf Standard zurücksetzen** in der Titelleiste setzt das Portfolio auf seine Standardwerte zurück.

#### Der Abschnitt Filter

Unter der Symbolleiste befindet sich der Abschnitt **Filter**, beim ersten Öffnen des Portfolios eingeklappt, damit das Portfolio im Blick bleibt, und danach so, wie Sie ihn zuletzt verlassen haben; solange er eingeklappt ist, zeigt ein Chip in seiner Kopfzeile, wie viele Filter aktiv sind. Klappen Sie ihn auf, um das Portfolio mit denselben Filtern wie in den Berichten einzugrenzen:

- **Verknüpfte Karten** — behält die Initiativen, die mit den ausgewählten Karten verknüpft sind, zum Beispiel mit einer Organisation oder einer Anwendung. **Unterkarten einbeziehen** behält auch die Initiativen, die mit den Karten unterhalb einer ausgewählten Karte in deren Hierarchie verknüpft sind
- **Tags** — behält die Initiativen, die die ausgewählten Tags tragen
- **Felder** — behält die Initiativen, deren eigene Felder (die Attribute des Kartentyps Initiative) den ausgewählten Werten entsprechen Felder eines Abschnitts, den ein Administrator als **Aus Filtern ausgeblendet** markiert hat, werden nicht angezeigt, doch der Chip **Filter hinzufügen** am Ende der Zeile listet sie auf, durchsuchbar nach Feld- oder Abschnittsname; ein ergänztes Feld hat eine Schaltfläche **×**, die es samt seinen Werten entfernt. **Filter hinzufügen** bietet auch Text-, Zahlen- und Datumsfelder – ein Code, der einen Text enthält, ein Budget zwischen zwei Beträgen, einen Datumsbereich – sowie Kostenfelder für Personen, die Kosten sehen dürfen (siehe [Felder zum Filtern hinzufügen](reports.md#add-filter))
- **Stakeholder** — behält die Initiativen, bei denen eine Stakeholder-Rolle von einer der ausgewählten Personen besetzt ist (ein Auswahlfeld pro Rolle; **(leer)** behält die Initiativen, bei denen niemand die Rolle innehat). Der Filter wird nur Personen angezeigt, die sehen dürfen, wer einer Karte zugewiesen ist, und liest die heutigen Zuweisungen (siehe [Nach Stakeholdern filtern](reports.md#stakeholder-filter)). Ein Portfolio-Link mit einem Stakeholder-Filter zeigt Lesern ohne diese Berechtigung alle Initiativen: Der Filter wird für sie ignoriert

Aktive Filter bleiben in der URL erhalten und werden mit dem Rest des Portfolios gemerkt, sodass ein geteilter Link dasselbe Portfolio öffnet, und sie werden in der Parameterzeile eines Ausdrucks oder Exports aufgeführt. Die ergänzten Felder reisen im Link mit und werden ebenfalls gemerkt. **Alle löschen** leert die Werte im Abschnitt Filter, behält die ergänzten Felder und lässt den Rest der Symbolleiste unverändert; **Auf Standard zurücksetzen** entfernt auch die ergänzten Felder.

#### Die Initiativhierarchie anzeigen

Wenn einige Initiativen im Portfolio eine übergeordnete Initiative haben, die ebenfalls im Portfolio steht, bietet die Symbolleiste **Hierarchie anzeigen** an. Eingeschaltet listet jede Gruppe ihre Initiativen als Baum: Eine untergeordnete Initiative steht eingerückt unter ihrer übergeordneten, der Pfeil vor dem Namen einer übergeordneten Initiative klappt ihren Teilbaum ein oder aus, und jede Zeile zeigt ihren Untertyp, sodass die Rolle jeder Ebene (zum Beispiel Programm → Projekt → Epic) sichtbar bleibt. **Anzeigetiefe** begrenzt den Baum auf seine ersten Ebenen (*Ebene 1*, *Ebene 2*, … oder *Alle Ebenen*).

Die Gruppierung bleibt vorrangig: Die Hierarchie wird **innerhalb jeder Gruppe** aufgebaut, sodass eine Initiative, deren übergeordnete Initiative zu einer anderen Gruppe gehört, in ihrer eigenen Gruppe als Zeile der obersten Ebene erscheint. Die Filter wirken zuerst, und der Baum zeigt, was übrig bleibt: Schließen die Suche oder der Untertypfilter eine übergeordnete Initiative aus, rücken ihre untergeordneten Initiativen auf die oberste Ebene, statt dass die übergeordnete als Kontext erhalten bleibt.

![PPM-Portfolio mit angezeigter Hierarchie](../assets/img/de/101_ppm_portfolio_hierarchie.png)

#### Nach Untertyp untergliedern

**Nach Untertyp untergliedern** teilt jede Gruppe in eine Untergruppe je Untertyp auf, in der Reihenfolge, in der die Untertypen am Typ Initiative definiert sind; Initiativen ohne Untertyp stehen zuletzt. Jede Untergruppe hat eine eigene Überschrift, lässt sich einzeln einklappen und hat eine eigene Summenzeile; die Summen der Gruppe umfassen weiterhin alle ihre Initiativen. Solange die Hierarchie angezeigt wird, ist der Schalter nicht verfügbar, da der Baum bereits alle Untertypen umfasst.

#### Nach einem Untertyp der Initiative gruppieren

Das Menü **Gruppieren nach** hat zwei Abschnitte: **Verknüpfte Kartentypen** und **Initiative-Subtypen**, die auf dem Typ Initiative definierten Untertypen. Wählen Sie einen Untertyp — etwa **Programm** —, zeigt das Board eine Gruppe je Programm-Initiative. Das Programm benennt seine Gruppe und ist **nur deren Kopfzeile, nie eine Zeile**; die Gruppe enthält **jede Initiative darunter, auf jeder Ebene** und gleich welchen Untertyps, sodass ein Programm unter einem anderen Programm eine Zeile in der Gruppe des obersten Programms ist.

Die Schlusszeile der Gruppe ersetzt die Summenzeile: Sie trägt den Namen des Untertyps und zeigt das **eigene** Budget, die eigenen Ist-Kosten und Termine des Programms oder — wo es keine eigenen hat — die aus den Initiativen darunter **abgeleiteten** Werte, umrandet, gestrichelt und kursiv dargestellt wie unter *Werte auf übergeordnete Initiativen aufsummieren* beschrieben. Initiativen ohne Programm darüber stehen unter **Nicht gruppiert**. Eine Initiative dazwischen, die Sie nicht sehen dürfen, die archiviert ist oder die ein Portal nicht veröffentlicht, **unterbricht die Kette**: Was darunter liegt, wird nicht mehr dem Programm darüber zugeordnet. **Hierarchie anzeigen** erscheint nur, wenn unterhalb der direkten Kinder eines Programms etwas verschachtelt ist, und der Untertyp-Filter bietet den gruppierenden Untertyp nicht an, weil dessen Initiativen Kopfzeilen und keine Zeilen sind.

#### Werte auf übergeordnete Initiativen aufsummieren

Jede Initiative zeigt ihre eigenen Werte, sobald sie welche hat: Die CapEx- und OpEx-Balken einer übergeordneten Initiative umfassen die auf ihr selbst erfassten Budget- und Kostenzeilen, ihr Gantt-Balken ihr eigenes Start- und Enddatum. Eine übergeordnete Initiative **ohne eigene Budgetzeilen** zeigt stattdessen das Budget der Initiativen darunter, eine **ohne eigene Kostenzeilen** deren Ist-Kosten; in beiden Fällen wird der Balken **umrandet** mit kursiven Werten gezeichnet, und sein Tooltip nennt, welche Hälfte von darunter stammt. Eine ohne **Start- und ohne Enddatum** erstreckt sich vom frühesten Start bis zum spätesten Ende darunter, als **gestrichelter** Balken mit kursiven Quartalen. Ein Tooltip nennt jeweils, wie viele Initiativen erfasst sind. Die drei Regeln gelten unabhängig voneinander – ein Programm, das das Budget hält, während seine Projekte die Ausgaben erfassen, zeigt sein eigenes Budget gegen deren Ist-Kosten, und ein Programm kann eigene Termine haben und trotzdem die Kosten seiner Projekte zeigen –, und schon eine Budgetzeile, eine Kostenzeile oder ein Datum auf der übergeordneten Initiative schaltet diesen Teil auf ihre eigenen Werte zurück. Es zählen nur die Initiativen, die Sie sehen dürfen, und auf einem Portal nur die, die das Portal veröffentlicht. Die Gruppensummen und die KPI-Leiste addieren weiterhin nur erfasste Zeilen, sodass jeder Wert genau einmal zählt.

Die abgeleiteten Werte gibt es nur auf dem PPM-Board und auf den Reitern **Übersicht** und **Budget & Kosten** der Initiative selbst. Um eine aufsummierte Summe ins Inventar, in Berichte oder in ein Portal zu bringen, legen Sie ein berechnetes Feld an, das das eigene Budget jeder Ebene zu den Summen ihrer untergeordneten Initiativen addiert – siehe [PPM-Werte entlang der Initiativhierarchie aufsummieren](../admin/calculations.md#rolling-ppm-figures-up-the-initiative-hierarchy). Eine PPM-Änderung an einer untergeordneten Initiative führt die Berechnungen aller darüberliegenden Initiativen erneut aus, sodass sich die Summe der übergeordneten sofort aktualisiert.

### Drucken und Exportieren

Das Portfolio bietet dieselben Aktionen in der Titelleiste wie die Berichte:

- **Drucken / Als PDF speichern** — Das Druckersymbol druckt das Portfolio so, wie es auf dem Bildschirm aussieht. Die Registerkartenleiste, die Filterleiste und Hover-Popovers werden ausgeblendet, die aktive Gruppierung, der Subtyp, die Suche und die Filter des Abschnitts Filter erscheinen als kompakte Parameterzeile, und das Zeitplanraster wird nicht mehr beschnitten, sodass alle Spalten auf die Seite passen. Sind die Hierarchie oder die Untergliederung eingeschaltet, nennt die Parameterzeile auch diese, mit der Anzeigetiefe.
- **Export nach PowerPoint (.pptx)** — über das **⋮**-Menü. Die erste Folie enthält Titel, Erstellungszeitstempel und die aktiven Filter zusammen mit dem Portfolio in Präsentationsqualität; lange Portfolios werden auf weiteren Folien fortgesetzt und nur zwischen Initiativen getrennt — nie mitten in einer Zeile, einer Gruppenüberschrift oder einer Summenzeile.
- **Export nach Excel (.xlsx)** — ebenfalls über das **⋮**-Menü. Eine Zeile je Initiative mit Gruppe, Subtyp, Projektleitung, Start- und Enddatum, den drei Gesundheitsbewertungen, CapEx/OpEx geplant und tatsächlich sowie dem Datum des letzten Statusberichts. Die Zeilen folgen der Reihenfolge auf dem Bildschirm; solange die Hierarchie angezeigt wird, nennt eine Spalte **Übergeordnet** die übergeordnete Initiative jeder Initiative. Drei Spalten, **Budget aus**, **Kosten aus** und **Termine aus**, geben an, ob Budget, Ist-Kosten und Termine einer Zeile ihre eigenen sind oder die Summe der Initiativen darunter. Eine Zahl, die Sie nicht sehen dürfen, ist eine leere Zelle. Ist das Board nach einem Untertyp der Initiative gruppiert, ist die gruppierende Initiative die **erste Zeile ihrer Gruppe**, mit den Werten, die ihre Schlusszeile zeigt.

## Initiativ-Detailansicht

Klicken Sie auf eine Initiative, um deren Detailseite mit sieben Tabs zu öffnen:

### Übersicht-Tab

![PPM Initiativ-Übersicht](../assets/img/de/41_ppm_uebersicht.png)

Die Übersicht zeigt eine Zusammenfassung der Gesundheit und Finanzen der Initiative:

- **Gesundheitsübersicht** — Zeitplan-, Kosten- und Umfangsindikatoren aus dem letzten Statusbericht
- **Budget vs. Ist** — Kombinierte KPI-Karte mit Gesamtbudget und tatsächlichen Ausgaben mit Abweichung
- **Werte von darunter** — Hat die Initiative keine eigenen Budgetzeilen, zeigen ihr Gesamtbudget, ihre Budgetbalken und die Abweichung stattdessen das Budget der Initiativen darunter: kursiv, mit einem ↳-Pfeil markiert, mit umrandeter Budgetspur und einem Tooltip, der nennt, wie viele Initiativen erfasst sind. Hat sie keine eigenen Kostenzeilen, stammen ihre Ist-Kosten auf dieselbe Weise von darunter, mit umrandeten Ausgabenbalken. Beide Seiten werden getrennt entschieden, und die erste eigene Zeile schaltet diese Seite auf die eigenen Werte der Initiative zurück.
- **Unter dieser Initiative** — Hat die Initiative untergeordnete Initiativen, nennt eine Zeile unter den Budgetbalken deren Anzahl, ihr summiertes Budget und ihre Ist-Ausgaben sowie die Spanne ihrer Termine. Sie steht neben den eigenen Werten der Initiative und wird nie zu ihnen addiert. Stammen Budget und Ist-Kosten bereits beide von darunter, nennt die Zeile nur noch die Anzahl und die Terminspanne.
- **Letzte Aktivität** — Zusammenfassung des letzten Statusberichts

### Statusberichte-Tab

![PPM Statusberichte](../assets/img/de/42_ppm_statusberichte.png)

Monatliche Statusberichte verfolgen die Projektgesundheit über die Zeit. Jeder Bericht enthält:

| Feld | Beschreibung |
|------|--------------|
| **Berichtsdatum** | Das Datum des Berichtszeitraums |
| **Zeitplan-Gesundheit** | Auf Kurs, Gefährdet oder Abweichend |
| **Kosten-Gesundheit** | Auf Kurs, Gefährdet oder Abweichend |
| **Umfangs-Gesundheit** | Auf Kurs, Gefährdet oder Abweichend |
| **Zusammenfassung** | Zusammenfassung des aktuellen Status |
| **Errungenschaften** | Was in diesem Zeitraum erreicht wurde |
| **Nächste Schritte** | Geplante Aktivitäten für den nächsten Zeitraum |

### Budget & Kosten-Tab

![PPM Budget und Kosten](../assets/img/de/43_ppm_budget_kosten.png)

Dieser Tab wird Personen angezeigt, die die Kosten der Karte der Initiative sehen dürfen (siehe [Berechtigungen](#permissions)).

Finanzdaten verfolgen mit zwei Arten von Positionen:

- **Budgetpositionen** — Geplantes Budget nach Geschäftsjahr und Kategorie (CapEx / OpEx), mit optionaler Beschreibung. Ein Geschäftsjahr und eine Kategorie können beliebig viele Positionen enthalten — etwa eine je Lizenz, Implementierungspartner oder Hardware-Lieferung —, die Beschreibung unterscheidet sie; die Summen rechnen alle zusammen. Budgetzeilen werden nach dem **Geschäftsjahresbeginn** gruppiert, der in den [Einstellungen](../admin/settings.md#fiscal-year-start) konfiguriert ist. Wenn das Geschäftsjahr beispielsweise im April beginnt, gehört eine Budgetzeile vom Juni 2026 zum GJ 2026–2027
- **Kostenpositionen** — Tatsächliche Ausgaben mit Datum, Beschreibung und Kategorie

Beide Tabellen sind nach Geschäftsjahr gruppiert. Jedes Jahr hat eine Kopfzeile mit seinen Zwischensummen für CapEx, OpEx und Gesamt sowie der Anzahl seiner Zeilen; mit dem Pfeil in der Kopfzeile blenden Sie die Zeilen dieses Jahres ein oder aus. Beim Öffnen des Tabs ist nur das aktuelle Geschäftsjahr aufgeklappt (oder das letzte Jahr mit Zeilen, wenn das aktuelle keine hat). Die Beträge stehen in getrennten Spalten **CapEx** und **OpEx**, und eine Zeile **Gesamt, alle Geschäftsjahre** unter jeder Tabelle summiert alle Jahre. Mit **+** in der Kopfzeile eines Budgetjahres legen Sie eine Budgetzeile an, in der dieses Geschäftsjahr bereits eingetragen ist. Kostenpositionen werden nach dem Geschäftsjahr ihres Datums gruppiert und darin nach Datum sortiert; Kostenpositionen ohne Datum stehen am Ende in der Gruppe **Ohne Datum** und zählen wie jede andere Position zu den Kostensummen.

Hat die Initiative **keine eigenen Budgetzeilen**, zeigt die Budgettabelle anstelle ihres leeren Zustands das Budget der Initiativen darunter: Eine Beschriftung nennt, aus wie vielen Initiativen es stammt, je Geschäftsjahr gibt eine schreibgeschützte Zeile CapEx, OpEx und Gesamt kursiv an, und die Zeile **Gesamt, alle Geschäftsjahre** addiert sie. Die Kostentabelle tut dasselbe mit deren Ist-Kosten, wenn die Initiative **keine eigenen Kostenzeilen** hat, mit einer Zeile **Ohne Datum** für deren Kostenzeilen ohne Datum. Die Übersichtsleiste kennzeichnet diese Werte kursiv, mit einem Tooltip. Jede Tabelle entscheidet für sich, nichts wird gespeichert oder zu den eigenen Werten der Initiative addiert, und es zählen nur die Initiativen, die Sie sehen dürfen. Die erste eigene Zeile über **Budgetzeile hinzufügen** oder **Kostenposition hinzufügen** schaltet diese Tabelle auf die eigenen Zeilen der Initiative zurück; die Ausgabendiagramme zeigen stets die eigenen Zeilen der Initiative.

Budget- und Kostensummen werden automatisch in die `costBudget`- und `costActual`-Attribute der Initiativ-Karte hochgerechnet. Diese Kartenfelder sind **Summen über alle Geschäftsjahre**. Der [Kostenbericht](reports.md) und die Kosten-Kacheln des Dashboards, die das aktuelle Geschäftsjahr zeigen, zählen nur die Budgetpositionen des laufenden Jahres und die darin datierten Kostenpositionen; Kostenpositionen ohne Datum zählen in keinem Jahr.

#### Ausgaben im Zeitverlauf

Über den Budget- und Kostentabellen zeigen drei Diagramme, wie sich die Ausgaben Monat für Monat aufsummieren:

- **Kumulierte Ausgaben nach Kategorie** — kumulierte CapEx und OpEx für das gewählte Geschäftsjahr, mit gepunkteten waagerechten Linien für das CapEx- und OpEx-Budget dieses Jahres
- **Kumulierte Gesamtausgaben** — dasselbe Geschäftsjahr mit beiden Kategorien zusammengefasst, gegen eine gepunktete Gesamtbudget-Linie
- **Projekt bis heute** — kumulierte CapEx und OpEx über alle Monate des Projekts, gegen das Gesamtbudget aller Geschäftsjahre

Die Geschäftsjahr-Auswahl gilt für die ersten beiden Diagramme und bietet das laufende Jahr, jedes weitere Jahr mit Daten sowie **Alle Geschäftsjahre**. Geschäftsjahr und der Auf-/Zugeklappt-Zustand werden zwischen Besuchen gespeichert.

Zwei Hinweise zum Lesen der Diagramme:

- Die Linien enden im aktuellen Monat, statt flach bis zum Jahresende weiterzulaufen — so wird ein laufendes Jahr nicht mit einem verwechselt, in dem die Ausgaben gestoppt wurden
- Kostenpositionen ohne Datum lassen sich zeitlich nicht einordnen und bleiben unberücksichtigt. Ein Hinweis unter den Diagrammen nennt die Anzahl der ausgeschlossenen Positionen, damit sich die Diagrammsummen mit der Übersichtsleiste abgleichen lassen

### Risikomanagement-Tab

![PPM Risikomanagement](../assets/img/de/44_ppm_risikomanagement.png)

Das Risikoregister verfolgt die Risiken der Initiative. Jedes Risiko hat:

| Feld | Beschreibung |
|------|--------------|
| **Titel** | Kurze Beschreibung des Risikos |
| **Beschreibung** | Das Risiko in vollem Umfang |
| **Wahrscheinlichkeit** | Wahrscheinlichkeitswert (1–5) |
| **Auswirkung** | Auswirkungswert (1–5) |
| **Risikobewertung** | Automatisch berechnet als Wahrscheinlichkeit × Auswirkung |
| **Status** | Offen, In Behandlung, Behandelt, Geschlossen oder Akzeptiert |
| **Gegenmaßnahme** | Geplante Gegenmaßnahmen |
| **Verantwortlicher** | Benutzer, der für die Risikoverwaltung verantwortlich ist |

Eine Übersichtsleiste über dem Raster zeigt **Risiken gesamt**, die Anzahl der Risiken mit dem Status **Offen** und **Hohe Risiken**.

#### Das Risikoraster

Die Risiken werden in einem Raster aufgelistet, das wie das [Inventar](inventory.md) und das [Risikoregister](risks.md#register-grid) aufgebaut ist. Text wird nie abgeschnitten: Jede Zeile zeigt den Titel des Risikos fett mit der **vollständigen Beschreibung** darunter sowie die **vollständige Gegenmaßnahme**, jeweils umbrochen auf so viele Zeilen wie nötig. Webadressen in der Beschreibung und der Gegenmaßnahme sind anklickbar.

| Spalte | Zeigt |
|--------|-------|
| **Risiko** | Den Titel, mit der Beschreibung darunter |
| **Risikobewertung** | Die Bewertung als farbiger Chip, daneben *Wahrscheinlichkeit × Auswirkung* (zum Beispiel **20** *4 × 5*) |
| **Status** | Den Status-Chip |
| **Verantwortlicher** | Den Verantwortlichen des Risikos oder einen Strich |
| **Gegenmaßnahme** | Die geplante Gegenmaßnahme oder einen Strich |
| *(Schaltflächen)* | **Bearbeiten** und **Löschen** |

**Wahrscheinlichkeit** und **Auswirkung** gibt es auch als eigene Spalten; sie sind standardmäßig ausgeblendet — blenden Sie sie im Tab **Spalten** des Filterbereichs ein.

- **Sortieren** — klicken Sie auf eine Spaltenüberschrift. Solange Sie keine eigene Sortierung wählen, steht die höchste Bewertung oben.
- **Spalte filtern** — verwenden Sie die Filter in den Spaltenüberschriften, wie in den anderen Rastern.
- **Spalte fixieren** — klicken Sie auf den Pin in der Überschrift, um die Spalte beim seitlichen Scrollen am linken Rand zu halten; ein erneuter Klick löst sie wieder.
- **Spalten neu anordnen** — ziehen Sie eine Spaltenüberschrift.
- **Spaltenbreite ändern** — ziehen Sie den rechten Rand einer Überschrift oder doppelklicken Sie darauf, um sie an den Inhalt anzupassen; **Zurücksetzen** → **Breiten zurücksetzen** auf dem Tab **Spalten** setzt jede Spalte auf ihre Standardbreite zurück. Eine Zelle mit abgeschnittenem Text zeigt beim Darüberfahren den vollständigen Text; die Spalten **Risiko**, **Verantwortlicher** und **Gegenmaßnahme** umbrechen stattdessen.
- **Zellenmenü** — klicken Sie mit der rechten Maustaste auf eine Zelle (langes Drücken auf Touch-Geräten), um dasselbe Zellenmenü wie in den anderen Rastern zu öffnen.

#### Filterbereich

Der Bereich auf der linken Seite hat zwei Tabs:

- **Filter**
    - **Suche** — durchsucht Titel, Beschreibung, Gegenmaßnahme und Verantwortlichen.
    - **Status** — wählen Sie einen oder mehrere Status-Chips aus.
    - **Risikobewertung** — die Bewertungsstufen **Hoch** (15 oder mehr), **Mittel** (6 bis 14) und **Niedrig** (unter 6).
    - **Verantwortlicher** — die in der Liste vorkommenden Verantwortlichen sowie **Kein Verantwortlicher**.
    - **Alle Filter zurücksetzen** setzt alle Filter auf einmal zurück.
- **Spalten** — die Liste **Spaltenreihenfolge** (ziehen Sie eine Zeile, um eine Spalte zu verschieben, fixieren Sie sie mit ihrem Pin, **Reihenfolge zurücksetzen** stellt die Standardreihenfolge wieder her) und die Liste **Sichtbare Spalten** zum Ein- und Ausblenden von Spalten, mit **Alle auswählen**, um jede Spalte anzuzeigen. Die Spalte Risiko und die Schaltflächen werden immer angezeigt. Sobald die sichtbaren Spalten vom Standard abweichen, kehrt **Zurücksetzen** zu ihm zurück: alle Spalten außer Wahrscheinlichkeit und Auswirkung.

Der Bereich lässt sich zu einer schmalen Leiste einklappen, die anzeigt, wie viele Filter aktiv sind, und seine Kante lässt sich ziehen, um die Breite anzupassen. Auf dem Smartphone ist der Bereich eine Schublade, die über die Filter-Schaltfläche in der Werkzeugleiste geöffnet wird.

#### Werkzeugleiste

Die Werkzeugleiste zeigt, wie viele Risiken aufgelistet sind, und bietet:

- **Gruppieren nach** — gruppiert die Zeilen nach **Status**, **Verantwortlicher** oder **Bewertungsstufe**.
- **Exportieren** — lädt die aktuell angezeigten Risiken als `.xlsx` herunter (siehe unten).
- **Importieren** — lädt Risiken aus einer `.xlsx` (siehe unten).
- **Risiko hinzufügen** — öffnet den Dialog, um ein neues Risiko zu erfassen.

Sortierung, fixierte Spalten, Spaltenreihenfolge, Spaltenbreiten, sichtbare Spalten, Breite des Bereichs und Gruppierung werden in Ihrem Browser gespeichert.

#### Risiken nach Excel exportieren

**Exportieren** lädt die Risiken herunter, die das Raster gerade anzeigt — nach den Filtern des Bereichs, in der Reihenfolge des Rasters — als `.xlsx` mit einer Zeile pro Risiko und den Spalten **Risiko-ID**, **Risikotitel**, **Beschreibung**, **Wahrscheinlichkeit**, **Auswirkung**, **Risikobewertung**, **Status**, **Verantwortlicher** und **Gegenmaßnahme**. Die Datei ist zugleich eine gültige Importdatei: exportieren, in Excel bearbeiten und wieder importieren.

#### Risiken aus Excel importieren {: #importing-risks }

**Importieren** lädt eine `.xlsx`, um Risiken der Initiative hinzuzufügen oder zu aktualisieren. **Vorlage herunterladen** im Dialog liefert eine Arbeitsmappe mit den richtigen Überschriften und einer Beispielzeile.

- Eine Zeile mit einer **Risiko-ID** aus einem Export **aktualisiert** dieses Risiko, und zwar nur die geänderten Felder.
- Eine Zeile **ohne Risiko-ID** **legt** ein neues Risiko **an**.
- Eine Risiko-ID, die die Initiative nicht hat, oder eine, die in der Datei doppelt vorkommt, führt zur **Ablehnung** der Zeile.
- Risiken, die in der Datei fehlen, bleiben unberührt: **Der Import löscht nie**.

Bevor etwas geschrieben wird, listet eine Vorschau jede Zeile als **Neu**, **Aktualisierung** (mit den Feldern, die sich ändern), **Unverändert** oder **Abgelehnt** (mit dem Grund) auf und zählt die Warnungen. Abgelehnte Zeilen werden übersprungen; die Schaltfläche importiert die übrigen Änderungen. Anschließend zeigt ein Ergebnis, wie viele Risiken angelegt, aktualisiert und fehlgeschlagen sind.

| Spalte | Regel |
|--------|-------|
| **Risikotitel** | Erforderlich |
| **Wahrscheinlichkeit**, **Auswirkung** | Eine ganze Zahl von 1 bis 5. Leer bedeutet 3 bei einer neuen Zeile und lässt den Wert bei einer Aktualisierung unverändert |
| **Status** | Offen, In Behandlung, Behandelt, Geschlossen oder Akzeptiert. Leer bedeutet Offen bei einer neuen Zeile und lässt den Status bei einer Aktualisierung unverändert |
| **Verantwortlicher** | Zuordnung per E-Mail, dann per Name. Ein Verantwortlicher, der zu niemandem oder zu mehreren Personen passt, ergibt eine Warnung: Die Zeile wird trotzdem importiert und der Verantwortliche bleibt unverändert |
| **Beschreibung**, **Gegenmaßnahme**, **Verantwortlicher** | Eine leere Zelle leert das Feld bei einer Aktualisierung |
| **Risikobewertung**, jede andere Spalte | Ignoriert — die Bewertung wird immer berechnet |

Spalten werden anhand ihrer Überschrift in Ihrer Sprache oder auf Englisch erkannt. Eine Spalte, die in der Datei fehlt, bleibt bei jedem aktualisierten Risiko unverändert.

### Aufgaben-Tab

![PPM Aufgaben-Board](../assets/img/de/45_ppm_aufgaben_board.png)

Der Aufgabenmanager unterstützt **Kanban-Board** und **Listen**-Ansichten mit vier Statusspalten:

- **Zu erledigen** — Noch nicht begonnene Aufgaben
- **In Bearbeitung** — Aufgaben, an denen gerade gearbeitet wird
- **Erledigt** — Abgeschlossene Aufgaben
- **Blockiert** — Aufgaben, die nicht fortgesetzt werden können

Aufgaben können nach Projektstrukturplan (PSP)-Element gefiltert und gruppiert werden. Bei Gruppierung erscheint jedes Arbeitspaket als Gruppe — auch eines, das noch keine Aufgaben enthält; es zeigt einen Hinweis und eine Schaltfläche **Aufgabe hinzufügen**, die den Aufgabendialog mit diesem Paket vorausgewählt öffnet. Meilensteine erscheinen erst, sobald sie eine Aufgabe enthalten. Ziehen Sie Karten zwischen Spalten, um den Status zu aktualisieren. Jede Aufgabe unterstützt:

- Eine Beschreibung, deren Feld im Aufgabendialog beim Tippen wächst — bis zu 16 Zeilen, danach scrollt es
- Prioritätsstufen (Kritisch, Hoch, Mittel, Niedrig)
- Zuständiger (mit Benachrichtigung bei Zuweisung)
- Start- und Fälligkeitsdatum
- Tags zur Kategorisierung
- Kommentare zur Diskussion
- Eine **externe Referenz** (siehe unten)

#### Externe Referenz {: #external-reference }

Oft liegt die Projektstruktur hier und die detaillierte Ausführung in einem anderen Tool — Jira, Microsoft Planner, Azure DevOps oder ähnlich. Eine Aufgabe oder ein Arbeitspaket kann auf den Eintrag verweisen, der es dort verfolgt: Tragen Sie in seinem Dialog unter **Externer Link** die Webadresse des Eintrags ein (sie muss mit `http://` oder `https://` beginnen) und optional unter **Anzeigename** eine kurze Bezeichnung wie `PROJ-123`. Ein Anzeigename braucht einen Link; um die Referenz zu entfernen, leeren Sie beide Felder (das Leeren nur des Links leert auch den Namen). Solange der Link gültig ist, öffnet die Schaltfläche am Ende des Felds ihn in einem neuen Tab.

Die Referenz wird als Link angezeigt, der in einem neuen Tab öffnet: auf der Karte einer Aufgabe im Board und in der Spalte **Referenz** des [Gantt-Diagramms](#gantt-tab) — der Anzeigename, falls vorhanden, sonst ein Link-Symbol (fahren Sie darüber, um die Adresse zu sehen). Ein Klick öffnet den Eintrag, ohne die Aufgabe zu öffnen.

Es ist nur ein Link: Turbo EA verbindet sich nicht mit dem anderen Tool, liest oder aktualisiert den Eintrag nicht und legt dort nichts an. Sie ist nicht Teil des gedruckten [Initiativberichts](#initiative-report) und wird nicht in einem Web-Portal veröffentlicht. Das ist etwas anderes als die Erweiterung [Jira Todo Sync](../extensions/jira-todos.md), die To-dos nach Jira spiegelt.

Anzeigefilter (Ansichtsmodus, WBS-Filter, Gruppierungs-Umschalter) bleiben in der URL zwischen Seitenaktualisierungen erhalten.

### Gantt-Tab {: #gantt-tab }

![PPM Gantt-Diagramm](../assets/img/de/46_ppm_gantt.png)

Das Gantt-Diagramm visualisiert den Projektzeitplan mit:

- **Arbeitspakete (WBS)** — Hierarchische Projektstrukturplanelemente mit Start-/Enddaten
- **Aufgaben** — Einzelne Aufgabenbalken, die mit Arbeitspaketen verknüpft sind
- **Meilensteine** — Wichtige Termine, markiert mit Rautenindikatoren
- **Fortschrittsbalken** — Visueller Fertigstellungsgrad. Eine Aufgabe hat keinen eigenen Prozentwert: ihre Füllung folgt ihrem Status — **Zu erledigen (0%)**, **In Bearbeitung (50%)**, **Erledigt (100%)**. Klicken Sie auf den Prozent-Chip einer Aufgabe, um einen Schieberegler zu öffnen, dessen drei Stufen mit diesen Status beschriftet sind; die Wahl einer Stufe ändert den Status, und das Ziehen der Füllung auf dem Balken der Aufgabe tut dasselbe. Ein Blatt-Arbeitspaket hat einen freien Schieberegler in 5%-Schritten. Arbeitspakete mit untergeordneten Arbeitspaketen **oder Aufgaben** zeigen einen schreibgeschützten Chip, dessen Wert automatisch aus dem Teilbaum hochgerechnet wird.
- **Quartalstakte** — Zeitraster zur Orientierung

Interaktion mit dem Gantt-Diagramm:

- **Auf eine Spaltenüberschrift klicken** (Titel, %, Verantwortlich, Startdatum, Enddatum oder Referenz), um die Liste danach zu sortieren: beim ersten Klick aufsteigend, beim zweiten absteigend und beim dritten zurück zur geplanten Reihenfolge. Ein Pfeil neben der Überschrift zeigt die aktive Sortierung. Die Einträge werden unter ihren Geschwistern sortiert, sodass ein verschachteltes Arbeitspaket oder eine verschachtelte Aufgabe unter ihrem übergeordneten Element bleibt. Einträge ohne Verantwortlichen, ohne eigenes Datum oder ohne externe Referenz stehen in beiden Richtungen am Ende, und die **+**-Zeile bleibt unten. Referenz sortiert nach dem, was die Spalte zeigt: dem Anzeigenamen oder, wenn keiner vorhanden ist, der Adresse. Die Auswahl wird in Ihrem Browser gespeichert. Auf einem Smartphone, wo nur Titel und % angezeigt werden, lassen sich nur diese beiden sortieren
- **Auf einen Link in der Spalte Referenz klicken**, um die [externe Referenz](#external-reference) des Arbeitspakets oder der Aufgabe in einem neuen Tab zu öffnen. Der Klick öffnet weder den Dialog des Eintrags noch startet er ein Ziehen. Die Spalte wird auf einem Smartphone nicht angezeigt
- **Eine Zeile in der Aufgabenliste ziehen**, um sie neu anzuordnen: Legen Sie sie über oder unter einer anderen Zeile ab, um sie dort einzufügen, oder auf einem Arbeitspaket, um sie am Ende darin zu verschieben. Direkt unter einem geöffneten Arbeitspaket abgelegt, wird sie zum ersten Element dieses Pakets; auf einer Aufgabe abgelegt, landet sie direkt nach dieser Aufgabe. Arbeitspakete bleiben immer über den Aufgaben mit demselben übergeordneten Element; eine neben einem Arbeitspaket abgelegte Aufgabe landet daher ganz oben bei den Aufgaben ihres übergeordneten Elements. Ein Meilenstein kann keine anderen Elemente enthalten. Solange die Liste nach einer Spaltenüberschrift sortiert ist, heben Sie zuerst die Sortierung auf.
- **Skalenauswahl** — Tag, Woche, Monat, Quartal oder Jahr; die Auswahl wird im Browser gespeichert
- **Zoom-Schaltflächen (+/−)** — Schrittweises Vergrößern bzw. Verkleinern entlang derselben fünf Skalen
- **Punkte an den Balkenenden** — Vom rechten Punkt eines Balkens auf den linken Punkt eines anderen ziehen, um eine Finish-to-Start-Abhängigkeit zu erstellen. Funktioniert zwischen Arbeitspaketen und Aufgaben in jeder Kombination. Zyklen werden automatisch zurückgewiesen. **Pfeil doppelklicken**, um ihn zu entfernen.
- **Die +-Zeile** am Ende der Liste fragt, was erstellt werden soll — ein Arbeitspaket, ein Meilenstein oder eine Aufgabe —, sodass eine dort eingegebene Aufgabe im Aufgaben-Tab landet.

### Kartendetails-Tab

Der letzte Tab zeigt die vollständige Kartendetailansicht mit allen Standardabschnitten.

### Initiativbericht {: #initiative-report }

![PPM-Initiativbericht](../assets/img/de/103_ppm_initiativbericht.png)

Die Schaltfläche **Bericht** in der Kopfzeile der Initiative, neben dem Untertyp-Chip (auf dem Smartphone ein Symbol), öffnet den **Initiativbericht**: eine schreibgeschützte Seite, die zusammenfasst, was die Tabs zeigen, gestaltet wie die anderen Berichte, mit dem Namen der Initiative als Titel und einem Zurück-Pfeil, um zur Initiative zurückzukehren. Die Chips unter **Abschnitte** in der Werkzeugleiste blenden jeden Abschnitt ein oder aus; beim ersten Mal werden alle angezeigt, und Ihre Auswahl wird in Ihrem Browser gespeichert:

| Abschnitt | Was angezeigt wird |
|-----------|--------------------|
| **Übersicht** | Kacheln für **Gesamtbudget**, **Ist-Kosten gesamt**, **Abweichung** und **Fertigstellung**; die **Gesundheitsübersicht** mit den drei Bewertungen des neuesten Statusberichts in Farbe und in Worten; die Balken unter **Finanzen** für Gesamt, CapEx und OpEx; der Bereich **Zeitachse** mit Start- und Enddatum, Untertyp und Initiativstatus; und die Beschreibung. Werte, die aus den untergeordneten Initiativen stammen, sind gekennzeichnet, mit einem erläuternden Hinweis |
| **Statusberichte** | Der neueste Bericht vollständig, mit seinen Bewertungen, dann die früheren Berichte in einer Tabelle mit Datum, Berichterstatter und Gesundheitsbewertungen |
| **Budget & Kosten** | Kacheln für Gesamtbudget, Ist-Kosten und Abweichung sowie für die CapEx- und OpEx-Ausgaben gegenüber ihrem Budget; die Diagramme **Ausgaben im Zeitverlauf** für das in ihrem Chip genannte Geschäftsjahr und für das gesamte Projekt; dann die Tabellen **Geplantes Budget** und **Kostenpositionen** mit allen Geschäftsjahren aufgeklappt |
| **Risikomanagement** | Kacheln für **Risiken gesamt**, **Offen** und **Hohe Risiken**; die **Risiko-Heatmap** von Wahrscheinlichkeit gegen Auswirkung, jede Zelle nach Bewertungsstufe gefärbt und mit der Anzahl der Risiken darin, daneben eine Zählung **Nach Status**; dann jedes Risiko mit seiner Bewertung (und Wahrscheinlichkeit × Auswirkung), Status, Verantwortlichem, vollständiger Beschreibung und vollständiger Gegenmaßnahme, die höchste Bewertung zuerst |
| **Aufgaben & Zeitplan** | Eine Tabelle der Arbeitspakete, jeweils mit ihren Aufgaben darunter, dann die Aufgaben ohne Arbeitspaket, neben einer Zeitleiste auf Quartalsskala: ein Balken für jedes Arbeitspaket, gefüllt entsprechend seiner Fertigstellung, ein Balken für jede Aufgabe in ihrer Statusfarbe, eine Raute für einen Meilenstein (wie im Gantt-Diagramm), ein Punkt für ein Element mit nur einem Datum und eine Linie für heute, wenn es im Zeitraum liegt. Jede Zeile zeigt außerdem ihren Fortschritt oder Status und ihre Priorität, und eine Legende erklärt die Markierungen |

Um den Bericht zu drucken oder als PDF zu speichern, verwenden Sie wie bei jedem Bericht die Schaltfläche **Drucken / Als PDF speichern** in der Titelleiste; sie öffnet den Druckdialog des Browsers bzw. in Safari auf einem iPhone oder iPad das Druckblatt, in dem Sie ebenfalls als PDF speichern können. Die Seite wird im Querformat gedruckt, ohne die Werkzeugleiste und die Navigation der App, mit ihren Diagrammen in Druckgröße, und eine Zeile unter dem Titel nennt Untertyp, Initiativstatus, Start- und Enddatum sowie den Zeitpunkt des Drucks. Ein Abschnitt, in dem nichts erfasst ist, weist darauf hin.

Um den Bericht in eine Präsentation zu übernehmen, wählen Sie **Als PowerPoint exportieren (.pptx)** im **⋮**-Menü der Titelleiste. Die Präsentation beginnt mit einer Titelfolie mit dem Namen der Initiative, dem Erstellungsdatum sowie Untertyp, Status, Start- und Enddatum. Jeder auf der Seite angezeigte Abschnitt folgt auf einer eigenen Folie, überschrieben mit dem Namen des Abschnitts, als Bild des Abschnitts, so wie Sie ihn sehen; ein langer Abschnitt wird auf weiteren Folien fortgesetzt („Budget & Kosten — Seite 2 / 3“), und eine Tabelle, die weiterläuft, wiederholt ihre Kopfzeile. Die Präsentation folgt den Chips unter **Abschnitte**: Ein ausgeblendeter Abschnitt oder einer, in dem nichts erfasst ist, wird weggelassen. Während die Präsentation erstellt wird, zeigt die Menüschaltfläche einen Ladeindikator; schlägt der Export fehl, weist eine Meldung darauf hin, und Sie können es erneut versuchen.

Um einen **Risikobericht** weiterzugeben, zeigen Sie nur **Risikomanagement** an.

## Projektstrukturplan (PSP / WBS)

Der PSP bietet eine hierarchische Zerlegung des Projektumfangs:

- **Arbeitspakete** — Logische Gruppierungen von Aufgaben mit Start-/Enddaten und Fortschrittsverfolgung
- **Meilensteine** — Bedeutende Ereignisse oder Abschlusspunkte
- **Hierarchie** — Eltern-Kind-Beziehungen zwischen PSP-Elementen
- **Externe Referenz** — Ein optionaler Link zu dem Eintrag, der das Arbeitspaket in einem anderen Tool wie Jira oder Planner verfolgt, mit optionalem Anzeigenamen; im Dialog des Arbeitspakets festgelegt und in der Gantt-Spalte Referenz angezeigt. Nur ein Link, nie synchronisiert; siehe [Externe Referenz](#external-reference)
- **Auto-Fertigstellung** — Der Fertigstellungsgrad wird automatisch aus den Aufgaben im Teilbaum eines Arbeitspakets berechnet: jede Aufgabe zählt als 0% (Zu erledigen, Blockiert), 50% (In Bearbeitung) oder 100% (Erledigt), gewichtet nach ihrer Dauer in Tagen (ein Tag, wenn ein Datum fehlt), und wird dann rekursiv zu den übergeordneten Elementen aufgerollt. Ein Arbeitspaket ohne Aufgaben irgendwo unterhalb behält den von Hand eingetragenen Wert. Der Mittelwert der Arbeitspakete oberster Ebene ist der Gesamtfortschritt der Initiative — die Zahl auf dem Übersicht-Tab und die Variable `ppm.completion`, die ein [berechnetes Feld](../admin/calculations.md#ppm-data-on-initiative-cards) auf der Karte und in einem Portal anzeigen kann

## Kartendetail-Integration

Wenn PPM aktiviert ist, zeigen **Initiativ**-Karten einen **PPM**-Tab als letzten Tab in der [Kartendetailansicht](card-details.md). Ein Klick auf diesen Tab navigiert direkt zur PPM-Initiativ-Detailansicht (Übersicht-Tab). Dies bietet einen schnellen Einstiegspunkt von jeder Initiativ-Karte zu ihrer vollständigen PPM-Projektseite.

Umgekehrt zeigt der **Kartendetails**-Tab innerhalb der PPM-Initiativ-Detailansicht die Standardabschnitte der Kartendetails ohne den PPM-Tab, um zirkuläre Navigation zu vermeiden.

## Berechtigungen { #permissions }

| Berechtigung | Beschreibung |
|-------------|--------------|
| `ppm.view` | PPM-Dashboard, Gantt-Diagramm und Initiativberichte anzeigen sowie Initiative-Karten lesen. Standardmäßig für alle Rollen gewährt |
| `ppm.manage` | Statusberichte, Aufgaben, Risiken und WBS-Elemente anlegen und verwalten sowie, sofern Sie die Kosten der Initiative sehen dürfen, ihre Budget- und Kostenpositionen. Gewährt an die Rollen Admin, BPM-Admin und Mitglied |
| `reports.ppm_dashboard` | PPM-Portfolio-Dashboard anzeigen. Standardmäßig für alle Rollen gewährt |

**Budget und Kosten** folgen der Regel für die eigenen Kostenfelder der Karte: Sie sehen und bearbeiten sie, wenn Ihre Rolle `costs.view` besitzt oder wenn Sie auf der Initiative eine [Stakeholder-Rolle](../admin/metamodel.md) innehaben, die ihre Kosten anzeigt. Die Standardrolle Viewer besitzt `costs.view` nicht. Ohne diese Berechtigung:

- ist der Tab **Budget & Kosten** ausgeblendet, und ein Link darauf öffnet die Übersicht;
- entfallen die Finanzzahlen der Übersicht und der Kostenabschnitt des Initiativberichts;
- zeigt das Portfolio **—** anstelle von CapEx und OpEx, und seine Summen zählen nur die Initiativen, deren Kosten Sie sehen dürfen;
- wird eine auf eine übergeordnete Initiative aggregierte Zahl nur angezeigt, wenn Sie die Kosten aller darunterliegenden Initiativen sehen dürfen.

Zeitplan, Status, Aufgaben und Risiken sind nicht betroffen.
