# API-Referenz

Turbo EA stellt eine vollständige **REST-API** bereit, die alles antreibt, was Sie in der Web-Oberfläche tun können. Damit lassen sich Inventaraktualisierungen automatisieren, CI/CD-Pipelines integrieren, eigene Dashboards bauen oder EA-Daten in andere Werkzeuge (BI, GRC, ITSM, Tabellenkalkulationen) übertragen.

Die vollständige OpenAPI-3-Spezifikation wird weiter unten auf dieser Seite live gerendert – jeder Endpunkt, jeder Parameter und jede Response-Struktur, in jeder Veröffentlichung neu aus dem Backend-Quellcode generiert.

---

## Basis-URL

Alle API-Endpunkte liegen unter dem Präfix `/api/v1`:

```
https://ihre-domain.example.com/api/v1
```

Lokal (Docker-Standardkonfiguration):

```
http://localhost:8920/api/v1
```

Einzige Ausnahme ist der Health-Endpunkt, der unter `/api/health` (ohne Versionspräfix) eingebunden ist.

---

## Live-OpenAPI-Referenz

Die interaktive Swagger UI unten wird in jeder Veröffentlichung direkt aus dem FastAPI-Quellcode generiert und mit dem Benutzerhandbuch ausgeliefert – es muss keine Backend-Instanz laufen, um sie zu durchsuchen. Verwenden Sie das Filterfeld, um Endpunkte nach Tag einzugrenzen, und klappen Sie eine Operation auf, um Parameter, Request-/Response-Schemata und Beispiele zu sehen. Das rohe Schema lässt sich als JSON unter [`/api/openapi.json`](/api/openapi.json) herunterladen, etwa für Codegeneratoren wie `openapi-generator-cli`.

<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui.css">
<div id="swagger-ui"></div>
<script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>
window.addEventListener('DOMContentLoaded', function () {
  window.SwaggerUIBundle({
    url: '/api/openapi.json',
    dom_id: '#swagger-ui',
    deepLinking: true,
    filter: true,
    docExpansion: 'list',
    defaultModelsExpandDepth: 1,
    supportedSubmitMethods: []
  });
});
</script>

!!! info "Endpunkte gegen die eigene Instanz ausprobieren"
    „Try it out" ist hier bewusst deaktiviert – die Dokumentationsseite leitet keine Anfragen an Ihre API weiter. Um echte Anfragen abzuschicken, betreiben Sie Turbo EA im Entwicklungsmodus (`ENVIRONMENT=development`) und öffnen Sie `/api/docs` auf Ihrer eigenen Instanz: klicken Sie auf **Authorize**, fügen Sie ein JWT (ohne `Bearer `-Präfix) ein und nutzen Sie **Try it out**. In Produktionsumgebungen sind diese Endpunkte aus Sicherheitsgründen deaktiviert; diese Seite bleibt der schreibgeschützte Browser.

---

## Authentifizierung

Alle Endpunkte außer `/auth/*`, dem Health-Check und öffentlichen Web-Portalen erwarten ein JSON Web Token im `Authorization`-Header:

```
Authorization: Bearer <access_token>
```

### Token erhalten

`POST /api/v1/auth/login` mit E-Mail und Passwort:

```bash
curl -X POST https://ihre-domain.example.com/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "sie@example.com", "password": "ihr-passwort"}'
```

Die Antwort enthält ein `access_token`:

```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIs...",
  "token_type": "bearer"
}
```

Tokens sind standardmäßig 24 Stunden gültig (`ACCESS_TOKEN_EXPIRE_MINUTES`). Mit `POST /api/v1/auth/refresh` lässt sich eine Sitzung verlängern, ohne erneut Anmeldedaten einzugeben. Das funktioniert bis zu 30 Tage nach der Anmeldung (`SESSION_MAX_AGE_DAYS`); danach, oder sobald sich das Passwort des Kontos geändert hat, melden Sie sich erneut an.

!!! tip "SSO-Benutzer"
    Ein Konto, das sich über Single Sign-On anmeldet, hat hier kein Passwort, deshalb antwortet `POST /api/v1/auth/login` dafür mit `403`. Bitten Sie für die Automatisierung eine Administratorin oder einen Administrator, ein separates **lokales** Konto mit eigenem Passwort und nur der Rolle anzulegen, die das Skript braucht; lokale Konten können diesen Endpunkt auch bei aktiviertem SSO nutzen.

    Die Web-App gibt ihr Token niemals an Skripte weiter: Der Browser bewahrt es in einem `httpOnly`-Cookie auf. Für einen kurzen Test während der Entwicklung können Sie nach der Anmeldung den Wert des Cookies `access_token` aus den Entwicklerwerkzeugen Ihres Browsers (Ansicht des Cookie-Speichers) kopieren und als `Bearer`-Token senden. Behandeln Sie ihn wie ein Passwort, denn er gewährt bis zu seinem Ablauf vollen Zugriff auf Ihr Konto.

