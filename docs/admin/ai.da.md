# AI-funktioner

![AI-indstillinger](../assets/img/da/26_admin_settings_ai.png)

Turbo EA inkluderer AI-drevne funktioner, der bruger en **Large Language Model (LLM)** til at hjælpe brugere. Alle AI-funktioner deler en enkelt **AI-udbyderkonfiguration** — opsæt én gang, brug overalt.

Aktuelt tilgængelige AI-funktioner:

- **Beskrivelsesforslag** — Generér automatisk kortbeskrivelser ved hjælp af websøgning + LLM
- **Porteføljeindsigt** — Generér on-demand strategisk analyse af applikationsporteføljen

Alle funktioner er **valgfri** og **fuldt admin-styrede**. De kan køre helt på din egen infrastruktur ved hjælp af en lokal Ollama-instans eller forbinde til kommercielle LLM-udbydere.

---

## Sådan fungerer det

AI-forslagspipelinen har to trin:

1. **Websøgning** — Turbo EA forespørger en søgeudbyder (DuckDuckGo, Google Custom Search eller SearXNG) ved hjælp af kortets navn og type som kontekst. For eksempel genererer et Application-kort med navnet "SAP S/4HANA" en søgning efter "SAP S/4HANA software application".

2. **LLM-ekstraktion** — Søgeresultaterne sendes til den konfigurerede LLM sammen med en type-bevidst systemprompt. Modellen producerer en beskrivelse, en confidence-score (0-100%) og lister de kilder, den brugte.

Resultatet vises til brugeren med:

- En **redigerbar beskrivelse**, de kan gennemgå og ændre før anvendelse
- Et **confidence-badge**, der viser, hvor pålideligt forslaget er
- **Kildelinks**, så brugeren kan verificere informationen

---

## Understøttede LLM-udbydere

| Udbyder | Type | Konfiguration |
|----------|------|---------------|
| **Ollama** | Selvhostet | Udbyder-URL (f.eks. `http://ollama:11434`) + modelnavn |
| **OpenAI** | Kommerciel | API-nøgle + modelnavn (f.eks. `gpt-4o`) |
| **Google Gemini** | Kommerciel | API-nøgle + modelnavn |
| **Azure OpenAI** | Kommerciel | API-nøgle + Azure-endpoint + deployment-navn + API-version (standard `2025-01-01`; bruges ikke med et endpoint, der slutter på `/openai/v1/`) |
| **OpenRouter** | Kommerciel | API-nøgle + modelnavn |
| **Anthropic Claude** | Kommerciel | API-nøgle + modelnavn |
| **Amazon Bedrock** | Din AWS-konto | AWS-region + model- eller inferensprofil-ID; IAM-rolle, eller en valgfri adgangsnøgle |

Kommercielle udbydere kræver en API-nøgle, som gemmes krypteret i databasen ved hjælp af Fernet symmetrisk kryptering. Amazon Bedrock er undtagelsen: den godkendes som standard med containerens IAM-rolle, så der er ingen nøgle at gemme eller rotere.

En gemt nøgle sendes kun til den adresse, den blev gemt til. Når du ændrer **udbyderens URL** til en anden vært eller vælger en anden kommerciel udbyder, skal du indtaste nøglen igen. Skifter du til en udbyder, der ikke kræver nogen nøgle, fx Ollama, glemmes den gemte.

### Endpoints til Azure Hosted OpenAI

Azure viser to forskellige endpoints afhængigt af den side, du kopierer fra, og **Udbyder-URL** accepterer begge:

- **Ressourcens endpoint**, f.eks. `https://your-resource.openai.azure.com`. Turbo EA kalder dit deployment med den **API-version**, du angiver. Det er versionen af Azure OpenAI API'et, f.eks. `2024-10-21`, ikke modellens version (f.eks. `2025-08-07` for GPT-5).
- **v1-endpointet**, der slutter på `/openai/v1/`. Det tager ingen API-version, så feltet **API-version** er slået fra. Azure AI Foundry viser kun dette endpoint for et deployment og ingen API-version noget sted: indsæt det, som det er.

I begge tilfælde er **Model** navnet på dit deployment.

### OpenAI-kompatible servere og gateways

Udbydertypen **OpenAI** virker også med enhver server, der taler OpenAI Chat Completions API — LM Studio, vLLM eller en gateway foran dem — ved at angive serverens adresse som **Udbyder-URL**.

