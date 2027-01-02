# Metamodell

Das **Metamodell** definiert die gesamte Datenstruktur Ihrer Plattform — welche Kartentypen existieren, welche Felder sie haben, wie sie zueinander in Beziehung stehen und wie Kartendetailseiten aufgebaut sind. Alles ist **datengesteuert**: Sie konfigurieren das Metamodell über die Administrator-Oberfläche, nicht durch Codeänderungen.

![Metamodell-Konfiguration](../assets/img/de/20_admin_metamodell.png)

Navigieren Sie zu **Admin > Metamodell**, um auf den Metamodell-Editor zuzugreifen. Er hat sieben Tabs: **Kartentypen**, **Beziehungstypen**, **Berechnungen**, **Tags**, **Metamodell-Graph**, **EA-Prinzipien** und **Compliance-Regulierungen**.

## Kartentypen

Der Kartentypen-Tab listet alle Typen im System auf. Turbo EA wird mit 14 integrierten Typen über vier Architekturebenen ausgeliefert:

| Ebene | Typen |
|-------|-------|
| **Strategie & Transformation** | Ziel, Plattform, Initiative |
| **Geschäftsarchitektur** | Organisation, Geschäftsfähigkeit, Geschäftskontext, Geschäftsprozess |
| **Anwendung & Daten** | Anwendung, Schnittstelle, Datenobjekt |
| **Technische Architektur** | IT-Komponente, Technologiekategorie, Anbieter, System |

### Kategorien (Architekturebenen)

Jeder Kartentyp gehört zu einer **Kategorie** — der Architekturebene, unter der er gruppiert wird. Die Reihenfolge der Kategorien ist die Reihenfolge der Ebenen überall dort, wo sie dargestellt werden: im Typfilter des Inventars, im **Metamodell-Graphen** und in den Bahnen der Layered Dependency View, jeweils in der Farbe der Kategorie und in der Sprache des Lesers.

- **Die vier vordefinierten Ebenen sind gesperrt.** Strategie & Transformation, Geschäftsarchitektur, Anwendung & Daten und Technische Architektur können weder umbenannt, umgefärbt noch gelöscht werden und sind in jede unterstützte Sprache übersetzt.
- **Eigene erstellen.** Geben Sie im Feld **Kategorie** des Typ-Editors oder von **+ Neuer Typ** einen Namen ein, den es noch nicht gibt, und wählen Sie **Kategorie „…“ erstellen**. Wählen Sie eine Farbe, fügen Sie bei Bedarf Übersetzungen hinzu, und der Typ wird der neuen Kategorie zugeordnet.
- **Jeden Typ verschieben.** Auch vordefinierte Typen lassen sich verschieben — legen Sie zum Beispiel die Schnittstelle in eine eigene Ebene *Integration*.
- **Kategorien verwalten.** Die Schaltfläche **Kategorien verwalten** neben **+ Neuer Typ** listet alle Kategorien mit ihrer Farbe und der Anzahl der Kartentypen, die sie verwenden. Mit den Pfeilen ändern Sie die Reihenfolge der Ebenen (eine eigene Ebene kann zwischen zwei vordefinierten liegen), mit dem Stift benennen Sie eine eigene Kategorie um, färben sie um oder übersetzen sie, und mit dem Papierkorb löschen Sie sie. Eine Kategorie, die noch von einem Kartentyp verwendet wird, lässt sich nicht löschen — ordnen Sie dessen Typen zuerst einer anderen Kategorie zu.

![Kategorien verwalten](../assets/img/de/100_admin_metamodell_kategorien.png)

### Einen benutzerdefinierten Typ erstellen

Klicken Sie auf **+ Neuer Typ**, um einen benutzerdefinierten Kartentyp zu erstellen. Konfigurieren Sie:

