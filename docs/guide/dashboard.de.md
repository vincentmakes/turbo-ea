# Dashboard

Das Dashboard ist der erste Bildschirm, den Sie nach der Anmeldung sehen. Es bietet einen **schnellen Überblick** über den gesamten Status der Unternehmensarchitektur.

![Dashboard - Obere Ansicht](../assets/img/de/01_dashboard.png)

## Obere Navigationsleiste

Am oberen Bildschirmrand finden Sie die **Hauptnavigationsleiste** mit folgenden Elementen:

- **Turbo EA** (Logo): Klicken Sie, um von jedem Bereich aus zum Dashboard zurückzukehren
- **Dashboard**: Übersicht über den Architekturstatus
- **Inventar**: Vollständige Auflistung aller Karten
- **Berichte**: Visuelle und analytische Berichte
- **BPM**: Business Process Management (wenn aktiviert)
- **Diagramme**: Visueller Architekturdiagramm-Editor
- **EA Delivery**: Verwaltung von Architekturinitiativen
- **Aufgaben**: Anstehende Aufgaben und zugewiesene Umfragen
- **Karten suchen**: Schnellsuchleiste mit Autovervollständigung
- **+ Erstellen**: Schaltfläche zum schnellen Erstellen neuer Karten
- **Benachrichtigungsglocke**: Systemhinweise und [Benachrichtigungen](notifications.md)
- **Profilsymbol**: Sprachauswahl, Design-Umschaltung, Benachrichtigungseinstellungen und Zugang zur Administration
- **Unterstützen**: Eine lila-pinke Schaltfläche neben der Versionsnummer im Profilmenü öffnet einen Dialog, der erklärt, warum Sponsoring wichtig ist, mit einem Link zum Blog und einmaligen oder monatlichen Optionen über GitHub Sponsors

## Dashboards und Widgets

Die Startseite besteht aus **Dashboards**, die als Tabs am oberen Seitenrand angezeigt werden. Turbo EA liefert drei Dashboards mit:

| Dashboard | Was es zeigt |
|-----------|--------------|
| **Übersicht** | Den Zustand der gesamten Landschaft: KPI-Kacheln, Diagramme, die Kartentypen zum Durchsuchen und die neuesten Aktivitäten |
| **Mein Arbeitsbereich** | Alles, was Ihnen zugewiesen ist — Favoriten, Rollen, Aufgaben, Umfragen, Ihre jüngsten Änderungen (siehe [Tab «Arbeitsbereich»](#workspace-tab)) |
| **Administration** | Benutzeraktivität, Stakeholder-Abdeckung, wartende Freigaben und das Stakeholder-Verzeichnis (siehe [Admin-Tab](#admin-tab-stakeholder-directory)) |

Jedes Dashboard ist ein Raster aus **Widgets**. Sie sehen nur die Widgets, die Ihre Rolle zulässt — die Widgets der Übersicht benötigen die Berechtigung `reports.ea_dashboard`, die Admin-Widgets `admin.users` — und ein Tab verschwindet, wenn keines seiner Widgets für Sie sichtbar ist. Administratoren können die integrierten Dashboards ändern und eigene hinzufügen (siehe [Dashboards anpassen](#customizing-dashboards)).

Klicken Sie auf das **Pin**-Symbol eines Tabs, um ihn zum Dashboard zu machen, auf dem Sie beim Öffnen von Turbo EA landen.

## KPI-Kacheln

Die Kachelreihe oben im Dashboard «Übersicht» zeigt die wichtigsten Kennzahlen der Landschaft:

- **Karten gesamt**: Anzahl aller in der Plattform erfassten Komponenten
- **Durchschnittliche Datenqualität**: Die durchschnittliche Vollständigkeit aller Karten — klicken Sie darauf, um den [Datenqualitätsbericht](reports.md) zu öffnen
- **Genehmigt** und **Ungültig**: Wie viele Karten den jeweiligen Genehmigungsstatus tragen

Jede Kachel zeigt einen **Trendpfeil**, der den heutigen Wert mit dem Wert zu Beginn des Vergleichszeitraums vergleicht — 30 Tage oder weniger, solange der Verlauf noch erfasst wird. Die Beschriftung unter den Kacheln nennt den tatsächlich verwendeten Zeitraum. Die Momentaufnahmen werden täglich um 02:00 UTC erstellt. Trends beschreiben die gesamte Landschaft und werden daher nur Benutzern angezeigt, die jede Karte lesen können; ein Benutzer, dessen Rolle einige Karten ausblendet, sieht den Wert ohne Pfeil.

![Dashboard - Untere Ansicht mit Diagrammen](../assets/img/de/02_dashboard_unten.png)

## Diagramme und Listen

Unterhalb der Kacheln zeigt das Dashboard «Übersicht»:

- **Karten nach Typ**: Der Anteil jedes Kartentyps in Ihrer Landschaft
- **Genehmigungsstatus**: Wie viele Karten genehmigt, ausstehend, ungültig oder abgelehnt sind
- **Verteilung der Vollständigkeit**: Wie viele Karten in welche Datenqualitätsstufe fallen
- **Lebenszyklus-Übersicht**: Wie viele Karten sich in welcher Lebenszyklusphase befinden
- **Nach Typ durchsuchen**: Jeder Kartentyp mit seiner Anzahl — ein Klick öffnet das [Inventar](inventory.md), vorgefiltert nach diesem Typ
- **Letzte Aktivitäten**: Ein Feed der neuesten Änderungen — wer hat was wann bearbeitet
- **Rangliste der Datenqualität**: Die Personen, die ihre Karten vollständig pflegen (siehe unten)
- **Datenqualität nach Kartentyp**: Ein Radar der durchschnittlichen Datenqualität jedes Kartentyps, damit die schwächsten Typen auffallen
- **Anwendungen nach TIME-Modell**: Ein Ring der Anwendungen nach ihrer TIME-Klassifizierung (Tolerate, Invest, Migrate, Eliminate) — ein Klick auf ein Segment öffnet diese Anwendungen im Inventar

Die letzten beiden kamen mit Version 2.232.0. Eine bestehende Installation behält die Übersicht, die sie hat: Fügen Sie sie über **Widget hinzufügen** hinzu oder verwenden Sie **Auf Standard zurücksetzen** (siehe [Dashboards verwalten](#managing-dashboards)). Anwendungen nach TIME-Modell entfällt, wenn der Kartentyp Anwendung oder sein Feld TIME-Modell nicht mehr existiert.

**Letzte Aktivitäten** listet auch, was mit Entscheidungen und Statements of Architecture Work geschieht — eine Entscheidung erstellt oder mit einer Karte verknüpft, Unterschriften angefordert, unterzeichnet, zurückgerufen oder abgelehnt, ein Kommentar gepostet —, und zwar für Leser, die sie öffnen dürfen: Entscheidungsereignisse erfordern `adr.view`, SoAW-Ereignisse `soaw.view`. Prüfungsereignisse werden ab Version 2.200.0 aufbewahrt; frühere wurden nie gespeichert.

Änderungen an frei gezeichneten [Diagrammen](diagrams.md) — erstellt, aktualisiert oder gelöscht — werden ebenfalls aufgeführt; ein Klick darauf öffnet das Diagramm (ein gelöschtes Diagramm wird ohne Link genannt). Sie erscheinen nur für Leser, die Diagramme ansehen dürfen (`diagrams.view`).

Ein Klick auf einen Balken oder ein Segment eines Diagramms öffnet, was dahintersteht: das [Inventar](inventory.md), gefiltert auf diese Karten, bei einem Kartentyp oder einem Genehmigungsstatus, den Lebenszyklusbericht bei einer Lebenszyklusphase, den Datenqualitätsbericht bei einer Vollständigkeitsstufe.

### Rangliste der Datenqualität

Die **Rangliste der Datenqualität** stuft die Personen ein, die auf Karten eine Stakeholder-Rolle innehaben. Standardmäßig werden sie nach der **durchschnittlichen Datenqualität** ihrer Karten geordnet; wechseln Sie zu **Anzahl der Karten**, um zu sehen, wer die meisten betreut. Jede Zeile zeigt den Rang der Person, ihren Namen, einen Balken in der Farbe der Datenqualitätsstufe ihres Durchschnitts, den Durchschnitt und die Anzahl ihrer Karten. Personen mit demselben Wert teilen sich einen Rang.

Eine Person erscheint, sobald sie eine **Mindestanzahl an Karten** betreut (standardmäßig drei), sodass eine einzelne perfekte Karte nicht die Spitze belegt. Eine Karte zählt pro Person einmal, egal wie viele Rollen sie darauf innehat, und es zählen nur aktive Karten. Standardmäßig zählen nur die Rollen, die für die Datenqualität relevant sind — eine passive Rolle wie *Observer* verschafft nie einen Platz; in den Einstellungen des Widgets lässt sich die Rangliste auf einige Kartentypen oder Rollen eingrenzen oder auf alle Rollen ausweiten. Deaktivierte Benutzer erscheinen nie. Die Rangliste wird für Sie berechnet: Eine Karte, die Sie nicht sehen dürfen, erhöht weder die Anzahl noch verändert sie den Durchschnitt einer Person, sodass zwei Leser mit unterschiedlichen Berechtigungen unterschiedliche Werte sehen können. Angezeigt werden nur Namen, nie E-Mail-Adressen.

Die Rangliste erfordert wie das übrige Dashboard «Übersicht» die Berechtigung `reports.ea_dashboard`, und ein Dashboard kann mehrere davon enthalten — etwa eine pro Kartentyp.

![Dashboard - Rangliste der Datenqualität](../assets/img/de/04_dashboard_qualitaets_rangliste.png)

## Tab «Arbeitsbereich» { #workspace-tab }

Das Dashboard **Mein Arbeitsbereich** bündelt alles, was Ihnen zugewiesen ist: Favoriten, gespeicherte Berichte, Aufgaben, ausstehende Umfragen, die von Ihnen erstellten Karten, jüngste Aktivitäten auf Ihren Karten und den Abschnitt **Karten mit meiner Rolle**. Jedes davon ist ein Widget, sodass ein Administrator sie umordnen oder auf einem anderen Dashboard platzieren kann.

Letzterer gruppiert Karten nach der Stakeholder-Rolle, die Sie innehaben (Application Owner, Business Owner usw.), und listet die Karten unter jeder Rolle auf. Wenn Ihre Rolle die Berechtigung `stakeholders.view` umfasst (standardmäßig Admin, Member und Viewer), erscheint ein kleines **Personensuche**-Symbol neben dem Abschnittstitel: Wählen Sie damit einen anderen Benutzer aus der Autovervollständigung, und der Abschnitt wird mit dessen Rollen und Karten neu geladen. Der Titel ändert sich zu «Rollen von {name}». Mit dem kleinen Schließen-Symbol kehren Sie zu Ihren eigenen Rollen zurück. Praktisch für die Frage «Wem gehört was?» mit einem Klick.

### Inventaransichten

Das Widget **Inventaransichten** listet Ihre gespeicherten [Inventaransichten](inventory.md) auf einem Dashboard auf. Es ist auf keinem der integrierten Dashboards vorhanden: Fügen Sie es über die Seitenleiste **Widget hinzufügen** hinzu (siehe [Widgets hinzufügen und wiederherstellen](#widgets-hinzufugen-und-wiederherstellen)), wo es bei den Widgets von **Mein Arbeitsbereich** steht.

Es zeigt bis zu sechs Ansichten, die neuesten zuerst. Jede Zeile trägt das Symbol des Kartentyps der Ansicht, ihren Namen und in einer zweiten Zeile ihren Kartentyp – bei einer [Abfrageansicht](inventory.md#query-views) stattdessen ihren Pfad, gefolgt von der Anzahl ihrer Bedingungen. Ein Würfel kennzeichnet eine Abfrageansicht, ein Roboter eine von einem KI-Assistenten erstellte, und ein Globus- oder Gruppensymbol eine öffentliche oder geteilte Ansicht. Ein Klick auf eine Zeile öffnet die Ansicht im Inventar; **Alle anzeigen** öffnet das Inventar.

![Widget «Inventaransichten»](../assets/img/de/04b_dashboard_inventarsichten.png)

Die Zahnrad-Schaltfläche legt **Aufzulistende Ansichten** fest – **Alle Ansichten, die ich öffnen kann**, **Meine Ansichten** oder **Mit mir geteilte Ansichten** – sowie einen Schalter **Nur Abfrageansichten**, mit einer Live-Vorschau des Ergebnisses. Ein Dashboard kann das Widget mehrfach enthalten, zum Beispiel **Meine Ansichten** neben **Mit mir geteilte Ansichten**. Eine Rolle, die gespeicherte Ansichten nicht öffnen darf, sieht statt der Liste eine kurze Meldung.

## Admin-Tab — Stakeholder-Verzeichnis { #admin-tab-stakeholder-directory }

Das Dashboard **Administration** wird Rollen mit `admin.users` angezeigt. Neben seinen KPI-Kacheln (aktive Benutzer, Karten ohne Stakeholder, überfällige Aufgaben, festgefahrene Freigaben, Gesamtqualität) und seinen Listen (Top-Mitwirkende, Stakeholder-Abdeckung, inaktive Benutzer, Freigabe-Pipeline, Systemaktivität, nicht zugewiesene Aufgaben) endet es mit einem Widget **Stakeholder-Verzeichnis**. Es listet jeden Kartentyp mit mindestens einem Stakeholder auf, jeweils mit der Anzahl der eindeutigen Inhaber. Klappen Sie einen Kartentyp auf, um seine Rollen zu sehen, und innerhalb jeder Rolle die Benutzer mit der Anzahl ihrer Karten. Klicken Sie auf einen Benutzer-Chip, um seine Kartenliste direkt darunter aufzuklappen — jeder Kartenname ist ein Link zur Karten-Detailseite. Der gesamte Baum (Kartentyp → Rolle → Benutzer → Karten) wird in einer einzigen Abfrage geladen, die Navigation ist also sofort. **Aktive Benutzer** und **Inaktive Benutzer** richten sich nach demselben Zeitpunkt wie **Letzte Anmeldung** unter Benutzer & Rollen: der letzten Anmeldung eines Benutzers oder der letzten Nutzung einer angemeldeten Sitzung.

Ein **Namensfilter** oben im Widget schränkt den Baum auf Benutzer ein, die dem eingegebenen Namen oder der E-Mail entsprechen; passende Kartentypen werden automatisch aufgeklappt, damit die Treffer ohne weiteren Klick sichtbar sind. Damit beantworten Sie «Wo erscheint Alice in der Organisation?» in einer Sekunde.

Über das Verzeichnis hinaus öffnet sich ein kleines **Hover-Popover**, sobald der Cursor an anderer Stelle in der App über einem Stakeholder-Namen pausiert — im Stakeholder-Tab einer Karte, beim Risikoeigentümer im Risikoregister oder auf der Risiko-Detailseite — und zeigt das vollständige rollenbasierte Stakeholder-Portfolio dieses Benutzers. Klicken Sie auf eine Karte im Popover, um zu ihr zu springen. Das Popover ruft pro Benutzer und Sitzung nur einmal die Daten ab.

## Dashboards anpassen { #customizing-dashboards }

Benutzer, deren Rolle `admin.dashboards` (**Dashboards der Startseite verwalten** — standardmäßig die Admin-Rolle) umfasst, können jedes Dashboard ändern und neue erstellen. Alle anderen sehen die Dashboards wie konfiguriert.

![Dashboard - Anpassungsmodus](../assets/img/de/03_dashboard_anpassen.png)

### Anpassungsmodus

Klicken Sie neben den Dashboard-Tabs auf **Anpassen**, um das aktuelle Dashboard zu bearbeiten. Das Layout ist 12 Spalten breit; in einem schmaleren Fenster ordnen sich die Widgets auf sechs Spalten um, auf einem Telefon auf eine, in der Reihenfolge ihrer Anordnung. Im Anpassungsmodus:

- **Verschieben** Sie ein Widget, indem Sie es am Griff ziehen; das Raster ist 12 Spalten breit, und die anderen Widgets machen Platz.
- **Ändern Sie die Größe** eines Widgets an seinem rechten Rand, seinem unteren Rand oder der Ecke, per Maus oder Touch (auf einem hochkant gehaltenen Smartphone oder Tablet ist das Layout schreibgeschützt). Das benachbarte Widget passt sich beim Ziehen an: Es wird schmaler, wenn sein Nachbar wächst, und wieder breiter, wenn dieser schrumpft; kann es nicht weiter schrumpfen, rutscht es in die nächste Zeile. Darunterliegende Zeilen rücken von selbst nach unten und wieder nach oben. Das Widget rastet beim Ziehen am Raster ein, und im Anpassungsmodus bleiben unter dem letzten Widget vier leere Zeilen frei, sodass sich die unterste Zeile höher ziehen lässt; scrollen Sie zuerst, bis der Griff deutlich innerhalb des Fensters liegt.
- **Entfernen** Sie ein Widget mit seiner Schließen-Schaltfläche.
- **Konfigurieren** Sie eine KPI-Kachel, ein Diagramm, den Aktivitäts-Feed oder eine Rangliste der Datenqualität oder ein Widget [Inventaransichten](#inventaransichten) mit der Zahnrad-Schaltfläche.
- **Machen Sie Änderungen rückgängig** oder **wiederholen** Sie sie: **Rückgängig** und **Wiederholen** gehen die seit dem Öffnen von Anpassen vorgenommenen Änderungen Schritt für Schritt durch (je ein Verschieben, Ändern der Größe, Hinzufügen, Entfernen oder Konfigurieren) — mit den beiden Schaltflächen der Symbolleiste oder mit Strg+Z / Strg+Umschalt+Z (⌘ auf dem Mac). **Verwerfen** verwirft weiterhin alle auf einmal.

Klicken Sie auf **Speichern**, um die Änderungen für alle zu übernehmen, oder auf **Verwerfen**, um zum Dashboard im bisherigen Zustand zurückzukehren.

### Widgets hinzufügen und wiederherstellen

**Widget hinzufügen** öffnet eine Seitenleiste mit allen Widgets, gruppiert nach **KPIs**, **Diagramme**, **Übersicht**, **Mein Arbeitsbereich** und **Administration**. Klicken Sie auf eines, um es zum Dashboard hinzuzufügen; bei einer KPI-Kachel oder einem Diagramm öffnet sich zuerst die Konfiguration. Einige Widgets sind nur im Katalog und auf keinem integrierten Dashboard – etwa die Liste [Inventaransichten](#inventaransichten). Jedes integrierte Widget bleibt im Katalog, sodass ein versehentlich entferntes Widget — etwa **Letzte Aktivitäten** — durch erneutes Hinzufügen wiederhergestellt wird. Widgets, die nur einmal pro Dashboard vorkommen dürfen, sind ausgegraut und als bereits hinzugefügt markiert, wenn sie vorhanden sind.

Ein Widget behält seine eigene Berechtigung, wo immer es platziert wird: Ein zum Dashboard «Übersicht» hinzugefügtes Admin-Widget wird weiterhin nur Benutzern mit `admin.users` angezeigt.

### Eine KPI-Kachel konfigurieren

Eine KPI-Kachel zeigt entweder eine der integrierten Kennzahlen (Karten gesamt, Datenqualität, offene Aufgaben usw.) oder eine von Ihnen definierte Zahl:

- **Kartentyp** (optional): Nur Karten eines Typs zählen, optional eingeschränkt auf einen Untertyp, einen Genehmigungsstatus, eine Lebenszyklusphase oder die [Filter](#filters) weiter unten.
- **Messgröße**: **Anzahl** der Karten, **Summe** bzw. **Durchschnitt** eines Zahlen-, Kosten- oder Prozentfelds dieses Typs oder einer [Kennzahl](#measures) oder ein **Anteil** — die eingegrenzte Anzahl als Prozentsatz derselben Karten ohne die Filter (zum Beispiel der Anteil genehmigter Anwendungen).
- **Ein Anstieg ist**: **Gut** oder **Schlecht** — legt fest, ob ein Aufwärtstrend grün oder rot dargestellt wird.
- **Sparkline**: zeichnet die letzten 30 Tageswerte der Kachel unter die Zahl.
- **Zweite Kennzahl**: zeigt bei einer eingegrenzten Anzahl **von N** (die ungefilterte Anzahl) oder den **Anteil am Gesamten** neben der Zahl.

Eine neue KPI-Kachel erfasst ihren ersten Wert, sobald das Dashboard gespeichert wird; ihr Trend beginnt daher am nächsten Tag. Eine Summe oder ein Durchschnitt eines Kostenfelds wird nur Benutzern angezeigt, die Kosten sehen dürfen, zählt nur die Karten, die im aktuellen Geschäftsjahr live sind (die Regel des Kostenberichts), und nennt dieses Jahr unter dem Wert. Budget oder Ist-Kosten einer Initiative zählen, sofern sie PPM-Positionen hat, nur mit den Positionen dieses Jahres, wie im [Kostenbericht](reports.md). Der Verlauf einer solchen Kachel wurde mit dieser Änderung (Version 2.203.2) einmalig neu gestartet: Die auf die alte Weise erfassten Verlaufsdaten wurden entfernt, sodass die Kachel keinen Verlauf zeigt, bis ein neuer Vergleichspunkt erfasst wurde.

Kacheln, die aus einem Modulbericht gespeist werden (offene Risiken, überfällige Risiken, Compliance-Score, gefährdete Initiativen, Prozesse ohne Diagramm), erscheinen im Katalog, wenn das Modul aktiviert ist und Sie dessen Berechtigung besitzen; sie zeigen keinen Trend, weil die Modulberichte keinen Verlauf speichern.

### Ein Diagramm konfigurieren

Ein Diagramm gruppiert Karten nach einer **Dimension** und misst jede Gruppe mit einer **Messgröße**:

| Dimension | Gruppiert Karten nach |
|-----------|-----------------------|
| **Kartentyp** | Kartentyp |
| **Untertyp** | Untertyp des gewählten Kartentyps |
| **Genehmigungsstatus** | Genehmigt, ausstehend, ungültig, abgelehnt |
| **Lebenszyklusphase** | Der aktuellen Lebenszyklusphase |
| **Datenqualität** | Datenqualitätsstufe (0–25 %, 25–50 %, …) |
| **Erstellungsmonat** | Monat, in dem die Karte erstellt wurde |
| **Ein Feld** | Jedes Einfachauswahl- oder Ja/Nein-Feld des gewählten Kartentyps |
| **Einzelne Karten** | Eine Gruppe pro Karte des gewählten Typs — eine Treemap der Kosten pro Anwendung, die Anwendungen mit den meisten IT-Komponenten. Die größten Gruppen bleiben erhalten (**Angezeigte Kategorien (höchstens)**, standardmäßig zwanzig, bis zu zweihundert), der Rest wird unter *Sonstige* zusammengefasst — oder bei einem Durchschnitt oder Anteil, die sich nicht summieren lassen, weggelassen. Das Widget weist dann unter dem Diagramm darauf hin: „Die 20 größten Karten werden angezeigt; 37 weitere sind in „Sonstige“ enthalten“. Ein Klick auf eine Karte öffnet sie |
| **Verknüpfte Karte** | Die Karte am anderen Ende eines Beziehungstyps — Anwendungen pro Organisation, IT-Komponenten pro Anbieter, Kosten pro Geschäftsfähigkeit. Eine Karte, die mit mehreren verknüpften Karten verbunden ist, zählt unter jeder; Karten ohne Verknüpfung fallen unter *Keine*; die zwanzig größten Gruppen bleiben erhalten, der Rest wird unter *Sonstige* zusammengefasst |
| **EOL-Abdeckung** | Ob eine Anwendung oder IT-Komponente eine endoflife.date-Verknüpfung, ein manuelles Lebensende-Datum oder keines von beidem hat |
| **Go-live-Monat** / **Lebensende-Monat** | Der Monat, in den das Aktiv- bzw. Lebensende-Datum der Karte fällt, über 18 Monate: sechs zurück und elf voraus — Inbetriebnahmen pro Monat oder ein Lebensende-Kalender |

Das Dimensionsmenü ist gruppiert: **Karte**, **Daten**, **Felder**, **Verknüpfte Karten** und **Zustand**.

#### Kennzahlen { #measures }

Die Messgröße ist **Anzahl der Karten**, die **Summe** bzw. der **Durchschnitt** eines Zahlen-, Kosten- oder Prozentfelds oder einer dieser Kennzahlen: die **Beziehungen eines Typs** an jeder Karte (wie viele IT-Komponenten eine Anwendung nutzt) oder ihr **Datenqualitäts**-Score. **Anteil** zeigt je Gruppe die eingegrenzte Anzahl als Prozentsatz der ungefilterten. Angeboten werden nur Kartentypen, die Sie lesen können, und Kostenfelder nur Benutzern, die Kosten sehen dürfen; Kosten zählen nur die Karten, die im aktuellen Geschäftsjahr live sind, und das Diagramm nennt dieses Jahr. Budget oder Ist-Kosten einer Initiative zählen, sofern sie PPM-Positionen hat, nur mit den Positionen dieses Jahres.

#### Filter { #filters }

Neben einem Genehmigungsstatus und einer Lebenszyklusphase kann ein Diagramm oder KPI auf Karten eingegrenzt werden, die **verwaist** sind (überhaupt keine Beziehung), **veraltet** (seit 90 Tagen nicht aktualisiert), **ohne Stakeholder**, mit **fehlendem** Lebensende oder die eine Beziehung eines bestimmten Typs **haben** oder **nicht haben** — mit denselben Definitionen wie die Filter des Inventars und der Datenqualitätsbericht.

| Diagramm | Am besten für |
|----------|---------------|
| **Balken** / **Säulen** | Gruppen vergleichen, horizontal oder vertikal |
| **Gestapelte Säulen** | Zwei Dimensionen als gestapelte Balken mit Legende — Kartentyp nach Lebenszyklusphase, Fähigkeitsebene nach Genehmigungsstatus |
| **Gestapelte Balken** | Die horizontale Form gestapelter Säulen, für zwei Dimensionen, deren erste lange Namen hat — Anwendungen pro Organisation nach Lebenszyklusphase |
| **Linie** | Einen Verlauf über die Zeit, etwa pro Monat erstellte Karten |
| **Fläche** | Eine Linie mit gefüllter Fläche darunter — ein Verlauf über die Zeit, auch der Verlauf einer KPI |
| **Kreis** / **Ring** | Anteile an einem Ganzen |
| **Radar** | Mehrere Kategorien auf einer Form verglichen — die durchschnittliche Datenqualität jedes Kartentyps; mit einer zweiten Dimension eine Form pro Wert (siehe unten) |
| **Blasen** | Die Karten eines Typs, platziert auf zwei Kennzahlen, mit einer optionalen dritten für die Größe jeder Blase (siehe unten) |
| **Kalender-Heatmap** | Wie viele Karten an jedem Tag der letzten drei Monate geändert wurden (siehe unten) |
| **Karte** | Wo sich Karten befinden: ein Punkt pro Stadt oder Land, gelesen aus einem Standortfeld – Organisationen nach Mitarbeiterzahl bemessen, jeweils eine Division (siehe unten) |
| **Tachometer** | Eine Rate gegenüber einem Ziel: ein Anteil (die genehmigten Anwendungen), die durchschnittliche Datenqualität, ein Prozentfeld oder ein Compliance-Wert auf einer Skala von 0–100, oder eine Anzahl bzw. Summe gegenüber einem **Ziel**. Zwei Schwellenwerte (**Warnung ab**, **Gut ab**) teilen die Skala in rote, gelbe und grüne Bereiche, umgekehrt, wenn ein Anstieg schlecht ist; zwei vorgefertigte Tachometer, **Datenqualität** und **Genehmigte Anwendungen**, stehen im Katalog bereit |
| **Heatmap** | Zwei Dimensionen gleichzeitig — zum Beispiel Lebenszyklusphase gegen Genehmigungsstatus; **Werte im Diagramm anzeigen** gibt den Wert in jeder Zelle aus |
| **Treemap** | Anteile bei vielen Gruppen; **Werte im Diagramm anzeigen** gibt den Wert auf jeder Kachel aus |
| **Sankey** | Den Fluss eines Beziehungstyps zwischen den verbundenen Karten, mit einer Dimension Ihrer Wahl an jedem Ende |

Ein Sankey nimmt einen Beziehungstyp und gruppiert **jedes Ende** für sich: nach Kartentyp, Untertyp, Genehmigungsstatus, Lebenszyklusphase, Datenqualität, einem Feld des Typs dieses Endes oder den **Karten selbst** — Organisation → Anwendung zeigt, welche Organisationen welche Anwendungen nutzen, wobei die zwanzig größten Karten an jedem Ende erhalten bleiben und der Rest unter *Sonstige* zusammengefasst wird; das Widget weist dann unter dem Diagramm darauf hin, und **Angezeigte Kategorien (höchstens)** hebt die Grenze an. Ein Klick auf einen Kartenknoten öffnet die Karte.

Ein **Radar** zeichnet eine Form über die Werte seiner Dimension auf einer gemeinsamen Skala (0–100 bei einem Prozentwert). **Dann nach** ist optional: Mit einer zweiten Dimension zeichnet es eine Form pro Wert davon, höchstens die sechs größten, jeweils in eigener Farbe mit Legende. Bei weniger als drei Kategorien wird es stattdessen als Balken gezeichnet — ein Radar über zwei Dimensionen als gestapelte Balken. Ein Klick auf ein Radar öffnet nichts.

Ein **Blasen**diagramm zeigt jede Karte des gewählten **Kartentyps** als eine Blase, daher ist der Kartentyp erforderlich:

- **Horizontale Achse (X)** und **Vertikale Achse (Y)**: die beiden Kennzahlen, die die Blase platzieren — ein Zahl-, Kosten- oder Prozentfeld, die Anzahl der Beziehungen eines Typs oder der Datenqualitätswert. Eine Karte ohne Wert für eine von beiden wird ausgelassen.
- **Blasengröße** (optional): eine dritte Kennzahl; größere Werte ergeben größere Blasen. Ohne Angabe sind alle Blasen gleich groß.
- **Einfärben nach** (optional): ein Wert, den jede Karte genau einmal hat — Untertyp, Genehmigungsstatus, Lebenszyklusphase, Datenqualität, EOL-Abdeckung oder ein Einfachauswahlfeld — mit Legende.
- **Angezeigte Blasen (höchstens)**: Die Karten mit den größten Werten bleiben erhalten, standardmäßig 100 und bis zu 500 — nach Größe, wenn es eine Größenkennzahl gibt, sonst nach der horizontalen Kennzahl; das Widget nennt, wie viele weitere nicht angezeigt werden.

Gestrichelte Linien markieren die Mitte jeder Achse (50 bei einem Prozentwert) und teilen das Diagramm in vier Quadranten — technische gegen funktionale Eignung, Kosten gegen Datenqualität. Beim Überfahren einer Blase erscheinen die Karte und ihre Werte; ist der Klick-Durchgriff aktiv, öffnet ein Klick die Karte. Die Filter des Diagramms grenzen die Karten wie bei jedem Diagramm ein. Eine Kostenkennzahl wird nur Benutzern angeboten, die Kosten sehen dürfen, und zählt nur Karten, die im aktuellen Geschäftsjahr aktiv sind, wie jedes Kostendiagramm.

Eine **Kalender-Heatmap** hat eine Zelle pro Tag der letzten 92 Tage, schattiert danach, wie viele verschiedene Karten an diesem Tag geändert wurden; die Beschriftung darunter nennt die Zahl der im gesamten Zeitraum geänderten Karten. Sie wird aus dem Änderungsverlauf gezählt, sodass eine an drei verschiedenen Tagen bearbeitete Karte an jedem davon zählt. Als Änderung gilt, dass die Karte selbst erstellt, bearbeitet, archiviert oder wiederhergestellt wird, ihr Genehmigungsstatus, ihre Beziehungen, Tags, Stakeholder oder Dokumente; ein Kommentar, eine Aufgabe oder eine zur Karte versendete Umfrage zählt nicht. Ihre einzige Einstellung ist ein optionaler **Kartentyp**; sie zeigt nur Karten, die Sie sehen dürfen, und ein Klick auf einen Tag öffnet nichts.

Eine **Karte** platziert die Karten eines **Kartentyps** auf einer Weltkarte, ein Punkt pro Ort, gelesen aus einem Textfeld der Karte:

- **Standortfeld**: das Textfeld mit dem Standort jeder Karte, geschrieben als **Stadt, Land** – `Munich, Germany`, `Chicago, USA`. Ein Land allein (`Germany`), oder ein ausgeschriebenes Land hinter einem Ort, den die Liste nicht kennt (`Flaach, Switzerland`), setzt die Karte auf dieses Land, blasser dargestellt; ein Standort mit mehreren Städten (`Munich & Berlin, Germany`) verwendet die erste. Ein US-Bundesstaat, eine kanadische Provinz, ein australischer Bundesstaat oder eine britische Landesteil-Nation kann für das Land stehen (`Austin, TX`, `London, Ontario`, `Perth, Scotland`); kann der letzte Teil zwei Länder meinen (`CA` ist Kanada und Kalifornien), entscheidet die Stadt, und liegt sie in keinem von beiden, wird die Karte nicht platziert. Ein zwei- oder dreistelliger Code, den die Stadt nicht bestätigt, wird beiseitegelegt und nicht als Land gelesen, denn ein Kanton, Land oder eine Provinz teilt seine Buchstaben oft mit einem Land: `Genève, GE` ist Genf, nicht Georgien, und `Milano, MI` ist Mailand. Aus demselben Grund platziert ein Code hinter einem Ort, den die Liste nicht kennt, nichts (`Satigny, GE`, `Smalltown, US`): Die Karte wird als nicht platziert gezählt, bis das Land ausgeschrieben ist. `St.` wird als *Saint* oder *Sankt* gelesen (`St. Gallen`), und das chinesische, japanische und arabische Komma trennt die Teile wie das lateinische. Ein Platzhalter wie `NA` oder `APAC` oder ein Text mit mehr als 200 Zeichen wird nicht platziert. Orte werden offline mit einer mitgelieferten Liste der Städte der Welt ab 15.000 Einwohnern und aller Länder abgeglichen, auf Englisch und in gängigen lokalen Schreibweisen (`München`, `Köln`); eine Karte funktioniert daher ohne Internetverbindung, und nichts wird nach außen gesendet. Die Positionen der Städte stammen von [GeoNames](https://www.geonames.org/) und stehen unter CC BY 4.0. Nur Kartentypen mit einem Textfeld lassen sich darstellen.
- **Punktgröße** (optional): ein Zahlen-, Kosten- oder Prozentfeld. Karten am selben Ort teilen sich einen Punkt, und seine Größe summiert das Feld über die Karten, unter denen **keine weitere platzierte Karte** in ihrer Hierarchie liegt – die Mitarbeiterzahl einer Division wird also nicht noch einmal zu der ihrer Teams addiert. Ein Team ohne eigenen Wert (oder, bei Kosten, ohne Wert im aktuellen Geschäftsjahr) verdeckt den Wert seiner Division nicht. Ein Team ohne eigenen Wert (oder, bei Kosten, ohne Wert im aktuellen Geschäftsjahr) verdeckt den Wert seiner Division nicht. Mit **Anzahl der Karten** richtet sich die Punktgröße danach, wie viele Karten dort sind.
- **Nur darunter** (optional): Wählen Sie eine Karte, um sie und alles darunter in ihrer Hierarchie anzuzeigen. Die Auswahl listet die Karten als eingerückten Baum auf, sodass ein Team unter seiner Division zu finden ist. Zwei Weltkarten nebeneinander, jede unter ihrer eigenen Division, zeigen, wo die einzelnen Divisionen sitzen. Die Karte wird über ihren Namenspfad (`NexaTech Industries / Sales`), wie ihn die Hierarchie Ihnen anzeigt, gespeichert, nicht über eine interne ID, sodass das Widget nach einer Arbeitsbereich-Übertragung weiter funktioniert; wird die Karte umbenannt oder verschoben oder dürfen Sie sie nicht sehen, weist das Widget darauf hin – wählen Sie sie dann erneut. Da der Name mit dem Widget gespeichert wird, kann ihn jeder lesen, der das Dashboard öffnen kann, auch Personen, die die Karte selbst nicht sehen dürfen: Schränken Sie ein breit geteiltes Dashboard nicht auf eine Karte ein, deren Name vertraulich ist.

Die Weltkarte zoomt passend auf ihre Punkte; mit Ziehen verschieben Sie sie. Das Mausrad scrollt weiterhin das Dashboard und zoomt die Karte nicht. Beim Überfahren eines Punkts erscheinen der Ort, seine Größe und die dortigen Karten; ist der Klick-Durchgriff aktiv, öffnet ein Klick auf einen Punkt mit nur einer Karte diese. Unter der Weltkarte zählt das Widget die Karten, die es nicht platzieren konnte – fahren Sie über die Zahl, um die nicht erkannten Standorte zu sehen – sowie die Karten ganz ohne Standort. Die Filter des Diagramms schränken die Karten ein wie bei jedem Diagramm, und eine Kostengröße zählt nur die Karten, die im aktuellen Geschäftsjahr aktiv sind.

Diagramme können auch einen Modulbericht darstellen: Risiken nach Stufe oder Status, Compliance-Scores nach Regulierung, Terminplan-Status im PPM und BPM-Reifegrad stehen im Katalog, wenn das Modul aktiviert ist und Sie dessen Berechtigung besitzen. Ein Modulbericht kann als jedes Diagramm mit einer Dimension dargestellt werden, auch als Radar und Fläche, aber nicht als Heatmap, gestapeltes Diagramm, Sankey, Blasen-, Kalender-Heatmap oder Karte. Tags können noch nicht als Dimension oder Filter verwendet werden.

Vorgefertigte Diagramme stehen in der Familie **Diagramme** des Katalogs, jeweils angeboten, wenn Ihr Metamodell die nötigen Bausteine enthält:

- **Anwendungen pro Organisation**, **Lebensende-Kalender**, **Veraltete Karten nach Typ** und das Sankey **Organisation → Anwendung**
- **Anwendungen nach TIME-Modell**: ein Ring der Anwendungen nach TIME-Modell — angeboten, wenn der Typ Anwendung sein Feld TIME-Modell hat
- **Funktionale vs. technische Eignung**: eine Heatmap der technischen gegen die funktionale Eignung der Anwendungen, mit der Anzahl in jeder Zelle — angeboten, wenn der Typ Anwendung beide Felder hat
- **Datenqualität nach Kartentyp**: das Radar des Übersichts-Dashboards
- **Karten pro Tag aktualisiert**: eine Kalender-Heatmap aller Kartentypen
- **Organisationen auf einer Karte**: jede Organisation nach ihrem Standort platziert, nach Mitarbeiterzahl bemessen – angeboten, wenn der Organisationstyp ein Textfeld **location** (und für die Größe ein Zahlenfeld **headCount**) hat

Aktivieren Sie den Klick-Durchgriff, damit Leser das [Inventar](inventory.md) oder den Bericht hinter einem Balken oder Segment öffnen können (Balken-, Säulen-, gestapelte Säulen-, gestapelte Balken-, Linien-, Flächen-, Kreis-, Ring- und Treemap-Diagramme, die Kartenknoten eines Sankey und die Blasen eines Blasendiagramms und die Einzelkarten-Punkte einer Karte). **Werte im Diagramm anzeigen** gibt den Wert auf jedem Balken, jeder Säule, Kachel oder Zelle aus (Balken-, Säulen-, gestapelte Säulen-, gestapelte Balken-, Treemap- und Heatmap-Diagramme). Eine Vorschau im Dialog zeigt das Diagramm so, wie es erscheinen wird.

### Dashboards verwalten { #managing-dashboards }

Das Menü **⋮** neben den Tabs wirkt auf das aktuelle Dashboard:

| Aktion | Was sie bewirkt |
|--------|-----------------|
| **Neues Dashboard** | Erstellt ein leeres Dashboard, das Sie mit Widgets füllen können |
| **Duplizieren** | Kopiert das Dashboard mit allen Widgets — ein schneller Einstieg für eine Variante eines integrierten Dashboards |
| **Einstellungen** | Name, Beschreibung, Symbol und **Zugriff**: die Rollen, die das Dashboard sehen dürfen. Lassen Sie den Zugriff leer, um es allen anzuzeigen; das integrierte Admin-Dashboard wird mit einem Zugriff ausgeliefert, der auf die Rollen gesetzt ist, die Benutzer verwalten dürfen (bei einer Neuinstallation die Admin-Rolle). Unter dem Feld sind die Berechtigungen aufgeführt, die die Widgets des Dashboards benötigen: Eine Rolle ohne sie sieht dort nichts, unabhängig vom Zugriff. Benutzer mit `admin.dashboards` sehen immer jedes Dashboard |
| **Ausblenden** / **Einblenden** | Entfernt das Dashboard aus den Tabs aller anderen, ohne es zu löschen |
| **Nach links verschieben** / **Nach rechts verschieben** | Ändert die Reihenfolge der Tabs |
| **Auf Standard zurücksetzen** | Nur integrierte Dashboards: stellt die Widgets und das Layout wieder her, die Turbo EA mitliefert — und beim Admin-Dashboard die Rollen, die sein Zugriff auflistet |
| **Löschen** | Nur benutzerdefinierte Dashboards: löscht das Dashboard für alle |

Ein Upgrade von Turbo EA überschreibt nie ein von Ihnen geändertes Dashboard. Wenn ein Release ein integriertes Dashboard verbessert, bringt **Auf Standard zurücksetzen** die neue Version ein. Ein Standard-Widget, das auf einem Kartentyp oder Feld beruht, das Ihr Metamodell nicht mehr hat — Anwendungen nach TIME-Modell ohne das Feld TIME-Modell des Typs Anwendung —, bleibt beim Zurücksetzen außen vor.

Jede Änderung an einem Dashboard — erstellt, bearbeitet, dupliziert, zurückgesetzt oder gelöscht, einschließlich der hinzugefügten oder entfernten Widgets — wird im [Audit-Log](../admin/audit-log.md#administrative-actions) aufgezeichnet. Dashboards werden bei einem [Workspace-Transfer](../admin/workspace-transfer.md) mitgenommen.
