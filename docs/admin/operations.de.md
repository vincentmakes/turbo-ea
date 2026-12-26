# Betrieb & Upgrades

Diese Seite ist der Betriebsleitfaden für Turbo EA in Produktion: wie Upgrades und Datenbankmigrationen funktionieren, wie Sie sichern und zurückrollen, welche Umgebungen sinnvoll sind und welche Fallstricke Teams im großen Maßstab erwischen.

## Produktions-Images und Versions-Pinning

Die veröffentlichten Images unter `ghcr.io/vincentmakes/turbo-ea/*` sind der empfohlene Weg für den Produktionsbetrieb — die mitgelieferte `docker-compose.yml` zieht sie standardmäßig, und der Build aus dem Quellcode ist ein Entwicklungs-Workflow. Über die Bequemlichkeit hinaus bieten die veröffentlichten Images Lieferketten-Garantien, die ein lokaler Build nicht hat: Jede Veröffentlichung ist multi-arch (amd64 + arm64), mit cosign signiert (schlüsselloses OIDC, verifizierbar gegen die GitHub-Actions-Workflow-Identität) und mit SLSA-Provenance sowie einer SBOM attestiert. Die Images werden zum Veröffentlichungszeitpunkt auf kritische CVEs geprüft, nach der Veröffentlichung täglich neu gescannt und wöchentlich gegen frische Alpine-Repositories neu gebaut, sodass Basis-Image-Patches automatisch einfließen. Wenn Ihre Organisation Image-Signaturprüfung bei der Zulassung erzwingt, fügen sich die cosign-Signaturen direkt ein — siehe [Lieferkette](supply-chain.md) für die Verifikationsbefehle.

Die wichtigste Gewohnheit: **Pinnen Sie Ihre Version.** Der Tag `:latest` wird bei Releases und beim wöchentlichen Rebuild neu gesetzt — nicht bei jedem Commit — und kann sich daher nach einem Zeitplan bewegen, den Sie nicht kontrollieren. Setzen Sie einen expliziten Tag in Ihrer `.env`:

```bash
TURBO_EA_TAG=2.23.1
```

Siehe [Eine Version pinnen](../getting-started/setup.md) für die Grundlagen und [Releases](../reference/releases.md) für den vollständigen Tag-Baum und die Pre-Release-Kanalpolitik.

## Verwaltetes PostgreSQL { #managed-postgresql }

In Unternehmensumgebungen mit Zugang zu einem verwalteten PostgreSQL-Dienst — Azure Database for PostgreSQL, Amazon RDS / Aurora, Google Cloud SQL oder Vergleichbares — ist der Betrieb von Turbo EA gegen diesen Dienst die empfohlene Konfiguration. Der mitgelieferte `db`-Container ist ein abhängigkeitsfreier Standard, keine Voraussetzung: Verweisen Sie das Backend über die `POSTGRES_*`-Variablen auf Ihre Instanz und lassen Sie den mitgelieferten Dienst weg (siehe [Ein bestehendes PostgreSQL verwenden](../getting-started/setup.md)).

Auf Kubernetes nutzt das [Helm-Chart](kubernetes.md) dieselbe verwaltete Datenbank als einzige unterstützte Datenbank — es betreibt PostgreSQL nie im Cluster.

Was der verwaltete Dienst Ihnen abnimmt:

- **Backups und Point-in-Time-Recovery** — automatisiert, mit verwalteter Aufbewahrung und auf jeden Zeitpunkt wiederherstellbar; genau das, was die Rollback-Strategie weiter unten braucht.
- **Hochverfügbarkeit und Failover** — zonale oder regionale Redundanz ohne eigene Replikation.
- **Engine-Patching, Verschlüsselung im Ruhezustand, Netzwerkisolation** — nach der Compliance-Vorgabe Ihrer Organisation (private Endpunkte, IAM-Integration).

