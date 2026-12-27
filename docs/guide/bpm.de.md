# Geschäftsprozessmanagement (BPM)

Das **BPM**-Modul ermöglicht die Dokumentation, Modellierung und Analyse der **Geschäftsprozesse** einer Organisation. Es kombiniert visuelle BPMN 2.0 Diagramme mit Reifegradbeurteilungen und Berichtswesen.

!!! note
    Das BPM-Modul kann von einem Administrator in den [Einstellungen](../admin/settings.md) aktiviert oder deaktiviert werden. Wenn deaktiviert, sind BPM-Navigation und -Funktionen ausgeblendet.

## Prozessnavigator

![Geschäftsprozessnavigator](../assets/img/de/14_bpm_navigator.png)

Der **Prozessnavigator** organisiert Prozesse in drei Hauptkategorien:

- **Managementprozesse** — Planung, Governance und Steuerung
- **Kerngeschäftsprozesse** — Primäre wertschöpfende Aktivitäten
- **Unterstützungsprozesse** — Aktivitäten, die den Kerngeschäftsbetrieb unterstützen

**Filter:** Typ, Reifegrad (Initial / Definiert / Gesteuert / Optimiert), Automatisierungsgrad, Risiko (Niedrig / Mittel / Hoch / Kritisch), Tiefe (L1 / L2 / L3).

Karten mit einem veröffentlichten BPMN-Diagramm zeigen ein **Ablaufsymbol** — klicken Sie darauf, um das Diagramm im Vollbild zu öffnen, ohne den Navigator zu verlassen (oder von dort zum vollständigen Ablauf-Editor zu springen).

**Spaltenlayout:** Die Werkzeugleiste enthält eine **Spaltenauswahl** — eine, zwei oder drei Spalten —, mit der Sie die Prozesskarten verbreitern oder mehr einer Zeile auf den Bildschirm bringen. Eine Zeile wird nie über mehr Spalten gestreckt, als sie Prozesse enthält, und die Auswahl bleibt zwischen Besuchen erhalten. Die Auswahl wirkt auch auf die verschachtelten Ebenen — jeweils eine Spalte weniger pro Ebene —, sodass tiefe Prozesse beim Aufklappen nicht mehr zu schmalen Streifen zusammengedrückt werden.


**Veröffentlichung:** Der Prozessnavigator kann als schreibgeschütztes [Web-Portal](../admin/web-portals.md) veröffentlicht werden, sodass Personen ohne Turbo-EA-Konto — neue Mitarbeitende, Prüfer, Partner — das Prozesshaus durchsuchen und jeden veröffentlichten BPMN-Ablauf öffnen können.

## BPM-Dashboard

![BPM-Dashboard mit Statistiken](../assets/img/de/15_bpm_dashboard.png)

Das **BPM-Dashboard** bietet eine Führungsübersicht über den Prozessstatus:

| Indikator | Beschreibung |
|-----------|-------------|
| **Gesamtprozesse** | Gesamtzahl der dokumentierten Geschäftsprozesse |
| **Diagrammabdeckung** | Prozentsatz der Prozesse mit einem zugehörigen BPMN-Diagramm |
| **Hohes Risiko** | Anzahl der Prozesse mit hohem Risikoniveau |
| **Kritisches Risiko** | Anzahl der Prozesse mit kritischem Risikoniveau |

Diagramme zeigen die Verteilung nach Prozesstyp, Reifegrad und Automatisierungsgrad. Eine **Top-Risikoprozesse**-Tabelle hilft bei der Priorisierung von Investitionen.

## Prozessfluss-Editor

![BPM Prozessfluss-Editor](../assets/img/de/47_bpm_prozessfluss.png)