Turbo EA beder alle sådanne udbydere om et JSON-svar (`response_format`) ved en lav `temperature`. Ikke alle servere eller modeller accepterer begge dele. Når en udbyder afviser en af dem, sender Turbo EA forespørgslen igen uden den og læser svaret fra modellens tekst i stedet, så der er intet at konfigurere. **Test forbindelse** sender samme forespørgsel som et forslag og fortæller, hvilken parameter udbyderen eventuelt afviste.

---

## Søgeudbydere

| Udbyder | Opsætning | Bemærkninger |
|----------|-------|-------|
| **DuckDuckGo** | Ingen konfiguration nødvendig | Standard. Zero-dependency HTML-skrabning. Ingen API-nøgle påkrævet. |
| **Google Custom Search** | Kræver API-nøgle og Custom Search Engine ID | Indtast som `API_KEY:CX` i søge-URL-feltet. Resultater af højere kvalitet. |
| **SearXNG** | Kræver en selvhostet SearXNG-instans-URL | Privatlivs-fokuseret metasøgemaskine. JSON API. |

---

## Opsætning

### Mulighed A: Medfølgende Ollama (Docker Compose)

Den enkleste måde at komme i gang på. Turbo EA inkluderer en valgfri Ollama-container i sin Docker Compose-konfiguration.

**1. Start med AI-profilen:**

```bash
docker compose --profile ai up --build -d
```

**2. Aktivér auto-konfiguration** ved at tilføje disse variabler til din `.env`:

```dotenv
AI_AUTO_CONFIGURE=true
AI_MODEL=gemma3:4b          # or mistral, llama3:8b, etc.
```

Ved opstart vil backenden:

- Registrere Ollama-containeren
- Gemme forbindelsesindstillingerne i databasen
- Hente den konfigurerede model, hvis den ikke allerede er downloadet (kører i baggrunden, kan tage et par minutter)

**3. Verificér** i admin-UI'et: gå til **Indstillinger > AI Suggestions** og bekræft, at statussen vises som forbundet.

### Mulighed B: Ekstern Ollama-instans

Hvis du allerede kører Ollama på en separat server:

1. Gå til **Indstillinger > AI Suggestions** i admin-UI'et.
2. Vælg **Ollama** som udbydertype.
3. Indtast **Udbyder-URL** (f.eks. `http://your-server:11434`).
4. Klik på **Test forbindelse** — systemet vil vise tilgængelige modeller.
5. Vælg en **model** fra dropdown.
6. Klik på **Gem**.

### Mulighed C: Kommerciel LLM-udbyder

1. Gå til **Indstillinger > AI Suggestions** i admin-UI'et.
2. Vælg din udbyder (OpenAI, Google Gemini, Azure OpenAI, OpenRouter eller Anthropic Claude). For Amazon Bedrock, se mulighed D nedenfor.
3. Indtast din **API-nøgle** — den vil blive krypteret før lagring.
4. Indtast **modelnavnet** (f.eks. `gpt-4o`, `gemini-pro`, `claude-sonnet-4-20250514`).
5. Klik på **Test forbindelse** for at verificere.
6. Klik på **Gem**.


### Mulighed D: Amazon Bedrock

Modellerne kører inde i din egen AWS-konto, så prompts forlader aldrig kontoens grænse, og der er ingen tredjeparts-API-nøgle at håndtere.

**1. Aktivér modeladgang** i AWS Bedrock-konsollen under **Model access** for den region, du vil bruge. Adgang gives pr. model; nogle leverandører beder om en engangsbeskrivelse af anvendelsen.

**2. Giv rettighederne.** Turbo EA bruger containerens IAM-rolle (en ECS-task-rolle, en EKS-servicekonto eller en EC2-instansprofil). Tilknyt denne politik:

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

**3. Konfigurér Turbo EA:**

1. Gå til **Indstillinger > AI** i admin-UI'et.
2. Vælg **Amazon Bedrock** som udbyder.
3. Indtast **AWS-regionen** — for eksempel `eu-central-1`. Feltet forventer en region, ikke en URL.
4. Lad feltet **API-nøgle** stå tomt for at bruge IAM-rollen. Uden for AWS indtastes i stedet `ACCESS_KEY_ID:SECRET_ACCESS_KEY`; den krypteres før lagring som enhver anden udbydernøgle.
5. Klik på **Test forbindelse**. Den viser alle modeller og inferensprofiler, regionen tilbyder.
6. Vælg **modellen** på listen, og klik på **Gem**.