Drei Dinge ändern sich **nicht**: Das Backend führt seine Alembic-Migrationen beim Start weiterhin selbst aus (das Upgrade-Modell dieser Seite bleibt identisch), das Volume `backend_data` braucht weiterhin ein eigenes Backup (Dateianhänge und Erweiterungen liegen nicht in PostgreSQL), und die Verwahrung des `SECRET_KEY` bleibt Ihre Aufgabe. Das mitgelieferte Image liefert PostgreSQL 18 — jede aktuelle Major-Version Ihres Anbieters funktioniert.

### Verbindungslimit prüfen { #check-the-connection-limit }

Die eine Einstellung, die Sie vor der Umstellung bestätigen sollten, ist das Verbindungslimit. Das Backend läuft als einzelner Prozess und öffnet **bis zu `DB_POOL_SIZE + DB_MAX_OVERFLOW` Verbindungen — standardmäßig 30**. Der mitgelieferte `db`-Container erlaubt 100, im Standard-Stack tritt das also nie auf; verwaltete Einstiegstarife begrenzen die Datenbank häufig niedriger, und PostgreSQL antwortet dann mit `too many connections for database "turboea"`.

```sql
SELECT datname, datconnlimit FROM pg_database WHERE datname = 'turboea';
SELECT rolname, rolconnlimit FROM pg_roles    WHERE rolname = 'turboea';
SHOW max_connections;
```

`-1` bedeutet «keine spezifische Begrenzung». Liegt das effektive Limit unter 30, erhöhen Sie es oder verkleinern Sie den Pool in `.env` — und lassen Sie einige Verbindungen für Backups und administrative Sitzungen frei:

```dotenv
DB_POOL_SIZE=8
DB_MAX_OVERFLOW=2
DB_POOL_TIMEOUT=30
```

So sehen Sie, was gerade tatsächlich verbunden ist:

```sql
SELECT state, count(*) FROM pg_stat_activity WHERE datname = 'turboea' GROUP BY state;
```

## Wie Upgrades funktionieren: Alembic-Migrationen { #how-upgrades-work-alembic-migrations }