### Token verwenden

```bash
curl https://ihre-domain.example.com/api/v1/cards \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIs..."
```

---

## Berechtigungen

Die API erzwingt **dieselben RBAC-Regeln wie die Web-Oberfläche**. Jeder schreibende Endpunkt prüft sowohl die App-Rolle des Aufrufers als auch alle Stakeholder-Rollen, die diese Person an der betroffenen Karte hält. Es gibt keine separaten „API-Berechtigungen" oder Service-Account-Umgehungen – Automatisierungsskripte laufen mit den Berechtigungen des Benutzers, dessen Token sie verwenden.

Schlägt eine Anfrage mit `403 Forbidden` fehl, ist das Token gültig, dem Benutzer fehlt aber die erforderliche Berechtigung. Siehe Seite [Benutzer und Rollen](users.md) für das Berechtigungsverzeichnis.

---

## Karten archivieren und wiederherstellen { #archiving-and-restoring-cards }

Der `status` einer Karte ändert sich nur über die beiden dafür vorgesehenen Routen: `POST /api/v1/cards/{id}/archive` und `POST /api/v1/cards/{id}/restore` oder `POST /api/v1/cards/bulk-archive` für mehrere Karten. Sie erfordern die Berechtigung, die Karte zu archivieren. `PATCH /api/v1/cards/{id}` und die Massenaktualisierung antworten mit `422`, wenn ihnen ein abweichender `status` gesendet wird; das Zurücksenden des aktuellen Werts wird akzeptiert. Ein Skript, das Karten mit `PATCH` archiviert hat, muss die Archivierungsroute verwenden.

---

## Häufig genutzte Endpunktgruppen

Die Live-Referenz oben ist die vollständige Quelle der Wahrheit; die folgende Tabelle ist eine schnelle Übersicht der meistgenutzten Gruppen:

| Präfix | Zweck |
|--------|-------|
| `/auth` | Anmeldung, Registrierung, SSO-Callback, Token-Refresh, aktuelle Benutzerinformationen |
| `/cards` | CRUD auf Karten (Kernentität), Hierarchie, Historie, Freigabe, CSV-Export |
| `/relations` | CRUD auf Beziehungen zwischen Karten |
| `/metamodel` | Kartentypen, Felder, Sektionen, Subtypen, Beziehungstypen |
| `/reports` | Dashboard-KPIs, Portfolio, Matrix, Lifecycle, Abhängigkeiten, Kosten, Datenqualität |
| `/bpm` | Geschäftsprozessmanagement – Diagramme, Elemente, Flow-Versionen, Bewertungen |
| `/ppm` | Projektportfoliomanagement – Initiativen, Statusberichte, PSP, Aufgaben, Kosten, Risiken |
| `/turbolens` | KI-gestützte Analyse (Anbieter, Duplikate, Sicherheit, Architektur-KI) |
| `/risks` | EA-Risikoregister (TOGAF-Phase G) |
| `/diagrams` | DrawIO-Diagramme |
| `/soaw` | Statement-of-Architecture-Work-Dokumente |
| `/adr` | Architecture Decision Records |
| `/users`, `/roles` | Benutzer- und Rollenverwaltung (nur Admin) |
| `/settings` | Anwendungs­einstellungen (Logo, Währung, SMTP, KI, Modulschalter) |
| `/servicenow` | Bidirektionale ServiceNow-CMDB-Synchronisation |
| `/events`, `/notifications` | Audit-Trail und Benutzerbenachrichtigungen (inkl. SSE-Stream) |

---

## Paginierung, Filter und Sortierung

Listen-Endpunkte akzeptieren einheitliche Query-Parameter:

| Parameter | Beschreibung |
|-----------|--------------|
| `page` | Seitenzahl (1-basiert) |
| `page_size` | Einträge pro Seite (Standard 50, Maximum 200) |
| `sort_by` | Feld zum Sortieren (z. B. `name`, `updated_at`) |
| `sort_dir` | `asc` oder `desc` |
| `search` | Freitextfilter (sofern unterstützt) |

Ressourcenspezifische Filter sind je Endpunkt in der Live-Referenz oben dokumentiert (z. B. nimmt `/cards` `type`, `status`, `parent_id`, `approval_status` entgegen).

---

## Echtzeitereignisse (Server-Sent Events)

