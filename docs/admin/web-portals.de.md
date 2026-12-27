# Web-Portale

Die **Web-Portale**-Funktion (**Admin > Einstellungen > Web-Portale**) ermöglicht es Ihnen, **öffentliche, schreibgeschützte Ansichten** ausgewählter Kartendaten zu erstellen — zugänglich ohne Authentifizierung über eine eindeutige URL.

![Web-Portale-Administration](../assets/img/de/30_admin_einstellungen_webportale.png)

## Anwendungsfall

Web-Portale sind nützlich, um Architekturinformationen mit Stakeholdern zu teilen, die kein Turbo EA-Konto haben:

- **Technologiekatalog** — Die Anwendungslandschaft mit Geschäftsanwendern teilen
- **Serviceverzeichnis** — IT-Services und ihre Eigentümer veröffentlichen
- **Fähigkeitskarte** — Eine öffentliche Ansicht der Geschäftsfähigkeiten bereitstellen

## Portaltyp

Jedes Portal veröffentlicht eine von drei Ansichten, ausgewählt über **Portaltyp**:

| Typ | Was Besucher sehen |
|-----|--------------------|
| **Kartenliste** | Ein durchsuch- und filterbares Raster von Karten — das klassische Portal, konfiguriert über die unten stehenden Eigenschaften. |
| **PPM-Portfolio-Board** | Das schreibgeschützte [PPM-Portfolio-Board](../guide/ppm.md) — Zeitachse, Statusampeln und Budget-gegen-Ist für jede aktive Initiative. |
| **Prozessnavigator** | Das schreibgeschützte [Prozesshaus](../guide/bpm.md) — Ihre Geschäftsprozesshierarchie und der veröffentlichte BPMN-Ablauf jedes Prozesses. |

### PPM-Portfolio-Portale

Mit **PPM-Portfolio-Board** wird das Portal zu einer Führungsansicht Ihres
Projektportfolios, erreichbar über einen öffentlichen Link — **ohne Konto, ohne
Lizenz und ohne Anmeldung**. Gedacht für den häufigen Fall, dass die Geschäftsleitung
Einblick in das Portfolio möchte, aber keine weiteren Zugangsdaten pflegen will.

Das Board bezieht sich immer auf **Initiative**-Karten, daher ist die Kartentyp-Auswahl
gesperrt. Die Filter für **Subtypen** und **Tags** greifen weiterhin — so veröffentlichen
Sie ein einzelnes Programm statt des gesamten Portfolios.

Besucher sehen dasselbe Board wie Ihr Team in Turbo EA: die Quartals-Zeitachse, die
Ampeln für Termin/Kosten/Umfang, die CapEx- und OpEx-Balken (sofern Sie sie veröffentlichen), die Gruppierung nach
beliebigen verknüpften Kartentypen und die Statusbericht-Übersicht, die beim Überfahren
des Datums **Letzter Bericht** erscheint. Ein Klick auf eine Initiative führt hinter die
normale Anmeldung in Turbo EA — nach dem Anmelden landen Sie auf der angeklickten Initiative.

Drei Schalter steuern, was das veröffentlichte Board preisgibt:

| Schalter | Standard | Veröffentlicht |
|----------|----------|----------------|
| **Budget und Ist-Kosten anzeigen** | **Aus** | Die CapEx- und OpEx-Balken sowie das Gesamtbudget. Standardmäßig aus, weil das Board für alle offen ist, die den Link haben |
| **Kommentare aus Statusberichten anzeigen** | Ein | Zusammenfassung, Erreichtes und nächste Schritte in der Hover-Übersicht. Berichtsdatum und Statusampeln werden immer angezeigt |
| **Namen der Projektleitung anzeigen** | **Aus** | Die Namen von Projektleitungen und Berichtsverfassern. Standardmäßig aus, da Namen personenbezogene Daten sind |

!!! warning "Vor 2.249.1 gespeicherte Portale"
    Der Budget-Schalter war früher standardmäßig eingeschaltet. Ein Portal, das mit
    eingeschaltetem Schalter gespeichert wurde, veröffentlicht weiterhin CapEx, OpEx
    und das Gesamtbudget: Öffnen Sie das Portal hier und schalten Sie ihn aus, falls
    das nicht beabsichtigt war. Ein über die API ohne diese Einstellung angelegtes
    Portal zeigt nach dem Upgrade keine Budgets mehr.