Jede Geschäftsprozess-Karte kann ein **BPMN 2.0 Prozessflussdiagramm** haben. Der Editor verwendet [bpmn-js](https://bpmn.io/) und bietet:

- **Visuelle Modellierung** — BPMN-Elemente per Drag & Drop aus der Palette: Aufgaben, Ereignisse, Gateways, Bahnen, Pools und Teilprozesse. Der Eintrag **…** am unteren Ende der Palette öffnet ein durchsuchbares Menü **Create element**, das jeden BPMN-Elementtyp erreicht — Nachrichten-, Timer-, Signal-, Fehler- und Eskalationsereignisse, Transaktionen, Ereignis-Teilprozesse, Aufrufaktivitäten, Sende-/Empfangsaufgaben, Datenobjekte und Datenspeicher (Tastenkürzel `N`). Der Eintrag **+** im Kontextmenü einer ausgewählten Form öffnet das passende Menü **Append element** (Tastenkürzel `A`)
- **Startervorlagen** — Wählen Sie aus 7 vorgefertigten BPMN-Vorlagen für gängige Prozessmuster, darunter eine **Kollaborations**-Vorlage mit zwei Pools und Nachrichtenflüssen (oder beginnen Sie mit einer leeren Zeichenfläche)
- **Elementextraktion** — Wenn Sie ein Diagramm speichern, extrahiert das System automatisch alle Aufgaben, Ereignisse, Gateways, Bahnen, Datenobjekte und Nachrichtenflüsse zur Analyse. Ereignisse behalten ihre Art — ein *Nachrichten*-Startereignis wird als solches aufgeführt, mit dem Namen der empfangenen Nachricht — und Sende-/Empfangsaufgaben tragen die ausgetauschte Nachricht. Die extrahierten Elemente werden in der **Reihenfolge des Prozessablaufs** aufgelistet — entlang der Sequenz- und Nachrichtenflüsse des Diagramms, beginnend beim Startereignis — und nicht nach Elementtyp gruppiert. Schritte innerhalb einer Schleife bleiben zusammen, der Inhalt eines Teilprozesses wird direkt darunter aufgeführt, und Datenobjekte sowie Datenspeicher stehen am Ende
- **Elementfarben** — Wählen Sie ein oder mehrere Elemente aus und verwenden Sie die Farbeimer-Schaltfläche im Kontextmenü, um eine Farbe zuzuweisen. Farben werden in der BPMN-Datei selbst gespeichert und erscheinen daher auch im schreibgeschützten Viewer, in Exporten und Ausdrucken
- **Eigenschaftenpanel** — Das Panel rechts (ein-/ausblenden über die Schieberegler-Schaltfläche in der Werkzeugleiste) bearbeitet, was eine Form nicht zeigen kann: Name und Dokumentation des Elements, die **Nachricht**, das **Signal**, den **Fehler** oder die **Eskalation**, auf die sich ein Ereignis bezieht, die Bedingung eines Sequenzflusses und Mehrfachinstanz-Markierungen. Hier eingegebene Dokumentation erscheint im Prozessnavigator und im schreibgeschützten Viewer

![Menü „Create element“](../assets/img/de/89_bpm_menue_element_erstellen.png)

![Eigenschaftenpanel](../assets/img/de/90_bpm_eigenschaftenpanel.png)

### Pools und Nachrichtenflüsse

Ein Prozess, der mehrere Parteien umfasst — ein Kunde und das Unternehmen, zwei Abteilungen, ein Partnersystem — wird als **Kollaboration** modelliert: ein Pool pro Partei, verbunden durch **Nachrichtenflüsse**. Fügen Sie einen zweiten Pool aus der Palette hinzu (oder starten Sie mit der **Kollaborations**-Vorlage) und zeichnen Sie dann mit dem globalen Verbindungswerkzeug einen Nachrichtenfluss zwischen den beiden Pools — oder von einer Sendeaufgabe, einem Nachrichten-Endereignis oder einem sendenden Nachrichtenereignis im einen Pool zu einer Empfangsaufgabe oder einem Nachrichtenereignis im anderen. Benennen Sie die Nachricht im Eigenschaftenpanel, damit sie überall gleich heißt.

![Kollaborations-Vorlage](../assets/img/de/91_bpm_kollaborationsvorlage.png)

### Elementverknüpfung

BPMN-Elemente können mit **EA-Karten verknüpft** werden. Verknüpfen Sie beispielsweise eine Aufgabe in Ihrem Prozessdiagramm mit der Anwendung, die sie unterstützt. Dies schafft eine nachvollziehbare Verbindung zwischen Ihrem Prozessmodell und Ihrer Architekturlandschaft:

- Jede benannte Aufgabe, jedes Ereignis und jedes Gateway des veröffentlichten Ablaufs ist eine Zeile der Tabelle **Prozessschritte & Elemente** unter dem Diagramm (ein Entwurf hat dieselbe Tabelle unter **Elemente vorverknüpfen**, angewendet bei der Genehmigung)
- Klicken Sie auf die Zelle **Anwendung**, **Datenobjekt** oder **IT-Komponente** eines Schritts und wählen Sie die Karte — die Auswahl durchsucht das Inventar, es wird nichts von Hand eingetippt
- Die Verknüpfung wird am Schritt gespeichert und erzeugt eine Beziehung zwischen Prozess und Karte, sichtbar sowohl im Prozessfluss als auch auf der Registerkarte Beziehungen der Karte
- Die Spalte **Geschäftsprozess** verknüpft einen Schritt mit dem Prozess, an den er übergibt — siehe unten
- Dieselben fünf Verknüpfungen stehen **im Editor** zur Verfügung, solange ein Entwurf geöffnet ist: eine Gruppe **Verknüpfte Karten** im Eigenschaftenpanel und ein Eintrag **Karten verknüpfen** im Kontextmenü, der ein Menü davon öffnet
- Pools und Bahnen lassen sich mit Organisationskarten verknüpfen, die die darin liegenden Schritte erben — siehe [Pools und Bahnen](#pools-and-lanes) unten
- Im Diagramm selbst trägt ein verknüpfter Schritt **je einen kleinen Punkt pro verknüpftem Kartentyp** unter seinem Namen, in der Farbe des Kartentyps — im Editor wie im schreibgeschützten Viewer, auch unter **In voller Größe anzeigen** und auf der Seite **Drucken / PDF**, wo eine Legende unter dem Diagramm den Kartentyp hinter jeder Farbe nennt. Namen bleiben vom Zeichenblatt fern; klicken Sie auf den Schritt, um sie zu sehen, oder fahren Sie mit der Maus über einen Punkt

### Einen Schritt mit einem Prozess verknüpfen

Ein Schritt übergibt oft an einen Prozess, der eigenständig existiert — einen mit eigenem Diagramm, eigenem Verantwortlichen und eigenem Lebenszyklus, der meist an mehreren Stellen wiederverwendet wird. Jeder Schritt kann das ausdrücken: eine Aufgabe, ein Teilprozess, ein Ereignis oder ein Gateway verweist auf eine **Geschäftsprozess**-Karte, und Sie geben nie eine Prozess-ID von Hand ein:

- **Das Eigenschaftenpanel** zeigt bei jedem Schritt eine Gruppe **Verknüpfte Karten** mit je einer Zeile pro Verknüpfung — Geschäftsprozess, Anwendung, Datenobjekt, IT-Komponente, Organisationen — jeweils mit **Wählen**, **Öffnen** (springt zur verknüpften Karte) und **Entfernen**
- **Das Kontextmenü** eines ausgewählten Schritts enthält den Eintrag **Karten verknüpfen** mit denselben fünf, falls das Panel eingeklappt ist. Ein Datenobjekt oder Datenspeicher bietet wie in der Tabelle nur die Datenobjekt-Verknüpfung
- **Die Schritttabelle** des veröffentlichten Ablaufs (und die Vorverknüpfungstabelle eines Entwurfs) hat dieselbe Verknüpfung in der Spalte **Geschäftsprozess**; der Chip dort springt in die Registerkarte Prozessfluss des verknüpften Prozesses. Datenobjekte und Datenspeicher sind keine Schritte, ihre Zeilen zeigen daher einen Strich

![Verknüpfte Karten](../assets/img/de/92_bpm_aufgerufener_prozess.png)

BPMN kennt ein Konstrukt, das *selbst* ein anderer Prozess ist: die **Aufrufaktivität** (call activity), eine Aufgabe mit dickem Rand, die einen eigenständig definierten Prozess aufruft. Ein eingebetteter **Teilprozess** gruppiert ebenfalls Schritte, gehört aber zu dem Diagramm, in dem er gezeichnet ist; die Regel aus Method & Style ist einfach: Existiert der Prozess eigenständig, verwenden Sie eine Aufrufaktivität. Turbo EA behandelt sie als den nativen Fall — **beim Platzieren einer Aufrufaktivität wird gefragt, welchen Prozess sie aufruft**, und die Verknüpfung wird im BPMN-eigenen *aufgerufenen Element* gespeichert, sodass andere Werkzeuge sie lesen. Jeder andere Schritt speichert die Verknüpfung stattdessen als Turbo-EA-Attribut im Diagramm.

Beim Veröffentlichen eines Ablaufs mit einem verknüpften Schritt entsteht eine **ruft auf**-Beziehung zwischen den beiden Prozessen — auf der Registerkarte Beziehungen des verknüpften Prozesses steht *wird aufgerufen von*, und die Abhängigkeitsansicht zeichnet den Aufrufgraphen. Ein aus einem anderen Werkzeug importiertes Diagramm behält dessen eigene Prozessreferenz; die Schritttabelle zeigt sie als Hinweis (*verweist auf Process_X*), bis Sie den passenden Prozess in Turbo EA wählen.

### Ein Satz von Verknüpfungen

Editor und Tabellen zeigen dieselben Verknüpfungen, ein Schritt liest sich also überall gleich:

- Innerhalb eines **Entwurfs** gilt, was Sie dort setzen — im Editor oder in der Tabelle **Elemente vorverknüpfen**, beide sind derselbe Speicher — und die Prozessreferenz des Diagramms ist der Rückfall für einen Schritt, zu dem Sie nichts gesagt haben. Das Entfernen einer Verknüpfung entfernt sie, auch beim Veröffentlichen.
- Ein **veröffentlichter** Ablauf bleibt genehmigt, während seine Verknüpfungen in seiner Elementtabelle bearbeitet werden: Das sind Metadaten auf einem freigegebenen Diagramm und kein Grund für eine erneute Genehmigung.
- Ein Entwurf, der **aus der veröffentlichten Version erstellt** wird, startet mit den Verknüpfungen, die der Prozess in diesem Moment hat. Ein bereits offener Entwurf behält seine eigenen, damit die Bearbeitung anderer nicht das Diagramm ändert, an dem Sie arbeiten.

### Nachrichtenflüsse

Die Nachrichtenflüsse des veröffentlichten Diagramms werden unter der Elementtabelle aufgelistet; jeder zeigt, was er verbindet — eine Aufgabe, ein Ereignis oder einen ganzen Pool an beiden Enden. Verknüpfen Sie einen Nachrichtenfluss mit der **Schnittstellen**-Karte, die ihn überträgt. Wie die Organisationsverknüpfungen an Schritten ist dies nur informativ: Es wird keine Beziehung zwischen Karten angelegt.

### Organisationen verknüpfen

Die Spalte *Organisation* in der Schritttabelle verknüpft Schritte mit Organisationskarten, direkt neben Anwendung / Datenobjekt / IT-Komponente. Anders als diese Einzelverknüpfungen kann ein Schritt mit **mehreren** Organisationen verknüpft werden — wählen Sie sie einzeln aus und entfernen Sie sie einzeln. Schrittverknüpfungen sind rein informativ — sie dokumentieren, welche Organisationen an einem Schritt beteiligt sind, ohne eine Beziehung zwischen den Karten zu erzeugen; Beziehungen zwischen Geschäftsprozess und Organisation werden separat im Reiter „Beziehungen“ der Karte gepflegt. Die **Prozess-×-Organisation-Matrix** in den BPM-Berichten aggregiert diese Verknüpfungen über alle Prozesse hinweg.

#### Pools und Bahnen { #pools-and-lanes }

Ein **Pool** oder eine **Bahn** steht meist für eine Partei, eine Abteilung oder ein Team und lässt sich daher ebenfalls mit Organisationskarten verknüpfen — jeder darin gezeichnete Schritt gilt dann als von ihnen ausgeführt, ohne dass Sie jeden Schritt einzeln verknüpfen müssen:

- **Im Editor**, solange ein Entwurf geöffnet ist: Wählen Sie den Pool oder die Bahn aus und verwenden Sie dann die Gruppe **Verknüpfte Karten** im Eigenschaftenpanel oder den Eintrag **Karten verknüpfen** im Kontextmenü. Ein Pool oder eine Bahn bietet nur die Organisationsverknüpfung an.
- **In der Tabelle Pools und Bahnen**, die über der Schritttabelle angezeigt wird — im veröffentlichten Ablauf wie in der Ansicht **Elemente vorab verknüpfen** eines Entwurfs. Jeder Pool und jede Bahn ist eine Zeile mit Name, Typ und einer Zelle *Organisation*, die wie die bei Schritten funktioniert.

Jeder Schritt **erbt** die Organisationen des nächstgelegenen verknüpften Containers — zuerst seine eigene Bahn, dann die umgebende Bahn, dann den Pool — zusätzlich zu den Organisationen, die mit dem Schritt selbst verknüpft sind. Geerbte Organisationen erscheinen in der Zelle *Organisation* des Schritts, in den Schrittdetails des Viewers und im Prozess-Navigator als **gestrichelte Chips**; fahren Sie mit der Maus über einen Chip, um zu sehen, von welchem Pool oder welcher Bahn er stammt. Dort sind sie schreibgeschützt: Ändern Sie sie am Pool oder an der Bahn. Eine mit dem Schritt selbst verknüpfte Organisation wird einmal als eigene des Schritts angezeigt — nie ein zweites Mal als geerbte.

Die Vererbung folgt dem Diagramm. Verschieben Sie einen Schritt in eine andere Bahn, erbt er nach dem Speichern des Entwurfs stattdessen deren Organisationen; der veröffentlichte Ablauf folgt, wenn der Entwurf genehmigt wird. Ein Schritt in einem Teilprozess erbt von der Bahn, in der der Teilprozess liegt, und ebenso eine im Teilprozess gezeichnete Bahn, wenn sie keine eigenen Organisationen hat.

Gut zu wissen:

- Die Verknüpfung gehört zum Pool oder zur Bahn selbst, nicht zu ihrem Namen: Das Umbenennen einer Bahn behält ihre Organisationen, doch wer eine Bahn löscht und eine neue zeichnet, beginnt ohne welche. Der angezeigte Name ist immer der im Diagramm.
- Wie Schrittverknüpfungen sind auch Pool- und Bahnverknüpfungen rein informativ — zwischen den Karten wird keine Beziehung angelegt.
- Im Diagramm zeigt ein verknüpfter Pool oder eine verknüpfte Bahn ihren Verknüpfungspunkt in der Ecke ihres Kopfbands, des Streifens mit ihrem Namen.
- Die **Prozess-×-Organisation-Matrix** zählt einen benannten Schritt unter seinen eigenen Organisationen und unter den geerbten; geerbte Einträge sind im Schritt-Drill-down pro Prozess markiert.
- Die Verknüpfung wird in Turbo EA gespeichert, nicht in der BPMN-Datei: Ein exportiertes `.bpmn`-Diagramm enthält sie nicht.
- Die Spalte *Bahn* zeigt immer den Namen der Bahn, in der ein Schritt gezeichnet ist. Eine von einem anderen Werkzeug ohne ID gespeicherte Bahn benennt ihre Schritte dort weiterhin, lässt sich aber nicht verknüpfen: Ihre Schritte erben von der umgebenden Bahn oder dem Pool.

### Genehmigungsworkflow

Prozessablaufdiagramme folgen einem versionierten Genehmigungsworkflow:

| Status | Beschreibung |
|--------|--------------|
| **Entwurf** | In Bearbeitung, noch nicht zur Prüfung eingereicht |
| **Ausstehend** | Zur Genehmigung eingereicht, Prüfung ausstehend |
| **Veröffentlicht** | Freigegeben und als aktuelle Version sichtbar |
| **Archiviert** | Zuvor veröffentlichte Version, durch eine neuere Freigabe ersetzt |
| **Zurückgezogen** | Zuvor veröffentlichte Version, bewusst zurückgezogen |

Beim Einreichen eines Entwurfs wird ein Versionsstand erzeugt. Genehmigende können die Einreichung freigeben (veröffentlichen) oder ablehnen. Die bei jedem Schritt gesendete Benachrichtigung und Aufgabe öffnen den Reiter **Prozessablauf** der Karte im passenden Unterreiter.

#### Von einem KI-Assistenten importierte Diagramme

Ein BPMN-Diagramm, das ein KI-Assistent über die [MCP-Integration](../admin/mcp.md) importiert, landet als **Entwurf**, nie als veröffentlichter Ablauf. Hat der Prozess bereits einen veröffentlichten Ablauf, basiert der Entwurf darauf, sodass die an seinen Schritten bereits gesetzten Kartenverknüpfungen erhalten bleiben; der veröffentlichte Ablauf selbst bleibt unverändert. Prüfen Sie den Entwurf im Editor (der Assistent gibt Ihnen einen Link darauf) und bitten Sie den Assistenten um Änderungen: Er aktualisiert denselben Entwurf, statt einen weiteren anzulegen. Einreichen und Genehmigen sind getrennte Schritte, die der Assistent nur auf Ihre Bitte hin ausführt, mit denselben Berechtigungen wie in der Weboberfläche — oder Sie reichen den Entwurf selbst im Unterreiter **Entwürfe** ein und genehmigen ihn dort. Der Assistent kann die Schritte des Entwurfs auch mit Karten verknüpfen — Anwendung, Datenobjekt, IT-Komponente, Organisationen und aufgerufener Geschäftsprozess jedes Schritts sowie die Organisationen jedes Pools und jeder Bahn —, mit derselben Berechtigung wie im Entwurfseditor; er arbeitet mit Karten-IDs und sucht die Karten daher zuerst. Die Verknüpfungen erscheinen im Entwurfseditor wie selbst gesetzte, und wenn der Assistent das Diagramm überarbeitet, behält jeder Schritt, der seine Element-ID behält, seine Verknüpfungen.

#### Wer freigeben darf

Das Freigeben oder Ablehnen einer eingereichten Revision erfordert die Berechtigung **Eingereichte BPMN-Ablaufversionen freigeben oder ablehnen** oder die Stakeholder-Rolle **Prozessverantwortlicher** auf dem Prozess selbst. Das Bearbeiten von Entwürfen genügt nicht.

!!! warning "Geändert in 2.43.0"
    Frühere Versionen akzeptierten hier die allgemeine BPM-Bearbeitungsberechtigung, sodass jedes Mitglied jeden Prozessablauf freigeben konnte — auch eine Revision, die es kurz zuvor selbst eingereicht hatte. Wenn in Ihrer Installation heute Personen mit reinen BPM-Bearbeitungsrechten freigeben, erteilen Sie ihnen entweder unter Administration → Rollen die Berechtigung **Eingereichte BPMN-Ablaufversionen freigeben oder ablehnen** oder weisen Sie sie den betreffenden Prozessen als **Prozessverantwortlicher** zu.

#### Eine veröffentlichte Version zurückziehen

Eine versehentlich erteilte Freigabe lässt sich rückgängig machen, ohne den Prozess zu löschen. Dafür ist die Berechtigung **Veröffentlichte BPMN-Ablaufversion zurückziehen** erforderlich, die **standardmäßig keine Rolle besitzt** — sie wird unter Administration → Rollen vergeben oder für die Stakeholder-Rolle **Prozessverantwortlicher** unter Administration → Metamodell.

Sobald die Berechtigung erteilt ist, erhält die veröffentlichte Version eine Schaltfläche **Zurückziehen**. Das Zurückziehen verlangt eine schriftliche Begründung und bewirkt dann:

- Die Revision wechselt zu **Zurückgezogen** — sie wird niemals gelöscht und nie in den Entwurfsstatus zurückgesetzt.
- Die ursprüngliche Freigabe bleibt dokumentiert: der Reiter *Archiviert* zeigt die Revision, wer sie freigegeben hat und wann, zusammen mit dem Zurückziehenden und der Begründung.
- Das Zurückziehen wird mit seiner Begründung im Reiter **Verlauf** der Karte festgehalten.
- Eine Kopie wird **als neuer Entwurf** mit der nächsten Revisionsnummer geöffnet, damit Sie das Diagramm korrigieren und erneut über Einreichen → Freigeben laufen lassen können.
- Der Prozess hat keinen *freigegebenen* Ablauf, bis dieser Entwurf freigegeben ist.
- Die extrahierten Prozessschritte und ihre Kartenverknüpfungen bleiben unverändert.

Dass die zurückgezogene Revision erhalten bleibt und nur eine Kopie bearbeitet wird, ist Absicht: So bleibt genau das Diagramm abrufbar, das eine freigebende Person unterzeichnet hat — was ein Qualitätssystem erwartet — und Sie erhalten trotzdem sofort eine Arbeitskopie.

Jede archivierte oder zurückgezogene Version lässt sich jederzeit über **Neuen Entwurf hieraus erstellen** im Reiter *Archiviert* wieder aufgreifen; sie wird dann als neuer Entwurf mit der nächsten Revisionsnummer geklont.

## Prozessbeurteilungen

Geschäftsprozess-Karten unterstützen **Beurteilungen**, die den Prozess in folgenden Bereichen bewerten:

- **Effizienz** — Wie gut der Prozess Ressourcen nutzt
- **Effektivität** — Wie gut der Prozess seine Ziele erreicht
- **Compliance** — Wie gut der Prozess regulatorische Anforderungen erfüllt

Beurteilungsdaten fließen in die BPM-Berichte ein.

## BPM-Berichte

Drei spezialisierte Berichte sind über das BPM-Dashboard verfügbar:

- **Reifegradbericht** — Verteilung der Prozesse nach Reifegrad, Trends über die Zeit
- **Risikobericht** — Risikobewertungsübersicht, Hervorhebung von Prozessen, die Aufmerksamkeit erfordern
- **Automatisierungsbericht** — Analyse der Automatisierungsgrade in der Prozesslandschaft
- **Prozess-×-Organisation-Matrix** — Welche Organisationen Schritte in welchen Prozessen ausführen, mit Filterung pro Organisation und Schritt-Drill-down pro Prozess (auf Basis der informativen Organisationsverknüpfungen an Schritten sowie an den Pools und Bahnen, von denen die Schritte erben; Kartenbeziehungen sind nicht enthalten)

Die Kosten von Anwendungen und Prozessen erscheinen in der Prozesslandkarte und den Matrizen nur für Personen, die sie sehen dürfen (siehe [Kosten in Berichten](reports.md#costs-in-reports)).