`GET /api/v1/events/stream` ist eine langlebige SSE-Verbindung, die Ereignisse pusht, sobald sie eintreten (Karte erstellt, aktualisiert, freigegeben usw.). Jeder HTTP-Client mit SSE-Unterstützung kann sich abonnieren – nützlich für Echtzeit-Dashboards oder externe Benachrichtigungsbrücken.

Der optionale Abfrageparameter `scope` legt fest, was die Verbindung transportiert:

| `scope` | Was Sie erhalten |
|---|---|
| `all` (Standard) | Mit der Berechtigung `admin.events` jedes Ereignis der Instanz. Ohne sie nur die an Sie adressierten Ereignisse (zum Beispiel Ihre eigenen neuen Benachrichtigungen). |
| `self` | Nur die an Sie adressierten Ereignisse, unabhängig von Ihren Berechtigungen. |

Die Web-App verbindet sich mit `scope=self`: Sie benötigt nur Ihre eigenen Benachrichtigungen, um die Glocke und die Badges zu aktualisieren. Ein Client, der zu weit zurückfällt (mehr als 256 ungelesene Ereignisse), wird getrennt, ebenso einer, der 60 Sekunden lang nicht mehr liest (der Server gibt ihn auf); verbinden Sie sich erneut und lesen Sie alles neu ein, was Sie synchron halten, denn während der Trennung veröffentlichte Ereignisse werden nicht erneut zugestellt. Standard-SSE-Clients wie der `EventSource` des Browsers verbinden sich automatisch neu. Eine offene Verbindung wird außerdem alle drei Minuten gegen das Konto geprüft und geschlossen, wenn die Sitzung beendet ist oder die Rechte, mit denen sie geöffnet wurde, nicht mehr bestehen.

---

## Codegenerierung

Da die API vollständig durch OpenAPI 3 beschrieben wird, können Sie typsichere Clients in jeder gängigen Sprache erzeugen:

```bash
# Schema herunterladen (keine laufende Instanz nötig)
curl https://docs.turbo-ea.org/api/openapi.json -o turbo-ea-openapi.json

# Python-Client erzeugen
openapi-generator-cli generate \
  -i turbo-ea-openapi.json \
  -g python \
  -o ./turbo-ea-client-py

# … oder TypeScript, Go, Java, C# usw.
```

Für Python-Automatisierung ist `httpx` oder `requests` mit handgeschriebenen Aufrufen meist der einfachste Weg – die API ist klein genug, dass sich ein Generator selten lohnt.

---

## Rate Limiting

Auth-sensitive Endpunkte (Login, Registrierung, Passwort-Reset) sind via `slowapi` rate-limitiert, um Brute-Force-Angriffe abzuwehren. Andere Endpunkte sind standardmäßig nicht rate-limitiert; falls Sie ein lastintensives Automatisierungsskript drosseln müssen, tun Sie dies clientseitig oder hinter Ihrem Reverse-Proxy.

---

## Versionierung und Stabilität

- Die API wird über das Präfix `/api/v1` versioniert. Eine Breaking Change würde `/api/v2` parallel einführen.
- Innerhalb von `v1` können additive Änderungen (neue Endpunkte, neue optionale Felder) in Minor- und Patch-Releases ausgeliefert werden. Entfernungen oder Vertragsänderungen bleiben einer Major-Version vorbehalten.
- Die aktuelle Version wird über `GET /api/health` gemeldet, sodass Automatisierungen Upgrades erkennen können.

---

## Fehlerbehebung

| Problem | Lösung |
|---------|--------|
| `/api/docs` liefert 404 auf Ihrer eigenen Instanz | Swagger UI ist in der Produktion deaktiviert. Setzen Sie `ENVIRONMENT=development` und starten Sie das Backend neu, oder nutzen Sie die Live-Referenz oben. |
| Live-Referenz oben bleibt leer | Prüfen Sie die Browser-Konsole – das Embed lädt `/api/openapi.json`; Unternehmensproxys oder strenge Adblocker blockieren gelegentlich CDN-Skripte. |
| `401 Unauthorized` | Token fehlt, ist ungültig oder abgelaufen. Authentifizieren Sie sich erneut über `/auth/login` oder `/auth/refresh`. |
| `403 Forbidden` | Token ist gültig, dem Benutzer fehlt aber die erforderliche Berechtigung. Prüfen Sie die Rolle in [Benutzer und Rollen](users.md). |
| `422 Unprocessable Entity` | Pydantic-Validierung fehlgeschlagen. Der Response-Body listet die ungültigen Felder mit Begründung. |
| CORS-Fehler aus einer Browser-App | Tragen Sie den Frontend-Origin in `ALLOWED_ORIGINS` der `.env` ein und starten Sie das Backend neu. |