!!! warning "Nyere modeller kræver et inferensprofil-ID"
    Nyere modeller — heriblandt Claude Sonnet 4 — kan ikke kaldes med deres almindelige model-ID. Bedrock svarer med en `ValidationException` om, at on-demand-gennemløb ikke understøttes. Brug i stedet det regionale **inferensprofil-ID**, som har et geografisk præfiks såsom `eu.`, `us.` eller `apac.`: `eu.anthropic.claude-sonnet-4-20250514-v1:0`. Derfor viser forbindelsestesten profil-ID'erne først.
---

## Konfigurationsmuligheder

Når du er forbundet, kan du finjustere AI-funktionerne i **Indstillinger > AI**. Indstillingssiden er opdelt i tre sektioner:

1. **AI Provider** — Delt udbyderkonfiguration (type, URL, API-nøgle, model)
2. **AI Description Suggestions** — Aktivér/deaktivér beskrivelsesforslag og vælg, hvilke korttyper der understøtter dem
3. **Portfolio Insights** — Aktivér/deaktivér AI-drevne indsigter i porteføljerapporten

### Aktivér/deaktivér pr. korttype

Ikke alle korttyper drager lige meget gavn af AI-forslag. Du kan aktivere eller deaktivere AI for hver type individuelt. For eksempel kan du aktivere det for Application- og IT Component-kort, men deaktivere det for Organization-kort, hvor beskrivelser er virksomhedsspecifikke.

At lade **alle** korttyper være umarkerede er ikke det samme som at slå funktionen fra — det betyder *ingen begrænsning pr. type*, så forslagsknappen vises for alle korttyper.

### Søgeudbyder

Vælg, hvilken websøgeudbyder der skal bruges til at indsamle kontekst, før der sendes til LLM'en. DuckDuckGo virker ud af kassen uden konfiguration. Google Custom Search og SearXNG kræver yderligere opsætning (se tabellen Søgeudbydere ovenfor).

### Modelvalg

For Ollama viser admin-UI'et alle modeller, der i øjeblikket er downloadet på Ollama-instansen. For kommercielle udbydere skal du indtaste modelidentifikatoren direkte.

---

## Brug af AI-forslag

![AI-forslagspanel på kortdetalje](../assets/img/da/27_ai_suggest_panel.png)

Når det er konfigureret af en admin, vil brugere med tilladelsen `ai.suggest` (tildelt Admin-, BPM Admin- og Member-roller som standard) se en sparkle-knap på kortdetaljesider og i opret-kort-dialogen.

Beskrivelsen skrives på det sprog, som brugeren har valgt til Turbo EA. Navne på produkter, leverandører og teknologier bevares uændret.

### På et eksisterende kort

1. Åbn et kortdetaljevisning.
2. Klik på **sparkle-knappen** (synlig ud for beskrivelsessektionen, når AI er aktiveret for den korttype).
3. Vent et par sekunder på websøgning og LLM-behandling.
4. Gennemgå forslaget: læs den genererede beskrivelse, tjek confidence-scoren og verificér kildelinksene.
5. **Rediger** teksten, hvis det er nødvendigt — forslaget er fuldt redigerbart før anvendelse.
6. Klik på **Anvend** for at indstille beskrivelsen, eller **Afvis** for at kassere den.

Hvis lagringen afvises, forbliver panelet åbent med årsagen og din redigerede tekst, så du kan prøve igen. Hvis AI'en intet finder at foreslå, siger panelet det; luk det for at prøve igen.

### Når du opretter et nyt kort

1. Åbn dialogen **Opret kort**.
2. Efter at have indtastet kortnavnet bliver AI-forslagsknappen tilgængelig.
3. Klik på den for at præudfylde beskrivelsen før lagring.

### Application-specifikke forslag

For **Application**-kort kan AI'en også foreslå yderligere felter, når den finder bevis i websøgeresultater:

- **Kommerciel applikation** — slået til, hvis prisfastsættelse, licensinformation eller salgskontaktsider findes
- **Hostingtype** — foreslås ud fra indstillingerne for Hosting-type på din korttype Applikation (som standard On-Premise, Cloud (SaaS), Cloud (PaaS), Cloud (IaaS) eller Hybrid), baseret på produktets implementeringsmodel

Disse felter foreslås kun, når AI'en finder klart bevis — de spekuleres ikke. Brugeren kan gennemgå og justere værdierne før anvendelse.