Das Board öffnet außerdem mit einer Gruppierung und einem Subtyp Ihrer Wahl:

| Einstellung | Standard | Wirkung |
|-------------|----------|---------|
| **Öffnet gruppiert nach** | Organisation | Welche Gruppierung das Board zuerst zeigt |
| **Öffnet mit Subtyp** | Alle | Welcher Subtyp zuerst ausgewählt ist |

**Öffnet gruppiert nach** akzeptiert auch einen Untertyp der Initiative; das Board öffnet dann mit einer Gruppe je Initiative dieses Untertyps (siehe [Projektportfoliomanagement](../guide/ppm.md)). Ein Untertyp, den der eigene Untertyp-Filter des Portals ausschließt, wird nicht angeboten: Das Portal würde keine dieser Initiativen veröffentlichen, sodass jede Zeile unter „Nicht gruppiert“ landen würde.

Beides ist nur ein Ausgangspunkt — Besucher können beide Bedienelemente ändern,
und nichts wird gespeichert; ein erneuter Aufruf kehrt zu Ihrer Konfiguration
zurück. Das ist etwas anderes als der **Subtyp-Filter** oben, der bestimmt,
welche Initiativen überhaupt veröffentlicht werden.

!!! note
    Manches wird niemals veröffentlicht, unabhängig von Ihrer Auswahl: Kosten-Felder
    auf der Initiative-Karte selbst, E-Mail-Adressen von Benutzern und alles auf der
    Detailseite einer Initiative — Arbeitspakete, Meilensteine, Risiken, Aufgaben und
    die Berichtshistorie bleiben hinter der Anmeldung.

Ein Portfolio-Portal kann wie jedes andere Portal per SSO geschützt werden. Wird das
PPM-Modul unter **Admin > Einstellungen** deaktiviert, sind alle Portfolio-Portale
sofort nicht mehr erreichbar; Sie müssen sie nicht einzeln zurückziehen.

### Prozessnavigator-Portale

Mit **Prozessnavigator** wird das Portal zu einer schreibgeschützten Ansicht Ihres
**Prozesshauses**, erreichbar über einen öffentlichen Link — **ohne Konto, ohne
Lizenz und ohne Anmeldung**. Es richtet sich an die Personen, die am dringendsten
verstehen müssen, wie die Organisation arbeitet, und am wenigsten wahrscheinlich
einen Zugang haben: neue Mitarbeitende, Prüfer, operative Teams und externe Partner.

Das Portal ist immer auf **Geschäftsprozess**-Karten beschränkt, daher ist die
Kartentyp-Auswahl gesperrt. Die Filter **Untertypen** und **Tags** gelten weiterhin —
so veröffentlichen Sie einen Zweig des Hauses statt des gesamten Hauses.

Besucher sehen dasselbe Haus wie Ihr Team in Turbo EA: die nach Prozessart in Zeilen
gruppierte Hierarchie, den Ebenenregler, Zoom und Brotkrümel, die Suche, die
Farbüberlagerungen, den Organisationsfilter und die Spaltenanzahl. Beim Öffnen eines
Prozesses erscheinen Übersicht, Schritte und der **veröffentlichte BPMN-Ablauf** —
im Vollbild, mit Verschieben und Zoomen, genau wie für Ihr Team.

Zwei Schalter und zwei Startwerte steuern das veröffentlichte Haus:

| Einstellung | Standard | Wirkung |
|-------------|----------|---------|
| **Verknüpfte Systeme je Schritt anzeigen** | **Aus** | Die Namen der mit jedem Prozessschritt verknüpften Anwendungen, Datenobjekte, IT-Komponenten und Organisationen. Standardmäßig aus, da dies zeigt, welche Systeme Ihre Prozesse betreiben |
| **Öffnet auf Ebene** | 2 | Wie tief die Hierarchie zuerst angezeigt wird |
| **Öffnet eingefärbt nach** | Prozessart | Welches Attribut die Kacheln zuerst einfärbt |

Die letzten beiden sind nur ein Ausgangspunkt — Besucher können beide Steuerelemente
ändern, und nichts wird gespeichert; ein erneuter Aufruf kehrt zu Ihrer Konfiguration
zurück.

