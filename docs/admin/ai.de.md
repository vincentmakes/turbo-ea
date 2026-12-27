# KI-Funktionen

![KI-Vorschlagseinstellungen](../assets/img/de/26_admin_einstellungen_ki.png)

Turbo EA enthält KI-gestützte Funktionen, die ein **Large Language Model (LLM)** nutzen, um Benutzer zu unterstützen. Alle KI-Funktionen teilen sich eine einzige **KI-Anbieterkonfiguration** — einmal einrichten, überall nutzen.

Derzeit verfügbare KI-Funktionen:

- **Beschreibungsvorschläge** — Automatische Generierung von Kartenbeschreibungen mittels Websuche + LLM
- **Portfolio-Erkenntnisse** — Bedarfsgesteuerte strategische Analyse des Anwendungsportfolios

Diese Funktionen sind **optional** und **vollständig vom Administrator steuerbar**. Sie können vollständig auf Ihrer eigenen Infrastruktur mit einer lokalen Ollama-Instanz laufen oder mit kommerziellen LLM-Anbietern verbunden werden.

---

## Funktionsweise

Die KI-Vorschlags-Pipeline hat zwei Schritte:

1. **Websuche** — Turbo EA befragt einen Suchanbieter (DuckDuckGo, Google Custom Search oder SearXNG) unter Verwendung des Kartennamens und -typs als Kontext. Zum Beispiel generiert eine Anwendungskarte namens «SAP S/4HANA» eine Suche nach «SAP S/4HANA Softwareanwendung».

2. **LLM-Extraktion** — Die Suchergebnisse werden zusammen mit einem typbezogenen System-Prompt an das konfigurierte LLM gesendet. Das Modell erstellt eine Beschreibung, einen Konfidenzwert (0–100%) und listet die verwendeten Quellen auf.

Das Ergebnis wird dem Benutzer präsentiert mit:

- Einer **bearbeitbaren Beschreibung**, die vor dem Anwenden überprüft und geändert werden kann
- Einem **Konfidenz-Badge**, das anzeigt, wie zuverlässig der Vorschlag ist
- **Quellenlinks**, damit der Benutzer die Informationen überprüfen kann

---

## Unterstützte LLM-Anbieter

| Anbieter | Typ | Konfiguration |
|----------|-----|---------------|
| **Ollama** | Selbst gehostet | Anbieter-URL (z.B. `http://ollama:11434`) + Modellname |
| **OpenAI** | Kommerziell | API-Schlüssel + Modellname (z.B. `gpt-4o`) |
| **Google Gemini** | Kommerziell | API-Schlüssel + Modellname |
| **Azure Hosted OpenAI** | Kommerziell | API-Schlüssel + Azure-Endpunkt + Deployment-Name + API-Version (Standard `2025-01-01`; nicht verwendet bei einem Endpunkt, der auf `/openai/v1/` endet) |
| **OpenRouter** | Kommerziell | API-Schlüssel + Modellname |
| **Anthropic Claude** | Kommerziell | API-Schlüssel + Modellname |
| **Amazon Bedrock** | Ihr AWS-Konto | AWS-Region + Modell- oder Inferenzprofil-ID; IAM-Rolle oder optionaler Zugriffsschlüssel |

Kommerzielle Anbieter erfordern einen API-Schlüssel, der mit Fernet symmetrischer Verschlüsselung in der Datenbank verschlüsselt gespeichert wird. Amazon Bedrock ist die Ausnahme: Die Authentifizierung erfolgt standardmäßig über die IAM-Rolle des Containers, es muss also kein Schlüssel gespeichert oder rotiert werden.

Ein gespeicherter Schlüssel wird immer nur an die Adresse gesendet, für die er gespeichert wurde. Wenn Sie die **Provider-URL** auf einen anderen Host ändern oder einen anderen kommerziellen Anbieter wählen, geben Sie den Schlüssel erneut ein. Beim Wechsel zu einem Anbieter, der keinen Schlüssel benötigt, etwa Ollama, wird der gespeicherte Schlüssel verworfen.

### Endpunkte für Azure Hosted OpenAI

Azure zeigt je nach Seite, von der Sie kopieren, zwei verschiedene Endpunkte an, und die **Anbieter-URL** akzeptiert beide:

- **Der Ressourcen-Endpunkt**, etwa `https://your-resource.openai.azure.com`. Turbo EA ruft Ihr Deployment mit der eingegebenen **API-Version** auf. Das ist die Version der Azure-OpenAI-API, etwa `2024-10-21`, nicht die Version des Modells (zum Beispiel `2025-08-07` für GPT-5).
- **Der v1-Endpunkt**, der auf `/openai/v1/` endet. Er benötigt keine API-Version, daher ist das Feld **API-Version** deaktiviert. Azure AI Foundry zeigt für ein Deployment nur diesen Endpunkt an und nirgends eine API-Version: Fügen Sie ihn unverändert ein.

In beiden Fällen ist **Modell** der Name Ihres Deployments.

### OpenAI-kompatible Server und Gateways

Der Anbietertyp **OpenAI** funktioniert auch mit jedem Server, der die OpenAI-Chat-Completions-API spricht – LM Studio, vLLM oder ein davorgeschaltetes Gateway –, indem Sie die Adresse dieses Servers als **Anbieter-URL** eingeben.

Turbo EA fordert von jedem dieser Anbieter eine JSON-Antwort (`response_format`) bei niedriger `temperature` an. Nicht jeder Server oder jedes Modell akzeptiert beides. Lehnt ein Anbieter einen der Parameter ab, sendet Turbo EA die Anfrage ohne ihn erneut und liest die Antwort stattdessen aus dem Text des Modells; es ist also nichts zu konfigurieren. **Verbindung testen** sendet dieselbe Anfrage wie ein Vorschlag und teilt mit, welchen Parameter der Anbieter gegebenenfalls abgelehnt hat.

---

## Suchanbieter

| Anbieter | Einrichtung | Hinweise |
|----------|-------------|---------|
| **DuckDuckGo** | Keine Konfiguration nötig | Standard. Abhängigkeitsfreies HTML-Scraping. Kein API-Schlüssel erforderlich. |
| **Google Custom Search** | Erfordert API-Schlüssel und Custom Search Engine ID | Als `API_KEY:CX` im Suchfeld-URL eingeben. Qualitativ hochwertigere Ergebnisse. |
| **SearXNG** | Erfordert eine selbst gehostete SearXNG-Instanz-URL | Datenschutzorientierte Meta-Suchmaschine. JSON-API. |

---

## Einrichtung

### Option A: Mitgeliefertes Ollama (Docker Compose)

Der einfachste Weg zum Einstieg. Turbo EA enthält einen optionalen Ollama-Container in seiner Docker-Compose-Konfiguration.

**1. Mit dem AI-Profil starten:**

```bash
docker compose --profile ai up --build -d
```

**2. Auto-Konfiguration aktivieren** durch Hinzufügen dieser Variablen zu Ihrer `.env`:

```dotenv
AI_AUTO_CONFIGURE=true
AI_MODEL=gemma3:4b          # oder mistral, llama3:8b usw.
```

Beim Start wird das Backend:

- Den Ollama-Container erkennen
- Die Verbindungseinstellungen in der Datenbank speichern
- Das konfigurierte Modell herunterladen, wenn es noch nicht vorhanden ist (läuft im Hintergrund, kann einige Minuten dauern)

**3. Überprüfen** Sie in der Admin-Oberfläche: Gehen Sie zu **Einstellungen > KI-Vorschläge** und bestätigen Sie, dass der Status als verbunden angezeigt wird.

### Option B: Externe Ollama-Instanz

Wenn Sie Ollama bereits auf einem separaten Server betreiben:

1. Gehen Sie zu **Einstellungen > KI-Vorschläge** in der Admin-Oberfläche.
2. Wählen Sie **Ollama** als Anbietertyp.
3. Geben Sie die **Anbieter-URL** ein (z.B. `http://ihr-server:11434`).
4. Klicken Sie auf **Verbindung testen** — das System zeigt verfügbare Modelle an.
5. Wählen Sie ein **Modell** aus dem Dropdown.
6. Klicken Sie auf **Speichern**.

### Option C: Kommerzieller LLM-Anbieter

1. Gehen Sie zu **Einstellungen > KI-Vorschläge** in der Admin-Oberfläche.
2. Wählen Sie Ihren Anbieter (OpenAI, Google Gemini, Azure OpenAI, OpenRouter oder Anthropic Claude). Für Amazon Bedrock siehe Option D unten.
3. Geben Sie Ihren **API-Schlüssel** ein — er wird vor der Speicherung verschlüsselt.
4. Geben Sie den **Modellnamen** ein (z.B. `gpt-4o`, `gemini-pro`, `claude-sonnet-4-20250514`).
5. Klicken Sie auf **Verbindung testen** zur Überprüfung.
6. Klicken Sie auf **Speichern**.