| Feld | Beschreibung |
|------|-------------|
| **Schlüssel** | Eindeutiger Bezeichner (ein Buchstabe, gefolgt von Buchstaben und Ziffern, ohne Leerzeichen oder andere Zeichen, z. B. `myCustomType`) — kann nach der Erstellung nicht geändert werden |
| **Bezeichnung** | Anzeigename in der Benutzeroberfläche |
| **Symbol** | Google Material Symbol-Symbolname |
| **Farbe** | Markenfarbe für den Typ (verwendet in Inventar, Berichten und Diagrammen) |
| **Kategorie** | Die Architekturebene, unter der der Typ gruppiert wird — wählen Sie eine vorhandene Kategorie oder geben Sie einen neuen Namen ein, um eine zu erstellen (siehe [Kategorien](#kategorien-architekturebenen)) |
| **ArchiMate-Element** | Optional: das ArchiMate-Element, als das Karten dieses Typs in ArchiMate-Diagrammen gezeichnet werden (siehe [ArchiMate®-Zuordnung](#archimate-mapping)) |
| **Hat Hierarchie** | Ob Karten dieses Typs Eltern-/Kind-Beziehungen haben können |

### Einen Typ bearbeiten

Klicken Sie auf einen beliebigen Typ, um die **Typ-Detail-Schublade** zu öffnen. Hier können Sie konfigurieren:

#### Typfarbe

Jeder Kartentyp — auch die vordefinierten — hat eine anpassbare Farbe, die im Inventar, in Berichten, Abhängigkeitsansichten und Diagrammen verwendet wird. So können Sie Turbo EA an die visuellen Konventionen Ihrer Organisation anpassen. Um alle zugeordneten Kartentypen in einem Schritt nach ihrer ArchiMate®-Ebene einzufärben, verwenden Sie **ArchiMate-Farben anwenden** (siehe [ArchiMate-Farben](#archimate-colours)).

- Wählen Sie eine Farbe über das Farbfeld im Drawer. Ein Hinweis erscheint, wenn die gewählte Farbe einen sehr geringen Kontrast zu hellen oder dunklen Hintergründen hat.
- Vordefinierte Typen zeigen neben dem Farbfeld eine **Zurücksetzen**-Schaltfläche, sobald die Farbe vom Turbo-EA-Standard abweicht — Sie können also jederzeit zur Standardpalette zurückkehren.
- Text auf Typfarben (Chips, Diagrammformen) wechselt für die Lesbarkeit automatisch zwischen Schwarz und Weiß, sowohl im hellen als auch im dunklen Modus.
- Der Farbwähler zeigt neben der Palette eine **Live-Vorschau**: Typname, Chip, Kartensymbol, Subtyp, Karten-ID-Pill und ein Abhängigkeitsdiagramm-Knoten, jeweils einmal im hellen und einmal im dunklen Modus, die sich bei der Auswahl live aktualisiert.

#### Felder { #fields }

Felder definieren die benutzerdefinierten Attribute, die auf Karten dieses Typs verfügbar sind. Jedes Feld hat:

| Einstellung | Beschreibung |
|-------------|-------------|
| **Schlüssel** | Eindeutiger Feldbezeichner |
| **Bezeichnung** | Anzeigename |
| **Typ** | text, multiline_text, number, cost, percentage, boolean, date, url, single_select oder multiple_select. Ein Prozentsatz ist eine Zahl von 0 bis 100, die als Fortschrittsbalken dargestellt und mit einem Schieberegler oder durch exakte Eingabe bearbeitet wird. Ein Boolean wird aus einer Ja/Nein-Liste gewählt, **Keine** leert ihn; er erscheint als grüne *Ja*- oder blaue *Nein*-Marke bzw. als —, wenn nicht gesetzt, was der Inventarfilter **(leer)** erfasst |
| **Optionen** | Für Auswahlfelder: die verfügbaren Auswahlmöglichkeiten mit Bezeichnungen und optionalen Farben. Ordnen Sie sie mit den Pfeilen nach oben und unten neben jeder Option um: Menüs und Filter listen die Optionen in dieser Reihenfolge, und die Chips eines Mehrfachauswahlwerts folgen ihr auf jeder Karte. |
| **Hilfetext** | Optionale Hinweise zum Feld. Beim Lesen einer Karte erscheint er als Info-Symbol neben der Feldbezeichnung (zum Lesen des Texts darüberfahren oder fokussieren) und als Tooltip an der Spaltenüberschrift des Felds im Inventar; beim Bearbeiten einer Karte steht dasselbe Symbol neben dem Feld. Er wird pro Sprache verfasst und kann von jedem Metamodell-Administrator gesetzt werden; bei einem von einer Erweiterung beigesteuerten Feld ist er schreibgeschützt |
| **Pflichtfeld** | Ob das Feld verpflichtend ist — siehe die Durchsetzungsregeln unten |
| **Datenqualität** | Der Beitrag jedes Felds zum Wert wird im Bereich **Datenqualität** verwaltet (siehe unten) |
| **Nur lesen** | Verhindert manuelle Bearbeitung (nützlich für berechnete Felder) |

**So werden Pflichtfelder durchgesetzt.** Beim Erstellen einer Karte sind diese Felder nie erforderlich — Karten können schnell angelegt und später vervollständigt werden. Solange ein Pflichtfeld leer ist, bleibt die Datenqualitätsbewertung der Karte bei **0**, und die Kartendetailseite zeigt ein Warnbanner mit den auszufüllenden Feldern. Beim Bearbeiten eines Kartenbereichs wird ein noch leeres Pflichtfeld mit einem Hinweis markiert, verhindert aber nicht das Speichern des Bereichs, sodass eine Karte Feld für Feld vervollständigt werden kann; das Leeren eines Pflichtfelds, das bereits einen Wert hat, wird sowohl im Editor als auch von der API abgelehnt. Boolesche und schreibgeschützte (berechnete) Felder sind ausgenommen.

Die integrierten Attribute Beschreibung, Lebenszyklus und Subtyp sind keine Felder, haben aber im Kartentyp-Editor jeweils eine eigene Zeile mit einer Bearbeiten-Schaltfläche, in der sie erforderlich gemacht werden können (siehe [Erforderliche integrierte Attribute](#required-built-in-attributes)).

Klicken Sie auf **+ Feld hinzufügen**, um ein neues Feld zu erstellen, oder klicken Sie auf ein bestehendes Feld, um es im **Feldeditor-Dialog** zu bearbeiten.

#### Abschnitte

Felder werden in **Abschnitte** auf der Kartendetailseite organisiert. Sie können:

- Benannte Abschnitte erstellen, um verwandte Felder zu gruppieren
- Abschnitte auf **1-Spalten**- oder **2-Spalten**-Layout einstellen
- Felder in **Gruppen** innerhalb eines Abschnitts organisieren (dargestellt als einklappbare Unterüberschriften)
- Felder innerhalb eines Abschnitts per Drag-and-drop neu anordnen und über die **Verschieben**-Aktion in einen anderen Abschnitt verschieben
- Ein Feld aus seiner Gruppe lösen, indem Sie es auf der Zone **Hier ablegen, um ein Feld aus seiner Gruppe zu lösen** am Ende jeder Spalte ablegen, die eine Gruppe enthält — das Feld landet ungruppiert am Ende dieser Spalte

Der spezielle Abschnittsname `__description` fügt Felder zum Beschreibungsabschnitt der Kartendetailseite hinzu.

#### Karten-ID

Aktivieren Sie **Karten-ID-Generierung**, um Karten dieses Typs eine stabile, lesbare ID zu geben (z. B. `APP-00001`). Die ID erscheint als Pille zum Kopieren neben dem Kartentyp auf der Detailseite, als optionale sortier- und filterbare Spalte im Inventar, in Excel-Exporten und in Formeln berechneter Felder (über `data.reference`).

Die **Nummer wird immer automatisch erzeugt**; steuern lässt sich nur das **Präfix**. Beim Einschalten wird ein vorgeschlagenes Präfix (aus dem Typnamen abgeleitet, z. B. `APP-`) als Text angezeigt – zum Ändern auf den Stift klicken. Zwei Einstellungen steuern die Nummer:

- **Beginn bei** – die erste Nummer der Serie (Standard `1`).
- **Min. Stellen** – Breite der Nullauffüllung (Standard `5`), sodass `1` als `00001` erscheint. Es ist ein Minimum; die Nummern werden länger, sobald sie es überschreiten. Ein **Beispiel** zeigt live die erste ID.

IDs sind **global eindeutig, schreibgeschützt und werden nie wiederverwendet oder geändert**. Die Nummernfolge wird **je Präfix workspaceweit** geführt, sodass Typen mit gleichem Präfix eine durchgehende, kollisionsfreie Serie bilden. Sobald Karten dieses Typs IDs haben, ist das gesamte Format – Präfix, Beginn und Min. Stellen – gesperrt (die Felder werden schreibgeschützt); nur das Ausschalten bleibt möglich. Das Speichern weist bestehenden Karten nie IDs zu; nutzen Sie die separate Schaltfläche **IDs generieren**, um den Rückstand bei Bedarf zu füllen (mit Fortschrittsanzeige und Bestätigung).

#### Datenqualitätsbewertung { #data-quality-scoring }

Der **Datenqualitätswert** einer Karte ist ein gewichtetes Maß für ihre Vollständigkeit. Jeder beitragende Faktor – jedes Feld sowie fünf integrierte Faktoren – wird an einer Stelle verwaltet: im **Datenqualität**-Tab des Kartentyp-Editors. (Der Editor ist in Registerkarten unterteilt – Allgemein, Beziehungen, Stakeholder-Rollen und Datenqualität – Übersetzungen sind über das Symbol in der Kopfzeile verfügbar.)

**Pflichtfelder haben Vorrang vor der Bewertung.** Solange ein Pflichtfeld einer Karte leer ist, bleibt ihr Wert unabhängig von den Gewichtungen bei **0** — die gewichtete Berechnung greift erst, wenn alle Pflichtfelder ausgefüllt sind (boolesche und schreibgeschützte Felder sind ausgenommen; siehe die Einstellung **Pflichtfeld** oben). Dasselbe gilt für ein noch leeres [erforderliches integriertes Attribut](#required-built-in-attributes) und für eine [erforderliche Stakeholder-Rolle](#required-stakeholder-roles), die auf der Karte niemand innehat.

Ein Feld gilt als ausgefüllt, sobald es einen Wert enthält. Bei einem Ja/Nein-Feld zählen sowohl **Ja** als auch **Nein** – nur **Keine** gilt als leer –, und ein Zahlenfeld zählt, wenn es 0 enthält.

Die Wichtigkeit jedes Faktors wird mit einem einfachen Schieberegler über vier Stufen festgelegt, der auch die zugrunde liegende Zahl anzeigt:

- **Ignorieren (0)** – vollständig aus dem Wert ausgeschlossen.
- **Normal (1)** – zählt einfach (Standard).
- **Wichtig (2)** – zählt doppelt.
- **Kritisch (3)** – zählt dreifach.

Der Bereich listet die fünf **integrierten Faktoren** – **Beschreibung**, **Lebenszyklus** (ob ein Lebenszyklusdatum gesetzt ist), **Pflichtbeziehungen**, **Pflicht-Tags** und **Stakeholder-Rollen** (ein einziger Slot, erfüllt, sobald der Karte jemand in einer Rolle zugewiesen ist, die zur Datenqualität zählt) – gefolgt von jedem Feld, gruppiert nach seinem Abschnitt, jeweils mit demselben Schieberegler. Setzen Sie zum Beispiel den **Lebenszyklus** auf *Ignorieren* für einen Typ, dessen Karten berechtigterweise nie Datumsangaben tragen, damit sie nicht abgewertet werden. Eine Wichtigkeit von *Ignorieren* nimmt einen Faktor nur aus der gewichteten Bewertung heraus: Ist Beschreibung oder Lebenszyklus zugleich ein [erforderliches integriertes Attribut](#required-built-in-attributes), setzt ein leeres Attribut den Wert trotzdem auf 0, und ebenso eine [erforderliche Stakeholder-Rolle](#required-stakeholder-roles), die niemand innehat, unabhängig von der Wichtigkeit der **Stakeholder-Rollen**.

Ein Balken zur **Wertzusammensetzung** unterhalb der [Genehmigungsanforderungen](#approval-requirements) zeigt den Anteil jedes Faktors am maximal möglichen Wert, sodass Sie auf einen Blick sehen, welche Faktoren dominieren. Im Karten-Layout der Registerkarte **Allgemein** zeigt jedes Feld – sowie die integrierten Abschnitte Beschreibung, Lebenszyklus und Beziehungen – ein kleines Abzeichen mit seiner aktuellen Stufennummer, sodass Sie die Gewichtung sehen, ohne die Registerkarte zu verlassen.

Benutzer sehen das Ergebnis Faktor für Faktor direkt auf der Karte: Fährt man mit der Maus über den Datenqualitätsring, werden die Slots aufgelistet, die den Wert am stärksten erhöhen würden; ein Klick öffnet die vollständige Aufschlüsselung (siehe [Kartendetails](../guide/card-details.md#card-header)).

Das Ändern einer Wichtigkeit bewertet sofort jede vorhandene Karte dieses Typs neu. Neue Felder sind standardmäßig *Normal* und zählen somit zur Bewertung, sobald Sie sie hinzufügen.

#### Genehmigungsanforderungen { #approval-requirements }

Eine Karte kann immer erst genehmigt werden, wenn ihre **Pflichtbeziehungen** und **Pflicht-Tag-Gruppen** vorhanden sind. Zwei weitere Regeln lassen sich je Kartentyp einschalten, im Block **Genehmigungsanforderungen** oben auf dem Tab **Datenqualität** des Kartentyp-Editors. Beide sind **standardmäßig ausgeschaltet**. Jede Änderung wird sofort gespeichert – ein Schalter, sobald Sie ihn umlegen, der Mindestscore, sobald Sie das Feld verlassen oder die Eingabetaste drücken –, sodass es keine Schaltfläche **Speichern** zu drücken gibt.

- **Pflichtfelder müssen ausgefüllt sein** — eine Karte kann nicht genehmigt werden, solange eines ihrer Pflichtfelder leer ist. Pflicht bedeutet die Einstellung **Pflichtfeld** des Feldes (siehe [Felder](#fields)); für den Subtyp der Karte ausgeblendete Felder, Ja/Nein-Felder und schreibgeschützte Felder zählen nie. Die [erforderlichen integrierten Attribute](#required-built-in-attributes) und [erforderlichen Stakeholder-Rollen](#required-stakeholder-roles) zählen ebenfalls. Ein leeres Pflichtfeld oder integriertes Attribut oder eine erforderliche Rolle, die niemand innehat, setzt den Datenqualitätsscore der Karte bereits auf **0**, sodass sie auch jedes der unten beschriebenen Minima verfehlt.
- **Mindest-Datenqualität** — eine Karte kann nicht genehmigt werden, solange ihr Score unter dem in **Mindestscore** festgelegten Prozentsatz (1–100) liegt; das Feld erscheint, sobald der Schalter eingeschaltet ist. Verglichen wird der Score so, wie Benutzer ihn auf der Karte sehen, auf ganze Prozent gerundet: Bei einem Minimum von 70 besteht eine Karte mit 70 %, eine mit 69 % nicht.

Die Regeln gelten **nur im Moment der Genehmigung einer Karte**:

- Bereits genehmigte Karten bleiben genehmigt. Das Einschalten einer Regel, das Anheben des Minimums oder ein später sinkender Score widerruft keine Genehmigung. Das Bearbeiten einer genehmigten Karte setzt sie wie bisher auf **Ungültig**, und sie muss die Regeln dann erfüllen, um erneut genehmigt zu werden.
- **Ablehnen** und **Auf Entwurf zurücksetzen** werden nie blockiert.
- Dieselbe Prüfung gilt überall, wo eine Karte genehmigt werden kann: die Aktion **Genehmigen** auf der Karte, das Genehmigen mehrerer Karten per [Massenbearbeitung](../guide/inventory.md#mass-edit), das Erstellen von Karten in großer Zahl über die API und der [MCP-Server](mcp.md). Fehlt etwas, sehen Benutzer die Aktion **Genehmigen** deaktiviert, mit einer Liste dessen, was fehlt; jeder Eintrag führt dorthin, wo er ergänzt wird (siehe [Genehmigungsworkflow](../guide/card-details.md#approval-workflow)).

**Wahl zwischen den beiden Regeln.** Verwenden Sie **Pflichtfelder**, [erforderliche integrierte Attribute](#required-built-in-attributes) und [erforderliche Stakeholder-Rollen](#required-stakeholder-roles) für die wenigen Angaben, die bekannt sein müssen, bevor jemand freigibt — ein Verantwortlicher, eine Beschreibung, eine Geschäftskritikalität, eine Hosting-Art. Verwenden Sie einen **Mindestscore**, wenn es darauf ankommt, dass die Karte insgesamt vollständig ist, ohne auf einem einzelnen Feld zu bestehen. Beide lassen sich kombinieren. Ein Minimum ist nur sinnvoll, wenn jede Karte des Typs es erreichen kann: Ein Faktor, der für manche Karten nicht zutrifft, sollte nicht gegen sie zählen. Geben Sie ihm die Gewichtung *Ignorieren* (siehe [Datenqualitätsbewertung](#data-quality-scoring)), blenden Sie das Feld für die Subtypen aus, zu denen es nicht passt, oder markieren Sie eine Pflichtbeziehung für einen Subtyp als nicht erforderlich (siehe [Subtypen](#subtypes-sub-templates)).

!!! warning "Machen Sie kein Feld zum Pflichtfeld, das niemand von Hand ausfüllen kann"
    Ein Feld, das nicht schreibgeschützt ist, aber nur von einer installierten Erweiterung oder vom PPM-Modul gesetzt wird, kann auf der Karte nicht ausgefüllt werden. Ist ein solches Feld als **Pflichtfeld** markiert, während **Pflichtfelder müssen ausgefüllt sein** eingeschaltet ist, können Karten, deren Feld noch leer ist, erst genehmigt werden, wenn die Erweiterung oder PPM es füllt. Lassen Sie solche Felder optional.

#### Erforderliche integrierte Attribute { #required-built-in-attributes }

Beschreibung, Lebenszyklus und Subtyp sind in jede Karte integriert, statt als Felder definiert zu sein, doch der Kartentyp-Editor zeigt jedes von ihnen als Feldzeile, im selben Kasten wie ein benutzerdefiniertes Feld, wo dieses Attribut konfiguriert wird:

| Attribut | Wo seine Zeile steht |
|-----------|------------------|
| **Beschreibung** | Tab **Allgemein**, Karten-Layout, im Abschnitt **Beschreibung**, unter **Name** |
| **Lebenszyklus** | Tab **Allgemein**, Karten-Layout, im Abschnitt **Lebenszyklus** |
| **Subtyp** | Tab **Allgemein**, unter der Überschrift **Subtypen**, oberhalb der Liste der Subtypen |

Die Zeile eines erforderlichen Attributs trägt denselben Punkt wie ein Pflichtfeld. Fahren Sie mit der Maus über die Zeile oder setzen Sie den Tastaturfokus darauf, und klicken Sie auf ihre Schaltfläche **Bearbeiten**, um **Integriertes Attribut bearbeiten** zu öffnen. Wie der [Feldeditor-Dialog](#fields) zeigt er **Schlüssel**, **Bezeichnung** und **Typ** des Attributs, diese sind jedoch schreibgeschützt: Nur **Pflichtfeld** lässt sich ändern. Klicken Sie auf **Speichern**, um die Änderung zu übernehmen, oder auf **Abbrechen**, um das Attribut unverändert zu lassen. Alle drei sind standardmäßig ausgeschaltet.

Ein erforderliches integriertes Attribut verhält sich wie ein Pflichtfeld:

- Solange es leer ist, bleibt der Datenqualitätswert der Karte bei **0**, und das Warnbanner der Kartendetailseite nennt es, ebenso wie die Aufschlüsselung der Datenqualität.
- Ist **Pflichtfelder müssen ausgefüllt sein** eingeschaltet (siehe [Genehmigungsanforderungen](#approval-requirements)), kann eine Karte nicht genehmigt werden, solange es leer ist, und es wird unter dem Fehlenden aufgeführt. Auch eine Mindest-Datenqualität wird verfehlt, da der Score 0 ist.

Was als ausgefüllt gilt:

| Attribut | Ausgefüllt, wenn |
|-----------|-------------|
| **Beschreibung** | Die Beschreibung nicht leer ist |
| **Lebenszyklus** | Mindestens ein Lebenszyklusdatum gesetzt ist |
| **Subtyp** | Ein Subtyp gewählt ist |

Stakeholder sind kein integriertes Attribut: Sie werden Rolle für Rolle erforderlich gemacht, mit dem Schalter **Erforderlich** jeder Stakeholder-Rolle (siehe [Erforderliche Stakeholder-Rollen](#required-stakeholder-roles)).

Eine Anforderung, die keine Karte erfüllen könnte, gilt nicht. **Pflichtfeld** lässt sich für **Beschreibung** oder **Lebenszyklus** nicht einschalten, solange dieser Abschnitt in den Kartendetails ausgeblendet ist, und für **Subtyp** nicht bei einem Kartentyp ohne Subtypen; der Dialog nennt den Grund. Eine bereits eingeschaltete Anforderung lässt sich immer ausschalten und speichern, sodass Sie den Abschnitt nicht wieder einblenden oder einen Subtyp hinzufügen müssen, nur um sie aufzuheben. Aus diesem Grund bleibt die Zeile eines ausgeblendeten Abschnitts im Karten-Layout stehen. Die Wichtigkeit des entsprechenden Faktors auf *Ignorieren* zu setzen, hebt eine Anforderung nicht auf.

Anders als ein Pflichtfeld kann ein bereits ausgefülltes erforderliches integriertes Attribut weiterhin geleert werden — eine Beschreibung gelöscht, die Daten eines Lebenszyklus entfernt. Das Bearbeiten einer genehmigten Karte setzt sie weiterhin auf **Ungültig**, und sie muss die Regeln dann erfüllen, um erneut genehmigt zu werden.

Das Speichern einer Änderung bewertet die vorhandenen Karten des Typs sofort neu. Bereits genehmigte Karten bleiben genehmigt.

#### Subtypen (Unter-Vorlagen) { #subtypes-sub-templates }

Subtypen fungieren als **Unter-Vorlagen** innerhalb eines Kartentyps. Jeder Subtyp kann steuern, welche Felder für Karten dieses Subtyps sichtbar sind, während alle Felder auf der Ebene des Kartentyps definiert bleiben.

Zum Beispiel hat der Typ Anwendung die Subtypen: Geschäftsanwendung, Microservice, AI Agent und Deployment. Ein Administrator könnte serverbezogene Felder für den SaaS-Subtyp ausblenden, da sie dort nicht relevant sind.

**Feldsichtbarkeit pro Subtyp konfigurieren:**

1. Öffnen Sie einen Kartentyp im Metamodell-Admin.
2. Klicken Sie auf einen beliebigen Subtyp-Chip, um den **Subtyp-Vorlagen**-Dialog zu öffnen.
3. Schalten Sie die Feldsichtbarkeit mit den Schaltern um — deaktivierte Felder werden für Karten dieses Subtyps ausgeblendet.
4. Ausgeblendete Felder werden von der Datenqualitätsbewertung ausgeschlossen, sodass Benutzer nicht für Felder bestraft werden, die sie nicht sehen können.

Wenn bei einer Karte kein Subtyp ausgewählt ist (oder der Typ keine Subtypen hat), sind alle Felder sichtbar. Ausgeblendete Felder behalten ihre Daten — wenn sich der Subtyp einer Karte ändert, bleiben zuvor ausgeblendete Werte erhalten.

**Subtyp umbenennen:** Klicken Sie auf den Stift neben seinem Chip, geben Sie die neue Bezeichnung ein und drücken Sie die Eingabetaste (oder klicken Sie woandershin); Escape bricht ab. Nur die Bezeichnung ändert sich: Der Schlüssel, den die Karten speichern, bleibt gleich, und die Übersetzungen des Subtyps (bearbeitet über das Übersetzungssymbol in der Kopfzeile) bleiben unverändert.

**Für einen Subtyp nicht erforderliche Beziehungen:**

Eine am Kartentyp als Pflicht markierte Beziehung gilt für jede Karte dieses Typs. Passt sie zu einem Subtyp nicht — etwa eine SaaS-Anwendung ohne hostende IT-Komponente —, öffnen Sie den Dialog **Subtyp-Vorlage** und aktivieren Sie sie unter **Für diesen Subtyp nicht erforderliche Beziehungen**. Die Liste zeigt nur die Pflichtbeziehungen des Typs, jeweils mit ihrem Verb aus Sicht dieses Kartentyps. Für Karten dieses Subtyps blockiert die Beziehung die Freigabe nicht mehr, zählt nicht mehr gegen die Datenqualitätsbewertung, und die Kartendetailansicht kennzeichnet sie nicht mehr als **Pflicht**; sie wird weiterhin angezeigt, wenn der Beziehungstyp sichtbar geschaltet ist. Karten anderer Subtypen und Karten ohne Subtyp benötigen sie weiterhin. Beim Speichern werden die vorhandenen Karten des Typs sofort neu bewertet.

#### Stakeholder-Rollen

Definieren Sie benutzerdefinierte Rollen für diesen Typ (z.B. «Anwendungseigner», «Technischer Eigner»). Jede Rolle hat **kartenebene Berechtigungen**, die beim Zugriff auf eine Karte mit der anwendungsweiten Rolle des Benutzers kombiniert werden. Siehe [Benutzer & Rollen](users.md) für mehr zum Berechtigungsmodell.

Ein von Ihnen erstellter Typ startet mit zwei Rollen, **Verantwortlicher** und **Beobachter**, mit denselben Berechtigungen wie bei den integrierten Typen. Bearbeiten, archivieren oder löschen Sie sie wie jede andere Rolle. Wenn Sie eigene Rollen hinzufügen, bleiben sie erhalten.

Verwenden Sie die Pfeile **nach oben** und **nach unten** an einer Rolle, um ihre Position in der Liste zu ändern. Der Tab **Stakeholder** einer Karte und die Rollenauswahl zeigen die Rollen in dieser Reihenfolge. Rollen, die nicht zur Datenqualität zählen (siehe **Zählt für die Datenqualität** weiter unten), stehen auf einer Karte immer zuletzt unter **Diese Karte verfolgen**, damit Personen, die eine Karte nur verfolgen, nie für ihre Verantwortlichen gehalten werden.

Jede Rolle hat einen **Schlüssel** (die auf Karten gespeicherte Kennung, die auch von den `stakeholder:<Rollenschlüssel>`-Import-/Exportspalten verwendet wird) und eine **Bezeichnung** (was Benutzer sehen). Der Schlüssel folgt derselben Konvention wie jeder andere Metamodell-Schlüssel — nur Buchstaben und Ziffern, beginnend mit einem Buchstaben, 3–50 Zeichen, üblicherweise camelCase wie `businessArchitect`. Er wird automatisch aus der Bezeichnung abgeleitet, sodass Sie ihn selten selbst eingeben müssen.

Geben Sie einer Rolle eine **Beschreibung**, um festzuhalten, was sie in Ihrer Organisation bedeutet – was ein *Vertragsverantwortlicher* unterzeichnet, wofür ein *Technischer Verantwortlicher* einsteht. Benutzer sehen sie als Info-Symbol neben der Rolle auf dem Tab **Stakeholder** einer Karte, unter dem Rollennamen in der Rollenauswahl, als Tooltip an der Spaltenüberschrift der Rolle im Inventar, unter **Meine Rollen** im Dashboard und im Stakeholder-Verzeichnis. Die Beschreibung wird wie die Bezeichnung pro Sprache übersetzt: Jede aktivierte Sprache hat im Rolleneditor unter **Übersetzungen** ein eigenes Beschreibungsfeld, und auch der **Übersetzungsdialog** des Typs listet sie auf. Eine leer gelassene Sprache greift auf die englische Beschreibung zurück. Die integrierten Rollen (**Verantwortlicher**, **Beobachter**, die beiden Anwendungsverantwortlichen, **IT-Projektleiter** und **Prozessverantwortlicher**) werden in jeder Sprache mit einer Beschreibung geliefert, die Sie wie jede andere bearbeiten oder löschen können; außerdem speichert die Schaltfläche **Speichern** in der Kopfzeile des Drawers auch eine Rolle, die Sie auf diesem Tab bearbeiten.

Jede Rolle trägt außerdem einen Schalter **Zählt für die Datenqualität**. Die Datenqualität hat genau einen Stakeholder-Slot, und dieser gilt als erfüllt, sobald der Karte jemand in einer Rolle zugewiesen ist, bei der dieser Schalter aktiv ist. Deaktivieren Sie ihn für rein passive Rollen — der integrierte **Beobachter** wird bereits deaktiviert ausgeliefert, damit das Beobachten einer Karte nicht als Verantwortung zählt. Ein Typ, bei dem alle Rollen deaktiviert sind, trägt gar keinen Stakeholder-Slot bei. Das Umschalten bewertet sofort alle Karten dieses Typs neu.

Die Berechtigungen einer Rolle bestimmen außerdem, ob ihre Inhaber die **Kostenfelder** einer Karte sehen. Benutzer, deren App-Rolle `costs.view` besitzt, sehen die Kosten auf jeder Karte. Für alle anderen aktivieren Sie **card.view_costs** bei einer Stakeholder-Rolle: Ihre Inhaber sehen dann die Kosten der Karten, auf denen sie diese Rolle innehaben, und können sie ändern, wenn die Rolle auch bearbeiten darf. Die integrierten Rollen werden mit aktivierter Berechtigung ausgeliefert, außer dem **Beobachter** – jeder, der eine Karte ansehen kann, kann sich mit **Diese Karte beobachten** selbst zu deren Beobachter machen, sodass alles, was die Beobachter-Rolle erlaubt, allen offensteht; der Rolleneditor weist bei dieser Rolle darauf hin. Eine von Ihnen erstellte Rolle startet mit deaktivierter Berechtigung. Bedenken Sie, wer eine Rolle vergeben kann: Ein Benutzer, der Stakeholder verwalten darf (die Berechtigung `stakeholders.manage` oder eine Stakeholder-Rolle mit **card.manage_stakeholders**), kann jedem – sich selbst eingeschlossen – eine Rolle zuweisen, die Kosten anzeigt. Wo Kosten für solche Benutzer verborgen bleiben müssen, entziehen Sie ihnen diese Berechtigung oder deaktivieren Sie **card.view_costs** bei den Rollen, die sie zuweisen können. Dieselbe Regel entscheidet, welche Kosten in den [Berichten](../guide/reports.md#costs-in-reports), im [PPM](../guide/ppm.md#permissions) und in den TurboLens-Kennzahlen erscheinen.

Rollen lassen sich auf zwei Arten entfernen:

- **Archivieren** — die Rolle bleibt auf Karten erhalten, die sie bereits verwenden, kann aber nicht mehr zugewiesen werden und gewährt keine Berechtigungen auf Kartenebene mehr. Archivierte Rollen erscheinen über den Schalter **Archivierte anzeigen** und können jederzeit wiederhergestellt werden. Das ist die richtige Wahl für eine Rolle, die tatsächlich verwendet wurde.
- **Löschen** — dauerhaft und nur möglich, solange die Rolle nicht verwendet wird. Turbo EA verweigert das Löschen einer Rolle, die jemand auf einer Karte dieses Typs innehat, die von einer Umfrage verwendet wird oder die letzte aktive Rolle des Typs ist; der Bestätigungsdialog nennt den Grund und bietet stattdessen das Archivieren an. So räumen Sie eine versehentlich angelegte Rolle auf.

Der Schlüssel einer Rolle lässt sich korrigieren, solange **niemand die Rolle innehat** — Umfragen, die sie verwenden, folgen der Umbenennung automatisch, und auch die einzige Rolle eines Typs lässt sich umbenennen, da die Rolle dabei erhalten bleibt. Sobald jemand die Rolle innehat, ist der Schlüssel gesperrt und das Feld erklärt warum. Rollen, die vor dieser Konvention angelegt wurden, behalten ihren bestehenden Schlüssel und funktionieren weiterhin; geprüft wird nur ein neuer oder geänderter Schlüssel.

##### Erforderliche Stakeholder-Rollen { #required-stakeholder-roles }

Jede Rolle trägt außerdem einen Schalter **Erforderlich**, im Bearbeitungsformular der Rolle und im Formular **Neue Stakeholder-Rolle**, unterhalb von **Zählt für die Datenqualität**. Er ist standardmäßig ausgeschaltet. Schalten Sie ihn ein, wenn jede Karte des Typs jemanden in dieser Rolle haben muss — etwa einen *Business Application Owner* für jede Anwendung. In der Rollenliste zeigt eine erforderliche Rolle einen Chip **Erforderlich**.

Einer Karte fehlt eine erforderliche Rolle, solange niemand diese Rolle auf ihr innehat. Dann gilt, wie bei einem leeren Pflichtfeld:

- Das Warnbanner der Kartendetailseite nennt sie (zum Beispiel *Stakeholder: Business Application Owner*), ebenso die Aufschlüsselung der Datenqualität;
- der Datenqualitätswert der Karte bleibt bei **0**;
- ist **Pflichtfelder müssen ausgefüllt sein** eingeschaltet (siehe [Genehmigungsanforderungen](#approval-requirements)), kann die Karte nicht genehmigt werden, und das Genehmigungsmenü führt die Rolle auf; ein Klick darauf öffnet den Tab **Stakeholder** der Karte.

Auf dem Tab **Stakeholder** der Karte ist eine erforderliche Rolle mit demselben roten Sternchen markiert wie ein Pflichtfeld, und solange niemand sie innehat, steht ein Chip **Erforderlich** neben *Kein(e) … zugewiesen*.

**Erforderlich** ist unabhängig von **Zählt für die Datenqualität**: Eine Rolle kann erforderlich sein, ohne den Stakeholder-Slot der Datenqualität zu füllen, und umgekehrt. Nur die eigenen Inhaber der Rolle erfüllen ihre Anforderung; jemand in einer anderen Rolle nicht. Solange eine Rolle archiviert ist, gilt ihre Anforderung nicht, und ihre Zeile zeigt **Archiviert** statt **Erforderlich**; das Wiederherstellen der Rolle lässt sie wieder gelten. Den letzten Inhaber einer erforderlichen Rolle zu entfernen ist erlaubt; der Karte fehlt sie dann wieder. Eine bereits genehmigte Karte bleibt genehmigt. Das Ein- oder Ausschalten von **Erforderlich** sowie das Archivieren, Wiederherstellen oder Löschen einer erforderlichen Rolle bewertet jede Karte des Typs sofort neu.

#### Berechtigungen { #permissions }

Kartentypen können einschränken, was jede Anwendungsrolle mit ihren Karten tun darf. Öffnen Sie die Registerkarte **Berechtigungen** im Typ-Bereich, um eine Matrix aus Rollen und den fünf Kartenaktionen zu erhalten — **Anzeigen**, **Erstellen**, **Bearbeiten**, **Archivieren** und **Löschen**.

![Kartentyp-Berechtigungen](../assets/img/de/85_admin_kartentyp_berechtigungen.png)

Jede Zelle hat drei Zustände:

- **Erben** (Standard) — die systemweite Berechtigung der Rolle entscheidet. Das Symbol zeigt an, welche das derzeit ist.
- **Erlauben** — die Rolle darf diese Aktion für Karten dieses Typs ausführen, auch wenn ihr die Berechtigung global fehlt.
- **Verweigern** — die Rolle darf diese Aktion für Karten dieses Typs nicht ausführen, auch wenn sie die Berechtigung global besitzt.

So können Sie festlegen: «Jeder darf Anwendungen erstellen, aber nur das zentrale Team erstellt Organisationen und Initiativen» — ohne für jeden Kartentyp eine eigene Rolle zu erfinden. Wird **Erstellen** für einen Typ verweigert, verschwindet dieser auch aus dem Erstellungsdialog, dem Diagrammeditor und dem Tabellenimport.

Einige Regeln sind wichtig:

- **Administratoren werden nie eingeschränkt.** Die Administratorzeile ist gesperrt.
- **Stakeholder-Rollen gelten weiterhin.** Wird einer Rolle **Bearbeiten** für einen Typ verweigert, entfällt nur ihre systemweite Berechtigung, nicht die Befugnis als zugewiesene:r Eigentümer:in einer einzelnen Karte. Siehe [Benutzer & Rollen](users.md).
- **Massenbearbeitung folgt einer Verweigerung, nicht einer Erlaubnis.** Ein Typ, der **Bearbeiten** verweigert, blockiert auch Massenbearbeitungen; eine Erlaubnis erteilt nicht die separate Massenbearbeitungsberechtigung.
- Änderungen wirken für andere Benutzer beim nächsten Neuladen der Anwendung.

##### Einen Kartentyp vor einer Rolle ausblenden { #hiding-a-card-type-from-a-role }

Wird **Anzeigen** verweigert, ist der Typ für die Rolle vollständig ausgeblendet. Für ihre Benutzer existieren Karten dieses Typs nicht: Sie fehlen im Inventar, in der Suche, in Zählungen und Exporten, in den Beziehungen und der Hierarchie anderer Karten, in allen Berichten, Grafiken, Abhängigkeitsgraphen und Dashboards sowie in den Listen von BPM, PPM, GRC, Entscheidungen, Diagrammen und TurboLens. Wird eine solche Karte über einen Link geöffnet, erscheint **nicht gefunden** statt **Zugriff verweigert**, sodass die Seite nicht einmal verrät, dass die Karte existiert.

- **Anzeigen zu erlauben wirkt in die andere Richtung.** Einer Rolle, die das Inventar überhaupt nicht durchsuchen darf, kann **Anzeigen** für einen einzelnen Typ erlaubt werden; ihre Benutzer sehen dann die Karten dieses Typs, und zwar nur dieses Typs.
- **Erben hat bei Anzeigen zwei Bedeutungen.** Im Inventar, auf Kartenseiten, in der Suche und in Exporten folgt *Erben* der systemweiten Berechtigung **Anzeigen** der Rolle. In Modulen mit eigener Berechtigung — Berichte, BPM, PPM, Risiken, Entscheidungen, Diagramme, TurboLens — blendet nur ein ausdrückliches **Verweigern** etwas aus, sodass eine Rolle, die Berichte lesen, aber das Inventar nicht durchsuchen darf, ihre Berichte behält.
- **Ein verweigertes Anzeigen sperrt die übrigen Aktionen.** Eine Rolle, die einen Typ nicht sehen darf, kann dessen Karten auch nicht erstellen, bearbeiten, archivieren oder löschen. Die übrigen Zellen der Zeile zeigen ein Schlosssymbol und behalten ihre gespeicherten Werte, die wieder gelten, sobald **Anzeigen** nicht mehr verweigert wird.
- **Stakeholder behalten ihre Karten.** Wer einer Karte über eine Stakeholder-Rolle zugewiesen ist, die das Anzeigen gewährt, sieht diese Karte weiterhin — und nur diese —, auch wenn die eigene Anwendungsrolle ihren Typ nicht anzeigen darf.
- **Ein verweigertes Anzeigen für Initiativen gilt auch in PPM.** Die PPM-Berechtigung holt ausgeblendete Initiativen nicht zurück; die Rolle sieht nur diejenigen, bei denen sie Stakeholder ist.
- **Nicht sichtbare Verknüpfungen bleiben erhalten.** Bearbeitet jemand die Karten, die mit einer Entscheidung, einem Diagramm oder einem Prozessschritt verknüpft sind, bleiben Verknüpfungen zu Karten, die diese Person nicht sehen kann, bestehen.
- **Die Architektur-KI braucht die gesamte Landschaft.** Die Architektur-KI von TurboLens bezieht jede Karte in ihre Überlegungen ein und steht deshalb keiner Rolle zur Verfügung, vor der auch nur ein Kartentyp ausgeblendet ist.

Einiges wird bewusst nicht gefiltert, weil es sich um Veröffentlichungen oder Administration handelt und nicht um das Durchsuchen des Bestands:

- veröffentlichte Webportale und veröffentlichte Diagramme;
- die Zeichnung eines Diagramms sowie der Text einer Entscheidung oder eines Statement of Architecture Work (die damit verknüpften Karten werden gefiltert);
- Werte berechneter Felder, die über die gesamte Landschaft ermittelt werden;
- das Ereignisprotokoll und der Live-Ereignisstream für Administratoren sowie der Workspace-Export;
- Umfragen, die ein Administrator an den Benutzer gesendet hat;
- Erweiterungen, die im Namen des Systems handeln und nicht im Namen eines Benutzers.

#### Übersetzungen

Klicken Sie auf die Schaltfläche **Übersetzen** in der Symbolleiste des Typ-Drawers, um den **Übersetzungsdialog** zu öffnen. Hier können Sie Übersetzungen für alle Metamodell-Bezeichnungen in jeder unterstützten Sprache angeben:

- **Typbezeichnung** — Der Anzeigename des Kartentyps
- **Untertypen** — Bezeichnungen für jeden Untertyp
- **Hierarchie-Verbindungstypen** — Bezeichnungen für jeden Hierarchie-Verbindungstyp
- **Sektionen** — Abschnittsüberschriften auf der Kartendetailseite
- **Felder** — Feldbezeichnungen und Auswahloptionsbezeichnungen
- **Hilfetext** — Der Hilfetext eines Felds, unter dem Feld aufgeführt, sobald er im Feldeditor eingegeben wurde. Eine Änderung auf Englisch aktualisiert auch den Standard-Hilfetext des Felds
- **Stakeholder-Rollen** — Rollennamen und -beschreibungen. Die Beschreibung einer Rolle wird unter ihrem Namen aufgeführt, sobald die Rolle in irgendeiner Sprache eine Beschreibung hat; eine Änderung auf Englisch aktualisiert auch die Standardbeschreibung der Rolle

Übersetzungen werden zusammen mit jedem Kartentyp gespeichert und beim Rendern entsprechend der vom Benutzer ausgewählten Sprache aufgelöst. Nicht übersetzte Bezeichnungen fallen auf den englischen Standard zurück.

### Einen Typ löschen

- **Integrierte Typen** werden weich gelöscht (ausgeblendet) und können wiederhergestellt werden. Die Löschen-Schaltfläche im Typ-Editor ist für sie gesperrt — verwenden Sie stattdessen **Typ ausblenden**.
- **Benutzerdefinierte Typen** — die von Ihnen erstellten — können **dauerhaft gelöscht** werden. Öffnen Sie den Typ, klicken Sie in der Kopfzeile auf **Typ löschen**, und Turbo EA zeigt alles an, was mit der Löschung entfernt wird: die Karten des Typs (mit ihren Beziehungen, Stakeholdern, Kommentaren und Anhängen), die Beziehungstypen, die ihn mit anderen Typen verbinden, die Berechnungen für diesen Typ und seine Stakeholder-Rollen. Geben Sie den Schlüssel des Typs ein, um **Dauerhaft löschen** freizugeben. Die Löschung kann nicht rückgängig gemacht werden; archivierte Karten des Typs werden ebenfalls gelöscht, und jede gelöschte Karte wird im Sicherheits- und Admin-Protokoll sowie im Ereignisverlauf festgehalten.

## Beziehungstypen {: #relation-types }

Beziehungstypen definieren die zulässigen Verbindungen zwischen Kartentypen. Jeder Beziehungstyp spezifiziert:

| Feld | Beschreibung |
|------|-------------|
| **Schlüssel** | Eindeutiger Bezeichner — wird aus Ihrem Verb vorgeschlagen, ist beim Anlegen noch änderbar und danach fest. Der Bearbeitungsdialog des Beziehungstyps zeigt ihn an, weil Excel diesen Namen verwendet: die Spalte `rel:<key>` und den Wert `relation_type` auf dem Blatt `Relations` (siehe [Excel-Import / -Export](../guide/inventory.md#excel-import)) |
| **Bezeichnung** | Bezeichnung der Vorwärtsrichtung (z.B. «nutzt») |
| **Umgekehrte Bezeichnung** | Bezeichnung der Rückwärtsrichtung (z.B. «wird genutzt von») |
| **Quelltyp** | Der Kartentyp auf der «Von»-Seite |
| **Zieltyp** | Der Kartentyp auf der «Nach»-Seite |
| **Kardinalität** | n:m (viele-zu-viele) oder 1:n (eins-zu-viele) |

Klicken Sie auf **+ Neuer Beziehungstyp**, um eine Beziehung zu erstellen, oder klicken Sie auf einen bestehenden, um dessen Bezeichnungen und Attribute zu bearbeiten.

Jede Beziehungszeile trägt außerdem die Schalter **Sichtbar** und **Pflichtfeld** für *jedes* ihrer beiden Enden, benannt nach dem Kartentyp, für den sie gelten: Sichtbar entscheidet, ob die Beziehung auf der Kartendetailseite dieses Typs erscheint, Pflichtfeld, ob sie ausgefüllt werden muss. Ein Beziehungstyp, dessen beide Enden derselbe Kartentyp sind, erhält je Richtung ein eigenes Schalterpaar, sodass die eingehende Seite getrennt von der ausgehenden konfiguriert werden kann.

Aktivieren Sie **Lebenszyklus verfolgen** in der Zeile des Beziehungstyps in der Liste oder in seinem Erstellen- oder Bearbeiten-Dialog – auch bei eingebauten Typen –, um Beziehungen dieses Typs einen eigenen Lebenszyklus zu geben – die fünf Phasen des Karten-Lebenszyklus –, sodass eine Beziehung unabhängig von den beiden verbundenen Karten geplant, aktiv oder beendet sein kann. Auf der Kartendetailseite setzt oder löscht eine Uhr an jeder Beziehung dieses Typs ihre Daten. So bilden Sie zum Beispiel dieselbe Anwendung ab, die mehrere Organisationen ab unterschiedlichen Zeitpunkten nutzen: eine Beziehung pro Organisation, jede mit eigenem Zeitraum. Eine geplante oder beendete Beziehung zählt in Berichten, Flags und berechneten Feldern nicht mehr mit, bleibt aber auf der Karte aufgeführt; eine geplante Beziehung erfüllt weiterhin eine Pflichtbeziehung (und zählt daher im Datenqualitäts-Score), eine beendete erst, wenn die Karte selbst ihr End of Life erreicht hat (siehe [Wann eine Beziehung gilt](../guide/card-details.md#when-a-relation-applies)). Der Schalter steht in jeder Zeile der Beziehungsliste – im Tab **Beziehungen** und im eigenen Beziehungen-Tab eines Kartentyps – nach den Schaltern Sichtbar und Pflichtfeld, sodass Sie sehen, welche Typen ihn verfolgen, und ihn ändern können, ohne den Dialog zu öffnen. Es ist eine einzige Einstellung für den ganzen Beziehungstyp: Beide Zeilen eines Typs, dessen beide Enden derselbe Kartentyp sind, zeigen und ändern denselben Wert. Der Schalter entscheidet nur, ob der Lebenszyklus auf der Karte bearbeitet werden kann: Daten, die eine Beziehung bereits trägt – aus einem Import, der API oder einer Erweiterung –, werden unabhängig davon angezeigt und gezählt, und das Ausschalten löscht keine Daten. Ein Kartenpaar hat pro Beziehungstyp eine Beziehung, daher hat jede Beziehung genau einen Zeitraum. Das Ändern des Schalters wird im Sicherheits- und Admin-Protokoll aufgezeichnet.

![Beziehungsliste mit dem Schalter „Lebenszyklus verfolgen“ an einem Beziehungstyp](../assets/img/de/104_admin_beziehung_lebenszyklus_verfolgen.png)

Die Felder **Bezeichnung** und **Umgekehrte Bezeichnung** werden in der Sprache erfasst, die Sie gerade verwenden — die Feldbeschriftung zeigt an, welche (zum Beispiel *Bezeichnung (Deutsch)*). Beim Umbenennen einer Beziehung wird diese Sprache überall aktualisiert, wo das Verb erscheint: im Abschnitt **Beziehungen** einer Karte, in den Beziehungsspalten des Inventars, in Berichten, Portalen und Diagrammen. Andere Sprachen behalten ihre eigene Formulierung, bis Sie sie übersetzen.

Mit **Übersetzungen verwalten** oben im Reiter Beziehungen, über dessen Untertabs, übersetzen Sie die Verben aller Beziehungen in einem Durchgang in jede aktivierte Sprache. Wählen Sie einen Sprachreiter, tragen Sie die Formulierung neben dem englischen Original ein und speichern Sie — der Zähler auf jedem Reiter zeigt, wie viele Verben in dieser Sprache noch fehlen. Englisch erscheint hier nicht, denn es ist die Formulierung an der Beziehung selbst; ein nicht übersetztes Verb fällt darauf zurück. Derselbe Dialog enthält einen eigenen Abschnitt **Hierarchische Verbindungstypen** mit dem Vokabular jedes hierarchischen Kartentyps, sodass Verben und Verbindungstypen in einem Durchgang übersetzt werden.

### Hierarchie-Verbindungstypen

Für einen Kartentyp mit aktivierter Hierarchie können Sie **Verbindungstypen** definieren — ein kurzes Vokabular, das jede Eltern-Kind-Verbindung benennt. In einem Organisationsbaum lässt sich so eine Tochtergesellschaft als *Vertrieb* und eine andere als *Verkauf* kennzeichnen, ohne einen zweiten Beziehungstyp anzulegen.

1. Öffnen Sie auf dem Tab **Beziehungen** den Untertab **Hierarchische Verbindungstypen** — dort ist jeder Kartentyp mit aktivierter Hierarchie aufgeführt. (Der erste Untertab, **Beziehungstypen**, ist die gewöhnliche Beziehungsliste.) Der Tab **Beziehungen** eines Kartentyps zeigt dasselbe als eine einzelne Zeile oben, auf diesen Typ beschränkt.
2. Klicken Sie auf **Verbindungstypen bearbeiten** und fügen Sie pro Bezeichnung einen Eintrag mit Schlüssel, Namen und Farbe hinzu.
3. Übersetzen Sie die Namen über die Schaltfläche **Übersetzen**, wie jede andere Metamodell-Bezeichnung.

Bearbeiter wählen den Verbindungstyp anschließend im Abschnitt **Hierarchie** der Karte oder in der Spalte **Verbindungstyp** des Inventars. Die Bezeichnung gehört zur untergeordneten Karte und entfällt automatisch, sobald diese auf die oberste Ebene verschoben wird.

Das Entfernen eines Verbindungstyps überschreibt **nicht** die Karten, die ihn bereits verwenden: Sie behalten den gespeicherten Wert und zeigen ihn als unbekannten Verbindungstyp an, bis ihn jemand ändert — ein versehentliches Entfernen geht also nicht mit Datenverlust einher. Der Dialog nennt vor dem Bestätigen die Anzahl der betroffenen Karten.

### Beziehungsattribute

Manche Beziehungen tragen zusätzliche Attribute, die Sie an jeder einzelnen Verknüpfung statt am Beziehungstyp festlegen. Beispielsweise hat die integrierte Beziehung **Organisation → Anwendung** („nutzt") ein Attribut **Nutzungstyp** — setzen Sie es je Verknüpfung auf **Eigentümer**, **Benutzer** oder **Stakeholder**. So können Sie eine Anwendung, die einer Organisation *gehört* und von anderen *genutzt* wird, über einen einzigen Beziehungstyp abbilden. Der gewählte Wert erscheint als farbiger Chip im Abschnitt **Beziehungen** der Karte; legen Sie ihn beim Hinzufügen der Beziehung fest oder später über das Bearbeiten-Symbol in der Beziehungszeile.

Sie können auch **mehrere Beziehungstypen zwischen demselben Paar von Kartentypen** anlegen — etwa eine Organisation, die eine Anwendung *besitzt*, neben einer, die sie *nutzt*. Bevorzugen Sie ein Attribut, wenn Sie Varianten einer einzigen Beziehung beschreiben (das behält eine Spalte im Inventar und eine Linie im Diagramm); legen Sie einen zweiten Beziehungstyp an, wenn die Beziehungen wirklich verschieden sind und eigene Verben, eigene Attribute oder eigene Filter verdienen. Trägt ein Paar mehrere Beziehungstypen, zeigt das Inventar je Beziehungstyp eine eigene Spalte, überschrieben mit seinem Verb und dem verknüpften Kartentyp (*besitzt Anwendung*, *nutzt Anwendung*). Auf einer Karte behält jeder Beziehungstyp seinen eigenen Abschnitt: Abschnitte, die auf denselben Kartentyp zeigen, stehen beieinander, und eine Karte, die Sie über mehr als einen davon verknüpft haben, wird in jedem ihrer Abschnitte mit *Auch …* gekennzeichnet. Ein Beziehungstyp, dessen beide Enden derselbe Kartentyp sind — eine Organisation, die *Standort hat* einer anderen Organisation —, zeigt auf einer Karte *beide* Verben als zwei Abschnitte und im Inventar als zwei Spalten und zwei Filterzeilen; geben Sie einem solchen Typ eine umgekehrte Beschriftung, sonst lesen sich beide Abschnitte gleich.

Trägt ein Paar mehrere Beziehungstypen, können Berichte, Portale und Umfragen einen bestimmten auswählen: Der Portfolio-Bericht bietet eine Gruppierungsachse und einen Filter je Beziehung, die Capability Map einen Filter je Beziehung, Portalfilter und Beziehungsabschnitte werden mit ihrem Verb beschriftet, und der Filter **bezogen auf** einer Umfrage erhält eine Auswahl **Über Beziehung**. Keine Auswahl bedeutet weiterhin „über eine beliebige davon verbunden“.

### Beziehungswerte verwalten

Klicken Sie auf das Symbol **Beziehungswerte verwalten** (Etikett) in einer Beziehungszeile, um die Werte ihrer „Typ"-Attribute zu bearbeiten. Sie können:

- **Eigene Werte hinzufügen** zu einem vorhandenen Auswahlfeld — etwa einen neuen Nutzungstyp über Eigentümer / Benutzer / Stakeholder hinaus.
- **Ein ganz neues Typ-Auswahlfeld hinzufügen** zu einer Beziehung, die keines hat, über **Typ hinzufügen** — auch bei integrierten Beziehungen.

Integrierte Werte (Eigentümer, Benutzer, Stakeholder, die Flussrichtungswerte …) sind **gesperrt**: Sie können nicht umbenannt, umgefärbt oder gelöscht werden. Sie können einen integrierten Wert jedoch **ausblenden**, sodass er auf Karten nicht mehr im Auswahlfeld erscheint — ein bereits gesetzter Wert bleibt sichtbar. Ihre eigenen Werte sind vollständig bearbeitbar und entfernbar.

## Berechnungen

Berechnete Felder verwenden vom Administrator definierte Formeln, um Werte automatisch zu berechnen, wenn Karten gespeichert werden. Siehe [Berechnungen](calculations.md) für die vollständige Anleitung.

## ArchiMate®-Zuordnung {: #archimate-mapping }

Turbo EA kann Diagramme in [ArchiMate-Notation](../guide/diagrams.md#archimate-notation) zeichnen, und die Abhängigkeitsansicht lässt sich auf dem Bildschirm in [ArchiMate-Notation](../guide/reports.md#archimate-notation) anzeigen. Wie eine Karte oder eine Beziehung dort dargestellt wird, bestimmt die **Zuordnung**, die Sie im Metamodell pflegen: Jeder Kartentyp (und, wenn Sie möchten, jeder Untertyp) nennt das ArchiMate-4-Element, als das er gezeichnet wird, und jeder Beziehungstyp nennt die ArchiMate-Beziehung, als die er gezeichnet wird. Die vordefinierten Typen sind bereits zugeordnet; jeder Wert lässt sich ändern oder leeren, und benutzerdefinierte Typen lassen sich auf dieselbe Weise zuordnen. Ein Typ ohne Zuordnung behält in einem ArchiMate-Diagramm die Standardform bzw. den Standardpfeil von Turbo EA.

### Kartentypen und Untertypen

Das Element eines Kartentyps wird im Kartentyp selbst an drei Stellen festgelegt, überall mit derselben Auswahl **ArchiMate-Element**. Die Liste ist nach ArchiMate-Ebenen gruppiert (Motivation, Strategie, Geschäft, Anwendung, Technologie, Implementierung und Migration, Allgemein) und lässt sich nach Namen durchsuchen; neben jedem Element zeigt eine kleine Zeichnung, wie es in einem ArchiMate-Diagramm in der Farbe seiner Ebene aussieht. Leeren Sie das Feld, um den Typ nicht zuzuordnen.

**Beim Erstellen des Typs.** Der Dialog **Kartentyp erstellen**, den **+ Neuer Typ** öffnet, hat direkt unter der Farbe ein Feld **ArchiMate-Element**. Es ist optional: Lassen Sie es leer und legen Sie es später fest.
**Im Typ-Drawer.** Öffnen Sie einen Kartentyp: Das Feld **ArchiMate-Element** steht unter **Typ-Eigenschaften**, direkt unter **Farbe** und über **Unterstützt Hierarchie (Über-/Untergeordnet)** und wird mit dem Rest des Typs gespeichert.
**Pro Untertyp.** Ein Untertyp kann als anderes Element gezeichnet werden als sein Kartentyp — eine IT-Komponente vom Untertyp *Hardware* als Gerät, eine vom Untertyp *SaaS* als Technologieservice. Wenn Sie im Drawer mit **Untertyp hinzufügen** einen Untertyp anlegen, können Sie in einem Feld **ArchiMate-Element** unter Schlüssel und Bezeichnung sofort eines wählen. Klicken Sie bei einem vorhandenen Untertyp auf seinen Chip, um den Dialog **Untertyp-Vorlage** zu öffnen, und wählen Sie das Element im Feld **ArchiMate-Element** oben. Bleibt das Feld leer (es zeigt *Wie der Kartentyp*), wird der Untertyp als Element des Kartentyps gezeichnet.

Stammt ein Wert aus einem importierten Arbeitsbereich und ist dieser Turbo-EA-Version unbekannt, zeigt das Feld ihn unter **Nicht in dieser ArchiMate-Version** an; er wird als nicht zugeordnet behandelt, bis Sie ein anderes Element wählen.

### Beziehungstypen

Die Dialoge zum Erstellen und Bearbeiten eines Beziehungstyps enthalten eine Auswahl **ArchiMate-Beziehung** (wählen Sie **Nicht zugeordnet**, um sie zu leeren) und einen Schalter **Verläuft vom Ziel zur Quelle**.

Eine ArchiMate-Beziehung hat ihre eigene Richtung, und sie entspricht nicht immer der Richtung, in der das Verb Ihrer Beziehung gelesen wird. Der Schalter legt fest, wie beides zusammenpasst: Ausgeschaltet verläuft die ArchiMate-Beziehung vom Quell-Kartentyp der Beziehung zu ihrem Ziel; eingeschaltet verläuft sie vom Ziel zur Quelle. Der Satz unter dem Schalter beschreibt das Ergebnis in Ihren eigenen Worten, sodass Sie es vor dem Speichern prüfen können.

Beispiel: Die vordefinierte Beziehung **Organisation *nutzt* Anwendung** ist **Bedienung** zugeordnet, mit eingeschaltetem Schalter: In ArchiMate bedient die Anwendung die Organisation, daher wird die Linie als *Anwendung bedient Organisation* gezeichnet — die Pfeilspitze der Bedienung zeigt auf die Organisation. **Anwendung *unterstützt* Geschäftsfähigkeit**, zugeordnet zu **Realisierung** mit ausgeschaltetem Schalter, wird als *Anwendung realisiert Geschäftsfähigkeit* gezeichnet.

Der Schalter hat nur Bedeutung, sobald eine Beziehung gewählt ist; wird die Beziehung geleert, wird auch er zurückgesetzt.

### Die Standardzuordnung

Die vordefinierten Kartentypen sind wie folgt zugeordnet. Ein nicht aufgeführter Untertyp wird als Element seines Kartentyps gezeichnet.

| Kartentyp | ArchiMate-Element | Untertypen mit eigenem Element |
|-----------|-------------------|--------------------------------|
| Ziel | Ziel | – |
| Plattform | Gruppierung | – |
| Initiative | Arbeitspaket | – |
| Organisation | Geschäftsakteur | Region → Standort |
| Geschäftsfähigkeit | Fähigkeit | – |
| Geschäftskontext | Geschäftsfunktion | Prozess → Geschäftsprozess; Wertstrom und Customer Journey → Wertstrom; Geschäftsprodukt → Produkt; ESG-Fähigkeit → Fähigkeit |
| Geschäftsprozess | Geschäftsprozess | – |
| Anwendung | Anwendungskomponente | – |
| Schnittstelle | Anwendungsschnittstelle | – |
| Datenobjekt | Datenobjekt | – |
| IT-Komponente | Knoten | Software → Systemsoftware; Hardware → Gerät; SaaS, PaaS und Service → Technologieservice; KI-Modell → Artefakt |
| Tech-Kategorie | Gruppierung | – |
| Anbieter | Geschäftsakteur | – |

Auch die vordefinierten Beziehungstypen sind zugeordnet — zu Realisierung, Bedienung, Zugriff, Zuordnung, Aggregation, Fluss, Auslösung, Einfluss oder Assoziation, jeweils mit gesetzter Richtung —, ebenso die Lineage-Beziehungstypen (Vorgänger / Nachfolger), die als Auslösung vom Vorgänger zum Nachfolger gezeichnet werden. Öffnen Sie einen beliebigen Beziehungstyp, um seine Zuordnung zu sehen oder zu ändern. Änderungen an der Zuordnung werden im Protokoll Sicherheit & Administration festgehalten.

### ArchiMate-Farben {: #archimate-colours }

Zwei Aktionen im Menü **Weitere Aktionen** (die Schaltfläche **⋮** am Ende der Leiste des Tabs **Kartentypen**, nach **+ Neuer Typ**) ändern die Farben von Kartentypen in einem Schritt:

- **ArchiMate-Farben anwenden** gibt jedem Kartentyp, der einem ArchiMate-Element zugeordnet ist, die Farbe der Ebene dieses Elements — Geschäftstypen eine Farbe, Anwendungstypen eine andere usw. Kartentypen ohne Element behalten ihre Farbe. Aktivieren Sie **Typen derselben Ebene abstufen**, um stattdessen jedem Typ einer Ebene seine eigene hellere oder dunklere Abstufung der Ebenenfarbe zu geben, sodass sich z. B. Organisation und Geschäftsprozess weiterhin unterscheiden lassen.
- **Standardfarben wiederherstellen** setzt jeden vordefinierten Kartentyp auf die Farbe zurück, mit der er ausgeliefert wurde. Benutzerdefinierte Kartentypen behalten ihre Farbe; setzen Sie einen bei Bedarf von Hand in seinem Drawer zurück.

Jede Aktion öffnet zuerst einen Dialog, der jeden Kartentyp auflistet, der sich ändern würde, mit aktueller und neuer Farbe nebeneinander, und tut nichts, bis Sie auf **Auf N Typen anwenden** (bzw. **N Typen wiederherstellen**) klicken. Hat bereits jeder Typ die Farbe, sagt der Dialog, dass nichts zu ändern ist. Ausgeblendete Kartentypen sind eingeschlossen.

Diese Aktionen ändern die **Kartentypfarben selbst**, die neuen Farben erscheinen also überall dort, wo eine Typfarbe verwendet wird — im Inventar, in Berichten, in der Layered Dependency View und in Diagrammen in Standardnotation — und zwar für alle Benutzer. Die Ebenenfarben sind getrennte, dunklere Töne derselben Farbtöne wie die hellen Füllungen, die ArchiMate-Diagramme verwenden, damit Symbole und Text auf einer weißen Seite lesbar bleiben; Diagramme in ArchiMate-Notation verwenden immer die eigenen Ebenenfüllungen der ArchiMate-4-Bibliothek (die Farben, die die ArchiMate-4-Bibliothek von DrawIO jeder Ebene gibt), unabhängig von den Kartentypfarben. Jede Farbänderung wird im Protokoll Sicherheit & Administration festgehalten, und ein einzelner vordefinierter Typ lässt sich weiterhin mit der Zurücksetzen-Schaltfläche neben seinem Farbfeld zurücksetzen.

ArchiMate® ist eine eingetragene Marke von The Open Group.

## Tags

Tag-Gruppen und Tags können über diesen Tab verwaltet werden. Siehe [Tags](tags.md) für die vollständige Anleitung.

## EA-Prinzipien

Der Tab **EA-Prinzipien** ermöglicht die Definition von Architekturprinzipien, die die IT-Landschaft Ihrer Organisation steuern. Diese Prinzipien dienen als strategische Leitplanken — zum Beispiel „Wiederverwenden vor Kaufen vor Bauen" oder „Wenn wir kaufen, kaufen wir SaaS".

Jedes Prinzip hat vier Felder:

| Feld | Beschreibung |
|------|-------------|
| **Titel** | Ein prägnanter Name für das Prinzip |
| **Aussage** | Was das Prinzip besagt |
| **Begründung** | Warum dieses Prinzip wichtig ist |
| **Auswirkungen** | Praktische Konsequenzen der Befolgung des Prinzips |

Prinzipien können über den Umschalter auf jeder Karte einzeln **aktiviert** oder **deaktiviert** werden.

Jedes Prinzip hat eine **Referenznummer** (`P-001`, `P-002`, …), die bei der Erstellung vergeben und neben dem Titel angezeigt wird. Referenzen werden pro Instanz nummeriert: Ein Prinzip, das über den [Workspace-Transfer](workspace-transfer.md) übernommen wird, erhält auf dem Ziel die nächste freie Nummer.

### Prinzipien exportieren und importieren {: #principles-import }

**Exportieren** (neben **Neues Prinzip**) lädt alle Prinzipien als `.xlsx`-Datei mit den Spalten `reference_number`, `title`, `description`, `rationale`, `implications`, `is_active` und `sort_order` herunter. Der Export ist zugleich eine gültige Importdatei, sodass Sie Prinzipien in Excel bearbeiten und wieder laden können.

**Importieren** lädt Prinzipien gesammelt aus einer `.xlsx`-Datei. Klicken Sie auf **Vorlage herunterladen**, um eine Beispielarbeitsmappe zu erhalten, füllen Sie pro Zeile ein Prinzip aus und laden Sie die Datei hoch. Jede Zeile wird zuerst über ihre `reference_number`, dann über ihren Titel (ohne Beachtung der Groß-/Kleinschreibung) einem vorhandenen Prinzip zugeordnet:

- Ein zugeordnetes Prinzip wird mit den abweichenden Werten **aktualisiert**; weicht nichts ab, wird die Zeile **übersprungen**. Die Vorschau listet jede aktualisierte Zeile mit den Feldern auf, die sie ändert.
- Jede andere Zeile **legt** ein neues Prinzip mit der nächsten freien Referenz **an**. Eine Referenz, die es auf dieser Instanz nicht gibt, wird nicht wiederverwendet; die Vorschau warnt davor.
- Eine Zeile ohne Referenz, deren Titel zu zwei Prinzipien gehört, wird als mehrdeutig abgelehnt: Ergänzen Sie die Referenz, um anzugeben, welches gemeint ist.
- Eine in der Tabelle fehlende Spalte lässt das Feld unverändert. Eine leere Zelle in `description`, `rationale` oder `implications` leert diesen Text; eine leere Zelle in `is_active` oder `sort_order` lässt den Wert unverändert. `title` ist die einzige Pflichtspalte.
- `is_active` akzeptiert `true` / `false` (auch `yes` / `no`, `1` / `0`); `sort_order` muss eine ganze Zahl sein. Neue Prinzipien ohne `sort_order` werden am Ende der Liste hinzugefügt.
- Ein Titel oder eine Referenz, die in der Datei doppelt vorkommt, oder eine Umbenennung auf den Titel eines anderen Prinzips lässt diese Zeile fehlschlagen.

Bevor etwas geschrieben wird, erhalten Sie eine Vorschau, wie viele Zeilen erstellt, aktualisiert, übersprungen werden und fehlschlagen, mit jedem Fehler und jeder Warnung pro Zeile; nichts ändert sich, bis Sie bestätigen. Der Import erfordert die Berechtigung `admin.metamodel` und wird im [Sicherheits- und Admin-Log](audit-log.md) erfasst.

### Aus dem Prinzipienkatalog importieren

Turbo EA liefert einen **kuratierten Referenzkatalog mit 10 branchenüblichen EA-Prinzipien**, damit Sie nicht bei null anfangen müssen. Öffnen Sie das Avatar-Menü oben rechts und wählen Sie **Referenzkataloge → Prinzipienkatalog**. Dort können Sie:

- Die mitgelieferten Prinzipien durchsuchen (Titel, Beschreibung, Begründung, Auswirkungen).
- Mehrere Einträge auswählen und auf **Importieren** klicken — die ausgewählten Prinzipien erscheinen im Tab „EA-Prinzipien" als reguläre, vollständig editierbare Einträge.
- Sicher erneut importieren: bereits vorhandene Prinzipien (über ihre stabile Katalog-ID erkannt) werden übersprungen, auch wenn Sie sie lokal umbenannt haben. Im Katalog erhalten diese eine grüne „Bereits importiert"-Kennzeichnung.

Verwenden Sie den Katalog als Ausgangspunkt und passen Sie anschließend Titel, Aussage, Begründung und Auswirkungen jedes Prinzips an Ihre Organisation an.

### Wie Prinzipien die KI-Insights beeinflussen

Wenn Sie **KI-Portfolio-Insights** im [Portfolio-Bericht](../guide/reports.md#ai-portfolio-insights) generieren, werden alle aktiven Prinzipien in die Analyse einbezogen. Die KI bewertet Ihre Portfoliodaten anhand jedes Prinzips und berichtet:

- Ob das Portfolio mit dem Prinzip **übereinstimmt** oder es **verletzt**
- Konkrete Datenpunkte als Belege
- Empfohlene Korrekturmaßnahmen

Beispielsweise würde ein „SaaS kaufen"-Prinzip dazu führen, dass die KI On-Premise- oder IaaS-gehostete Anwendungen markiert und Cloud-Migrationsprioritäten vorschlägt.

## Metamodell-Graph

![Visualisierung des Metamodell-Graphen](../assets/img/de/38_metamodell_graph.png)

Der **Metamodell-Graph**-Tab zeigt ein visuelles SVG-Diagramm aller Kartentypen und ihrer Beziehungstypen. Dies ist eine schreibgeschützte Visualisierung, die Ihnen hilft, die Verbindungen in Ihrem Metamodell auf einen Blick zu verstehen.

## Compliance-Regulierungen { #compliance-regulations }

Der **Compliance-Regulierungen**-Tab verwaltet die regulatorischen Frameworks, gegen die der [GRC-Compliance-Scanner](../guide/grc.md#compliance) prüft. Sechs Frameworks sind standardmäßig aktiviert:

| Regulierung | Geltungsbereich |
|-------------|-----------------|
| **EU AI Act** | Anforderungen an auf dem EU-Markt platzierte KI-/ML-Systeme |
| **DSGVO** | EU-Datenschutz-Grundverordnung |
| **NIS2** | EU-Richtlinie zur Netzwerk- und Informationssicherheit 2 |
| **DORA** | EU-Verordnung zur digitalen operationellen Resilienz für Finanzinstitute |
| **SOC 2** | AICPA-Service-Organization-Controls-Trust-Services-Kriterien |
| **ISO/IEC 27001** | Standard für Informationssicherheits-Managementsysteme |

Pro Zeile können Sie:

- Die Regulierung über den Schalter **aktivieren / deaktivieren** — deaktivierte Frameworks werden bei jedem nächsten Scan übersprungen und ihre Befunde aus den Dashboards ausgeschlossen. Bestehende Befunde bleiben erhalten (sie werden nicht gelöscht), falls Sie sie später wieder aktivieren.
- Titel, Beschreibung des Geltungsbereichs und den vom LLM verwendeten Prompt-Kontext **bearbeiten**.
- Mit **+ Neue Regulierung** eine **eigene Regulierung hinzufügen** — etwa HIPAA, interne Richtlinien oder branchenspezifische Frameworks. Eigene Regulierungen sind erstklassig: Sie erscheinen im Regulierungs-Tab, tragen zum Gesamt-Compliance-Score bei und unterstützen dieselben Aktionen auf Befunden (bestätigen, akzeptieren, in Risiko überführen).
- Eine eigene Regulierung **löschen** — eingebaute Regulierungen können nicht gelöscht, nur deaktiviert werden.

Der Compliance-Scanner und der Risk-Promotion-Flow funktionieren **auch ohne konfigurierten KI-Anbieter** — die manuelle Befundeingabe, Statusübergänge und der Weg in das Risikoregister bleiben verfügbar. KI ist nur notwendig, wenn Sie tatsächlich einen neuen Scan auslösen.

## Lebenszyklusphasen {: #lifecycle-phases }

Der Abschnitt **Lebenszyklus** jeder Karte durchläuft fünf feste Phasen: Planung, Einführung, Aktiv, Auslauf und End of Life. Was jede Phase bedeutet, unterscheidet sich je nach Organisation – etwa ob *Auslauf* noch neue Benutzer zulässt oder wann eine Komponente als *End of Life* gilt. Auf dem Tab **Lebenszyklusphasen** halten Sie das einmal für den gesamten Arbeitsbereich fest.

Der Tab zeigt ein Textfeld pro Phase und eine Reihe von Sprach-Tabs (zuerst Englisch, dann jede aktivierte Sprache). In einem neuen Arbeitsbereich sind die Felder in jeder Sprache mit einer Standarderklärung jeder Phase vorbefüllt, sodass die Hilfe von Anfang an vorhanden ist; passen Sie jeden Text an die Arbeitsweise Ihrer Organisation an. Eine leer gelassene Sprache zeigt den englischen Text. Lassen Sie eine Phase leer, um dafür keine Hilfe anzuzeigen – wenn Sie alle fünf Phasen leeren und speichern, wird die Hilfe ganz entfernt. Klicken Sie auf **Speichern**, um die Texte zu übernehmen.

Benutzer sehen die Hilfe zu einer Phase als Info-Symbol neben der Phase in der Lebenszyklus-Zeitleiste jeder Karte; es bleibt auch beim Bearbeiten des Lebenszyklus sichtbar. Die Texte gelten für alle Kartentypen. Das Speichern wird im **Sicherheits- und Verwaltungsprotokoll** festgehalten.

## Karten-Layout-Editor { #card-layout-editor }

Für jeden Kartentyp steuert der **Layout**-Bereich in der Typ-Schublade, wie die Kartendetailseite aufgebaut ist:

- **Abschnittsreihenfolge** — Abschnitte (Beschreibung, EOL, Lebenszyklus, Hierarchie, Tags, Beziehungen und benutzerdefinierte Abschnitte) per Drag & Drop neu anordnen
- **Sichtbarkeit** — Abschnitte ausblenden, die für einen Typ nicht relevant sind. Der Abschnitt **Lebensende** ist die Ausnahme von „angezeigt, solange nicht ausgeblendet“: Er wird standardmäßig nur bei Anwendungen und IT-Komponenten angezeigt und bei jedem anderen Typ, auch bei benutzerdefinierten, ausgeblendet, bis Sie ihn aktivieren. Sein Schalter entscheidet auch, ob der Typ an der Lebensende-Berichterstattung teilnimmt – siehe [Lebensende bei anderen Kartentypen](eol.md#lebensende-bei-anderen-kartentypen)
- **Standarderweiterung** — Wählen, ob jeder Abschnitt standardmäßig erweitert oder eingeklappt startet
- **Aus Filtern ausgeblendet** — Bei einem benutzerdefinierten Abschnitt und beim Abschnitt Beschreibung, sobald er eigene Felder enthält, hält dieser Schalter die Felder des Abschnitts aus den Filterblöcken der Berichte, des PPM-Boards und des Filterdialogs der Web-Portale heraus. Sie werden standardmäßig nicht angezeigt, lassen sich aber jederzeit über **Filter hinzufügen** ergänzen (siehe [Karten eines Berichts filtern](../guide/reports.md#add-filter)). Nutzen Sie ihn für Abschnitte mit vielen Feldern, nach denen selten gefiltert wird, etwa solche, die eine Erweiterung beisteuert. Er ändert nur, welche Filterzeilen angezeigt werden: Die Felder können weiterhin einen Bericht einfärben und gruppieren
- **Spaltenlayout** — 1 oder 2 Spalten pro benutzerdefiniertem Abschnitt festlegen
- **Felder zwischen Abschnitten verschieben** – Über die **Verschieben**-Aktion eines Feldes (neben den Schaltflächen Bearbeiten und Löschen) es in einen anderen Abschnitt verschieben, wobei seine Konfiguration erhalten bleibt

## Ressourcen

Der Tab **Ressourcen** verwaltet die beiden Listen, die auf dem **Ressourcen**-Tab jeder Karte angeboten werden:

- **Linktypen** — die Kategorie eines Dokumentlinks (z. B. *Dokumentation*, *Vertrag*, *Sicherheit*). Jeder Linktyp trägt zudem ein **Symbol**, das neben dem Link angezeigt wird.
- **Dateikategorien** — die einem hochgeladenen Dateianhang zugewiesene Kategorie.

Für jede Liste können Sie:

- **Einen Eintrag hinzufügen** — mit einem Schlüssel (ein kleingeschriebener, auf Karten gespeicherter Bezeichner, nach dem Anlegen unveränderlich), einer Anzeigebezeichnung und — bei Linktypen — einem Symbol.
- **Bezeichnung, Symbol, Sortierreihenfolge und Übersetzungen** jedes Eintrags bearbeiten, auch der integrierten. Die Sortierreihenfolge ist auch die Reihenfolge, in der die Gruppen auf dem **Ressourcen**-Tab einer Karte erscheinen.
- **Aktivieren / Deaktivieren** über den Schalter — deaktivierte Einträge verschwinden aus der Auswahl, vorhandene Werte auf Karten bleiben erhalten.
- **Einen eigenen Eintrag löschen** — integrierte Einträge können nicht gelöscht, nur deaktiviert werden.

Ein integrierter Linktyp **Vertrag** ist standardmäßig aktiviert. Beide Listen sind im **Workspace-Transfer** enthalten und werden so zwischen Instanzen übernommen.