Forslagene følger din metamodel. Valgmulighederne for Hosting-type gives til AI'en sammen med deres etiketter, og forslaget er altid en af deres nøgler. Hvis en administrator har fjernet et af disse felter, ændret dets type, gjort det beregnet eller fjernet en indstilling, eller hvis kortets undertype skjuler feltet, springes det forslag over, og beskrivelsen tilbydes stadig. Hvis en foreslået værdi afvises ved anvendelse, gemmes beskrivelsen alene, og en besked angiver, hvilken værdi der ikke kunne gemmes.

!!! note
    Bortset fra Application-specifikke felter genererer AI-forslag primært **beskrivelsesfeltet**. Brugerdefinerede felter for andre korttyper er endnu ikke dækket.

### Brugerdefinerede EOL-produkter

Den samme knap vises i dialogerne **Opret et brugerdefineret EOL-produkt** og **Rediger brugerdefineret EOL-produkt** ([EOL-administration](eol.md)), når produktet har et navn. Forslaget udarbejdes ud fra produktnavnet og dets leverandørlink, med en søgning efter produktets supportlivscyklus. Et brugerdefineret produkt er ikke en korttype, så kontakten pr. type ovenfor gælder ikke: Funktionen kræver blot, at AI-forslag er aktiveret og konfigureret, samt tilladelsen `ai.suggest`.

---

## Porteføljeindsigt

Når den er aktiveret, viser Application Portfolio-rapporten en **AI Insights**-knap. Et klik på den sender et resumé af den aktuelle porteføljevisning — gruppering, attributfordelinger og livscyklusdata — til den konfigurerede LLM, som returnerer 3-5 handlingsorienterede indsigter.

Indsigter fokuserer på:

- **Koncentrationsrisici** — for mange applikationer i én gruppe eller stat
- **Moderniseringsmuligheder** — baseret på livscyklus- og hostingdata
- **Porteføljebalance** — diversitet på tværs af undertyper, grupper og attributter
- **Livscyklusbekymringer** — applikationer nær udløb
- **Omkostnings- eller kompleksitetsdrivere** — baseret på attributfordelinger

Indsigtspanelet er sammenklappeligt og kan regenereres til enhver tid for at afspejle ændringer i filtre eller gruppering.

### Aktivering af Porteføljeindsigt

1. Gå til **Indstillinger > AI > Portfolio Insights**.
2. Slå **Portfolio insights** til.
3. Klik på **Gem**.

!!! note
    Porteføljeindsigter kræver, at AI-udbyderen er konfigureret først. Funktionen bruger den samme udbyder og model som beskrivelsesforslag.

---

## Tilladelser

| Rolle | Adgang |
|------|--------|
| **Admin** | Fuld adgang: konfigurer AI-indstillinger, brug forslag og generér porteføljeindsigter |
| **BPM Admin** | Brug forslag og generér porteføljeindsigter |
| **Member** | Brug forslag og generér porteføljeindsigter |
| **Viewer** | Ingen adgang til AI-funktioner |

To tilladelsesnøgler styrer AI-adgang:

- `ai.suggest` — Styrer adgang til AI-beskrivelsesforslag
- `ai.portfolio_insights` — Styrer adgang til AI-porteføljeindsigter

Brugerdefinerede roller kan tildeles disse tilladelser gennem Roller-administrationssiden.

---

## Privatliv og sikkerhed

- **Selvhostet mulighed**: Når du bruger Ollama, sker al AI-behandling på din egen infrastruktur. Ingen data forlader dit netværk.
- **Krypterede API-nøgler**: API-nøgler fra kommercielle udbydere krypteres med Fernet symmetrisk kryptering, før de gemmes i databasen.
- **Kun søgekontekst**: LLM'en modtager websøgeresultater og kortets navn/type — ikke dine interne kortdata, relationer eller andre følsomme metadata.
- **Brugerkontrol**: Hvert forslag skal gennemgås og eksplicit anvendes af en bruger. AI'en ændrer aldrig kort automatisk.
- **Din egen AWS-konto**: Med Amazon Bedrock kører inferensen inde i din AWS-konto. Prompts forbliver inden for kontoens grænse og er underlagt dine egne service control policies.

---

## Fejlfinding

