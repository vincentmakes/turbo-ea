# Benutzer & Rollen

![Benutzer- und Rollenverwaltung](../assets/img/de/21_admin_benutzer.png)

Die Seite **Benutzer & Rollen** hat zwei Tabs: **Benutzer** (Konten verwalten) und **Rollen** (Berechtigungen verwalten).

#### Benutzertabelle

Die Benutzerliste ist ein **AG Grid** (dasselbe Quartz-Layout wie auf der [Inventar](../guide/inventory.md)-Seite) mit einer in der Breite verstellbaren Filter-Seitenleiste auf der linken Seite. Die angezeigten Spalten sind:

| Spalte | Beschreibung |
|--------|-------------|
| **Name** | Anzeigename des Benutzers |
| **E-Mail** | E-Mail-Adresse (wird für die Anmeldung verwendet) |
| **Rolle** | Zugewiesene Rolle (inline per Dropdown auswählbar) |
| **Authentifizierung** | Authentifizierungsmethode: «Lokal», «SSO», «SSO + Passwort» oder «Einrichtung ausstehend» |
| **Letzte Anmeldung** | Datum und Uhrzeit der letzten Anmeldung oder der letzten Nutzung einer angemeldeten Sitzung durch den Benutzer (eine im Browser geöffnet gelassene Sitzung erneuert sich alle paar Minuten selbst). Zeigt «—» an, wenn sich der Benutzer noch nie angemeldet hat. |
| **Status** | Aktiv oder Deaktiviert |
| **Aktionen** | Bearbeiten, Aktivieren/Deaktivieren oder Benutzer löschen |

#### Filter-Seitenleiste

Eine Seitenleiste mit zwei Reitern (**Filter** und **Spalten**) sitzt links neben dem Grid:

- **Suche** — Teilstring-Match über Name und E-Mail.
- **Rolle** — Multi-Select-Chips mit der Farbe der Rolle, sodass du z.B. auf «alle Mitglieder + Viewer» eingrenzen kannst.
- **Status** — Aktiv / Deaktiviert.
- **Authentifizierungsmethode** — Lokal / SSO / SSO + Passwort / Einrichtung ausstehend.
- **Nur ausstehende Passwort-Einrichtung** — schneller Schalter, um eingeladene Nutzer zu finden, die das Onboarding noch nicht abgeschlossen haben.
- Reiter **Spalten** — einzelne Spalten ein-/ausblenden.

Filterzustand, sichtbare Spalten, Spaltenbreiten, die Sidebar-Breite und ihr Eingeklappt-Zustand werden **pro Benutzer** im `localStorage` unter dem Schlüssel `turboea_usersAdmin` persistiert — sie überleben Abmeldungen und Seiten-Reloads. **Zurücksetzen** → **Breiten zurücksetzen** auf dem Reiter **Spalten** setzt jede Spalte auf ihre Standardbreite zurück, und eine Zelle mit abgeschnittenem Text zeigt beim Darüberfahren den vollständigen Text.

#### Einen Benutzer erstellen

1. Klicken Sie auf die Schaltfläche **Benutzer erstellen** (oben rechts). Das Versenden einer Einladungs-E-Mail ist nur eine optionale Einstellung im Dialog — die eigentliche Aktion ist das Erstellen des Kontos.
2. Füllen Sie das Formular aus:
   - **Anzeigename** (erforderlich): Der vollständige Name des Benutzers
   - **E-Mail** (erforderlich): Die E-Mail-Adresse, mit der sich der Benutzer anmelden wird
   - **Passwort** (optional): Leer lassen, damit der Benutzer beim ersten Anmelden sein eigenes Passwort wählt. Wenn SSO aktiviert ist, kann sich ein Benutzer ohne Passwort stattdessen über seinen SSO-Anbieter anmelden
   - **Rolle**: Wählen Sie die zuzuweisende Rolle (Admin, Mitglied, Betrachter oder eine benutzerdefinierte Rolle). Die auf dem Tab **Rollen** als **Standard** markierte Rolle ist vorausgewählt.
   - **Einladungs-E-Mail senden**: Aktivieren Sie dies, um dem Benutzer eine E-Mail-Benachrichtigung mit Anmeldeinstruktionen zu senden