### Option D: Amazon Bedrock

Die Modelle laufen in Ihrem eigenen AWS-Konto, sodass Prompts die Kontogrenze nie verlassen und kein API-Schlüssel eines Drittanbieters verwaltet werden muss.

**1. Modellzugriff aktivieren** in der AWS-Bedrock-Konsole unter **Model access** für die gewünschte Region. Der Zugriff wird pro Modell gewährt; einige Anbieter verlangen eine einmalige Beschreibung des Anwendungsfalls.

**2. Berechtigungen erteilen.** Turbo EA verwendet die IAM-Rolle des Containers (eine ECS-Task-Rolle, ein EKS-Servicekonto oder ein EC2-Instanzprofil). Hängen Sie diese Richtlinie daran an:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "bedrock:InvokeModel",
        "bedrock:InvokeModelWithResponseStream",
        "bedrock:ListFoundationModels",
        "bedrock:ListInferenceProfiles"
      ],
      "Resource": "*"
    }
  ]
}
```

**3. Turbo EA konfigurieren:**

1. Gehen Sie zu **Einstellungen > KI** in der Admin-Oberfläche.
2. Wählen Sie **Amazon Bedrock** als Anbieter.
3. Geben Sie die **AWS-Region** ein — zum Beispiel `eu-central-1`. Dieses Feld erwartet eine Region, keine URL.
4. Lassen Sie das Feld **API-Schlüssel** leer, um die IAM-Rolle zu verwenden. Außerhalb von AWS geben Sie stattdessen `ACCESS_KEY_ID:SECRET_ACCESS_KEY` ein; der Wert wird wie jeder andere Anbieterschlüssel vor der Speicherung verschlüsselt.
5. Klicken Sie auf **Verbindung testen**. Es werden alle Modelle und Inferenzprofile der Region aufgelistet.
6. Wählen Sie das **Modell** aus der Liste und klicken Sie auf **Speichern**.

!!! warning "Neuere Modelle benötigen eine Inferenzprofil-ID"
    Aktuelle Modelle — darunter Claude Sonnet 4 — können nicht über ihre einfache Modell-ID aufgerufen werden. Bedrock antwortet mit einer `ValidationException`, dass On-Demand-Durchsatz nicht unterstützt wird. Verwenden Sie stattdessen die regionale **Inferenzprofil-ID** mit einem Geografie-Präfix wie `eu.`, `us.` oder `apac.`: `eu.anthropic.claude-sonnet-4-20250514-v1:0`. Aus diesem Grund listet der Verbindungstest die Profil-IDs zuerst auf.
---

## Konfigurationsoptionen

Nach der Verbindung können Sie die Funktion in **Einstellungen > KI-Vorschläge** feinabstimmen:

### Pro Kartentyp aktivieren/deaktivieren

Nicht jeder Kartentyp profitiert gleichermaßen von KI-Vorschlägen. Sie können KI für jeden Typ einzeln aktivieren oder deaktivieren. Zum Beispiel könnten Sie sie für Anwendungs- und IT-Komponenten-Karten aktivieren, aber für Organisations-Karten deaktivieren, bei denen Beschreibungen unternehmensspezifisch sind.

Wenn **kein** Kartentyp ausgewählt ist, ist die Funktion nicht deaktiviert — das bedeutet *keine Einschränkung pro Typ*, die Vorschlagsschaltfläche erscheint also bei allen Kartentypen.

### Suchanbieter

Wählen Sie, welcher Websuchanbieter zum Sammeln von Kontext vor dem Senden an das LLM verwendet wird. DuckDuckGo funktioniert ohne Konfiguration sofort. Google Custom Search und SearXNG erfordern zusätzliche Einrichtung (siehe die Suchanbieter-Tabelle oben).

### Modellauswahl

Für Ollama zeigt die Admin-Oberfläche alle aktuell auf der Ollama-Instanz heruntergeladenen Modelle an. Für kommerzielle Anbieter geben Sie den Modellbezeichner direkt ein.

---

## KI-Vorschläge verwenden

![KI-Vorschlags-Panel auf der Kartendetailseite](../assets/img/de/27_ki_vorschlag_panel.png)

Sobald von einem Administrator konfiguriert, sehen Benutzer mit der Berechtigung `ai.suggest` (standardmäßig für Admin-, BPM-Admin- und Mitglieder-Rollen gewährt) eine Funkenschaltfläche auf Kartendetailseiten und im Karte-erstellen-Dialog.

Die Beschreibung wird in der Sprache verfasst, die der Benutzer für Turbo EA gewählt hat. Produkt-, Hersteller- und Technologienamen bleiben unverändert.

### Auf einer bestehenden Karte

1. Öffnen Sie die Detailansicht einer beliebigen Karte.
2. Klicken Sie auf die **Funkenschaltfläche** (sichtbar neben dem Beschreibungsabschnitt, wenn KI für diesen Kartentyp aktiviert ist).
3. Warten Sie einige Sekunden auf die Websuche und LLM-Verarbeitung.
4. Überprüfen Sie den Vorschlag: Lesen Sie die generierte Beschreibung, prüfen Sie den Konfidenzwert und verifizieren Sie die Quellenlinks.
5. **Bearbeiten** Sie den Text bei Bedarf — der Vorschlag ist vor dem Anwenden vollständig bearbeitbar.
6. Klicken Sie auf **Übernehmen**, um die Beschreibung zu setzen, oder **Verwerfen**, um sie zu ignorieren.

Wird das Speichern abgelehnt, bleibt das Panel mit dem Grund und Ihrem bearbeiteten Text geöffnet, sodass Sie es erneut versuchen können. Findet die KI nichts vorzuschlagen, weist das Panel darauf hin; verwerfen Sie es, um es erneut zu versuchen.

### Beim Erstellen einer neuen Karte

1. Öffnen Sie den Dialog **Karte erstellen**.
2. Nach Eingabe des Kartennamens wird die KI-Vorschlags-Schaltfläche verfügbar.
3. Klicken Sie darauf, um die Beschreibung vor dem Speichern vorauszufüllen.

### Anwendungsspezifische Vorschläge

Für **Anwendungs**-Karten kann die KI auch zusätzliche Felder vorschlagen, wenn sie Belege in den Websuchergebnissen findet:

- **Kommerzielle Anwendung** — wird aktiviert, wenn Preis-, Lizenzinformations- oder Vertriebskontaktseiten gefunden werden
- **Hosting-Typ** — wird aus den Optionen für den Hosting-Typ Ihres Kartentyps Anwendung vorgeschlagen (standardmäßig On-Premise, Cloud (SaaS), Cloud (PaaS), Cloud (IaaS) oder Hybrid), basierend auf dem Bereitstellungsmodell des Produkts

Diese Felder werden nur vorgeschlagen, wenn die KI eindeutige Belege findet — es wird nicht spekuliert. Der Benutzer kann die Werte vor dem Anwenden überprüfen und anpassen.

Die Vorschläge folgen Ihrem Metamodell. Die Auswahlmöglichkeiten für den Hosting-Typ werden der KI mit ihren Labels übergeben, und der Vorschlag ist immer einer ihrer Schlüssel. Hat ein Administrator eines dieser Felder entfernt, seinen Typ geändert, es berechnet gemacht oder eine Option entfernt, oder blendet der Untertyp der Karte das Feld aus, wird dieser Vorschlag übersprungen und die Beschreibung wird weiterhin angeboten. Wird ein vorgeschlagener Wert beim Übernehmen abgelehnt, wird die Beschreibung allein gespeichert und eine Meldung nennt den Wert, der nicht gespeichert werden konnte.

!!! note
    Abgesehen von anwendungsspezifischen Feldern generieren KI-Vorschläge hauptsächlich das **Beschreibungs**-Feld. Benutzerdefinierte Felder für andere Kartentypen werden noch nicht abgedeckt.

### Eigene EOL-Produkte

Dieselbe Schaltfläche erscheint in den Dialogen **Eigenes EOL-Produkt erstellen** und **Eigenes EOL-Produkt bearbeiten** ([EOL-Administration](eol.md)), sobald das Produkt einen Namen hat. Der Vorschlag wird aus dem Produktnamen und seinem Herstellerlink verfasst, mit einer Suche nach dem Support-Lebenszyklus des Produkts. Ein eigenes Produkt ist kein Kartentyp, daher gilt der obige Schalter pro Typ nicht: Die Funktion erfordert nur, dass KI-Vorschläge aktiviert und konfiguriert sind, sowie die Berechtigung `ai.suggest`.

---

## Portfolio-Erkenntnisse

Wenn aktiviert, zeigt der Anwendungsportfolio-Bericht eine Schaltfläche **KI-Erkenntnisse**. Ein Klick sendet eine Zusammenfassung der aktuellen Portfolioansicht — Gruppierung, Attributverteilungen und Lebenszyklusdaten — an das konfigurierte LLM, das 3–5 umsetzbare Erkenntnisse zurückgibt.

Die Erkenntnisse konzentrieren sich auf:

- **Konzentrationsrisiken** — zu viele Anwendungen in einer Gruppe oder einem Zustand
- **Modernisierungsmöglichkeiten** — basierend auf Lebenszyklus- und Hosting-Daten
- **Portfolio-Ausgewogenheit** — Diversität über Subtypen, Gruppen und Attribute
- **Lebenszyklus-Bedenken** — Anwendungen, die das Ende der Lebensdauer erreichen
- **Kosten- oder Komplexitätstreiber** — basierend auf Attributverteilungen

### Portfolio-Erkenntnisse aktivieren

1. Gehen Sie zu **Einstellungen > KI > Portfolio-Erkenntnisse**.
2. Schalten Sie **Portfolio-Erkenntnisse** ein.
3. Klicken Sie auf **Speichern**.

---

## Berechtigungen

| Rolle | Zugriff |
|-------|---------|
| **Admin** | Vollständiger Zugriff: KI-Einstellungen konfigurieren, Vorschläge und Portfolio-Erkenntnisse nutzen |
| **BPM-Admin** | Vorschläge und Portfolio-Erkenntnisse nutzen |
| **Mitglied** | Vorschläge und Portfolio-Erkenntnisse nutzen |
| **Betrachter** | Kein Zugriff auf KI-Funktionen |

Die Berechtigungsschlüssel sind `ai.suggest` und `ai.portfolio_insights`. Benutzerdefinierten Rollen können diese Berechtigungen über die Rollenverwaltungsseite gewährt werden.

---

## Datenschutz und Sicherheit

- **Selbst gehostete Option**: Bei Verwendung von Ollama findet die gesamte KI-Verarbeitung auf Ihrer eigenen Infrastruktur statt. Keine Daten verlassen Ihr Netzwerk.
- **Verschlüsselte API-Schlüssel**: API-Schlüssel kommerzieller Anbieter werden mit Fernet symmetrischer Verschlüsselung verschlüsselt, bevor sie in der Datenbank gespeichert werden.
- **Nur Suchkontext**: Das LLM erhält Websuchergebnisse und den Namen/Typ der Karte — nicht Ihre internen Kartendaten, Beziehungen oder andere sensible Metadaten.
- **Benutzerkontrolle**: Jeder Vorschlag muss von einem Benutzer überprüft und explizit angewendet werden. KI ändert Karten nie automatisch.
- **Ihr eigenes AWS-Konto**: Mit Amazon Bedrock läuft die Inferenz in Ihrem AWS-Konto. Prompts bleiben innerhalb der Kontogrenze und unterliegen Ihren eigenen Service Control Policies.

---

## Fehlerbehebung

| Problem | Lösung |
|---------|--------|
| KI-Vorschlags-Schaltfläche nicht sichtbar | Prüfen Sie, ob KI für den Kartentyp in Einstellungen > KI-Vorschläge aktiviert ist und ob der Benutzer die Berechtigung `ai.suggest` hat. |
| Status «KI nicht konfiguriert» | Gehen Sie zu Einstellungen > KI-Vorschläge und schließen Sie die Anbietereinrichtung ab. Klicken Sie auf Verbindung testen zur Überprüfung. |
| Modell erscheint nicht im Dropdown | Für Ollama: Stellen Sie sicher, dass das Modell heruntergeladen ist (`ollama pull modell-name`). Für kommerzielle Anbieter: Geben Sie den Modellnamen manuell ein. |
| Langsame Vorschläge | Die LLM-Inferenzgeschwindigkeit hängt von der Hardware ab (bei Ollama) oder der Netzwerklatenz (bei kommerziellen Anbietern). Kleinere Modelle wie `gemma3:4b` sind schneller als größere. |
| Niedrige Konfidenzwerte | Das LLM findet möglicherweise nicht genügend relevante Informationen über die Websuche. Versuchen Sie einen spezifischeren Kartennamen oder erwägen Sie die Verwendung von Google Custom Search für bessere Ergebnisse. |
| Übernehmen speichert die Beschreibung, meldet aber, dass die anderen Werte nicht gespeichert werden konnten | Der Kartentyp akzeptiert einen der vorgeschlagenen Werte nicht mehr, zum Beispiel weil eine Option des Hosting-Typs im Metamodell entfernt wurde. Die Beschreibung ist gespeichert; setzen Sie die anderen Felder von Hand. |
| Verbindungstest schlägt fehl | Überprüfen Sie, ob die Anbieter-URL vom Backend-Container aus erreichbar ist. Bei Docker-Setups stellen Sie sicher, dass beide Container im selben Netzwerk sind. |
| Der Verbindungstest meldet, dass der Anbieter `response_format` oder `temperature` nicht akzeptiert | Nichts zu beheben: Der Anbieter funktioniert. Turbo EA lässt diesen Parameter in jeder Anfrage an ihn weg. Ohne `response_format` hängt die Antwort davon ab, dass das Modell der Anweisung folgt, in JSON zu antworten; wenn Vorschläge leer zurückkommen, versuchen Sie ein leistungsfähigeres Modell. |
| Der Azure-Verbindungstest antwortet mit 404 | Azure antwortet bei drei verschiedenen Fehlern mit 404. „Deployment not found“ bedeutet, dass das Feld **Modell** keinem Deployment-Namen entspricht. Andernfalls nennt die Meldung den aufgerufenen Pfad: Prüfen Sie, ob die **Anbieter-URL** Ihr Ressourcen-Endpunkt ist oder auf `/openai/v1/` endet und ob **API-Version** eine Azure-OpenAI-API-Version enthält und nicht die Version des Modells. Zeigt Ihr Portal keine API-Version an, verwenden Sie den auf `/openai/v1/` endenden Endpunkt, der keine benötigt. |
| «Der KI-Anbieter hat die Anfrage abgelehnt» | Der Anbieter wurde erreicht, hat die Anfrage aber abgelehnt, und die Meldung nennt seinen Grund (bei 401 oder 403 prüfen Sie den API-Schlüssel und den Modellzugriff). Korrigieren Sie den genannten Modellnamen oder die genannte Anbietereinstellung und klicken Sie dann auf Verbindung testen: Der Test sendet dieselbe Anfrage wie ein Vorschlag und schlägt daher jetzt genauso fehl oder gelingt genauso. |
| Bedrock meldet «AccessDeniedException» | Zwei mögliche Ursachen: Der IAM-Rolle fehlt die Berechtigung `bedrock:InvokeModel`, oder der Modellzugriff wurde für dieses Modell in der Bedrock-Konsole nicht aktiviert. Prüfen Sie beides. |
| Bedrock meldet, dass On-Demand-Durchsatz nicht unterstützt wird | Das Modell ist nur über ein regionales Inferenzprofil erreichbar. Führen Sie den Verbindungstest aus und wählen Sie eine ID mit dem Präfix `eu.`, `us.` oder `apac.`. |
| OpenAI lehnt ein Modell mit 403 ab | Der Schlüssel ist gültig, aber das OpenAI-Projekt darf dieses Modell nicht aufrufen. Der Verbindungstest sendet eine kurze Anfrage an das konfigurierte Modell und zeigt die Begründung von OpenAI an. Geben Sie dem Projekt im OpenAI-Dashboard Zugriff auf das Modell (oder schließen Sie die Organisationsverifizierung ab) oder wählen Sie ein anderes Modell. |

---

## Umgebungsvariablen

Diese Umgebungsvariablen bieten eine initiale KI-Konfiguration. Sobald sie über die Admin-Oberfläche gespeichert werden, haben die Datenbankeinstellungen Vorrang.

| Variable | Standard | Beschreibung |
|----------|---------|-------------|
| `AI_PROVIDER_URL` | *(leer)* | Ollama-kompatible LLM-Anbieter-URL |
| `AI_MODEL` | *(leer)* | LLM-Modellname (z.B. `gemma3:4b`, `mistral`) |
| `AI_SEARCH_PROVIDER` | `duckduckgo` | Websuchanbieter: `duckduckgo`, `google` oder `searxng` |
| `AI_SEARCH_URL` | *(leer)* | Suchanbieter-URL oder API-Anmeldedaten |
| `AI_AUTO_CONFIGURE` | `false` | KI beim Start automatisch aktivieren, wenn der Anbieter erreichbar ist |