Die Kompatibilität des Datenbankschemas wird automatisch über [Alembic](https://alembic.sqlalchemy.org/) gehandhabt. Beim Start führt das Backend `alembic upgrade head` aus, sodass jede ausstehende Migration zwischen Ihrem aktuellen Schema und der neuen Version — in Reihenfolge — angewendet wird, bevor die App Anfragen bedient.

Migrationen sind sequenziell nummeriert und kumulativ, das heißt, Versionssprünge sind sicher: Wenn Sie beispielsweise von 2.10 auf 2.23 aktualisieren, laufen alle Zwischenmigrationen der Reihe nach durch. Sie müssen nicht jedes Minor-Release einzeln durchlaufen.

Einige Verhaltensweisen, die man kennen sollte:

| Situation | Was beim Start passiert |
|---|---|
| Frische Datenbank | Tabellen werden direkt angelegt und die Datenbank wird auf head gestempelt — kein Migrations-Replay. |
| Bestehende Datenbank | Ausstehende Migrationen laufen automatisch, bevor die API verfügbar wird. |
| `RESET_DB=true` | Alle Tabellen werden gelöscht, neu erstellt und neu befüllt. Niemals in Produktion setzen. |

Innerhalb einer Major-Versionslinie bleiben Migrationen additiv und beim Upgrade abwärtskompatibel — siehe die [Kompatibilitätsrichtlinie](../reference/compatibility.md) für den vollständigen Vertrag.

!!! warning "Niemals ein älteres Backend gegen ein neueres Schema betreiben"
    Alembic migriert beim Start nur vorwärts. Alter Code gegen ein neueres Schema ist undefiniertes Verhalten — das ist die zentrale Rollback-Einschränkung (siehe unten).

## Der Upgrade-Ablauf { #the-upgrade-procedure }

1. **Changelog lesen.** Prüfen Sie die `CHANGELOG.md`-Einträge zwischen Ihrer aktuellen Version und dem Ziel. Breaking Changes erhöhen die Major-Version.
2. **Sichern** Sie die Datenbank und das Daten-Volume (siehe unten).
3. **Tag erhöhen und pullen:**

    ```bash
    TURBO_EA_TAG=2.24.0 docker compose pull
    docker compose up -d
    ```

4. **Beobachten Sie die Start-Logs** und bestätigen Sie, dass die Migrationen sauber abschließen, bevor die API Anfragen bedient:

    ```bash
    docker compose logs -f backend
    ```

!!! note "Wartungsfenster"
    Migrationen sind in der Regel schnell, aber bei großen Inventaren können manche Datenmigrationen einige Minuten dauern, während derer das Backend nicht erreichbar ist. Planen Sie Upgrades in einem Wartungsfenster.

### Wissen, wann ein Upgrade verfügbar ist

Statt das Repository zu beobachten, kann die Instanz Sie informieren: Turbo EA prüft täglich auf eine neuere Version und benachrichtigt Administratoren über die Benachrichtigungsglocke — mit Versionsnummer und den Release Notes. Es wird dabei nie etwas heruntergeladen oder installiert; Schritt 1 oben beginnt weiterhin mit dem Lesen des Changelogs. Die Prüfung ist standardmäßig aktiv und lässt sich unter [Administration → Einstellungen → Allgemein](settings.md#update-notifications) abschalten, was auf Air-Gap-Installationen auch die ausgehende Anfrage unterbindet. Sobald das Upgrade abgeschlossen ist, wird jedem Benutzer über die Benachrichtigungsglocke mitgeteilt, dass die App aktualisiert wurde; er kann dort das Changelog der übersprungenen Versionen lesen. Jede Benachrichtigung zeigt weiterhin das Release, das sie angekündigt hat — die Notes stammen aus dem im Image mitgelieferten Changelog —, sodass eine alte Meldung nie mit den Notes des neuesten Releases beantwortet wird.

## Backups

Erstellen Sie **vor jedem Upgrade** ein Backup und automatisieren Sie unabhängig davon ein nächtliches:

```bash
docker compose exec db pg_dump -U turboea turboea > backup-$(date +%F).sql
```

Passen Sie Benutzer- und Datenbanknamen an, falls Sie `POSTGRES_USER` / `POSTGRES_DB` geändert haben. Ein Snapshot des Volumes `postgres_data` ist eine gleichwertige Alternative. Bei einem [verwalteten PostgreSQL-Dienst](#managed-postgresql) bevorzugen Sie dessen automatisierte Backups und Point-in-Time-Recovery statt handgestrickter Dumps — ein gelegentlicher `pg_dump` als portable, anbieterunabhängige Kopie lohnt sich trotzdem.

Sichern Sie außerdem das Volume **`backend_data`** — es enthält Dateianhänge, installierte Erweiterungen und Workspace-Transfer-Bundles, die nicht in PostgreSQL liegen.

Zwei weitere Punkte zur Wiederherstellungsstrategie:

- **Testen Sie Ihre Restores regelmäßig.** Ein Backup, das nie wiederhergestellt wurde, ist eine Hoffnung, kein Plan.
- **Archivierte Karten sind soft-deleted** mit einem 30-Tage-Fenster vor der endgültigen Löschung — das ist Ihr Sicherheitsnetz für Datenfehler, getrennt von der Infrastruktur-Wiederherstellung.

## Rollback und Wiederherstellung { #rollback-and-recovery }

Schemamigrationen sind in Produktion effektiv **nur vorwärts gerichtet**: Alembic unterstützt Downgrades zwar technisch, aber datentragende Migrationen lassen sich nicht immer verlustfrei umkehren, und die App führt Downgrades nie automatisch aus. Die zuverlässige Rollback-Strategie ist:

1. Stack stoppen.
2. Das vor dem Upgrade erstellte Datenbank-Backup wiederherstellen (bei verwaltetem PostgreSQL: Point-in-Time-Restore auf den Zeitpunkt unmittelbar vor dem Upgrade).
3. `TURBO_EA_TAG` auf die vorherige Version zurücksetzen.
4. `docker compose up -d` — die wiederhergestellte Datenbank passt zum Schema des alten Codes, alles ist konsistent.

!!! warning "Niemals nur das Image zurückrollen"
    Das Image zurückzurollen und die migrierte Datenbank zu behalten ist die eine Kombination, vor der das automatische Migrationssystem Sie nicht schützen kann. Datenbank-Backup und Image-Tag bewegen sich gemeinsam.

## Administratorzugang wiederherstellen { #recovering-administrator-access }

Turbo EA verweigert die beiden Änderungen, die Administratoren am häufigsten aussperren: Sie können Ihre eigene Rolle nicht von «Administrator» wegändern, und Sie können Ihr eigenes Konto nicht deaktivieren (siehe [Benutzer & Rollen](users.md)). Übrig bleibt der Normalfall — ein vergessenes Passwort oder eine Instanz, deren einziger Administrator das Unternehmen verlassen hat. Arbeiten Sie diese Liste von oben nach unten ab; nur der letzte Schritt berührt die Datenbank.

1. **Eine andere Administratorin oder einen anderen Administrator bitten.** Unter **Admin → Benutzer → Bearbeiten-Symbol → Passwort** lässt sich für jedes lokale Konto ein neues Passwort setzen. Das ist der normale Weg und erfordert keinen Serverzugriff.
2. **Die Selbstbedienungs-Zurücksetzung nutzen.** Der Link **Passwort vergessen** auf der Anmeldeseite verschickt einen Zurücksetzungs-Link per E-Mail. Er funktioniert nur für lokale Konten und nur, wenn [SMTP konfiguriert ist](settings.md) — eine Instanz ohne Mailserver hat keine Selbstbedienungs-Zurücksetzung. SSO-Konten haben kein Passwort, das zurückgesetzt werden könnte; diese korrigieren Sie beim Identitätsanbieter.
3. **In der Datenbank zurücksetzen.** Nur dann, wenn sich überhaupt niemand mehr als Administrator anmelden kann.

### Ein Passwort direkt in der Datenbank zurücksetzen

Erzeugen Sie den Hash mit der Hash-Funktion der Anwendung selbst, damit der gespeicherte Wert exakt dem entspricht, was die Anmeldeprüfung erwartet. Basteln Sie ihn nicht mit `htpasswd` oder `openssl`:

```bash
docker compose exec -it backend python -c \
  "from app.core.security import hash_password; print(hash_password(input('New password: ')))"
```

Das Passwort an der Eingabeaufforderung einzutippen hält es aus Ihrer Shell-History heraus. Kopieren Sie die ausgegebene `$2b$…`-Zeile und dann:

```bash
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U turboea -d turboea -c \
  "UPDATE users
      SET password_hash = '<Hash hier einfügen>',
          auth_provider = 'local',
          is_active = true,
          password_setup_token = NULL,
          sessions_valid_after = now()
    WHERE lower(email) = lower('admin@example.com');"
```

Jede Klausel hat ihren Grund, denn die Anmeldung prüft sie alle:

| Klausel | Wozu sie dient |
|---|---|
| `password_hash` | Das neue Anmeldegeheimnis. In einfachen Anführungszeichen belassen — bcrypt-Hashes enthalten `$`, das die Shell sonst expandieren würde. |
| `auth_provider = 'local'` | Ein Passwort authentifiziert niemals ein als SSO markiertes Konto. |
| `is_active = true` | Ein inaktives Konto wird *nach* der Passwortprüfung abgelehnt — das sieht exakt wie ein falsches Passwort aus. |
| `password_setup_token = NULL` | Entwertet einen noch offenen Einladungslink, damit er das soeben gesetzte Passwort nicht später überschreibt. |
| `sessions_valid_after = now()` | Meldet das Konto überall ab: Eine Sitzung, die vor diesem Zeitpunkt begonnen hat, wird abgelehnt. |

Wurde das Konto zusätzlich herabgestuft, stellen Sie die Rolle in derselben Anweisung mit `role = 'admin'` wieder her.

Erwartet wird `UPDATE 1`. `UPDATE 0` bedeutet, dass keine Zeile passte — E-Mail-Adressen werden so gespeichert, wie sie eingegeben wurden, und erst das `lower()` auf beiden Seiten macht den Vergleich unabhängig von Groß- und Kleinschreibung. So finden Sie vorab die richtige Zeile:

```bash
docker compose exec -T db psql -U turboea -d turboea -c \
  "SELECT email, role, is_active, auth_provider FROM users ORDER BY email;"
```

Zwei weitere Punkte, die man wissen sollte:

- **Verbindung anpassen.** Verwenden Sie Ihre eigenen Werte für `POSTGRES_USER` / `POSTGRES_DB`, falls Sie sie geändert haben. Bei einem verwalteten PostgreSQL-Dienst gibt es keinen `db`-Container — verbinden Sie sich stattdessen direkt mit `psql`.
- **KI-Werkzeuge bleiben verbunden.** Die obige Anweisung beendet die Browsersitzungen des Kontos, nicht die Verbindungen seiner KI-Werkzeuge, die sich selbst erneuern. Falls das Konto missbraucht worden sein könnte, widerrufen Sie diese unter [Aktive Verbindungen](mcp.md#active-connections). Ein in der Anwendung geändertes Passwort beendet beides von selbst (siehe [Wie lange eine Sitzung dauert](#how-long-a-session-lasts)).

!!! note "Die zulässige Ausnahme von «die Datenbank nicht direkt bearbeiten»"
    Die Datenbank direkt zu bearbeiten ist ansonsten ein Fallstrick, und das aus gutem Grund. Dieses Vorgehen ist unbedenklich, weil es einige Spalten einer einzigen `users`-Zeile aktualisiert: Es ändert kein Schema und kann daher nicht mit einer künftigen Migration kollidieren, und es ist der eine Zustand, den UI und API per Definition nicht reparieren können — Sie brauchen Zugang, um Zugang wiederherzustellen.

## Wie lange eine Sitzung dauert { #how-long-a-session-lasts }

Ein Sitzungstoken ist 24 Stunden gültig (`ACCESS_TOKEN_EXPIRE_MINUTES`). Die Web-App erneuert es, solange sie benutzt wird, höchstens **30 Tage** lang nach der Anmeldung (`SESSION_MAX_AGE_DAYS`, mindestens 1); danach meldet sich die Person erneut an. Die Verbindung eines KI-Werkzeugs hat [eigene Grenzen](mcp.md#connection-lifetime).

Eine Sitzung endet früher, wenn:

- das **Passwort** des Kontos geändert oder zurückgesetzt wird, durch die Person selbst oder durch die Administration;
- die **Anmeldemethode** des Kontos zwischen Lokal und SSO geändert wird;
- das Konto **deaktiviert** wird oder sein befristeter Zugriff endet.

Die Person wird dann in jedem Browser abgemeldet, und in den ersten drei Fällen werden auch ihre KI-Werkzeuge getrennt. Der Browser, in dem jemand das eigene Passwort ändert, bleibt angemeldet.

## Protokollierung und der Audit-Stream { #logging-and-the-audit-stream }

Jeder Container von Turbo EA protokolliert auf die Standardausgabe und schreibt keine eigenen Logdateien, daher ist `docker compose logs <service>` — oder `kubectl logs` oder der Log-Viewer Ihrer Plattform — der Ort zum Nachsehen. Drei Streams sind relevant:

| Stream | Container | Inhalt |
|--------|-----------|--------|
| **Anwendungslog** | `backend` | Start, Migrationen, Hintergrundjobs, Warnungen und Fehler. Außerhalb der Entwicklung (`ENVIRONMENT` auf einen anderen Wert als `development` gesetzt) ist jede Zeile ein JSON-Objekt mit `timestamp`, `level`, `logger` und `message`, bereit für einen Log-Aggregator; in der Entwicklung sind die Zeilen menschenlesbar. Das Backend protokolliert nicht jede Anfrage — das übernimmt der Edge-nginx |
| **Audit-Stream** | `backend` | Jeder Eintrag der Unterregisterkarte **Sicherheit & Administration** im [Audit-Log](audit-log.md), geschrieben als eine JSON-Zeile über den Logger `turbo_ea.audit` im Moment seiner Speicherung. Filtern Sie nach diesem Loggernamen, um ihn vom Rest zu trennen |
| **Zugriffslog** | `nginx` | Eine Zeile pro HTTP-Anfrage im Standardformat `combined` von nginx — Client-Adresse, Zeit, Anfragezeile, Status, Antwortgröße, Referrer und User-Agent — sowie das Fehlerlog von nginx |

```bash
docker compose logs -f backend | grep turbo_ea.audit   # nur der Audit-Stream
docker compose logs -f nginx                            # jede HTTP-Anfrage
```

### Logs an ein SIEM weiterleiten

Turbo EA hat keinen eingebauten SIEM-Konnektor und braucht auch keinen: Erfassen Sie die Container-Ausgabe so, wie Sie die jeder anderen Arbeitslast erfassen, und filtern oder leiten Sie die `turbo_ea.audit`-Zeilen auf der Empfängerseite.

- **Docker Compose.** Betreiben Sie den Collector, den Ihr SIEM mitbringt (Fluent Bit, Vector oder den Agent von Elastic, Splunk oder Datadog), auf den Docker-Logdateien, oder geben Sie den Diensten `backend` und `nginx` in einem Compose-Override einen [Logging-Treiber](https://docs.docker.com/engine/logging/configure/):

    ```yaml
    services:
      backend:
        logging:
          driver: syslog
          options:
            syslog-address: "tcp://siem.example.internal:514"
            tag: "turbo-ea-backend"
    ```

- **Kubernetes.** Der Log-Collector des Clusters (ein DaemonSet wie Fluent Bit) liest die Pod-Ausgabe bereits; am [Helm-Chart](kubernetes.md) ist nichts zu ändern.
- **Verwaltete Container-Dienste.** Azure Container Apps sendet die Container-Ausgabe an Log Analytics, Cloud Run an Cloud Logging und ECS auf Fargate an CloudWatch Logs (siehe [Verwaltete Container-Dienste](managed-containers.md)); leiten Sie sie von dort weiter.

Der Standardtreiber `json-file` von Docker bewahrt die Logs eines Containers nur auf, bis sie rotiert werden oder der Container entfernt wird; die dauerhafte Kopie ist also die in Ihrem SIEM. Die Datenbank hält ihre eigene Kopie der Audit-Einträge für den [Aufbewahrungszeitraum](audit-log.md#retention) vor (standardmäßig 365 Tage).

## Umgebungen und Release-Governance

Für die meisten Organisationen reichen **zwei Umgebungen** (Staging + Produktion), denn Upgrades sind vom Anbieter veröffentlichte Images, keine eigenen Builds — Sie validieren, Sie entwickeln nicht. Eine vollständige Dev/SIT/UAT/Prod-Kette lohnt sich vor allem, wenn Sie eigene Erweiterungen oder umfangreiche Integrationen bauen.

| Umgebung | Zweck | Hinweise |
|---|---|---|
| Dev / Sandbox (optional) | Metamodell-Änderungen ausprobieren, Demos | `SEED_DEMO=true` für den Demo-Datensatz; `RESET_DB=true` liefert einen sauberen Neustart. |
| Staging | Neue Versionen zuerst validieren | Produktionsnahe Daten; erhält neue Tags zuerst. |
| Produktion | Gepinnter Tag, Backups, Upgrades im Wartungsfenster | Niemals `latest`, niemals `RESET_DB`. |

Zwei gute Wege, realistische Daten nach Staging zu bringen:

- **[Workspace Transfer](workspace-transfer.md)**: Exportieren Sie den Produktions-Workspace als `.zip`-Bundle und importieren Sie ihn in Staging. Staging behält seine eigene Anmeldung (SSO) sowie seine eigenen KI-Anbieter- und E-Mail-Einstellungen: Diese und alle Passwörter und Schlüssel sind nie Teil eines Bundles.
- **Datenbank-Restore**: Stellen Sie einen Produktions-`pg_dump` in der Staging-Datenbank wieder her (bei einem verwalteten Dienst eignet sich auch ein Klon oder Point-in-Time-Restore der Produktionsinstanz). Verschlüsselte Geheimnisse in der Datenbank sind vom `SECRET_KEY` abgeleitet, daher braucht Staging entweder denselben `SECRET_KEY`, oder Sie geben die Integrations-Zugangsdaten dort neu ein.

Zur Governance:

- Behandeln Sie die `.env`-Datei und den gepinnten `TURBO_EA_TAG` als Configuration-as-Code — verwalten Sie sie in Ihrem internen Git und machen Sie Upgrades zu einer geprüften Änderung (ein Pull Request, der den Tag erhöht).
- Da Staging und Produktion denselben gepinnten GHCR-Tag ziehen, validieren Sie das byte-identische Artefakt, das Sie befördern werden.
- Staging aktualisieren → einige Tage beobachten → denselben Tag in die Produktion befördern.

## Häufige Fallstricke

1. **Ungepinntes `latest` betreiben** — ein routinemäßiges `docker compose pull` wird zu einem ungeplanten Upgrade mit ungeplanten Migrationen, nach dem Release-Zeitplan statt nach Ihrem.
2. **Upgrade ohne Backup** — Migrationen sind nur vorwärts gerichtet; das Backup *ist* Ihr Rollback.
3. **`SECRET_KEY` verlieren oder ändern** — er signiert JWTs *und* leitet den Verschlüsselungsschlüssel für gespeicherte Geheimnisse ab (SMTP-, SSO-, ServiceNow-Zugangsdaten). Eine Änderung macht gespeicherte Geheimnisse unentschlüsselbar, und Erweiterungs-Publishern, denen auf der Seite Erweiterungen vertraut wurde, muss erneut vertraut werden (siehe [Wo die Liste der vertrauenswürdigen Publisher liegt](extensions.md#where-the-list-of-trusted-publishers-is-kept)). Behandeln Sie ihn wie ein Datenbank-Passwort: im Tresor, stabil, gesichert.
4. **`RESET_DB=true` in einer Env-Datei vergessen** — es tut genau das, was es sagt, bei jedem Start.
5. **Die Datenbank direkt bearbeiten** — der Schemazustand gehört Alembic, und manuelles DDL kollidiert mit künftigen Migrationen. Dasselbe gilt für Daten: Nutzen Sie API oder UI, damit Berechtigungen, Audit-Events und die Neuberechnung der Datenqualität korrekt bleiben. Die einzige zulässige Ausnahme ist die [Wiederherstellung des Administratorzugangs](#recovering-administrator-access) für den Fall, dass sich niemand mehr anmelden kann, um API oder UI überhaupt zu nutzen.
6. **Volumes nicht persistieren** — `postgres_data` und `backend_data` müssen die Neuerstellung von Containern überleben; prüfen Sie, ob Ihre Snapshot- und Backup-Werkzeuge beide abdecken.
7. **Das Image zurückrollen, ohne die Datenbank wiederherzustellen** — siehe [Rollback und Wiederherstellung](#rollback-and-recovery).
8. **Auf ein verwaltetes PostgreSQL zeigen, ohne dessen Verbindungslimit zu prüfen** — das Backend benötigt standardmäßig bis zu 30 Verbindungen. Ein niedrigeres Limit zeigt sich im Normalbetrieb als `too many connections for database "turboea"`; siehe Abschnitt «Verbindungslimit prüfen» oben.