| Problem | Løsning |
|-------|----------|
| AI-forslagsknap ikke synlig | Tjek, at AI er aktiveret for korttypen i Indstillinger > AI Suggestions, og at brugeren har `ai.suggest`-tilladelsen. |
| "AI not configured"-status | Gå til Indstillinger > AI Suggestions og fuldfør udbyderopsætningen. Klik på Test forbindelse for at verificere. |
| Model vises ikke i dropdown | For Ollama: sørg for, at modellen er downloadet (`ollama pull model-name`). For kommercielle udbydere: indtast modelnavnet manuelt. |
| Langsomme forslag | LLM-inferenshastighed afhænger af hardware (for Ollama) eller netværkslatens (for kommercielle udbydere). Mindre modeller som `gemma3:4b` er hurtigere end større. |
| Lave confidence-scores | LLM'en kan muligvis ikke finde nok relevant information via websøgning. Prøv et mere specifikt kortnavn, eller overvej at bruge Google Custom Search for bedre resultater. |
| Anvend gemmer beskrivelsen, men siger, at de andre værdier ikke kunne gemmes | Korttypen accepterer ikke længere en af de foreslåede værdier, for eksempel fordi en indstilling for Hosting-type er fjernet i metamodellen. Beskrivelsen er gemt; angiv de andre felter manuelt. |
| Forbindelsestest mislykkes | Bekræft, at udbyder-URL'en er tilgængelig fra backend-containeren. For Docker-opsætninger skal du sikre dig, at begge containere er på samme netværk. |
| Test forbindelse siger, at udbyderen ikke accepterer `response_format` eller `temperature` | Intet at rette: udbyderen fungerer. Turbo EA udelader den parameter i alle forespørgsler til den. Uden `response_format` afhænger svaret af, at modellen følger instruktionen om at svare i JSON; hvis forslag kommer tilbage tomme, så prøv en mere kapabel model. |
| Azure-forbindelsestest svarer 404 | Azure svarer 404 ved tre forskellige fejl. «Deployment not found» betyder, at feltet **Model** ikke matcher et deployment-navn. Ellers nævner meddelelsen den sti, der blev kaldt: kontrollér, at **Udbyder-URL** er din ressources endpoint eller slutter på `/openai/v1/`, og at **API-version** indeholder en Azure OpenAI API-version og ikke modellens version. Hvis din portal ikke viser nogen API-version, så brug endpointet, der slutter på `/openai/v1/`, som ikke har brug for nogen. |
| «AI-udbyderen afviste anmodningen» | Udbyderen blev kontaktet, men afviste anmodningen, og meddelelsen angiver årsagen (ved 401 eller 403 skal du kontrollere API-nøglen og modeladgangen). Ret det modelnavn eller den udbyderindstilling, der nævnes, og klik derefter på Test forbindelse: den sender samme anmodning som et forslag og fejler eller lykkes derfor nu på samme måde. |
| Bedrock returnerer «AccessDeniedException» | To mulige årsager: IAM-rollen mangler rettigheden `bedrock:InvokeModel`, eller modeladgang er ikke aktiveret for den model i Bedrock-konsollen. Tjek begge. |
| Bedrock siger, at on-demand-gennemløb ikke understøttes | Modellen kan kun nås via en regional inferensprofil. Kør forbindelsestesten, og vælg et ID med præfikset `eu.`, `us.` eller `apac.`. |
| OpenAI afviser en model med 403 | Nøglen er gyldig, men OpenAI-projektet må ikke kalde den model. Forbindelsestesten sender en kort forespørgsel til den konfigurerede model og viser OpenAIs egen begrundelse. Giv projektet adgang til modellen (eller gennemfør organisationsverificeringen) i OpenAI-dashboardet, eller vælg en anden model. |

---

## Miljøvariabler

Disse miljøvariabler giver indledende AI-konfiguration. Når de er gemt gennem admin-UI'et, har databaseindstillingerne forrang.

| Variabel | Standard | Beskrivelse |
|----------|---------|-------------|
| `AI_PROVIDER_URL` | *(tom)* | Ollama-kompatibel LLM-udbyder-URL |
| `AI_MODEL` | *(tom)* | LLM-modelnavn (f.eks. `gemma3:4b`, `mistral`) |
| `AI_SEARCH_PROVIDER` | `duckduckgo` | Websøgeudbyder: `duckduckgo`, `google` eller `searxng` |
| `AI_SEARCH_URL` | *(tom)* | Søgeudbyder-URL eller API-legitimationsoplysninger |
| `AI_AUTO_CONFIGURE` | `false` | Auto-aktivér AI ved opstart, hvis udbyderen er tilgængelig |