!!! note
    Einiges wird nie veröffentlicht, unabhängig von Ihrer Auswahl: die Anwendungen,
    Datenobjekte und Kosten hinter einem Prozess, die Prozess-×-Anwendungs-Matrix und
    die Abhängigkeitsansicht sowie jedes BPMN, das nicht **veröffentlicht** ist —
    Entwürfe, eingereichte, archivierte und zurückgezogene Revisionen bleiben hinter
    der Anmeldung.

Anders als ein Portfolio-Portal, dessen Zeilen hinter der normalen Anmeldung nach
Turbo EA führen, **verlinkt** ein Prozessnavigator-Portal **nirgendwohin**. Das ist
Absicht: Ein Haus, das für Leser ohne Konto veröffentlicht wird, sollte die Frage
«Wie machen wir das?» beantworten, ohne eine Tür zu zeigen, die sie nicht öffnen können.

Ein Prozessnavigator-Portal kann wie jedes andere Portal per SSO geschützt werden.
Wird das BPM-Modul unter **Admin > Einstellungen** deaktiviert, sind sofort alle
Prozessportale dunkel; Sie müssen sie nicht einzeln zurückziehen.

## Zugriffsschutz

Jedes Portal hat einen **Zugriffsmodus**, der steuert, wer es öffnen darf:

| Modus | Verhalten |
|-------|-----------|
| **Jeder mit dem Link** | Das Portal ist nach der Veröffentlichung öffentlich lesbar — jeder, der die URL kennt, kann es ansehen. Dies ist der Standard und das bisherige Verhalten. |
| **Mit SSO anmelden** | Besucher müssen sich mit dem Identitätsanbieter Ihrer Organisation anmelden, bevor Portaldaten angezeigt werden. |

Der **SSO-Modus** nutzt das bereits unter **Admin > Einstellungen > Authentifizierung** konfigurierte Single Sign-On und schützt Portale, **ohne** zusätzliche Benutzer zu verwalten:

- Besucher melden sich über Ihren Identitätsanbieter an, werden aber **nie als Turbo-EA-Benutzer angelegt** — kein Konto, keine Rolle, keine Lizenz.
- Der Besucher erhält eine kurzlebige, portalspezifische Sitzung: standardmäßig 8 Stunden, einstellbar in Minuten über die Umgebungsvariable `PORTAL_TOKEN_EXPIRE_MINUTES` des Backends. Vor der Anmeldung wird nichts angezeigt.
- Optional können Sie mit **Erlaubte E-Mail-Domänen** den Zugriff auf bestimmte Domänen beschränken (z. B. `firma.com`). Leer lassen, um jeden vom Identitätsanbieter authentifizierten Benutzer zuzulassen.

!!! note
    **Mit SSO anmelden** ist erst wählbar, wenn Single Sign-On konfiguriert ist. Es verwendet dieselbe Redirect-URI beim Identitätsanbieter wie die normale Anmeldung (`/auth/callback`), sodass **keine zusätzliche Konfiguration beim Anbieter nötig ist** — wenn die Anmeldung funktioniert, funktioniert auch Portal-SSO. Besucher mit einer aktiven Sitzung beim Identitätsanbieter werden ohne Klick automatisch angemeldet. Das Aufheben der Veröffentlichung entzieht den Zugriff in jedem Modus sofort.

### Bewährte Vorgehensweise: begrenzen, wer ein Portal erreichen kann