3. Klicken Sie auf **Benutzer erstellen**, um das Konto zu erstellen.

**Was im Hintergrund passiert:**
- Ein Benutzerkonto wird im System erstellt
- Ein SSO-Einladungsdatensatz wird ebenfalls erstellt, sodass der Benutzer bei SSO-Anmeldung automatisch die zugewiesene Rolle erhält
- Wenn kein Passwort gesetzt ist (ein Konto mit «Einrichtung ausstehend»), wird ein einmaliger Link zum Festlegen des Passworts erzeugt. Er ist **7 Tage** gültig. Wenn Sie **Einladungs-E-Mail senden** aktivieren, wird er als Link zum Festlegen des Passworts zugestellt; andernfalls legt der Benutzer sein Passwort beim ersten Anmelden über die Option **Passwort vergessen?** auf der Anmeldeseite fest – was auch funktioniert, obwohl er nie ein Passwort hatte

**Wie lange ein Einladungslink funktioniert:** sieben Tage. Er verliert seine Gültigkeit früher, wenn die E-Mail-Adresse des Kontos geändert wird oder wenn das Konto auf SSO umgestellt oder deaktiviert wird oder sein Zugriffsenddatum überschritten ist. Wird die Einladung über die Zeile des Benutzers erneut gesendet oder **Passwort vergessen?** auf der Anmeldeseite genutzt, entsteht ein neuer Link, und der vorherige endet. **Passwort vergessen?** sendet nichts an ein SSO-Konto, das kein Passwort zum Zurücksetzen hat.

#### Einen Benutzer bearbeiten

Klicken Sie auf das **Bearbeitungssymbol** in einer beliebigen Benutzerzeile, um den Dialog «Benutzer bearbeiten» zu öffnen. Sie können ändern:

- **Anzeigename** und **E-Mail**
- **Authentifizierungsmethode** (nur sichtbar wenn SSO aktiviert ist): Wechsel zwischen «Lokal» und «SSO». Dies ermöglicht Administratoren, ein bestehendes lokales Konto auf SSO umzustellen oder umgekehrt. Beim Wechsel zu SSO wird das Konto automatisch verknüpft, wenn sich der Benutzer das nächste Mal über seinen SSO-Anbieter anmeldet
- **Passwort** (nur für lokale Benutzer): Ein neues Passwort setzen. Leer lassen, um das aktuelle Passwort beizubehalten. Ein neues Passwort meldet den Benutzer überall ab, ebenso eine Änderung der Authentifizierungsmethode (siehe [Wie lange eine Sitzung dauert](operations.md#how-long-a-session-lasts))
- **Rolle**: Die anwendungsweite Rolle des Benutzers ändern

!!! note "Sie können sich nicht selbst herabstufen oder deaktivieren"
    In Ihrer eigenen Zeile sind das Auswahlfeld **Rolle** und die Schaltfläche **Deaktivieren** deaktiviert, und auch die API verweigert beide Änderungen. Wer die eigene Rolle ablegt, verliert mit demselben Klick die Administrationsbereiche, und nur eine andere Administratorin oder ein anderer Administrator kann sie zurückgeben. Für einen Rollenwechsel bitten Sie daher eine zweite Person mit Administratorrechten darum. Kann sich niemand mehr als Administrator anmelden, folgen Sie [Administratorzugang wiederherstellen](operations.md#recovering-administrator-access).

#### Ein bestehendes lokales Konto mit SSO verknüpfen

Wenn ein Benutzer bereits ein lokales Konto hat und Ihre Organisation SSO aktiviert, sieht der Benutzer die Fehlermeldung «Ein lokales Konto mit dieser E-Mail existiert bereits», wenn er versucht, sich per SSO anzumelden. Um dies zu beheben:

1. Gehen Sie zu **Admin > Benutzer**
2. Klicken Sie auf das **Bearbeitungssymbol** neben dem Benutzer
3. Ändern Sie die **Authentifizierungsmethode** von «Lokal» auf «SSO»
4. Klicken Sie auf **Änderungen speichern**
5. Der Benutzer kann sich nun per SSO anmelden. Sein Konto wird bei der ersten SSO-Anmeldung automatisch verknüpft

Ein Konto, das beim Anbieter bereits mit einer anderen Identität verknüpft ist, wird ebenfalls abgewiesen. Wie Sie die Verknüpfung zurücksetzen, steht unter [Konten sind mit einer Identität verknüpft](sso.md#sso-account-link).

#### Massenoperationen

Verwenden Sie die Zeilen-Kontrollkästchen in der Benutzertabelle, um mehrere Benutzer gleichzeitig auszuwählen. Über der Tabelle erscheint eine Werkzeugleiste mit folgenden Aktionen:

- **Rolle ändern** — eine einzige Rolle auf alle ausgewählten Benutzer anwenden
- **Aktivieren** / **Deaktivieren** — `is_active` für die Auswahl umschalten
- **Löschen** — ausgewählte Benutzer endgültig entfernen (nur deaktivierte Benutzer werden gelöscht; aktive Benutzer in der Auswahl werden mit einer Erklärung übersprungen)

Die «Letzter Administrator»-Sicherung gilt: Massen-Rollenänderungen, die keinen aktiven Administrator übrig lassen würden, werden abgelehnt. Das Gleiche gilt für das Deaktivieren oder Löschen des letzten Administrators. Ihr eigenes Konto wird aus demselben Grund bei Massen-Rollenänderungen und Massen-Deaktivierungen übersprungen.

Das Löschen eines Benutzers, einzeln oder in der Masse, entfernt ihn außerdem von jeder Karte, auf der er eine Stakeholder-Rolle innehat. Jede Entfernung wird auf dem Tab **Historie** der jeweiligen Karte festgehalten, und der Datenqualitätswert der Karte wird sofort neu berechnet — einer Karte, deren einziger Inhaber einer [erforderlichen Stakeholder-Rolle](metamodel.md#required-stakeholder-roles) gelöscht wurde, fehlt diese Rolle dann.

#### Benutzer aus einer Tabelle importieren

1. Klicken Sie auf die Schaltfläche **Importieren** (oben rechts). Der Assistent öffnet sich mit einem Drag-and-Drop-Bereich für `.xlsx`-Dateien.
2. Ziehen Sie eine Excel-Datei oder wählen Sie sie aus. Die erwarteten Spalten sind:

   | Spalte | Erforderlich | Beschreibung |
   |--------|--------------|--------------|
   | `email` | Ja | Wird als Identität des Benutzers verwendet (Groß-/Kleinschreibung unerheblich). |
   | `display_name` | Ja | Der vollständige Name, der in der Anwendung angezeigt wird. |
   | `role` | Nein | Rollen-Schlüssel (z. B. `admin`, `member`, `viewer`). Standard ist `viewer`, wenn leer. |
   | `password` | Nein | Nur für lokale Konten. Leer lassen, damit Eingeladene ihr Passwort über den Einladungslink selbst festlegen. |
   | `locale` | Nein | UI-Sprache (z. B. `en`, `de`, `fr`). |
   | `is_active` | Nein | `TRUE` / `FALSE` — überschreibt das Aktiv-Kennzeichen vorhandener Benutzer. |

3. Der Assistent validiert die Datei und zeigt einen Bericht: zu erstellende Zeilen, zu aktualisierende Zeilen (mit Feldvergleich), Fehler, die den Import blockieren, und Warnungen, die ihn nicht blockieren.
4. Bei neuen Zeilen können Sie **Einladungs-E-Mails an neue Benutzer senden** aktivieren. Wenn aktiv, erhält jeder neue Benutzer eine Einladungs-E-Mail mit einem Anmelde- oder Passwort-Einrichtungslink.
5. Klicken Sie auf **Importieren**, um die Änderungen anzuwenden. Ein Fortschrittsbalken zeigt den Status pro Zeile; der Abschlussbildschirm listet Erstellungen, Aktualisierungen und Fehler auf.

Der schnellste Einstieg ist, zuerst **Exportieren** zu klicken, die resultierende `.xlsx` zu bearbeiten und dieselbe Datei erneut zu importieren — der Assistent erkennt vorhandene E-Mails als Aktualisierungen statt als Neuanlagen.

#### Benutzerliste exportieren

Klicken Sie auf die Schaltfläche **Exportieren** (oben rechts), um die aktuell gefilterte Benutzerliste als Excel-Datei (`users_export_YYYY-MM-DD_HHMM.xlsx`) herunterzuladen. Der Export berücksichtigt alle Filter und Suchbegriffe der Seitenleiste, sodass Sie den Export auf eine Teilmenge eingrenzen können (z. B. nur eingeladene Benutzer oder nur eine bestimmte Rolle).

#### Ausstehende Einladungen

Unterhalb der Benutzertabelle zeigt ein Abschnitt **Ausstehende Einladungen** alle Einladungen, die noch nicht angenommen wurden. Jede Einladung zeigt die E-Mail, die zugewiesene Rolle und das Einladungsdatum. Sie können eine Einladung durch Klicken auf das Löschsymbol widerrufen.

#### Rollen { #roles }

![Rollen- und Berechtigungsverwaltung](../assets/img/de/39_admin_rollen.png)

Der **Rollen**-Tab ermöglicht die Verwaltung anwendungsweiter Rollen. Jede Rolle definiert eine Reihe von Berechtigungen, die steuern, was Benutzer mit dieser Rolle tun können. Standardrollen:

| Rolle | Beschreibung |
|-------|-------------|
| **Admin** | Vollständiger Zugriff auf alle Funktionen und Administration |
| **BPM-Admin** | Vollständige BPM-Berechtigungen plus Inventarzugriff, keine Administrationseinstellungen |
| **Mitglied** | Karten, Beziehungen und Kommentare erstellen, bearbeiten und verwalten. Kein Administratorzugriff |
| **Betrachter** | Schreibgeschützter Zugriff über alle Bereiche |

Benutzerdefinierte Rollen können mit granularer Berechtigungssteuerung über Inventar, Beziehungen, Stakeholder, Kommentare, Dokumente, Diagramme, BPM, Berichte und mehr erstellt werden.

Eine Rolle kann als **Standardrolle** markiert werden. Jedes neue Konto startet mit ihr: Benutzer, die sich per SSO registrieren oder erstmals anmelden, Benutzer, die über den Tab **Stakeholder** einer Karte eingeladen werden, sowie die vorausgewählte Rolle im Dialog **Benutzer erstellen**. Eine Rolle mit vollem Administratorzugriff kann nicht die Standardrolle sein.

**Architekturentscheidungen kommentieren** (`adr.comment`) und **SoAW-Dokumente kommentieren** (`soaw.comment`) erlauben einer Rolle, in der Diskussion einer Entscheidung oder eines Statement of Architecture Work Diskussionsstränge zu beginnen, zu beantworten, zu erledigen und wieder zu öffnen. Beide sind für die Rollen Admin, BPM Admin und Member aktiviert und für Viewer deaktiviert; bei einer aktualisierten Installation hat jede bestehende Rolle, die diese Dokumente bereits bearbeiten oder unterzeichnen konnte, sie erhalten. Die Unterzeichner eines Dokuments können es unabhängig von ihrer Rolle immer kommentieren. Siehe [Diskussion](../guide/grc.md#decision-discussion).

Manche Berechtigungen wirken zusammen, weil die Änderung, die sie erlauben, darüber entscheidet, wer sich anmelden kann, was eine Rolle tun darf oder was eine Karte aussagt:

- **Einstellungen** (`admin.settings`): Der E-Mail-Versand (alles außer der Absenderadresse), der Identitätsanbieter und die Selbstregistrierung erfordern zusätzlich **Benutzer verwalten** (`admin.users`).
- **Arbeitsbereich-Import** (`admin.import_workspace`): Rollen werden nur mit `admin.roles` importiert, Berechtigungen auf Kartentypen und Stakeholder-Rollen nur mit `admin.metamodel` und neue Benutzer nur mit `admin.users`; Stakeholder-Zuweisungen und Webportale brauchen ebenfalls ihre eigenen Berechtigungen. Siehe [Arbeitsbereich-Übertragung](workspace-transfer.md#permissions).
- **Umfragen** (`surveys.manage`): Das Übernehmen einer Antwort erfordert zusätzlich das Recht, diese Änderung an der Karte vorzunehmen.
- **PPM** (`ppm.view`, `ppm.manage`): Budget und Kosten eines Projekts erfordern zusätzlich das Recht, die Kosten seiner Karte zu sehen (`costs.view` oder eine Stakeholder-Rolle, die sie anzeigt).
- **Aufgaben anderer Benutzer** (`admin.todos`): erforderlich, um die Aufgaben aller aufzulisten, in der Anwendung und über die API.

**Als Rolle anzeigen…** im Benutzermenü (`admin.impersonate`) zeigt die Anwendung so, wie eine andere Rolle sie sieht. Ein Benutzer mit vollem Administratorzugriff kann jede Rolle außer Admin wählen; alle anderen nur eine Rolle, die keine Berechtigung enthält, die ihrer eigenen Rolle fehlt. Die Ansicht endet, sobald sich die eigene Rolle des Benutzers ändert oder die Berechtigung verliert.

Die Berechtigung **Dashboards der Startseite verwalten** (`admin.dashboards`, standardmäßig der Admin-Rolle erteilt) erlaubt einer Rolle, die Startseite anzupassen: die Widgets und das Layout jedes Dashboards bearbeiten, Dashboards erstellen, duplizieren, ausblenden, anordnen, zurücksetzen und löschen und festlegen, welche Rollen jedes davon sehen. Zum Ansehen eines Dashboards ist keine besondere Berechtigung nötig — jedes Widget darauf verlangt weiterhin seine eigene (zum Beispiel `reports.ea_dashboard` für die Diagramme der Übersicht). Siehe [Dashboards anpassen](../guide/dashboard.md#customizing-dashboards).

Berechtigungen gelten für die Adressleiste ebenso wie für das Menü. Eine Seite, die eine Rolle nicht öffnen darf, zeigt den Hinweis **Zugriff verweigert** mit einem Link zurück zum Dashboard — unabhängig davon, ob sie über die Navigation, ein Lesezeichen oder einen geteilten Link aufgerufen wird. Einen Menüeintrag auszublenden und die Seite zu sperren ist damit immer dieselbe Entscheidung.

Die Berechtigungen einer Rolle gelten standardmäßig für jeden Kartentyp. Ein Administrator kann dies pro Kartentyp einschränken — **Anzeigen**, **Erstellen**, **Bearbeiten**, **Archivieren** und **Löschen** jeweils erlauben oder verweigern — auf der Registerkarte **Berechtigungen** des Kartentyps im [Metamodell](metamodel.md#permissions). So können Sie jedem das Erstellen von Anwendungen erlauben und Organisationen und Initiativen einem zentralen Team vorbehalten. Das Verweigern von **Anzeigen** geht weiter: Karten dieses Typs verschwinden für die Rolle überall, mit Ausnahme der Karten, bei denen ihre Benutzer eine Stakeholder-Rolle innehaben (siehe [Einen Kartentyp vor einer Rolle ausblenden](metamodel.md#hiding-a-card-type-from-a-role)).

#### Einen Benutzer deaktivieren

Klicken Sie auf das **Umschaltsymbol** in der Aktionen-Spalte, um einen Benutzer zu aktivieren oder zu deaktivieren. Deaktivierte Benutzer:

- Können sich nicht anmelden und werden sofort abgemeldet, einschließlich ihrer KI-Werkzeuge
- Behalten ihre Daten (Karten, Kommentare, Verlauf) zu Prüfungszwecken
- Können jederzeit reaktiviert werden

#### Kontosperrung

Fünf fehlgeschlagene Passwortanmeldungen in Folge sperren ein lokales Konto für **15 Minuten**; bis dahin wird selbst das richtige Passwort abgelehnt. Die Sperre hebt sich nach Ablauf der 15 Minuten von selbst auf, und eine erfolgreiche Anmeldung setzt den Zähler zurück.

Solange ein Konto gesperrt ist, zeigt seine Zeile in der Benutzertabelle einen Chip **Gesperrt** — fahren Sie mit der Maus darüber, um zu sehen, wann die Sperre endet — und die Spalte Aktionen bietet **Entsperren** an. Entsperren hebt die Sperre auf und setzt den Fehlerzähler sofort zurück, sodass sich der Benutzer direkt anmelden kann. Jede Sperrung wird im [Audit-Log](audit-log.md) als `auth.login.locked` erfasst, jede Entsperrung als `admin.user.unlocked`.
