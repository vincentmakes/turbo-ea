# Workspace-Transfer

Der Workspace-Transfer (**Admin → Einstellungen → Migration → Workspace Transfer**) verschiebt einen kompletten Turbo-EA-Workspace von einer Instanz auf eine andere als ein einziges, in sich geschlossenes Bundle. Der treibende Anwendungsfall: Sie bauen einen Workspace auf einer **lokalen** Instanz auf und müssen alles auf **Produktion** übertragen.

![Workspace-Transfer](../assets/img/de/58_workspace_transfer.png)

## Was ist enthalten

Der Export erfasst den vollständigen Workspace als `.zip`-Bundle, das eine Excel-Mappe (alle strukturierten Daten, ein Blatt pro Domäne) sowie, wo relevant, einen `assets/`-Ordner für unstrukturierte Dateien enthält:

- **Metamodell** — Kartentypen und Beziehungstypen, einschließlich aller Custom-Felder, Subtypen, Sektionen und Übersetzungen.
- **Konfiguration** — Rollen, typspezifische Stakeholder-Rollen, Tag-Gruppen und Tags, berechnete Felder, EA-Prinzipien und Compliance-Regulierungen.
- **Einstellungen** — Währung, Datumsformat, Feature-Flags, Login-Branding, aktivierte Sprachen, Aufbewahrungsfristen, welche Kartentypen KI-Vorschläge anbieten, und die übrigen Workspace-Präferenzen. Nicht die Einstellungen, die eine Instanz mit der Außenwelt verbinden: siehe [Was niemals enthalten ist](#was-niemals-enthalten-ist).
- **Benutzer** — E-Mail, Anzeigename, Rolle und Aktiv-Flag (verwendet, um Eigentümerschaft und Zuweisungen auf dem Ziel neu zu verknüpfen). Keine Passwörter oder SSO-Identitäten.
- **Inventar** — jede Karte (mit ihrer Hierarchie, ihrem Lifecycle und ihren Attributen), Karten-Tags und Beziehungen.
- **Karten-Kontext** — Stakeholder, Dokument-Links, Kommentare, Todos und Datei-Anhänge.
- **Moduldaten** — BPM (Prozessdiagramme, Elemente, Flow-Versionen, Assessments), PPM (Statusberichte, Kosten, Budgets, Risiken, Aufgaben, WBS, Abhängigkeiten), das GRC-Risikoregister (Risiken, Mitigationsaufgaben und -occurrences, Kartenverknüpfungen), GRC-Compliance-Befunde (mit den Analyseläufen, auf die sie verweisen), Architektur-Entscheidungen (mit ihren Verknüpfungen zu Freihand-Diagrammen) und Statements of Architecture Work (mit den Bildern in ihrem Text), Freihand-Diagramme, gespeicherte Berichte, Lesezeichen (gespeicherte Inventar-Ansichten, einschließlich ihrer Freigaben), Web-Portale und Umfragen.
- **Assets** — binäre Datei-Anhänge, Bilder im Text von Entscheidungen und SoAWs, Diagramm- und BPMN-XML sowie Logo/Favicon reisen als separate Dateien im `assets/`-Ordner des Bundles.

## Was niemals enthalten ist

**Wie sich eine Instanz anmeldet, ihren KI-Anbieter erreicht und E-Mails versendet, gehört zu dieser Instanz.** Nichts davon wird in ein Bundle geschrieben, und ein Import ändert es auf dem Ziel nie:

- **Single Sign-on** — die gesamte Konfiguration: Anbieter, Client-ID, Tenant oder Domäne, die OIDC-Endpunkte, ob SSO aktiv ist, und die Rollenzuordnung des Verzeichnisses.
- **KI-Anbieter** — ob KI aktiv ist, der Anbieter, seine URL, das Modell und die API-Version. (Welche Kartentypen Vorschläge anbieten und der Schalter für Portfolio-Insights sind Workspace-Präferenzen und werden übertragen.)
- **E-Mail** — die gesamte Konfiguration: Versandart, SMTP-Host, Port, Benutzer und Absender, OAuth-Tenant und -Client sowie die **öffentliche Basis-URL**, die in den von Turbo EA versendeten Links verwendet wird.
- **Zugangsschalter** — Selbstregistrierung und der Schalter der MCP-Integration.
- **Jedes Passwort und jeder Schlüssel** — das SMTP-Passwort, das SSO-Client-Secret, der API-Schlüssel des KI-Anbieters, OAuth-Secrets für E-Mail und Erweiterungs-Secrets.
- **ServiceNow** — Verbindungen, Zugangsdaten und Zuordnungen.

Eine Produktionsinstanz meldet nach dem Import eines Bundles aus einer Testinstanz also weiterhin über ihren eigenen Identitätsanbieter an und versendet E-Mails weiterhin über ihren eigenen Server, und ein Bundle sagt nichts darüber, wo sich die Quelle anmeldet. Ein neues Ziel wird von Hand unter **Admin → Einstellungen** konfiguriert; Passwörter und Schlüssel ließen sich ohnehin nicht übertragen, da verschlüsselte Werte an den `SECRET_KEY` der Quellinstanz gebunden sind.

!!! note "Bundles von 2.239.0 oder früher"
    Ein vor 2.239.1 exportiertes Bundle enthält noch die SSO-, KI- und E-Mail-Einstellungen der Quelle (ohne Passwörter und Schlüssel). Ein Import auf 2.239.1 oder später ignoriert sie. Um sie auch aus der Datei herauszuhalten, exportieren Sie erneut aus einer aktualisierten Quelle.

Einige weitere Dinge bleiben absichtlich zurück:

- **Hinweisstatus** — was die Instanz zuletzt auf Updates und neue Erweiterungen geprüft und angekündigt hat.
- **TurboLens-Analyseergebnisse** (Vendor-Analyse, Duplikat-Cluster, Modernisierungs-Assessments, gespeicherte Architektur-Assessments) und die KPI-Historie des Dashboards sind instanzlokal — führen Sie die Analysen auf dem Ziel erneut aus. Compliance-Befunde sind die Ausnahme und werden übertragen.
- **Diagramm-Versionsverlauf.** Jedes Diagramm wird so übertragen, wie es jetzt ist; seine früheren Versionen bleiben in der Quelle, da sie das Bundle pro Diagramm bis auf das Zwanzigfache vergrößern würden. Im Ziel beginnt der Verlauf mit dem nächsten Speichern des Diagramms.
- **Installierte Erweiterungen und die Erweiterungslizenz.** Was eine Erweiterung zu Ihrem Workspace hinzugefügt hat, wandert mit — ihre Felder und Abschnitte an Kartentypen, die Werte auf Karten und ihre Berechnungen —, die installierte Erweiterung selbst jedoch nicht. Installieren Sie sie auf dem Ziel erneut unter **Admin → Erweiterungen** und fügen Sie bei einer kostenpflichtigen Erweiterung die Lizenz erneut ein; die Instanz-ID wandert mit dem Bundle, die Lizenz bleibt also gültig. Die Importvorschau und ihr Ergebnis listen jede vom Workspace genutzte Erweiterung auf, die auf dem Ziel nicht installiert ist, mit einem Link zu **Admin → Erweiterungen**.
- **Browser-lokaler Zustand** wird niemals übertragen: Die Ad-hoc-Spaltenreihenfolge des Inventar-Rasters liegt im Local Storage Ihres Browsers, nicht in der Datenbank. Ein Spaltenlayout, das Sie **in einer gespeicherten Ansicht** gespeichert haben, wird dagegen mit der Ansicht übertragen.

## Exportieren

1. Öffnen Sie **Admin → Einstellungen → Migration → Workspace Transfer**.
2. (Optional) Aktivieren Sie **Archivierte Karten einschließen**, um archiviertes Inventar zum Bundle hinzuzufügen.
3. Klicken Sie auf **Bundle exportieren**. Ihr Browser lädt `workspace_export_<timestamp>.zip` herunter.

## Importieren

1. Öffnen Sie auf der **Ziel**-Instanz **Admin → Einstellungen → Migration → Workspace Transfer**.
2. Klicken Sie unter **Workspace importieren** auf **Bundle auswählen…** und wählen Sie die von Ihnen exportierte `.zip` aus.
3. Turbo EA parst das Bundle und zeigt eine **Probelauf-Vorschau** — eine Tabelle pro Sektion, die anzeigt, wie viele Entitäten erstellt, aktualisiert, übersprungen oder im Konflikt stehen würden. Es wird noch nichts geschrieben.
4. Überprüfen Sie die Vorschau und klicken Sie dann auf **Import anwenden**.

Der Import ist **idempotent**: Metamodell und Konfiguration werden über den Schlüssel abgeglichen, Karten über die externe ID oder über Typ + Hierarchiepfad, und Benutzer über die E-Mail. Ein erneuter Import desselben Bundles ist sicher — bereits vorhandene Entitäten werden übersprungen statt dupliziert. Bestehende Built-in-Metamodell-Typen behalten ihre Identität; nur ihr editierbares Schema wird zusammengeführt. Das gilt auch für archivierte Karten im Bundle: Sie werden wiedererkannt statt erneut angelegt.

### Die Vorschau lesen

- **Übersprungen bedeutet „bereits vorhanden — keine Aktion nötig“.** Auf einer frischen Installation sehen Sie typischerweise übersprungene Einträge für Inhalte, die mit Turbo EA ausgeliefert werden (Stakeholder-Rollen, Ressourcentypen, Standardeinstellungen), weil die Kopie im Bundle mit dem identisch ist, was das Ziel bereits hat. Klappen Sie eine Sektionszeile auf (der Pfeil links), um die Aufschlüsselung nach Grund sowie etwaige Konflikt- oder Fehlermeldungen zu sehen.
- **Wegen fehlender Berechtigung ausgelassen.** Rollen, Berechtigungen, neue Benutzer, Stakeholder-Zuweisungen und Webportale erfordern [weitere Berechtigungen](#permissions). Was Sie nicht importieren dürfen, wird als Konflikt gezählt, mit einer Meldung, welche Berechtigung fehlt; der Rest des Pakets wird importiert.
- **Bilder werden geprüft.** Ein Logo, Favicon oder Kartenlogo, das in Wirklichkeit kein PNG-, JPEG-, GIF- oder WebP-Bild ist, wird ausgelassen und gemeldet.
- **Versionshinweis.** Die Vorschau zeigt, aus welcher Turbo-EA-Version das Bundle exportiert wurde, und warnt, wenn sie von der importierenden Instanz abweicht. Die Warnung ist rein informativ — der Import läuft trotzdem — aber Export und Import auf derselben Version ist der sicherste Weg.
- **Verweise folgen den Karten.** Karten, Beziehungen und Tags erhalten auf dem Ziel neue interne IDs. Alles, was auf sie verweist — die auf einem Diagramm gezeichneten Karten und Beziehungen, die verknüpften Karten und aufgerufenen Prozesse eines Prozessablaufs, Umfang und Filter eines gespeicherten Berichts, Ziele und Antworten einer Umfrage, der Tag-Filter eines Portals oder einer gespeicherten Ansicht, der Link einer Aufgabe — wird auf die IDs des Ziels übertragen. Klappen Sie einen Abschnitt auf, um die Aufschlüsselung **Verweise** zu sehen. Ein als *nicht im Paket* gezählter Eintrag verweist auf eine Karte, die in der Quelle archiviert oder gelöscht wurde, und bleibt unverändert; aktivieren Sie beim Export **Archivierte Karten einschließen**, um archivierte Karten und alles, was mit ihnen verknüpft ist, mitzunehmen.
- **Bundles aus einer früheren Version.** Ein vor Turbo EA 2.158.13 exportiertes Bundle enthält keine internen IDs. Seine Diagramme werden über Kartentyp und Namen neu verknüpft; die mit dem jeweiligen Diagramm verknüpften Karten unterscheiden dabei zwei gleichnamige Karten. Eine Form, die weiterhin zu mehreren Karten passt, bleibt unverändert und wird in den Meldungen genannt. Die übrigen Verweise eines solchen Bundles lassen sich nicht übertragen — exportieren Sie nach Möglichkeit erneut aus einer Quelle mit 2.158.13 oder neuer.
- **Einen früheren Import reparieren.** Wenn Sie ein Bundle mit einer früheren Version importiert haben und dessen Diagramme ihre Karten nun als gelöscht anzeigen, importieren Sie dasselbe Bundle erneut. Zeilen, die noch genau so sind, wie der erste Import sie hinterlassen hat, werden repariert und als *Zeilen aus einem früheren Import repariert* gezählt; seitdem Bearbeitetes bleibt unangetastet.

## Nach dem Import

- Richten Sie auf einem **neuen** Ziel Single Sign-on, den KI-Anbieter und E-Mail unter den jeweiligen Einstellungs-Tabs ein und entscheiden Sie, ob Selbstregistrierung und MCP aktiv sind. Ein Ziel, das sie bereits hatte, behält sie; es gibt nichts erneut einzugeben.
- Benutzer, die das Ziel noch nicht hat, werden **deaktiviert** erstellt, da Passwörter nie übertragen werden. Die Vorschau und das Importergebnis nennen die Anzahl; aktivieren Sie sie bei Bedarf unter **Admin → Benutzer**.
- **Benutzereigene Daten folgen dem Benutzer, abgeglichen über die E-Mail.** Todos, gespeicherte Ansichten, Favoriten und andere persönliche Daten gehören zu dem Konto, dessen E-Mail mit der im Bundle übereinstimmt. Wenn Sie sich auf dem Ziel mit einer anderen E-Mail anmelden als auf der Quelle, scheinen Ihre persönlichen Elemente zu fehlen — sie hängen am (möglicherweise deaktivierten) passenden Konto. Melden Sie sich mit derselben E-Mail an oder aktivieren Sie das zugeordnete Konto unter **Admin → Benutzer**.
- Private gespeicherte Ansichten sind nur für ihren Eigentümer sichtbar; geteilte und öffentliche Ansichten folgen ihren Sichtbarkeitseinstellungen.

## Von vorn beginnen

Es gibt kein eingebautes „Import rückgängig machen“. Um eine Zielinstanz zurückzusetzen und von Grund auf neu zu importieren, starten Sie sie einmal mit `RESET_DB=true` neu (löscht und erstellt alle Tabellen neu und führt anschließend das Seeding erneut aus), und setzen Sie den Wert **vor** dem nächsten Neustart wieder auf `RESET_DB=false`, damit Sie die frisch importierten Daten nicht löschen.

## Berechtigungen { #permissions }

Der Workspace-Transfer ist durch zwei dedizierte Berechtigungen geschützt, die beide Administratoren erteilt werden:

- `admin.export_workspace` — das Bundle exportieren.
- `admin.import_workspace` — einen Import in der Vorschau anzeigen und anwenden.

Ein Import tut nichts, was die importierende Person nicht auch in der Anwendung tun könnte: Was darüber entscheidet, wer was tun darf oder wer den Arbeitsbereich lesen darf, erfordert die Berechtigung der Seite, auf der es eingestellt wird. Es zählen nur die Rechte, die vor dem Import bestanden, nicht die, die das Paket mitbringt. Administratoren besitzen alle; für eine eigene Rolle, die importieren darf, gilt:

| Teil des Pakets | Erfordert zusätzlich | Ohne diese |
|--------------------|------------|------------|
| Rollen | `admin.roles` | Es wird keine Rolle angelegt oder geändert |
| Rollenbezogene Berechtigungen auf Kartentypen, Berechtigungen von Stakeholder-Rollen | `admin.metamodel` | Sie bleiben so, wie sie auf dem Ziel sind. Ein neuer Kartentyp hat keine Abweichungen, eine neue Stakeholder-Rolle gewährt nichts, und eine archivierte Stakeholder-Rolle bleibt archiviert |
| Benutzer, die es auf dem Ziel nicht gibt | `admin.users` | Sie werden nicht angelegt. Vorhandene Benutzer werden weiterhin zugeordnet |
| Stakeholder auf Karten | `stakeholders.manage` oder eine Stakeholder-Rolle auf dieser Karte, die ihre Stakeholder verwalten darf | Die Zuweisung wird übersprungen |
| Zuweisungen zu einer archivierten oder unbekannten Stakeholder-Rolle | `admin.metamodel` | Die Zuweisung wird übersprungen |
| Neue Webportale | `web_portals.manage` | Sie kommen als geschlossene Entwürfe an, siehe unten |
| Die Stakeholder-Filter eines neuen Webportals | `stakeholders.view` auf dem Kartentyp des Portals | Das Portal kommt ohne seine Stakeholder-Voreinstellung und ohne den Stakeholder-Filter für Besucher an, und unveröffentlicht, wenn die Voreinstellung die angezeigten Karten eingeschränkt hat |

Ein **geschlossener Entwurf** ist nicht veröffentlicht, verlangt von Besuchern eine Anmeldung und hat das Budget, die Personen, die Verknüpfungen von Prozesselementen und den Stakeholder-Filter für Besucher ausgeschaltet. Bevor Sie einen veröffentlichen, öffnen Sie ihn unter [Webportale](web-portals.md) und prüfen Sie, was er zeigt: seine Felder, Stakeholder und Beziehungen.

Unabhängig davon, wer ihn ausführt, gilt: Ein Import

- erteilt oder entzieht niemals den vollen Administratorzugriff;
- ändert niemals die Rolle eines bereits vorhandenen Benutzers;
- ändert oder entfernt niemals eine bereits vorhandene Stakeholder-Zuweisung;
- ändert niemals, ob ein bestehendes Portal veröffentlicht ist, wer es öffnen darf oder was es zeigt.