Ein Portal veröffentlicht Daten aus Ihrem Architektur-Repository. Entscheiden Sie deshalb nach denselben Maßstäben wie bei Turbo EA selbst, wer es erreichen kann (siehe [Erreichbarkeit im Netzwerk](../getting-started/setup.md#erreichbarkeit-im-netzwerk)).

- **Belassen Sie ein Portal mit internen Inhalten in Ihrem internen Netzwerk.** Lassen Sie nur freigegebene Firmengeräte darauf zugreifen, über Ihr VPN oder ein Zero-Trust-Zugangsgateway und mit Netzwerkregeln vor Turbo EA.
- **Wählen Sie „Mit SSO anmelden“ für alles, was nicht für jeden bestimmt ist.** Netzwerkregeln und SSO ergänzen einander; keines ersetzt das andere.
- **Öffnen Sie ein Portal im Modus „Jeder mit dem Link“ nur dann zum Internet, wenn Sie den Inhalt auch auf Ihrer Website veröffentlichen würden.** In diesem Modus ist der Link der einzige Schutz: Wer ihn hat, kann das Portal lesen.

## Ein Portal erstellen

1. Navigieren Sie zu **Admin > Einstellungen > Web-Portale**
2. Klicken Sie auf **+ Neues Portal**
3. Konfigurieren Sie das Portal:

| Feld | Beschreibung |
|------|-------------|
| **Name** | Anzeigename für das Portal |
| **Slug** | URL-freundlicher Bezeichner (automatisch aus dem Namen generiert, bearbeitbar). Das Portal ist unter `/portal/{slug}` erreichbar |
| **Kartentyp** | Welcher Kartentyp angezeigt werden soll |
| **Subtypen** | Optional auf bestimmte Subtypen beschränken |
| **Logo anzeigen** | Ob das Plattform-Logo im Portal angezeigt werden soll |

### Kartenfilter

Bei einem Portal vom Typ **Kartenliste** schränkt der Abschnitt **Kartenfilter** das Portal auf die passenden Karten ein. Es ist derselbe Filtersatz wie im [Application-Portfolio-Bericht](../guide/reports.md):

![Kartenfilter im Portaldialog](../assets/img/de/102_admin_webportal_kartenfilter.png)

| Zeile | Zeigt nur Karten, … |
|-------|---------------------|
| **Verknüpft über** | die mit einer der gewählten Karten verknüpft sind – ein Steuerelement pro verknüpftem Kartentyp, dazu eines pro Beziehung, wenn mehrere Beziehungen denselben Typ erreichen. **Unterkarten einbeziehen** zählt auch Karten, die mit etwas unterhalb einer Auswahl verknüpft sind |
| **Tags** | die einen gewählten Tag tragen: einen beliebigen Tag innerhalb einer Gruppe und je einen aus jeder Gruppe, aus der Sie wählen |
| **Felder** | mit einem gewählten Subtyp oder einem gewählten Wert in einem der Auswahl- oder Ja/Nein-Felder der Karte Text-, Zahlen- und Datumsfelder lassen sich über **Filter hinzufügen** ergänzen: Ein Textfeld behält die Karten, deren Wert den eingegebenen Text enthält (ohne Beachtung der Groß-/Kleinschreibung), ein Zahlen- oder Prozentfeld die Karten zwischen einem Minimum und einem Maximum, ein Datumsfeld die Karten zwischen zwei Tagen |
| **Beziehungs-Untertypen** | mit einer Beziehung, deren Attribut (zum Beispiel *Nutzungsart*) einen gewählten Wert hat |
| **Stakeholder** | bei denen eine der gewählten Personen die Rolle innehat – ein Steuerelement pro Stakeholder-Rolle des Kartentyps mit den Personen, die diese Rolle auf seinen Karten innehaben. Auswahlen innerhalb einer Rolle sind Alternativen; Auswahlen in zwei Rollen müssen beide zutreffen. **(leer)** behält die Karten, bei denen niemand die Rolle innehat |

Jedes Auswahl-Steuerelement bietet zusätzlich **(leer)** für Karten ohne Wert, ohne Beziehung oder ohne Subtyp; ein Text-, Zahlen- oder Datumsfilter behält nur Karten mit einem Wert. Ein Portal filtert nie nach Kostenfeldern: Der Dialog bietet sie nicht an, unabhängig von Ihren eigenen Berechtigungen. Besucher sehen ausschließlich die passenden Karten: Die Filter, die sie im Portal wählen, schränken die Liste weiter ein, erweitern sie aber nie, und die Filtereinstellungen selbst werden nie an den Browser des Besuchers gesendet.

!!! note
    Ein Portal, das vor Version 2.178.0 erstellt wurde, behält seine Subtyp- und Tag-Filter unverändert, bis Sie es das nächste Mal speichern. Danach müssen Tags aus zwei verschiedenen Tag-Gruppen beide an einer Karte vorhanden sein, wie im Portfolio-Bericht.

Die Zeile **Stakeholder** wird nur Administratoren angezeigt, die sehen dürfen, wer Karten des Portaltyps zugewiesen ist (**Stakeholder anzeigen**). Ein Administrator ohne diese Berechtigung kann das Portal weiterhin bearbeiten, und ein von jemand anderem gesetzter Stakeholder-Filter bleibt beim Speichern genau so, wie er war; er kann ihn aber weder setzen noch ändern noch entfernen: Das Senden eines Stakeholder-Filters oder das Ändern der Ansicht oder des Kartentyps eines Portals, das einen solchen Filter hat, wird abgelehnt. Er kann das Portal weiterhin zurückziehen oder löschen. Der Dialog weist ihn darauf hin, wenn ein solcher Filter gilt und wie viele Rollen er abdeckt, ohne anzuzeigen, wen er auswählt, und sperrt bei einem solchen Portal den **Portaltyp** und den Kartentyp.

Wählt ein Stakeholder-Filter Personen für eine Rolle aus, die für den Kartentyp nicht mehr aktiv ist, wendet die veröffentlichte Seite ihn weiterhin an. Der Dialog weist oberhalb der Filterzeilen darauf hin und bietet Administratoren mit **Stakeholder anzeigen** die Schaltfläche **Entfernen** an, um diese Auswahlen zu verwerfen; **Alle löschen** lässt sie bestehen.

!!! warning
    Jeder, der eine Karte sehen kann, kann sich selbst als ihr **Beobachter** eintragen. Ein Filter, der Personen für die Rolle Beobachter auswählt, erlaubt diesen Personen daher, Karten zur veröffentlichten Seite hinzuzufügen, und der Dialog weist darauf hin.

PPM-Portfolio- und Prozessnavigator-Portale behalten ihre eigenen Auswahlfelder für **Subtypen** und **Tags**.

## Sichtbarkeit konfigurieren

Für jedes Portal steuern Sie genau, welche Informationen sichtbar sind.

Die Anzeigetabelle listet die Zeilen in Gruppen auf: **Allgemein** (die eingebauten Eigenschaften), dann jeden Abschnitt des Layouts des Kartentyps mit seinen Feldern unter **Benutzerdefinierte Felder**, dann **Verknüpfte Elemente**. Die Kopfzeile jeder Gruppe hat in jeder Spalte ein Kontrollkästchen, das alle Zeilen der Gruppe auf einmal aktiviert oder deaktiviert; es ist halb gefüllt, solange nur einige aktiviert sind. Mit dem Pfeil am Anfang einer Kopfzeile klappen Sie die Gruppe ein, und ihre Kontrollkästchen funktionieren auch eingeklappt weiter – so lässt sich ein langer Abschnitt, etwa von einer Erweiterung hinzugefügt, ein- oder ausschalten, ohne ihn zu öffnen.

Es gibt zwei Kontexte:

### Listenansicht-Eigenschaften

Welche Spalten/Eigenschaften in der Kartenliste erscheinen:

- **Eingebaute Eigenschaften**: Beschreibung, Lebenszyklus, Tags, Datenqualität, Genehmigungsstatus
- **Benutzerdefinierte Felder**: Jedes Feld aus dem Kartentypschema, nach Abschnitt gruppiert, kann einzeln oder abschnittsweise umgeschaltet werden

Der Balken **Datenqualität** ist der Vollständigkeitsgrad der Karte — wie viele ihrer Felder ausgefüllt sind — und nicht der Projektfortschritt. Um den tatsächlichen Fortschritt einer Initiative zu veröffentlichen, fügen Sie dem Typ Initiative ein Feld **Prozentsatz** hinzu, füllen es mit einer Berechnung über `ppm.completion` und haken dieses Feld hier an; die Anleitung steht unter [Berechnungen](calculations.md#show-initiative-progress-on-a-card-or-a-portal).

### Detailansicht-Eigenschaften

Welche Informationen angezeigt werden, wenn ein Besucher auf eine Karte klickt:

- Dieselben Umschaltsteuerungen wie bei der Listenansicht, aber für das erweiterte Detailpanel

### Besucherfilter

Bei einem **Kartenlisten**-Portal hat die Anzeigetabelle eine dritte Spalte, **Besucherfilter**. Eine angehakte Zeile erscheint in der Filterleiste der Besucher:

- **Subtyp** (eine eigene Zeile, wenn der Kartentyp Subtypen hat), **Tags**, jeder **Beziehungstyp** und jedes filterbare Feld: Auswahl- und Ja/Nein-Felder (Werte wählen, **(leer)** inbegriffen), Textfelder („enthält“), Zahlen- und Prozentfelder (ein Bereich) und Datumsfelder (ein Bereich).
- **Ein Filter setzt voraus, dass die Eigenschaft angezeigt wird.** Bei einer Zeile, die weder auf der Zusammenfassungskarte noch in den erweiterten Details angezeigt wird, ist das Filter-Kontrollkästchen ausgegraut: Besucher können nie nach etwas filtern, das das Portal nicht veröffentlicht.
- **Kostenfelder sind in einem Portal nie filterbar** und haben kein Kontrollkästchen.
- **Stakeholder** (die Zeile in **Allgemein**) bietet Besuchern einen Filter pro Stakeholder-Rolle mit den Namen der Personen, die diese Rolle auf den vom Portal angezeigten Karten innehaben. Er wird nur angeboten, solange das Portal Stakeholder anzeigt, ist nie standardmäßig angehakt, und Besucher können ihn nicht über **Filter hinzufügen** hinzufügen: Solange Sie ihn nicht anhaken, ignoriert das Portal jeden Stakeholder-Filter, der ihm gesendet wird. Besucher filtern nach Anzeigename: Zwei Personen mit demselben Namen sind eine Auswahl. Nur ein Administrator mit **Stakeholder anzeigen** für den Kartentyp des Portals kann ihn anhaken; einer ohne diese Berechtigung kann ihn angehakt lassen oder abhaken, aber auf einem Portal, auf dem er aus ist, nie anhaken und ihn auch nicht angehakt lassen, während er den Kartentyp ändert.

Solange Sie die Spalte nicht ändern, gilt der Standard: der Subtyp, die Tags, jedes angezeigte Auswahlfeld mit Optionen und jeder angezeigte Beziehungstyp – die Filterleiste, die Portale schon immer hatten – abzüglich der Felder eines im Karten-Layout als **Aus Filtern ausgeblendet** markierten Abschnitts. Solange die Spalte beim Standard bleibt, wird nichts gespeichert, sodass ein später zum Kartentyp hinzugefügtes Feld derselben Regel folgt.

Unter der Tabelle erlaubt **Besucher können weitere Filter hinzufügen** (standardmäßig an), dass Besucher jedes andere angezeigte Feld über einen Chip **Filter hinzufügen** in ihrer Filterleiste ergänzen. Ihr Browser merkt sich die ergänzten Felder, nie die Werte. Subtyp-, Tag- und Beziehungsfilter werden dort nicht angeboten: Sie erscheinen nur, wenn sie angehakt sind. Schalten Sie die Option aus, erhalten Besucher genau die angehakten Filter, und das Portal ignoriert jeden anderen Filter, der ihm gesendet wird.

Besucherfilter schränken die Karten, die die eigenen Kartenfilter des Portals behalten, immer weiter ein und erweitern sie nie. Ein Tag-Filter gilt wie in den Berichten: ein beliebiger Tag innerhalb einer Gruppe und je einer aus jeder Gruppe, aus der gewählt wird.

## Portalzugriff

Portale sind erreichbar unter:

```
https://ihre-turbo-ea-domain/portal/{slug}
```

Keine Anmeldung erforderlich. Besucher können die Kartenliste durchsuchen, suchen und Kartendetails ansehen — aber nur die von Ihnen aktivierten Eigenschaften werden angezeigt.

In einem Portal vom Typ **Kartenliste** durchsucht das Suchfeld den Kartennamen sowie die Beschreibung, solange die Zeile **Beschreibung** für das Portal eingeschaltet ist. Der Alias einer Karte wird in einem Portal nicht durchsucht.

!!! note
    Portale sind schreibgeschützt. Besucher können keine Karten bearbeiten, kommentieren oder mit ihnen interagieren. Kommentare und Verlauf werden in Portalen nie offengelegt. Stakeholder werden nur angezeigt, solange die Zeile **Stakeholder** eingeschaltet ist, und dann nur als Rolle und Anzeigename – nie mit der ID oder E-Mail-Adresse eines Benutzers.
