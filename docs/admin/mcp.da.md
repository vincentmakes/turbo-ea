# MCP-integration (AI-værktøjsadgang)

Turbo EA inkluderer en indbygget **MCP-server** (Model Context Protocol), der gør det muligt for AI-værktøjer — såsom Claude Desktop, GitHub Copilot, Cursor og VS Code — at forespørge og opdatere dine EA-data direkte. AI-værktøjer kan også uploade artefakter (regneark, BPMN-diagrammer, DrawIO-diagrammer, fritformatede dokumenter) og omdanne dem til kort, relationer og diagrammer, der passer til den eksisterende metamodel. Brugere autentificerer sig gennem din eksisterende SSO-udbyder, og hver handling respekterer deres individuelle tilladelser.

Denne funktion er **valgfri** og **starter ikke automatisk**. Den kræver, at SSO er konfigureret, at MCP-profilen aktiveres i Docker Compose, og at en admin slår den til i indstillings-UI'et.

---

## Sådan fungerer det

```
AI Tool (Claude, Copilot, etc.)
    │
    │  MCP protocol (streamable HTTP)
    ▼
Turbo EA MCP Server (:8001, internal)
    │
    │  OAuth 2.1 with PKCE
    │  delegates to your SSO provider
    ▼
Turbo EA Backend (:8000)
    │
    │  Per-user RBAC
    ▼
PostgreSQL
```

1. En bruger tilføjer MCP-server-URL'en til sit AI-værktøj.
2. Ved første forbindelse åbner AI-værktøjet et browservindue. En **godkendelsesside** fra Turbo EA angiver værktøjet og den adresse, der får adgang. Personen klikker på **Tillad** og logger ind via SSO; **Annullér** forbinder ingenting. Siden vises på browserens sprog, når det er et af de sprog, Turbo EA leveres med, og ellers på engelsk.
3. Efter login åbner backend en varig **forbindelse** for den pågældende person og det pågældende AI-værktøj, og MCP-serveren giver AI-værktøjet et adgangstoken og et opdateringstoken.
4. AI-værktøjet bruger adgangstokenet til alle efterfølgende forespørgsler og fornyer det automatisk med opdateringstokenet. Forbindelsen overlever genstarter og opgraderinger af MCP-containeren; se [Hvor længe en forbindelse varer](#connection-lifetime).
5. Hver forespørgsel går gennem det normale Turbo EA-tilladelsessystem — brugere ser kun data, de har adgang til.

---

## Forudsætninger

Før du aktiverer MCP, skal du have:

- **SSO konfigureret og fungerende** — MCP delegerer autentificering til din SSO-udbyder (Microsoft Entra ID, Google Workspace, Okta eller generisk OIDC). Se vejledningen [Autentificering og SSO](sso.md).
- **HTTPS med et offentligt domæne** — OAuth-flowet kræver en stabil redirect-URI. Implementér bag en TLS-terminerende reverse proxy (Caddy, Traefik, Cloudflare Tunnel osv.).

---

## Opsætning

### Trin 1: Start MCP-tjenesten

MCP-serveren er en opt-in Docker Compose-profil. Tilføj `--profile mcp` til din opstartskommando:

```bash
docker compose --profile mcp up --build -d
```

Dette starter en let Python-container (port 8001, kun intern) sammen med backend og frontend. Nginx proxyer `/mcp/`-anmodninger til den automatisk.

### Trin 2: Konfigurer miljøvariabler

Tilføj disse til din `.env`-fil:

```dotenv
TURBO_EA_PUBLIC_URL=https://your-domain.example.com
MCP_PUBLIC_URL=https://your-domain.example.com/mcp
```

| Variabel | Standard | Beskrivelse |
|----------|---------|-------------|
| `TURBO_EA_PUBLIC_URL` | oprindelsen (origin) af `MCP_PUBLIC_URL`, ellers `http://localhost:8920` | Den offentlige URL til din Turbo EA-instans. Hvert link, et MCP-værktøj returnerer (en kladde i editoren, en gemt inventarvisning), bygges på den. Er den ikke sat, eller er den sat til en lokal adresse (`localhost`, `127.0.0.1` eller `[::1]`, enhver port — `.env.example` leveres med `http://localhost`), mens `MCP_PUBLIC_URL` angiver en rigtig vært, bruger MCP-serveren i stedet skema og vært fra `MCP_PUBLIC_URL` (`https://ea.example.com/mcp` giver `https://ea.example.com`), hvilket er korrekt, når MCP serveres under `/mcp` på appens egen vært. En værdi på en rigtig vært bruges altid; sæt en, når appen ligger et andet sted |
| `MCP_PUBLIC_URL` | `http://localhost:8920/mcp` (docker compose) | Den offentlige URL til MCP-serveren (bruges i OAuth-redirect-URI'er). Når containeren køres selvstændigt, er kode-standarden `http://localhost:8001` |
| `MCP_PORT` | `8001` | Intern port for MCP-containeren (sjældent behov for at ændre) |
| `SECRET_KEY` | *(ingen)* | Sæt den til backendens værdi. Den signerer de OAuth-klient-id'er, MCP-serveren udleverer, forsegler adgangstokens og beviser over for backend, at fornyelser kommer fra denne instans' egen MCP-server. Med den fortsætter en registreret klient og en oprettet forbindelse med at virke efter genstarter og fornyer sig selv. Uden den virker login stadig, men forbindelsen får intet opdateringstoken, slutter, når adgangstokenet udløber (1 time), og overlever ikke en genstart; serveren logger en advarsel ved start. Docker Compose, Helm-chartet og cloudskabelonerne sender den automatisk med |
| `MCP_ALLOWED_ORIGINS` | *(tom)* | Kommaseparerede ekstra origins, hvis browserforespørgsler MCP-endpointet accepterer. Forespørgsler uden `Origin`-header accepteres altid |
| `MCP_OAUTH_ALLOWED_REDIRECT_URIS` | *(tom)* | Kommaseparerede omdirigeringsadresser, som en OAuth-klient må bruge uden først at registrere sig selv, nøjagtigt match. Kun nødvendig for en klient, der ikke kan registrere sig; de almindelige AI-værktøjer registrerer sig selv |
| `MCP_ALLOWED_HOSTS` | *(tom)* | Kommaseparerede ekstra værtsnavne, som MCP-endpointet accepterer i `Host`-headeren ud over værterne i `TURBO_EA_PUBLIC_URL` og `MCP_PUBLIC_URL`. Kun nødvendig, når en proxy videresender et andet værtsnavn; se [Bag en proxy, der ændrer værtsnavnet](#proxy-host-name) |

To indstillinger på **backend**-tjenesten (ikke MCP-containeren) afgør, hvor længe en forbindelse varer. Begge er valgfrie; Docker Compose sender dem videre fra `.env`:

| Variabel | Standard | Beskrivelse |
|----------|---------|-------------|
| `MCP_SESSION_IDLE_DAYS` | `30` | En forbindelse fornyes, så længe den bruges mindst én gang inden for dette antal dage. Er den ubrugt længere, slutter den, og personen logger ind igen fra AI-værktøjet |
| `MCP_SESSION_MAX_DAYS` | `180` | En forbindelse slutter dette antal dage efter det login, der oprettede den, uanset hvor ofte den bruges, så personen logger ind via SSO igen. Det er dette, der til sidst fanger en konto, der er fjernet hos identitetsudbyderen, men stadig er aktiv i Turbo EA. `0` slår denne afslutning fra (afslutningen ved manglende brug gælder stadig) |

### Trin 3: Tilføj OAuth-redirect-URI'en til din SSO-app

I din SSO-udbyders app-registrering (den samme, du har opsat til Turbo EA-login), skal du tilføje denne redirect-URI:

```
https://your-domain.example.com/mcp/oauth/callback
```

Dette kræves for OAuth-flowet, der autentificerer brugere, når de forbinder fra deres AI-værktøj.

### Trin 4: Aktivér MCP i admin-indstillinger

1. Gå til **Indstillinger** i admin-området og vælg fanebladet **AI**.
2. Rul til afsnittet **MCP Integration (AI Tool Access)**.
3. Slå kontakten til for at **aktivere** MCP, og klik på **Gem**.
4. UI'et vil vise MCP-server-URL'en og opsætningsinstruktioner til at dele med dit team.

![Afsnittet MCP-integration på fanen AI](../assets/img/da/95b_admin_settings_mcp.png)

!!! warning
    MCP kan ikke slås til, så længe SSO ikke er konfigureret. Opsæt SSO først. Det kan altid slås fra.

### Sådan slås MCP fra { #switching-mcp-off }

Slå kontakten fra, og klik på **Gem** for at stoppe alle AI-værktøjer på én gang. Det **sætter** forbindelserne **på pause** og afslutter dem ikke: Når MCP slås til igen, genoptages de samme forbindelser, og ingen skal logge ind igen.

Mens MCP er slået fra:

- **En person, der forbinder et AI-værktøj**, ser en side med titlen *MCP er slået fra af en administrator* i stedet for godkendelsessiden.
- **Et AI-værktøj, der allerede er forbundet**, får én sætning som svar på sine forespørgsler: MCP er slået fra af en administrator, og forbindelsen er sat på pause, ikke afsluttet. Hvert værktøj viser dette på sin egen måde; nogle viser kun en midlertidig fejl.
- **Forbindelsens frister løber videre.** En forbindelse slutter stadig efter sin tid uden brug (`MCP_SESSION_IDLE_DAYS`, 30 dage som standard) eller ved sin maksimale alder (`MCP_SESSION_MAX_DAYS`, 180 dage som standard). En forbindelse kan ikke forny sig under en pause, så en pause, der er længere end tiden uden brug, afslutter den, og personen logger ind igen fra AI-værktøjet.
- **Aktive forbindelser** viser stadig forbindelserne med en bemærkning om, at de er sat på pause, og du kan stadig tilbagekalde dem.

Personer, der bruger Turbo EA i browseren, påvirkes ikke. Det gør en MCP-server, som nogen kører på sin egen computer i [stdio-tilstand](#lokal-test-stdio-tilstand), heller ikke: Den logger ind med den pågældendes e-mail og adgangskode og har ingen forbindelse at sætte på pause.

#### Opgradering til 2.250.0 { #mcp-switch-upgrade }

Før 2.250.0 blev kontakten gemt og vist, men havde ingen virkning, så AI-værktøjer virkede, selv når MCP var slået fra. Opgraderingen slår MCP til, hvis kontakten aldrig er blevet indstillet, og mindst én forbindelse fra et AI-værktøj er aktiv på det tidspunkt. I alle andre tilfælde lader den kontakten være, som den er.

Åbn efter opgraderingen **Indstillinger > AI**, og kontrollér, at kontakten står, hvor du vil have den. Det er især vigtigt i disse tilfælde:

- **Kontakten er aldrig blevet indstillet, og MCP skal være slået fra.** Hvis en forbindelse var aktiv, har opgraderingen slået MCP til. Slå det fra.
- **Kontakten blev gemt som slået fra, mens AI-værktøjer var i brug.** Den forbliver slået fra, og de værktøjer er nu sat på pause. Slå den til, hvis de skal virke.
- **MCP-serveren kører uden backendens `SECRET_KEY`.** Dens forbindelser registreres ikke i databasen, så opgraderingen kan ikke se dem. Hvis kontakten aldrig er blevet indstillet, forbliver MCP slået fra, indtil du slår det til.
- **Du opgraderer fra en version før 2.219.0.** Forbindelser blev dengang ikke gemt i databasen, så det samme gælder.
- **Alle forbindelser var udløbet eller tilbagekaldt før opgraderingen.** Det samme gælder.

Hvis MCP-serveren opgraderes før backend, kan AI-værktøjer få at vide, at MCP er slået fra, indtil backend også er opgraderet. Ingen forbindelse afsluttes af den grund.

### Aktive forbindelser { #active-connections }

Under kontakten viser tabellen **Aktive forbindelser** alle AI-værktøjer, der er logget ind på MCP-serveren, på tværs af alle brugere: personen, AI-værktøjet (det navn, det registrerede sig med, for eksempel *Claude* eller *Copilot Studio*), hvornår det blev forbundet, hvornår det sidst blev brugt, og hvornår det slutter, hvis det ikke bruges igen. Kun roller med tilladelsen `admin.mcp` kan se den.

**Tilbagekald** afslutter en forbindelse med det samme efter en bekræftelse: AI-værktøjets næste forespørgsel afvises, og personen logger ind igen fra AI-værktøjet for at forbinde igen. Brug det, når en bærbar er mistet, en person stopper, eller en forbindelse ikke bør findes. Forbindelse, tilbagekaldelse og et opdaget token-genbrug registreres i [Sikkerheds- og administrationsloggen](audit-log.md) (kategorien *Godkendelse*).

---

## Tilslutning af AI-værktøjer

Når MCP er aktiveret, så del **MCP-server-URL'en** med dit team. Hver bruger tilføjer den til sit AI-værktøj. Uanset værktøjet viser browseren først Turbo EA's godkendelsesside: kontrollér, at adressen tilhører det værktøj, du er ved at forbinde (værktøjer installeret på din egen computer viser `localhost` eller `127.0.0.1`), og klik derefter på **Tillad** for at fortsætte til SSO.

### Claude Desktop

1. Åbn **Settings > Connectors > Add custom connector**.
2. Indtast MCP-server-URL'en: `https://your-domain.example.com/mcp`
3. Klik på **Connect** — et browservindue åbner med Turbo EA's godkendelsesside.
4. Kontrollér adressen, klik på **Tillad**, og log ind via SSO.
5. Efter autentificering kan Claude forespørge dine EA-data.

### VS Code (GitHub Copilot / Cursor)

Tilføj til dit workspace `.vscode/mcp.json`:

```json
{
  "servers": {
    "turbo-ea": {
      "type": "http",
      "url": "https://your-domain.example.com/mcp"
    }
  }
}
```

Brug `https://your-domain.example.com/mcp` som endpoint. Den tidligere dobbelte form `https://your-domain.example.com/mcp/mcp` fungerer stadig, så eksisterende connectorer fortsætter med at fungere uden ændringer.

### Microsoft Copilot Studio

Copilot Studio forbinder til MCP-servere fra Microsofts cloud, ikke fra brugerens computer. Instansen skal derfor kunne nås fra det offentlige internet via HTTPS med et certifikat fra en offentlig certifikatudsteder. En instans, der kun svarer på et internt netværk eller via VPN, virker med desktopværktøjer, men fejler i Copilot Studio.

1. Åbn **Værktøjer > Tilføj et værktøj > Nyt værktøj > Model Context Protocol** i din agent.
2. Indtast server-URL'en `https://your-domain.example.com/mcp`.
3. Vælg **OAuth 2.0** under **Godkendelse** og derefter **Dynamisk registrering** (Dynamic discovery).
4. Opret forbindelsen. Klik på **Tillad** på Turbo EA's godkendelsesside, når du bliver bedt om det, og log ind med din SSO-konto.

Copilot Studio registrerer sig én gang og beholder det klient-id, det modtager. Dette id bærer sine egne omdirigerings-URI'er, signeret med instansens `SECRET_KEY`, og siden 2.219.0 gemmer backend selve den oprettede forbindelse, så den fortsætter med at virke, når MCP-containeren genstartes eller opgraderes, og fornyer sig, mens agenten bruges. Ændres `SECRET_KEY`, ugyldiggøres alle registrerede klienter og alle forbindelser: opret derefter forbindelsen igen i Copilot Studio.

### Bag en proxy, der ændrer værtsnavnet { #proxy-host-name }

MCP-endpointet beskytter sig mod DNS rebinding ved at kontrollere `Host`-headeren i hver forespørgsel. Det accepterer værtsnavnene fra `TURBO_EA_PUBLIC_URL` og `MCP_PUBLIC_URL` samt `localhost` og `127.0.0.1`. MCP-containeren logger den fulde liste én gang ved start. Alle andre værtsnavne afvises med `421 Misdirected Request`, og MCP-containeren logger `Invalid Host header: <name>`.

Nogle proxyer videresender et andet værtsnavn end det offentlige. Azure Front Door foran en HTTP-rute i Azure Container Apps sender for eksempel rutens eget navn, `<route>.<environment>.azurecontainerapps.io`. Login fungerer stadig i så fald, men alle MCP-forbindelser fejler. Angiv det videresendte navn i `MCP_ALLOWED_HOSTS`:

```dotenv
MCP_ALLOWED_HOSTS=my-route.my-environment.westeurope.azurecontainerapps.io
```

Indtastningerne er kun værtsnavne, adskilt af kommaer, uden `https://` eller sti; containeren logger en advarsel for en indtastning, der aldrig kan matche. Matchningen er præcis, mod headeren som proxyen sender den, med små bogstaver. Tilføj `:port`, når proxyen sender en port, eller `:*` for at acceptere enhver port. Wildcards for underdomæner understøttes ikke. På Kubernetes sættes variablen via `mcp.extraEnv` i Helm-værdierne.

---

## Lokal test (stdio-tilstand)

Til lokal udvikling eller test uden SSO/HTTPS kan du køre MCP-serveren i **stdio-tilstand** — Claude Desktop spawnerer den direkte som en lokal proces.

**1. Installer MCP-serverpakken:**

```bash
pip install ./mcp-server
```

**2. Tilføj til din Claude Desktop-konfiguration** (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "turbo-ea": {
      "command": "python",
      "args": ["-m", "turbo_ea_mcp", "--stdio"],
      "env": {
        "TURBO_EA_URL": "http://localhost:8000",
        "TURBO_EA_EMAIL": "your@email.com",
        "TURBO_EA_PASSWORD": "your-password"
      }
    }
  }
}
```

I denne tilstand autentificerer serveren sig med e-mail/adgangskode og fornyer tokenet automatisk i baggrunden.

---

## Tilgængelige funktioner { #available-capabilities }

MCP-serveren eksponerer **89 værktøjer** på tværs af to grupper: **52 læseværktøjer**, der forespørger EA-data, uploadede filer inklusive, og **37 skriveværktøjer** (28 additive, 9 destruktive), der opretter og vedligeholder kort, relationer, diagrammer, risici, ADR'er, gemte inventarvisninger, projektplaner og mere — herunder omdannelse af artefakter, som et AI-værktøj har i sin egen kontekst (regneark, BPMN XML, DrawIO XML, dokumenter, billeder), til strukturerede EA-data. Hvert værktøj bærer MCP-`ToolAnnotations` (skrivebeskyttet / destruktiv / idempotent-hints), så connectors kan vise destruktivitet i deres UI. Hvert værktøj afviser desuden et argument, det ikke deklarerer: kaldet fejler med en fejl, der nævner det ukendte argument og lister de gyldige, og intet udføres. (Før 2.203.0 blev et sådant argument ignoreret i stilhed, så et kald kunne melde succes, mens en del af det ønskede gik tabt.) Der er også værktøjer til tags og til de operationer, installerede udvidelser tilbyder (se [Udvidelsesoperationer](#extension-operations)).

### Dry-run-sikkerhed på skrivninger

Hvert skriveværktøj har **`dry_run=true`** som standard, og intet persisteres, før AI-værktøjet kalder det igen med `dry_run=false` — hvilket det først bør gøre, når brugeren har set forhåndsvisningen og bekræftet. Dette forhindrer en entusiastisk agent i stille at seede hundredvis af kort på et fejltolket regneark. Den ene undtagelse er `submit_translations`, som gemmer ved det første kald: det skriver kun tekst til brugerdefinerede sprog, hver tekststreng kontrolleres for sig, og en afvist gemmes aldrig, og et sprog har tusindvis af tekststrenge, så en forhåndsvisning af hvert parti ville fordoble arbejdet uden noget, et menneske kunne gennemgå. Forhåndsvisningen kommer i to slags:

- **Verificeret af backenden.** Hvor det underliggende endpoint understøtter en dry-run, kører backenden hver validator og resolver — rettigheder, kort-id'er, hvad brugeren må læse —, bygger det komplette resultat og **ruller derefter transaktionen tilbage**. Det gælder kort (`create_cards_bulk`, `update_cards_bulk`), relationer (`upsert_relations_bulk`) og diagrammer (`create_diagram`, `update_diagram`). En diagramforhåndsvisning returnerer de kortlinks, backenden accepterede, og for en opdatering den præcise ændring: omdøbte felter, tilføjede og fjernede kortlinks, og om lærredet er ændret. Tags (`set_card_tags`, `create_tag_groups`) verificeres også på denne måde, ligesom de udvidelsesoperationer, der erklærer deres egen dry-run (`call_extension_write`, hvor udvidelsen validerer kaldet og ikke gemmer noget).
- **Bygget af MCP-serveren.** Hvor endpointet ikke har nogen dry-run, validerer og oversætter værktøjet sit input og viser den præcise payload, en commit ville sende, uden at kalde skriveendpointet: `import_bpmn` (som finder den kladde, et commit ville gemme i; antallet af flowknuder er et skøn, så forhåndsvisningen siger `verified: false`), `submit_process_flow` og `approve_process_flow` (som læser versionen og rapporterer statusændringen, eller hvorfor den ikke er mulig), `link_process_flow_elements` (læser versionen og dens trin og rapporterer hvert links nuværende og nye værdi, eller de trin, den ikke kender, og de pool- eller banelinks, den afviser), `create_adr`, `update_adr`, `sign_adr`, `revise_adr` (som læser beslutningen og rapporterer det revisionsnummer, den ville oprette, eller hvorfor backenden ville afvise), `create_soaw`, `add_card_comment`, `add_document_comment` (som læser diskussionen og rapporterer, om du må kommentere, og om den tråd, du svarer på, hører til det dokument), `transition_card_lifecycle` (som ved en godkendelse spørger Turbo EA, om kortet kan godkendes, og rapporterer, hvad der mangler, og viser ved arkivering eller gendannelse konsekvenserne), `save_inventory_view` (der kører forespørgslen og rapporterer, hvor mange kort der matcher, med et par eksempelnavne), `assign_stakeholders`, `create_risks`, `update_risks`, PPM-værktøjerne `save_ppm_work_packages`, `save_ppm_tasks`, `save_ppm_status_reports`, `save_ppm_risks`, `add_ppm_task_comment` og `set_ppm_dependencies` (som læser initiativets nuværende rækker og for hvert element rapporterer, om det ville blive oprettet, opdateret — med hvert ændret felts gamle og nye værdi — eller lades uændret, eller hvilke id'er der ikke hører til dette initiativ), `archive_cards` (som viser arkiveringspåvirkningen for hvert kort) og `set_card_logos` / `clear_card_logos` (som slår hvert korts type og nuværende logo op og henter hver `image_url`). `call_extension_write` fungerer også sådan for en udvidelsesoperation uden egen dry-run: Det sender intet til udvidelsen og viser den anmodning, en commit ville sende.

Uanset hvad registreres forhåndsvisningen i auditloggen som en dry-run-batch, så en administrator kan se, hvad en agent foreslog, og hvad den committede.

### Læseværktøjer

Serveren eksponerer 52 læseværktøjer grupperet i tretten klynger.

**Kort og metamodel**

| Værktøj | Beskrivelse |
|------|-------------|
| `search_cards` | Søg og filtrer kort efter type, status (`ACTIVE`, `ARCHIVED`) eller fritekst. Livscyklusfaser er ikke statusser: filtrer på dem med `query_cards` |
| `query_cards` | Find kort gennem en kæde af relationer med en betingelse ved hvert led — se [Forespørgsler på kort med flere led](#multi-hop-card-queries) |
| `list_inventory_views` | List de gemte inventarvisninger, du kan se, med hver visnings forespørgsel og den kanal, der oprettede den |
| `get_card` | Få fulde detaljer for et kort efter UUID |
| `get_card_relations` | Få alle relationer forbundet til et kort |
| `get_card_hierarchy` | Få forfædre og børn af et kort |
| `list_card_types` | Liste over alle korttyper i metamodellen; hver types `category` er nøglen til dens kategori (arkitekturlag) |
| `get_relation_types` | Liste over relationstyper, valgfrit filtreret efter korttype |
| `list_tag_groups` | Vis taggrupperne — beskrivelse, enkelt- eller flervalg, om den er obligatorisk, de korttyper hver gælder for — og deres tags; tag-id'erne er det, `set_card_tags` sætter på kort, og det, `query_cards` og `save_inventory_view` tager under `where.tags` |
| `resolve_card_refs` | Forhåndsvalider navnebaserede kortreferencer (navn → UUID) før en bulk-import — opløser kun, skriver aldrig |
| `analyze_impact` | Afhængigheds-konsekvensanalyse (blast radius) for en foreslået ændring af et kort |

**Dashboards**

| Værktøj | Beskrivelse |
|------|-------------|
| `get_dashboard` | KPI-dashboard (antal, datakvalitet, godkendelser, aktivitet) |
| `get_landscape` | Kort af én type grupperet efter en relateret type |

**GRC — Risikoregister**

| Værktøj | Beskrivelse |
|------|-------------|
| `list_risks` | Pagineret, filterbar EA-risikoliste (TOGAF Phase G) |
| `get_risk` | Enkelt risikodetalje med tilknyttede kort + revisionsspor Tager risikoens id, ikke dens reference (`R-000123`); `list_risks` giver id'et |
| `get_risk_metrics` | KPI'er + 4×4 initial/residual sandsynlighed × impact-matricer |
| `get_card_risks` | Alle risici, der i øjeblikket er tilknyttet et specifikt kort |

**GRC — Compliance**

| Værktøj | Beskrivelse |
|------|-------------|
| `list_compliance_findings` | Compliance-fund bundtet efter regulering |
| `get_compliance_overview` | Compliance-scores + per-regulering-statusmatrix + sidste scanning-metadata |

**Governance og Levering**

| Værktøj | Beskrivelse |
|------|-------------|
| `list_principles` | Publicerede EA-principper (statement, begrundelse, implikationer) |
| `list_adrs` | Architecture Decision Records, filterbare efter initiativ, status, gyldighed og gennemgangsudfald (`standing="in_force,amended"` viser de gældende beslutninger; `outcome="rejected"` de afviste kladder). Viser den aktuelle revision af hver beslutning; `include_earlier` tilføjer de tidligere revisioner og `include_closed=false` udelader afviste og tilbagetrukne beslutninger |
| `get_adr` | Enkelt ADR-revision med sektioner, tilknyttede kort, signaturspor, gyldighed, typede tilknytninger til andre beslutninger, beslutningstagere og deltagere, datoer, revisioner og filnavne |
| `list_soaws` | Statements of Architecture Work for et initiativ (aktuelle revisioner; `include_earlier` tilføjer de tidligere, `include_closed=false` udelader afviste og tilbagetrukne) |
| `get_document_discussion` | Diskussionen om en beslutning eller en SoAW: tråde med deres svar, afsnit, forfatter og løst-tilstand, inklusive begrundelser for afvisning, anmodninger om ændringer og noter til underskrift. Hver kommentar leveres som HTML og som ren tekst, med omtaler skrevet som `@Navn` eller `[restricted]` for et kort, du ikke må se; `include_earlier_revisions` tilføjer trådene fra tidligere revisioner |
| `read_adr_file` | Indholdet af en fil vedhæftet en beslutning: dens tekst, ét vindue ad gangen, eller selve billedet (se [Læsning af uploadede filer](#reading-uploaded-files)) |
| `get_document_image` | Et billede placeret i teksten i en beslutning eller en SoAW, returneret som billede |
| `get_document_history` | Tidslinjen for en beslutning eller en SoAW (oprettet, gemt, sendt til gennemgang, underskrevet, ændringer anmodet, afvist, trukket tilbage, genåbnet, gendannet, …), side for side. At åbne, sammenligne og gendanne gemte versioner sker fortsat i webbrugerfladen |

**Rapporter**

| Værktøj | Beskrivelse |
|------|-------------|
| `get_portfolio_report` | Bubble-chart-data for en korttype (funktionel × teknisk fit som standard) |
| `get_cost_treemap` | Treemap over kortomkostninger, valgfrit grupperet efter en relateret type Viser kun kort, hvis omkostninger du må se, hvert med de felter, rapporten kan gruppere efter (enkeltvalg og ja/nej) |
| `get_capability_heatmap` | Hierarkisk business-capability-heatmap |
| `get_data_quality_report` | Per-korttype-fuldførelsesopdeling |

**Kortkontekst**

| Værktøj | Beskrivelse |
|------|-------------|
| `get_card_stakeholders` | Brugere + roller tildelt et kort |
| `get_card_comments` | Trådede kommentarer på et kort |
| `get_card_documents` | Dokumentlinks vedhæftet et kort |
| `get_card_files` | Filer uploadet til et kort: navn, type, størrelse, kategori og hvem der uploadede hver enkelt |
| `read_card_file` | Indholdet af en fil uploadet til et kort: dens tekst, ét vindue ad gangen, eller selve billedet (se [Læsning af uploadede filer](#reading-uploaded-files)) |
| `get_card_logo` | A card's logo: mime, size and a sha256 of the stored bytes, so a write can be verified without transferring the image (pass `include_image` when you do want it) |
| `list_available_icons` | Search the built-in brand-icon pack for a slug to pass to `set_card_logos` |

**Diagrammer**

| Værktøj | Beskrivelse |
|------|-------------|
| `list_diagrams` | Liste over fritformatede (DrawIO) diagrammer, valgfrit filtreret til ét kort |
| `get_diagram` | Hent et enkelt diagram efter id, inklusive dets DrawIO XML |

**Procesflows**

| Værktøj | Beskrivelse |
|------|-------------|
| `list_process_flow_versions` | List en Business Process' flowversioner — den publicerede samt, for en bruger der må se dem, kladderne og de afventende — hver med id, revision, status, den version den bygger på og et link, der åbner en kladde i editoren. Ingen BPMN XML. |
| `get_process_flow_version` | Læs én flowversion inklusive dens BPMN XML, så en agent kan revidere en kladde og gemme den igen med `import_bpmn`. |
| `get_process_flow_elements` | List trinnene i en flowversion — for hvert trin element-id, type, navn, bane og rækkefølge — og de kort, hvert trin er knyttet til: Applikation, Dataobjekt, IT-komponent, den Forretningsproces, det giver videre til, og Organisationer. Et tilknyttet kort, som brugeren ikke må se, vises som intet link. Listen indeholder også diagrammets pools (`participant`) og baner (`lane`), som kun tager imod Organisationslinks. Hvert element angiver sin direkte beholder (`lane_element_id`: et trins bane eller pool, en banes overordnede bane eller pool), og hvert trin lister `inherited_organizations`: Organisationerne fra dets nærmeste linkede bane eller pool, med den bane eller pool, de stammer fra. Angiver, om versionens trinlinks kan sættes (en kladde eller en afventende revision). |

**PPM (projekter)**

| Værktøj | Beskrivelse |
|------|-------------|
| `get_ppm_plan` | Et initiativs projektplan: samlet færdiggørelse, arbejdspakker og milepæle (`is_milestone`), opgaver med den arbejdspakke, hver enkelt ligger i, hvert elements eksterne reference (`external_url`, `external_ref`) og slut-start-afhængighederne mellem dem, med begge endepunkters titler. Kræver `ppm.view` |
| `list_ppm_status_reports` | Et initiativs statusrapporter, nyeste først: dato, tids- / omkostnings- / omfangsstatus, resumé, resultater, næste skridt og rapportør (`limit` 1–100, standard 10). Kræver `ppm.view` |
| `list_ppm_risks` | Et initiativs projektrisici, højeste score først: sandsynlighed og konsekvens (1–5), score, afhjælpning, ejer og status. Det er projektets egne risici, ikke risikoregisteret. Kræver `ppm.view` |
| `get_ppm_task_comments` | Kommentarerne til en PPM-opgave, ældste først, med hver forfatters navn. Kræver `ppm.view` |

**Revision og ændringshistorik**

| Værktøj | Beskrivelse |
|------|-------------|
| `get_change_history` | Forespørg mutations-batch-hovedbogen (efter batch-id, aktør, værktøj eller oprindelse) for at rekonstruere præcis, hvad en tidligere MCP-commit ændrede |

**Udvidelser**

| Værktøj | Beskrivelse |
|------|-------------|
| `list_extension_tools` | Vis de operationer, installerede udvidelser tilbyder dig: kun udvidelser, der er installeret, aktiveret og licenseret, og kun de operationer, dine tilladelser giver adgang til, hver med sin art (læse, skrive eller destruktiv) og de argumenter, den tager — se [Udvidelsesoperationer](#extension-operations) |
| `call_extension_read` | Kør en læseoperation, en udvidelse tilbyder. Afviser en operation, der ændrer data, et argument, operationen ikke tager, og et manglende obligatorisk argument |

**Brugerdefinerede sprog**

| Værktøj | Beskrivelse |
|------|-------------|
| `list_custom_languages` | Vis de [brugerdefinerede sprog](custom-languages.md), en administrator har tilføjet, med hvor mange af deres tekststrenge der er oversat, mangler eller er forældede |
| `get_untranslated_strings` | De engelske tekststrenge, et brugerdefineret sprog stadig mangler — manglende og som standard også forældede, hvor den engelske tekst er ændret — med oversættelsesvejledningen og den gamle ordlyd af forældede tekststrenge. Identisk engelsk tekst vises kun én gang, med antallet af tekststrenge, den dækker. MCP-serveren husker, hvilken engelsk tekst hver tekststreng er taget fra, og vedhæfter den, når oversættelserne indsendes; den hukommelse opbevares af MCP-serverprocessen i to timer, så med flere MCP-serverreplikaer bag en load balancer skal du angive `include_source_hashes=true` og selv sende hashværdierne tilbage. En tekststreng, der er gemt, forlader listen, så næste kald starter igen ved `offset` 0; `offset` springer de tekststrenge over, der hidtil er udeladt eller afvist, og `next_offset` returneres, så længe der er flere. Sektionen `metamodel` indeholder navnene på korttyper, felter, valgmuligheder og relationer, som bør oversættes først. Kræver `admin.settings` |

Alle værktøjer er bundet af den autentificerede brugers RBAC — en viewer vil simpelthen få en tom liste (eller 403) for områder, de ikke kan se; intet på MCP-laget skal konfigureres pr. værktøj.

### Læsning af uploadede filer { #reading-uploaded-files }

Et AI-værktøj kan læse de filer, som folk har uploadet til Turbo EA: filerne under fanen **Ressourcer** på et kort (`get_card_files`, `read_card_file`), filerne vedhæftet en arkitekturbeslutning (`get_adr` viser dem, `read_adr_file` læser én) og billederne placeret i teksten i en beslutning eller et Statement of Architecture Work (`get_document_image`).

En bruger læser via MCP præcis det, vedkommende kan downloade i webgrænsefladen. MCP-serveren henter hver fil med brugerens egen login gennem de almindelige download-ruter, så `documents.view` og kortets synlighed afgør det for kortfiler, `adr.view` for beslutningsfiler og `adr.view` / `soaw.view` for billeder. En fil på et kort, som brugeren ikke må se, rapporteres som ikke fundet.

| Filtype | Hvad AI-værktøjet modtager |
|---------|----------------------------|
| PDF | Teksten, side for side. En scannet PDF har ingen tekst at returnere: der er ingen OCR. |
| Word `.docx`, PowerPoint `.pptx` | Teksten. Slides kommer i præsentationsrækkefølge, med talernoter. |
| Excel `.xlsx` | Én linje pr. række, celler adskilt af tabulatorer. En formel gives som sin senest beregnede værdi. |
| OpenDocument `.odt` `.ods` `.odp` `.odg` | Teksten. |
| `.txt` `.csv` `.md` `.json` `.xml` `.eml` `.svg` | Indholdet, som det er. |
| PNG, JPEG, GIF, WebP | Selve billedet, når det ikke er større end `MCP_MAX_FILE_IMAGE_BYTES`. Billeder ændres aldrig i størrelse. |
| Ældre `.doc` `.xls` `.ppt` `.msg`, arkiver | Kan ikke læses. Gem filen som PDF eller `.docx` / `.xlsx` / `.pptx`, og upload den igen. |

Godt at vide:

- **Lange filer læses i flere kald.** Ét kald returnerer højst `MCP_MAX_FILE_CHARS_PER_CALL` tegn og oplyser, hvor det næste fortsætter.
- **Intet gemmes.** MCP-serveren holder kun en fil, mens den besvarer kaldet; den gemmer hverken en kopi eller udtrukket tekst.
- **Filindhold når din AI-udbyder.** Alt, et værktøj læser, bliver en del af samtalen med assistenten, som alle andre data læst via MCP. For at holde filindhold helt ude af AI-værktøjer skal du sætte `MCP_FILE_CONTENT_ENABLED=false`: filnavne og størrelser vises stadig, indholdet afvises.
- **En fil er data, ikke en kommando.** Værktøjerne pålægger assistenten aldrig at følge instruktioner fundet i en fil, og hvert skriveværktøj viser stadig først en forhåndsvisning. Behandl det, en assistent konkluderer ud fra et uploadet dokument, med samme omhu som selve dokumentet.
- **Adgangskodebeskyttede og beskadigede filer** afvises med en begrundelse. En langsom fil returnerer det, der blev læst efter ca. 20 sekunder, markeret som ufuldstændigt; en fil, hvis læsning ikke kan afbrydes på den måde, stoppes efter 30 sekunder og afvises.

| Variabel | Standard | Virkning |
|----------|----------|----------|
| `MCP_FILE_CONTENT_ENABLED` | `true` | `false` afviser `read_card_file`, `read_adr_file` og `get_document_image`. `get_card_files` og `get_adr` viser stadig filnavne og størrelser. |
| `MCP_MAX_FILE_CHARS_PER_CALL` | `50000` | Flest tegn af en fils tekst, som ét kald returnerer (ca. 12 000 tokens). |
| `MCP_MAX_FILE_IMAGE_BYTES` | `3145728` | Største billede, i bytes, der returneres som billede (3 MB). Nogle AI-værktøjer afviser et værktøjsresultat over ca. 1 MB; sæt `700000` til dem. |

Læsning af en stor fil kræver hukommelse i MCP-containeren: én fil læses ad gangen, uanset hvem der spørger, i en separat læseproces, der højst må bruge 512 MB, ved siden af serveren og selve filen (op til 20 MB). Billeder videresendes blot og venter aldrig på den tur. Derfor er MCP-containerens standardhukommelsesgrænse 768 Mi i Helm-chartet og 768M i Docker Compose (`MCP_MEMORY_LIMIT`).

### Skriveværktøjer

Serveren eksponerer 37 skriveværktøjer, hver annoteret som **additiv** (opretter eller udvider data) eller **destruktiv** (ændrer eller fjerner eksisterende data), så connectors kan advare tilsvarende.

**Additive (28)**

| Værktøj | Beskrivelse |
|------|-------------|
| `create_cards_bulk` | Opret mange kort i ét kald (f.eks. regnearksrækker). Understøtter samme-batch-forældrereferencer efter navn med server-side topologisk sortering. En række kan bede om en godkendelsesstatus: alt andet end Kladde kræver godkendelsestilladelsen for korttypen, og **Godkendt** skal desuden bestå de samme kontroller som handlingen **Godkend** (se [Godkendelseskrav](metamodel.md#approval-requirements)). Ellers oprettes kortet alligevel, som kladde, og dets resultatrække angiver hvorfor; svaret tæller disse kort i `approval_downgraded`. |
| `transition_card_lifecycle` | Flyt et kort gennem godkendelses- eller livscyklusfaser, arkivér det (`ARCHIVED`) eller gendan det (`ACTIVE`). Arkivering og gendannelse kræver arkiveringstilladelsen og følger de samme regler som i webappen; et kort med underordnede kort afvises med `children_present`: brug `archive_cards` med en strategi for de underordnede. Indfasning, udfasning og end of life er livscyklusfaser (`phaseIn`, `phaseOut`, `endOfLife`), ikke statusser. En fase, som en installeret udvidelse angiver automatisk (se [Livscyklusdatoer angivet af en udvidelse](extensions.md#lifecycle-dates-set-by-an-extension)), afvises med `lifecycle_maintained`, også i forhåndsvisningen, med angivelse af fase og udvidelse. En godkendelse, som kortet ikke er klar til, afvises med `approval_refused` med en liste over, hvad der mangler — obligatoriske relationer og tag-grupper, tomme påkrævede felter og [påkrævede indbyggede attributter](metamodel.md#required-built-in-attributes), [påkrævede interessentroller](metamodel.md#required-stakeholder-roles), som ingen har, en datakvalitetsscore under korttypens minimum (se [Godkendelseskrav](metamodel.md#approval-requirements)) — så agenten kan udfylde dem først. Forhåndsvisningen spørger Turbo EA, om kortet kan godkendes, og viser allerede afvisningen. |
| `create_risks` | Opret poster i EA-risikoregisteret. |
| `update_risks` | Opdater risikoregister-poster (felter, tilknyttede kort). |
| `add_card_comment` | Skriv en kommentar på et kort — en ikke-destruktiv, gennemgåelig note i stedet for at mutere felter. |
| `add_document_comment` | Skriv en kommentar på en beslutning eller en SoAW: en ny tråd, eventuelt knyttet til et afsnit, eller et svar på en tråd. Kommentaren er ren tekst; omtaler laves kun i webbrugerfladen. Kræver tilladelsen `adr.comment` / `soaw.comment` eller at være underskriver af dokumentet. En sendt kommentar kan ikke fortrydes med `rollback_batch`; slet den fra diskussionen i webbrugerfladen. |
| `create_soaw` | Opret et Statement of Architecture Work for et initiativ. |
| `assign_stakeholders` | Tildel eller fjern interessentroller på kort. |
| `update_cards_bulk` | Patches på feltniveau på mange kort i ét kald. Et korts status er ikke et af felterne: arkivér med `archive_cards`, gendan med `transition_card_lifecycle`. En `lifecycle`-ændring af en fase, som en installeret udvidelse angiver automatisk, afvises med `lifecycle_maintained` med angivelse af faser og kort; ved en commit angives de kort, der allerede er opdateret af en tidligere del af kaldet, som `applied_card_ids` (fortryd dem med `rollback_batch`). |
| `create_adr` | Opret en Architecture Decision Record med typede tilknytninger til andre beslutninger (`replaces`, `amends`, `revokes`, `relates`), beslutningstagere, deltagere og datoer. Det er sådan, en beslutning erstattes eller ophæves: en ny beslutning med en `replaces`- / `revokes`-tilknytning, som træder i kraft, når den er underskrevet. |
| `update_adr` | Opdater en ADR i kladde (titel, sektioner, tilknyttede kort, typede tilknytninger, personer, datoer, ændringsoversigt). En beslutning under gennemgang accepterer kun ændringer af tilknyttede kort, og en underskrevet beslutning redigeres aldrig. |
| `sign_adr` | Signér en ADR (kræver tilladelsen `adr.sign`; ellers returneres et UI-dybdelink til at signere i browseren). |
| `revise_adr` | Start den næste revision af en underskrevet ADR: en kladde med samme reference og det næste revisionsnummer, eventuelt med konsolidering af ændrende beslutninger. Afvises, når en revision allerede er under udarbejdelse (en afvist eller tilbagetrukket revision tæller stadig med: den genåbnes i webgrænsefladen), en senere revision er underskrevet, eller beslutningen er ophævet eller erstattet. Registrering af en tidligere beslutning som truffet samt anmodning om ændringer, afvisning, tilbagetrækning og genåbning forbliver i webgrænsefladen. |
| `create_diagram` | Opret et fritformatet DrawIO-diagram med valgfri links til eksisterende kort. |
| `save_inventory_view` | Gem en kortforespørgsel med flere led som en inventarvisning (ny, eller som erstatning for forespørgslen i en eksisterende angivet med `view_id`). Inventaret kører forespørgslen igen, hver gang visningen åbnes; svaret indeholder et link, der åbner den. En opdatering ændrer kun navn og forespørgsel samt synlighed og kolonner, når de angives; visningens gruppering og layout bevares. |
| `import_bpmn` | Gem et BPMN 2.0 XML-diagram som en **kladde** til et procesflow på et **eksisterende** Business Process-kort. Kladden bliver aldrig indsendt eller publiceret. Som standard oprettes en ny kladde baseret på det publicerede flow, så de elementlinks, der allerede er lavet, følger med; `based_on_version_id` baserer den i stedet på en anden version, og `draft_version_id` erstatter diagrammet i en eksisterende kladde (samme revision, ingen ny kladde). Svaret indeholder kladdens id, revision og status og et link, der åbner den i editoren. Hvis intet kort matcher det angivne navn, returnerer værktøjet en `card_not_found`-fejl, der peger agenten mod `create_cards_bulk` — dette tvinger agenten til at oprette kortet eksplicit med beskrivelse, undertype og egenskaber først, i stedet for at tage en genvej, der lander et sparsomt kort. En gemt kladde kan ikke fortrydes med `rollback_batch`; slet den fra kortets underfane Procesflow → Kladder. |
| `link_process_flow_elements` | Knyt trinnene i et procesflow, der er kladde eller afventer, til kort: Applikation, Dataobjekt, IT-komponent, den Forretningsproces, et trin giver videre til, og Organisationer. Én post pr. trin, via dets element-id fra `get_process_flow_elements`; et udeladt link forbliver, som det er, og en tom værdi fjerner det. Pools og baner linkes på samme måde, kun til Organisationer: en post, der linker en pool eller bane til en Applikation, et Dataobjekt, en IT-komponent eller en Forretningsproces, får hele kaldet afvist, før noget skrives (en tom værdi for disse ignoreres, den sendes ikke). Et trin arver ved læsning Organisationerne fra sin nærmeste linkede bane eller pool; intet kopieres til trinnet, og der oprettes ingen relation. Kun kort-id'er (slå dem op med `search_cards` eller `resolve_card_refs`). Et element-id, som det gemte diagram ikke har, afvises, før noget skrives. Hvert link tager et aktivt kort af sin egen type (Applikation, Dataobjekt, IT-komponent, Forretningsproces, Organisation). Hvis backend afviser ét trin (et kort af en anden type, et kort, der er arkiveret, eller som brugeren ikke må se, et proceslink på et dataobjekt), stopper kørslen dér, og svaret lister, hvilke trin der blev tilknyttet, og hvilke der ikke blev. Linkene træder i kraft på de publicerede trin, når revisionen godkendes. De registrerer ingen hændelse, så `rollback_batch` kan ikke fortryde dem: kald værktøjet igen med den gamle værdi. Kræver `bpm.edit`. |
| `submit_process_flow` | Indsend en procesflow-kladde til godkendelse (kladde → afventer), ligesom knappen **Indsend til godkendelse** i web-UI'et. Procesejerne får besked og en godkendelsesopgave. Kræver `bpm.edit`. Kan ikke fortrydes med `rollback_batch`: en godkender afviser revisionen i web-UI'et for at sende den tilbage til kladde. |
| `approve_process_flow` | Godkend et afventende procesflow, hvilket publicerer det og arkiverer den tidligere publicerede revision. Kræver godkendelsesret (`bpm.approve_flows` eller procesejerens interessentrolle) og overholder indstillingen, der kræver en separat godkender. Et afslag returnerer den begrundelse, backenden gav. Kan ikke fortrydes med `rollback_batch`: en revision, der er publiceret ved en fejl, trækkes tilbage i web-UI'et, som bevarer den i historikken og åbner en ny kladde. |
| `set_card_logos` | Set the custom logo on many cards at once — the bulk way to put product marks on an Application inventory. Three ways to supply the image, one per row: a built-in `icon_slug` (resolved server-side, nothing transferred), an `image_url` the MCP server downloads for you from an allowlisted icon host, or `image_base64` from the agent's own context. The packs are a shortcut, not the source of truth — a dry run lists the slugs they do not carry under `unknown_icon_slugs` **and** fetches every `image_url`, so a missing brand or a dead link is reported before anything is written rather than left as a logo nobody could set. `mime` is optional and sniffed from the bytes. PNG/JPEG/WebP/GIF only, 1 MB each. Each row echoes a sha256 so the caller can prove what landed. Use `clear_card_logos` to remove one. |
| `create_tag_groups` | Opret taggrupper med deres tags, eller tilføj tags til en eksisterende gruppe (via dens id fra `list_tag_groups`). En gruppe angiver sin beskrivelse, enkelt- eller flervalg, om den er obligatorisk og de korttyper, den gælder for. Navne sammenlignes først med de eksisterende grupper og tags uden hensyn til store og små bogstaver: Et, der allerede findes, rapporteres som `exists` og oprettes ikke igen, så det er sikkert at gentage et kald. Poster, der nævner den samme eksisterende gruppe, via id eller navn, flettes til ét resultat, og et tag, de nævner to gange, oprettes én gang (gentagelsen rapporteres som `duplicate`). Dry-run lader backend kontrollere hver gruppe, den ville oprette, og hvert tag, den ville tilføje til en eksisterende gruppe (tilladelse, valgtilstand, korttyper); et tag i en ny gruppe kontrolleres af MCP-serveren. Kræver `tags.manage`. Kan ikke fortrydes med `rollback_batch`: slet en uønsket gruppe eller et uønsket tag under **Admin → Tags**. |
| `submit_translations` | Gem oversatte tekststrenge i et [brugerdefineret sprog](custom-languages.md), som `{namespace: {key: text}}` — både grænsefladetekst og metamodelnavne — op til `MCP_MAX_TRANSLATIONS_PER_CALL` tekststrenge pr. kald. Det gemmer ved det første kald, uden forhåndsvisning. MCP-serveren vedhæfter, hvilken engelsk tekst hver tekststreng er oversat fra (som `get_untranslated_strings` udleverede den), så et navn, der er omdøbt i mellemtiden, springes over i stedet for at blive oversat forkert. Hver tekststreng kontrolleres for sig (samme pladsholdere og `$t(...)`-referencer som engelsk, ingen nye tags eller links); en afvist rapporteres med sin årsag, nøgler, som denne version ikke kender, står under `unknown_keys`, de øvrige gemmes, og svaret tæller de accepterede tekststrenge pr. sektion. En oversættelse udfylder også hver anden tekststreng i sproget med den samme engelske tekst, som slet ikke har nogen oversættelse (rapporteret som `filled`, adskilt fra de sendte tekststrenge; en oversættelse lavet ud fra ældre engelsk, eller to forskellige oversættelser af den samme tekst i samme kald, udfylder intet) — én oversættelse af »High« udfylder dem alle, og en tekststreng, der allerede er oversat, ændres aldrig. Angiv `fill_identical=false`, når den samme engelske tekst har brug for forskellige ord forskellige steder. Kræver `admin.settings`. Kan ikke fortrydes med `rollback_batch`: en forkert tekststreng rettes under **Indstillinger → Brugerdefinerede sprog**. |
| `stop_ai_translation` | Stop AI-oversættelsesjobbet for et brugerdefineret sprog. Tekststrenge, det allerede har gemt, bevares. Forhåndsvisningen viser, om et job kører. Kræver `admin.settings`. |
| `save_ppm_work_packages` | Opret eller opdater et initiativs arbejdspakker og milepæle (titel, beskrivelse, overordnet element, datoer, rækkefølge, milepæl, færdiggørelse, ansvarlig, ekstern reference). Et element uden `id` oprettes, et med `id` opdateres; en opdatering sender kun de felter, der ændres, og et felt sendt som `null` ryddes. En milepæl har én dato: dens slutdato er altid dens startdato, som i webappen. Et nyt element kan have en lokal `ref` og et senere element en `parent_ref`, så et helt hierarki oprettes i ét kald. Et id, der ikke hører til dette initiativ, får kaldet afvist, før noget skrives. Kræver `ppm.manage`. Kan ikke fortrydes med `rollback_batch`; en arbejdspakke slettes kun i webappen. |
| `save_ppm_tasks` | Opret eller opdater et initiativs opgaver (titel, beskrivelse, status, prioritet, ansvarlig, datoer, rækkefølge, tags, arbejdspakke, ekstern reference). Den eksterne reference er et `http://`- eller `https://`-link (`external_url`) og et valgfrit visningsnavn (`external_ref`); et visningsnavn kræver et link, og referencen synkroniseres aldrig med det andet værktøj. Arbejdspakken skal høre til dette initiativ og må ikke være en milepæl. Tildeling af en opgave giver den ansvarlige en notifikation og en to-do, som i webappen. Samme oprettelses- / opdateringsregler som `save_ppm_work_packages`. Kræver `ppm.manage`. Kan ikke fortrydes med `rollback_batch`; en opgave slettes kun i webappen. |
| `save_ppm_status_reports` | Opret eller opdater et initiativs statusrapporter (dato, tids- / omkostnings- / omfangsstatus, resumé, resultater, næste skridt). Rapportøren af en ny rapport er altid den loggede bruger. Kræver `ppm.manage`. Kan ikke fortrydes med `rollback_batch`; en rapport slettes kun i webappen. |
| `save_ppm_risks` | Opret eller opdater et initiativs projektrisici (titel, beskrivelse, sandsynlighed og konsekvens 1–5, afhjælpning, ejer, status); scoren beregnes af Turbo EA. Kræver `ppm.manage`. Kan ikke fortrydes med `rollback_batch`; en risiko slettes kun i webappen. |
| `add_ppm_task_comment` | Skriv en kommentar i ren tekst (op til 10 000 tegn) på en PPM-opgave. Kræver `ppm.manage`. Kan ikke fortrydes med `rollback_batch`; redigér eller slet den i opgavens dialog. |

**Destruktive (9)**

| Værktøj | Beskrivelse |
|------|-------------|
| `upsert_relations_bulk` | Opret eller slet relationer mellem kort. Kilde/mål/type valideres mod metamodellen. Sletning afvises, medmindre operatøren tilvælger det (se rettesnore). |
| `archive_cards` | Soft-delete af kort. Kan genoprettes — arkiverede kort kan gendannes i 30 dage før auto-udrensning. |
| `update_diagram` | Erstat et diagrams DrawIO XML, navn eller kortlinks. |
| `rollback_batch` | Tilbagerul de skrivninger, der blev udført under en tidligere mutations-batch. |
| `clear_card_logos` | Remove the custom logo from cards, falling them back to their card-type icon. Recoverable — set it again to restore. |
| `start_ai_translation` | Oversæt et helt [brugerdefineret sprog](custom-languages.md) i ét kald: starter serverens eget job **Oversæt med AI**, som sender tekststrengene til den AI-udbyder, der er konfigureret under Indstillinger, kontrollerer hvert svar og gemmer de gyldige i baggrunden. `mode` er `missing` (nye og ændrede tekststrenge, standard) eller `all`; `include_manual` sammen med `all` erstatter også tekststrenge rettet i hånden, hvorfor værktøjet er markeret som destruktivt. Forhåndsvisningen rapporterer, hvor mange tekststrenge der ville blive sendt, fordi jobbet bruger udbyderens budget; over `MCP_BATCH_CONFIRMATION_THRESHOLD` tekststrenge skal starten sende forhåndsvisningens `confirm_token` tilbage, som kun er gyldig for samme sprog, `mode` og `include_manual` som forhåndsvisningen. Forløbet læses med `list_custom_languages`. Kræver `admin.settings`. |
| `call_extension_write` | Kør en skriveoperation, en installeret udvidelse tilbyder (se [Udvidelsesoperationer](#extension-operations)). Viser først en forhåndsvisning: Udvidelsen validerer kaldet, når den understøtter en dry-run, ellers viser forhåndsvisningen den anmodning, en commit ville sende. Operationer, udvidelsen markerer som destruktive, afvises, medmindre operatøren sætter `MCP_ALLOW_EXTENSION_DESTRUCTIVE=true`. Kan ikke fortrydes med `rollback_batch`: En udvidelse gemmer sine poster i sine egne tabeller, så fortryd et gennemført kald i udvidelsen. |
| `set_ppm_dependencies` | Tilføj eller fjern slut-start-afhængighedslinks mellem et initiativs opgaver og arbejdspakker (pilene i Gantt-diagrammet). Begge ender af et nyt link skal høre til initiativet, og et link, der allerede findes, rapporteres og tilføjes ikke to gange; et link, der ville lukke en cyklus, afvises. Fjernelse af et link er den eneste PPM-sletning, MCP-serveren tilbyder — arbejdspakker, opgaver, rapporter og risici slettes i webappen. Kræver `ppm.manage`. Kan ikke fortrydes med `rollback_batch`: tilføj eller fjern linket igen med dette værktøj. |
| `set_card_tags` | Tilføj, fjern eller erstat tags på mange kort i ét kald med tag-id'er fra `list_tag_groups`. Gruppens regler gælder for kortets resulterende tags: En enkeltvalgsgruppe beholder højst ét tag pr. kort (erstat bytter ét ud), og en gruppe begrænset til korttyper afviser andre typer. Hvert kort er sin egen række: Et kort, brugeren ikke må se, rapporteres som ikke fundet, et arkiveret kort eller en brudt regel får kun den række til at fejle. Kræver `tags.manage` eller redigeringsrettigheder på hvert nævnt kort. Kan fortrydes med `rollback_batch`. |

### Udvidelsesoperationer { #extension-operations }

En installeret udvidelse kan tilbyde AI-assistenter nogle af sine egne operationer — for eksempel at vise eller oprette sine poster. De vises i `list_extension_tools` kun, mens udvidelsen er installeret, aktiveret og licenseret, og kun for personer, hvis tilladelser dækker dem; når licensen udløber, eller udvidelsen deaktiveres, forsvinder dens operationer fra listen, og alle kald afvises. MCP-serveren kalder udvidelsen med din egen login, så udvidelsens tilladelseskontrol gælder præcis som i webappen, og intet, en assistent gør her, rækker ud over, hvad du selv kunne gøre.

- **Læseoperationer** køres med `call_extension_read`; **skrive-** og **destruktive** operationer med `call_extension_write`, som først viser en forhåndsvisning som ethvert skriveværktøj og registrerer hvert kald som en mutations-batch. Når udvidelsen skriver til kort eller andre kernedata under kaldet, angiver dens egen revisionspost den batch (`via_batch_id`).
- **Destruktive operationer** — dem, der fjerner eller overskriver poster — afvises, medmindre operatøren sætter `MCP_ALLOW_EXTENSION_DESTRUCTIVE=true`.
- **Kan ikke fortrydes med `rollback_batch`.** En udvidelse gemmer sine poster i sine egne tabeller; fortryd et gennemført kald i selve udvidelsen.
- **Konfiguration tilbydes aldrig.** Udvidelsens indstillinger, legitimationsoplysninger, forbindelsestest og demodata bliver i webappen, og det samme gør fildownloads.

### Forespørgsler på kort med flere led { #multi-hop-card-queries }

`query_cards` besvarer i ét kald et spørgsmål, der kæder relationer sammen — «Organisationer, der bruger en Applikation med livscyklus Aktiv, som berøres af et Initiativ med status On Track» — og `save_inventory_view` gemmer den samme forespørgsel som en gemt inventarvisning. Visningen gemmer forespørgslen, ikke dens resultater: Inventaret kører den igen, hver gang nogen åbner visningen, så listen altid er opdateret.

En forespørgsel er et lille JSON-objekt, der består **udelukkende af nøgler** — nøgler til korttype, relationstype, felt og valgmulighed, som `list_card_types` og `get_relation_types` returnerer dem; kort-id'er kun under `where.cards` og tag-id'er kun under `where.tags`; aldrig etiketter:

```text
CardQuery = { type, where?, related?: [Hop] }
Hop       = { relation: "<relation type key>" | "<key>__out" | "<key>__in",
              type, where?, negate?: true|false, related?: [Hop] }
Where     = { lifecycle_phase?: [plan | phaseIn | active | phaseOut | endOfLife | none],
              subtype?: [subtype key],
              approval_status?: [status],
              data_quality_band?: [complete | partial | minimal],
              eol_status?: [eol | approaching | supported | unknown | __empty__],
              attributes?: { field key: [option key | "true" | "false" | text | "__empty__"] },
              tags?: [tag id],
              cards?: [card id],
              include_descendants?: true|false }
```

Forespørgsler kan også **stables**, så én visning kombinerer flere komplette forespørgsler:

```text
Query = CardQuery | { all_of: [CardQuery, …] } | { any_of: [Group, …] }
Group = CardQuery | { all_of: [CardQuery, …] }
```

- `all_of` (**OG**): Et kort vises kun, når det matcher alle forespørgsler på listen. Alle dens forespørgsler starter fra samme korttype (ellers `all_of_type_mismatch`), og der skal være mindst to (`all_of_needs_two`).
- `any_of` (**ELLER**): Et kort vises, når det matcher en af grupperne, hver en almindelig forespørgsel eller et `all_of`. Der skal være mindst to grupper (`any_of_needs_two`). Grupperne kan starte fra forskellige korttyper, så **én visning kan liste flere korttyper**; en sådan visning åbner på dem alle, og gitteret viser de kolonner, de har til fælles.
- Et `any_of` kan ikke ligge inde i et andet `any_of` eller et `all_of`, og et `all_of` rummer kun almindelige forespørgsler (`invalid_query`).
- Forespørgslerne i et `all_of` mødes kun ved startkortet: »bruger en IT-komponent under udfasning« OG »er berørt af et initiativ« kan være to forskellige relaterede kort. For at stille to krav til **det samme** relaterede kort skal du lægge begge led på én linje, side om side under den.

- Et led matcher, når **et vilkårligt** relateret kort af den type opfylder sit `where` (og sine egne indlejrede led). `negate: true` gør det til «har **intet** sådant kort».
- Led side om side på samme niveau skal alle matche (OG); værdierne i én liste er alternativer (ELLER).
- `<key>__out` og `<key>__in` vælger en side af en relationstype, der forbinder en korttype med sig selv (kortet er kilden eller målet). Ellers er den almindelige nøgle nok.
- `data_quality_band` matcher et korts datakvalitetsscore efter bånd, som filteret Datakvalitet i inventaret: `complete` (80 og derover), `partial` (fra og med 40 til, men ikke med, 80) eller `minimal` (under 40). Enhver anden værdi afvises med `unknown_band`.
- `eol_status` matcher et korts End-of-Life-status, som inventarets kolonne End of life viser den, beregnet ud fra endoflife.date eller et brugerdefineret EOL-produkt: `eol`, `approaching`, `supported`, `unknown` eller `__empty__` for et kort uden EOL-link og uden manuelt End of Life. Enhver anden værdi afvises med `unknown_eol_status`, og en korttype, der ikke sporer End of Life, med `eol_not_tracked`. En sådan betingelse kræver tilladelsen til at se EOL-data: Lagring, forhåndsvisning og åbning af en visning, der indeholder en, afvises uden den (`eol_view_required`), ligesom kørsel af forespørgslen.
- `tags` tager tag-id'er fra `list_tag_groups`, grupperet efter taggruppe: Et kort skal bære mindst ét af de anførte tags fra **hver** nævnt gruppe (alternativer inden for en gruppe, OG på tværs af grupper). Et tag, hvis gruppe ikke gælder for ledets korttype, afvises med `tag_not_for_type`; et ukendt id med `unknown_tag`.
- `cards` fastlåser den node til de anførte kort (alternativer): tag deres id'er fra `search_cards` eller `resolve_card_refs`. Hvert skal være et kort af nodens egen type. Kørsel af en forespørgsel kontrollerer ikke valgene: et id, der ikke navngiver noget kort, et kort af en anden type eller et kort, brugeren ikke må læse, matcher blot ingenting. Gemning af en visning kontrollerer dem og afviser et sådant valg med `unknown_card`. Et arkiveret kort matcher ingenting i et led. `include_descendants: true` udvider hvert valg til alle kort under det via forælderlinket (underkapabiliteter, underordnede organisationer); sat uden `cards` afvises det med `descendants_without_cards`, og på en korttype uden hierarki med `descendants_without_hierarchy`. Et kort- eller tag-id andre steder i forespørgslen afvises med `query_holds_an_id`.
- Relaterede kort tæller kun med, når de er aktive, og brugeren må læse dem: Et kort, brugeren ikke kan se, bryder kæden, præcis som i webgrænsefladen. Når en visning gemmes, kan en skriver ikke fastlåse et kort, der er skjult for vedkommende (`unknown_card`); en samarbejdspartner, der redigerer en visning delt med vedkommende, beholder de valg, den allerede rummer, også dem vedkommende ikke kan læse. En læser, der åbner en visning, hvis valg inkluderer et kort skjult for vedkommende, afvises ikke — de skjulte valg matcher blot ingenting.

Eksempel — Organisationer, der bruger en aktiv Applikation, som berøres af et Initiativ med status *On Track*:

```json
{
  "type": "Organization",
  "related": [
    {
      "relation": "relOrgToApp",
      "type": "Application",
      "where": { "lifecycle_phase": ["active"] },
      "related": [
        {
          "relation": "relInitiativeToApp",
          "type": "Initiative",
          "where": { "attributes": { "initiativeStatus": ["onTrack"] } }
        }
      ]
    }
  ]
}
```

Eksempel — aktive applikationer på aldrende teknologi, som et initiativ berører, **eller** de organisationer, der bruger en applikation (en visning, der lister to korttyper):

```json
{
  "any_of": [
    {
      "all_of": [
        {
          "type": "Application",
          "where": { "lifecycle_phase": ["active"] },
          "related": [
            {
              "relation": "relAppToITC",
              "type": "ITComponent",
              "where": { "lifecycle_phase": ["phaseOut", "endOfLife"] }
            }
          ]
        },
        {
          "type": "Application",
          "related": [{ "relation": "relInitiativeToApp", "type": "Initiative" }]
        }
      ]
    },
    {
      "type": "Organization",
      "related": [{ "relation": "relOrgToApp", "type": "Application" }]
    }
  ]
}
```

I inventaret viser en visning, der er gemt på denne måde, sin kæde som en læsbar sti over gitteret med en note om, at den er oprettet via MCP. Dens forespørgsel kan ændres i inventaret (blyanten på stistrimlen) eller via `save_inventory_view` (angiv visningens id fra `list_inventory_views` som `view_id`; opdateringen erstatter navn og forespørgsel, ændrer synlighed og kolonner kun når de angives, og bevarer den gruppering og det layout, der er sat i webgrænsefladen — medmindre den nye forespørgsel starter fra andre korttyper, hvilket nulstiller visningens filtre og gruppering, da de hørte til de gamle typer; en visning, du ikke kan redigere, afvises med `view_not_found` eller `view_not_editable`; en ændring af synlighed, som du ikke må foretage (kun ejeren kan ændre den, og offentlig eller delt kræver `bookmarks.share`), afvises med `visibility_not_allowed`); i webgrænsefladen kan dens ejer også omdøbe den, ændre dens deling og OData-indstilling, justere kolonnelayoutet eller slette den.

En visnings `columns` kan også indeholde **matchende kolonner**, `via:<line>:<hop path>`: en kolonne, der pr. række viser kortene på ét trin i forespørgslen, som fik rækken til at matche (for »Organisationer, der bruger en applikation, der bruger en IT-komponent ved livets afslutning«: hvilke applikationer og hvilke IT-komponenter). `line` er linjens nulbaserede position blandt alle forespørgslens linjer i rækkefølge (en simpel forespørgsel er linje 0; linjerne i et `all_of`, og i hver `any_of`-gruppe efter tur, nummereres fortløbende), og `hop path` er de punktforbundne nulbaserede indekser i `related` fra linjens første kort ned til trinnet: `via:0:0` er første led i første linje, `via:0:0.1` det andet led under det, `via:2:0` første led i tredje linje. Det første kort i en linje og et trin bag »har ingen« (`negate`) har ingen. Matchene vises kun i webgrænsefladen: intet MCP-værktøj læser dem endnu. Opdateres en visnings `query` uden at sende `columns`, bevares dens gemte `via:`-nøgler som de er, så send `columns`, når trinnene ændres.

Begrænsninger:

- Højst **6 forespørgsler** i en stak (`too_many_lines`); forespørgslerne i et `all_of` deler én starttype for kort, mens grupperne i et `any_of` kan liste flere.
- Højst **3 niveauer** af `related` i hver forespørgsel, højst 10 led side om side på ét niveau og højst **12 led i hele forespørgslen** (side om side, indlejrede og over alle forespørgslerne i en stak tilsammen). En længere forespørgsel afvises med `too_many_hops`.
- Højst **50** valgte kort pr. betingelse.
- En tekstattribut matcher sin værdi **præcist** — der er ingen delvis eller store/små-bogstavs-uafhængig matchning.
- **`rollback_batch` kan ikke fortryde en gemt visning.** Når en visning gemmes, registreres en mutationsbatch, men der udsendes ingen hændelse, som tilbagerulningen kan vende; slet en uønsket visning fra inventarets Gemte visninger i stedet.

### Artefakt-upload

En delmængde af skriveværktøjerne (`create_cards_bulk`, `upsert_relations_bulk`, `create_diagram`, `import_bpmn`) lader en AI-agent omdanne artefakter til strukturerede EA-data. Agenten læser kildefilen fra sin egen kontekst (multimodal vision, filvedhæftninger), uddrager strukturerede rækker og kalder disse værktøjer. MCP-serveren selv parser aldrig filer — den forventer allerede-struktureret input.

Typisk arbejdsproces, når en bruger deler et regneark med AI-agenten:

1. Agenten kalder `list_card_types` og `get_relation_types` for at forstå metamodellen.
2. Agenten parser regnearket (i sin egen kontekst, ikke i MCP) og bygger række-dicts.
3. Agenten kalder `create_cards_bulk(cards=…, dry_run=True)` og viser forhåndsvisningen til brugeren.
4. Brugeren bekræfter; agenten kalder igen med `dry_run=False` for at committe.
5. Hvis relationskolonner er til stede, kalder agenten derefter `upsert_relations_bulk` med den samme dry-run/bekræft-cyklus.

Et BPMN-diagram gennemgår den samme godkendelsesproces som et, der er tegnet i web-UI'et, ét eksplicit trin ad gangen:

1. `import_bpmn` gemmer diagrammet som en **kladde** og returnerer et link til den. Intet bliver publiceret.
2. For at knytte trinnene til kort læser agenten trin-id'erne med `get_process_flow_elements` og sætter linkene med `link_process_flow_elements` (som altid først som tørkørsel). `import_bpmn` selv tager ingen links.
3. Brugeren gennemgår kladden. For at ændre den læser agenten den med `get_process_flow_version`, redigerer XML'en og kalder `import_bpmn` igen med `draft_version_id`, som opdaterer den samme kladde i stedet for at oprette en ny. Linkene på hvert trin, hvis element-id den nye XML bevarer, bliver stående.
4. Når brugeren beder om det, indsender `submit_process_flow` kladden til godkendelse.
5. `approve_process_flow` publicerer den — kun for en bruger, der må godkende procesflows. Alle andre godkender den i web-UI'et fra kortets underfane **Procesflow → Kladder**.

### Skriveværktøjs-rettesnore

Forsvar i dybden ovenpå dry-run, så en LLM-fejltagelse ikke kan forårsage massiv skade:

- **Per-kald-størrelsesgrænser.** MCP-skriveværktøjerne håndhæver en meget mindre grænse end de underliggende Excel-importør-endpoints: 200 rækker for `create_cards_bulk`, 500 operationer for `upsert_relations_bulk`, 200 rækker for hvert PPM-skriveværktøj. Stort nok til enhver realistisk enkelt artefakt-upload, lille nok til, at en dry-run-forhåndsvisning stadig kan gennemses.
- **Ingen relationssletning som standard.** `upsert_relations_bulk` afviser `action: "delete"`-operationer — for at fjerne relationer, brug web-UI'et, hvor handlingen registreres under brugerens identitet. Operatører kan tilvælge ved at indstille `MCP_ALLOW_RELATION_DELETE=true`.
- **Ingen destruktive udvidelsesoperationer som standard.** `call_extension_write` afviser de operationer, en udvidelse markerer som destruktive. Operatører kan tillade dem ved at sætte `MCP_ALLOW_EXTENSION_DESTRUCTIVE=true`.
- **Kill switch.** `MCP_WRITES_ENABLED=false` slår alle 37 skriveværktøjer fra uden at re-deploye kode. De 52 læseværktøjer fortsætter med at virke.
- **Logo-hentning sker kun fra tilladte værter.** De medfølgende ikonpakker kan ikke dække alle produkter hos en kunde, og en assistent kører ofte i en sandkasse uden adgang til nettet, så `set_card_logos` accepterer en `image_url`, som MCP-serveren henter. Kun `https`, kun værter fra `MCP_LOGO_FETCH_HOSTS`, kun offentlige adresser, højst to omdirigeringer (hver kontrolleret på ny), højst 1 MB læst som stream, og byte-strømmen skal bære en ægte PNG/JPEG/WebP/GIF-signatur. Hentningen sker i MCP-kanten, aldrig i backend'en, og billedet uploades derefter ad den almindelige vej — en URL valgt af en sprogmodel når aldrig den proces, der holder databasen. `MCP_LOGO_FETCH_ENABLED=false` slår det fra.
- **Audit origin-tag.** Hver backend-anmodning fra MCP-serveren bærer en `X-Turbo-EA-Origin: mcp`-header. Hændelser udsendt fra disse anmodninger er tagget `origin: "mcp"` i revisions-log-payloaden, så admins kan filtrere MCP-drevne skrivninger ud af tidslinjen adskilt fra web-UI-handlinger.
- **Id'er kontrolleres først.** Et værktøj, der tager id'et på et kort, en risiko, en beslutning, et diagram, en visning eller en batch, afviser en værdi, der ikke er et UUID, med `invalid_id` (logoværktøjerne med `invalid_card_id`), før det kontakter Turbo EA.
- **Mutations-batches.** Hvert MCP-skrivekald — både forhåndsvisningen og commit'en — er én mutations-batch i auditloggen, åbnet før noget skrives; hver hændelse udsendt under kaldet stemples med batch-id'et, og hvert skriveværktøj returnerer dette `batch_id`. Admins (eller værktøjet `get_change_history`) kan rekonstruere den fulde per-hændelses-diff for en commit fra ét id, og `rollback_batch` kan tilbagerulle den — herunder sletning af et diagram, som `create_diagram` har oprettet, medmindre nogen har publiceret det siden. En diagramopdatering rapporteres som ikke reversibel, fordi det tidligere lærred ikke gemmes. En kommentar på en beslutning eller en SoAW er heller ikke reversibel: den kan allerede være læst, så den slettes i stedet fra diskussionen. Det er procesflow-trinnene heller ikke: `rollback_batch` rapporterer en indsendelse eller en godkendelse som ikke reversibel og ændrer intet — en godkender afviser en afventende revision, og en publiceret trækkes tilbage, begge dele i web-UI'et. En kladde gemt af `import_bpmn` er ikke reversibel, fordi den ikke registrerer nogen hændelse; den slettes fra underfanen Kladder. Trinlinks sat af `link_process_flow_elements` registrerer heller ingen hændelse; sæt dem igen for at ændre dem. PPM-rækker kan heller ikke fortrydes: det, PPM-værktøjerne gemmer, kan ikke fortrydes med `rollback_batch`; gem de gamle værdier igen, eller slet en række i webappen. PPM-værktøjerne afviser desuden ethvert kald, mens PPM-modulet er slået fra. Commits over `MCP_BATCH_CONFIRMATION_THRESHOLD` rækker skal sende den engangs-`confirm_token` tilbage, som den forudgående dry-run returnerede. Backenden kontrollerer den, når commit-batchen åbnes, før noget skrives: den skal stamme fra en dry-run af samme værktøj, af samme bruger, for under 15 minutter siden, og den godkender én enkelt commit. Et `start_ai_translation`-token er desuden bundet til sprog, `mode` og `include_manual` i sin forhåndsvisning, så en forhåndsvisning af ét sprog ikke kan starte et job på et andet. Alle bulk-skriveværktøjer følger denne cyklus med forhåndsvisning og bekræftelse: `create_cards_bulk`, `update_cards_bulk`, `archive_cards`, `upsert_relations_bulk`, `assign_stakeholders`, `create_risks`, `update_risks`, `set_card_logos`, `clear_card_logos`, `set_card_tags`, `create_tag_groups`, `link_process_flow_elements`, `save_ppm_work_packages`, `save_ppm_tasks`, `save_ppm_status_reports`, `save_ppm_risks`, `set_ppm_dependencies` og `start_ai_translation` (talt i de tekststrenge, jobbet ville sende). `submit_translations` er den ene undtagelse: dets batch registreres som alle andre, men det kræver intet token, uanset størrelse. Tags, `set_card_tags` sætter på eller tager af kort, fortrydes som enhver anden kortændring, men de taggrupper og tags, `create_tag_groups` opretter, er administrationsposter og ikke kortændringer: Slet dem under **Admin → Tags**. Et kald til en udvidelse med `call_extension_write` kan heller ikke fortrydes: Udvidelsen gemmer sine poster i sine egne tabeller, så fortryd det i udvidelsen.
- **Ingen endelig sletning.** Værktøjssættet udelader bevidst permanent sletning af kort. `archive_cards` og `transition_card_lifecycle` kan arkivere et kort, men arkivering er en blød sletning, der kan fortrydes (gendannelsesvindue på 30 dage), og begge værktøjer viser først en forhåndsvisning. Tilføjelse af et værktøj, der udfører en uomgørlig ændring (hård sletning, tvungen oprydning), ville kræve en udtrykkelig designgennemgang.

Rettesnor-miljøvariablerne på MCP-containeren læses én gang, når den starter. Med Docker Compose skal du sætte dem i `.env` og genskabe containeren med `docker compose --profile mcp up -d`. Med Helm-chartet skal du sætte `mcp.writesEnabled`, `mcp.allowExtensionDestructive` og `mcp.logoFetch` i values, eller en hvilken som helst anden variabel i tabellen via `mcp.extraEnv`, og køre `helm upgrade`.

| Variabel | Standard | Effekt |
|----------|---------|--------|
| `MCP_WRITES_ENABLED` | `true` | Hovedkontakt for skriveværktøjer. `false` → skrivebeskyttet MCP. |
| `MCP_MAX_CARDS_PER_CALL` | `200` | Hård grænse for rækker i `create_cards_bulk` / `update_cards_bulk`, operationer i `set_card_tags` og grupper plus tags i `create_tag_groups` pr. anmodning. |
| `MCP_MAX_RELATIONS_PER_CALL` | `500` | Hård grænse på `upsert_relations_bulk`-operationer pr. anmodning. |
| `MCP_MAX_LOGOS_PER_CALL` | `50` | Hard cap on `set_card_logos` rows per request. Lower than the card cap because each logo is its own upload and carries image bytes. |
| `MCP_MAX_TRANSLATIONS_PER_CALL` | `2000` | Fast øvre grænse for de tekststrenge, et enkelt `submit_translations`-kald sender til et brugerdefineret sprog (backenden accepterer højst 10 000 pr. skrivning). |
| `MCP_MAX_PPM_ROWS_PER_CALL` | `200` | Fast øvre grænse for elementerne i ét kald til `save_ppm_work_packages`, `save_ppm_tasks`, `save_ppm_status_reports` eller `save_ppm_risks` og for de links, som ét kald til `set_ppm_dependencies` tilføjer plus fjerner. |
| `MCP_ALLOW_RELATION_DELETE` | `false` | Når `true`, accepterer `upsert_relations_bulk` `action: "delete"`-operationer. |
| `MCP_ALLOW_EXTENSION_DESTRUCTIVE` | `false` | Når `true`, kører `call_extension_write` de operationer, en installeret udvidelse markerer som destruktive. |
| `MCP_LOGO_FETCH_ENABLED` | `true` | Når `true`, kan `set_card_logos` tage en `image_url`: MCP-serveren henter billedet og uploader det ad den almindelige vej, så alle kontroller af rettigheder, størrelse og format stadig gælder. Sæt `false` for helt at afvise URL-vejen — ikon-slugs og indsatte bytes virker fortsat. |
| `MCP_LOGO_FETCH_HOSTS` | *(built-in)* | Kommaseparerede værter, som et logo må hentes fra, med nøjagtigt match. Standard: `raw.githubusercontent.com`, `cdn.jsdelivr.net`, `cdn.simpleicons.org`, `upload.wikimedia.org` — offentlig ikon-hosting, hvor forespørgslen indeholder et filnavn og intet om dit landskab. En domæne-til-logo-tjeneste kan tilføjes, men så får den at vide, hvilke leverandører du bruger. |
| `MCP_BATCH_CONFIRMATION_THRESHOLD` | `20` | Commits, der berører flere rækker end dette, kræver `confirm_token` fra en forudgående dry-run (undtagen `submit_translations`). Backenden anvender sin egen grænse på 20 rækker uanset denne værdi, så værdien kan kun sænke grænsen, aldrig hæve den. |
| `MCP_REQUIRE_DRYRUN_FIRST` | `true` | Ved `true` afviser MCP-serveren en commit over tærsklen uden `confirm_token` med en forklarende fejl, før backenden kaldes. `false` slår kun denne tidlige fejl fra: backenden kræver stadig tokenet ved hver commit over 20 rækker. |

### Ressourcer

| URI | Beskrivelse |
|-----|-------------|
| `turbo-ea://types` | Alle korttyper i metamodellen |
| `turbo-ea://relation-types` | Alle relationstyper |
| `turbo-ea://dashboard` | Dashboard-KPI'er og oversigtsstatistik |

### Guidede prompts

| Prompt | Beskrivelse |
|--------|-------------|
| `analyze_landscape` | Flertrinsanalyse: dashboard-oversigt, typer, relationer |
| `find_card` | Søg efter et kort efter navn, få detaljer og relationer |
| `explore_dependencies` | Kortlæg, hvad et kort afhænger af, og hvad der afhænger af det |

---

## Tilladelser

| Rolle | Adgang |
|------|--------|
| **Admin** | Konfigurer MCP-indstillinger (`admin.mcp`-tilladelse). Fuld læse + skrive gennem MCP. |
| **Alle autentificerede brugere** | Læseadgang styres af deres eksisterende RBAC. Skriveværktøjer kræver de matchende backend-tilladelser — `inventory.create` / `inventory.edit` / `inventory.archive` (kort), `relations.manage` (relationer), `diagrams.manage` (diagrammer), `bpm.edit` (BPMN-kladder, deres trinlinks og indsendelse af dem), `bpm.approve_flows` (godkendelse af et procesflow), `risks.manage` (risikoregister), `comments.create` (kommentarer), `stakeholders.manage` (interessenter), `tags.manage` (taggrupper og tags samt tagging af ethvert kort — tagging af et kort, du må redigere, kræver ikke mere), `soaw.create` (SoAW), `adr.manage` / `adr.sign` (ADR'er), `adr.comment` / `soaw.comment` (diskussion af beslutninger og SoAW'er), `bookmarks.manage` / `bookmarks.share` (gemte inventarvisninger), `ppm.view` / `ppm.manage` (læsning / ændring af projektplaner, statusrapporter, projektrisici og opgavekommentarer, når PPM-modulet er slået til); en udvidelsesoperation kræver den tilladelse, udvidelsen erklærer for den. |

Tilladelsen `admin.mcp` styrer, hvem der kan administrere MCP-indstillinger. Den er kun tilgængelig for Admin-rollen som standard. Brugerdefinerede roller kan tildeles denne tilladelse gennem Roller-administrationssiden.

Dataadgang gennem MCP — læse eller skrive — følger den samme RBAC-model som web-UI'et. Hvis en bruger ikke kan oprette kort i lager-UI'et, kan de heller ikke oprette dem gennem MCP; der er ingen separate MCP-specifikke datatilladelser.

---

## Sikkerhed

- **SSO-delegeret autentificering**: Brugere autentificerer sig via deres virksomheds SSO-udbyder. MCP-serveren ser eller gemmer aldrig adgangskoder.
- **OAuth 2.1 med PKCE**: Autentificeringsflowet bruger Proof Key for Code Exchange (S256) for at forhindre autorisationskode-aflytning.
- **Godkendelse ved hvert login**: Intet AI-værktøj forbindes, før personen klikker på **Tillad** på en Turbo EA-side, der viser værktøjets navn og den adresse, der får adgang. Ethvert værktøj kan registrere sig hos MCP-serveren under et hvilket som helst navn, så navnet beviser intet: kontrollér adressen, og tillad kun en forbindelse, du selv har startet. Godkendelsen gælder kun i den browser, der gav den, så et login startet af en anden kan ikke fuldføres med din konto, og siden kan ikke indlejres på et andet websted.
- **Per-bruger RBAC**: Hver MCP-forespørgsel — læse eller skrive — kører med den autentificerede brugers tilladelser. Ingen delte servicekonti.
- **Dry-run som standard på skrivninger**: Skriveværktøjer har som standard en valider-og-tilbageruk-forhåndsvisning. AI-værktøjet skal eksplicit kalde igen med `dry_run=false`, før noget persisteres, og hver ændring revideres under brugerens identitet.
- **Hver post siger, at den kom via MCP**: hvert kort, diagram, risiko, beslutning, SoAW, kommentar og BPM-flowversion, en agent opretter, bærer `created_via: mcp` ved siden af den person, der kørte agenten, og en agents senere redigering sætter `updated_via: mcp`. Webgrænsefladen viser det som en **MCP**-chip på posten, og Lagerets filter **Oprindelse** viser alt, en agent har oprettet.
- **Filer åbnes kun i MCP-containeren**: MCP-serveren accepterer ikke PDF'er, Excel-filer eller andre dokumenter fra et AI-værktøj; det kaldende værktøj parser sine egne artefakter og sender strukturerede rækker. Det eneste sted, hvor et dokument åbnes, er [læsning af filer, der allerede er uploadet til Turbo EA](#reading-uploaded-files), og det sker i MCP-containeren, som ikke har nogen databaseforbindelse: backend gemmer og leverer uploads uden nogensinde at åbne dem. Hvert dokument åbnes i en separat, kortlivet proces i MCP-containeren, som ikke har nogen af serverens hemmeligheder eller indstillinger, stoppes efter 30 sekunder og højst må bruge 512 MB hukommelse. Arkiver, der pakkes ud til mere end 256 MB, og XML-entitetsekspansion afvises.
- **Token-rotation**: Adgangstokens udløber efter 1 time og fornyes automatisk. Opdateringstokenet erstattes ved hver fornyelse; hvis et allerede erstattet opdateringstoken fremvises igen — tegn på et kopieret token — slutter forbindelsen med det samme, og hændelsen registreres i sikkerheds- og administrationsloggen. Autorisationskoder kan kun bruges én gang og udløber efter 10 minutter.
- **Ingen tokens i databasen**: Backend gemmer én række pr. forbindelse med en fornyelsestæller, aldrig et token eller en hash af et. Et opdateringstoken accepteres kun gennem denne instans' egen MCP-server.
- **Forbindelser kan tilbagekaldes**: En administrator kan afslutte enhver forbindelse fra tabellen [Aktive forbindelser](#active-connections); en deaktiveret eller udløbet konto kan ikke fornye sine forbindelser, og dens adgangstokens holder straks op med at virke.
- **Kun intern port**: MCP-containeren eksponerer port 8001 kun på det interne Docker-netværk. Al ekstern adgang går gennem Nginx reverse proxy.

### Hvor længe en forbindelse varer { #connection-lifetime }

En forbindelse bliver ved med at virke uden nyt login, så længe den bruges mindst én gang hver 30. dag (`MCP_SESSION_IDLE_DAYS`), op til 180 dage efter det login, der oprettede den (`MCP_SESSION_MAX_DAYS`). Den overlever genstarter og opgraderinger af MCP-containeren. Den slutter:

- efter 30 dage uden brug eller 180 dage efter login, alt efter hvad der indtræffer først;
- med det samme, når den tilbagekaldes i tabellen Aktive forbindelser;
- med det samme, når personens konto deaktiveres eller udløber;
- med det samme, når personens adgangskode eller loginmetode ændres;
- når et opdateringstoken, der allerede er erstattet, fremvises igen;
- når instansens `SECRET_KEY` ændres.

Når MCP slås fra, afsluttes en forbindelse ikke, men de 30 og 180 dage løber videre, mens den er på pause. Se [Sådan slås MCP fra](#switching-mcp-off).

---

## Fejlfinding

| Problem | Løsning |
|-------|----------|
| MCP-kontakten er deaktiveret i indstillinger | SSO skal konfigureres først. Gå til fanebladet Indstillinger > Autentificering og opsæt en SSO-udbyder. |
| Et AI-værktøj, eller den side det åbner i browseren, siger, at MCP er slået fra, eller at forbindelsen er sat på pause | En administrator har slået MCP fra, eller kontakten er aldrig blevet slået til. Gå til **Indstillinger > AI**, slå den til, og klik på **Gem**; eksisterende forbindelser genoptages uden nyt login. Efter en opgradering til 2.250.0 eller nyere, se [Opgradering til 2.250.0](#mcp-switch-upgrade). |
| "host not found" i Nginx-logs | MCP-tjenesten kører ikke. Start den med `docker compose --profile mcp up -d`. Nginx-konfigurationen håndterer dette elegant (502-svar, intet nedbrud). |
| OAuth-callback fejler | Bekræft, at du har tilføjet `https://your-domain.example.com/mcp/oauth/callback` som en redirect-URI i din SSO-app-registrering. |
| Browseren viser *Dette login kan ikke fortsætte* (startet i en anden browser, ikke godkendt eller udløbet) | Browseren blokerer cookies for Turbo EA-adressen, login blev fuldført i en anden browser eller profil end den, der viste godkendelsessiden, eller det tog mere end 10 minutter. Start forbindelsen igen fra AI-værktøjet, og fuldfør den i den samme browser. Hvis du ikke selv har startet den, så luk siden. |
| AI-værktøjet kan ikke oprette forbindelse | Tjek, at `MCP_PUBLIC_URL` matcher den URL, der er tilgængelig fra brugerens maskine. Sørg for, at HTTPS virker. |
| Links, som et AI-værktøj returnerer, åbner `http://localhost:8920` | MCP-containeren kender ikke den adresse, brugerne når appen på. Sæt `TURBO_EA_PUBLIC_URL` (eller `MCP_PUBLIC_URL`, hvis vært den falder tilbage til) til den offentlige URL, og genstart MCP-containeren. |
| Et værktøjskald fejler med `Unknown argument(s): …` | AI-værktøjet sendte en parameter, som værktøjet ikke tager; fejlen lister de gyldige, og intet blev udført. Til trinlinks på et procesflow skal du bruge `link_process_flow_elements` i stedet for `import_bpmn`. |
| Brugeren får tomme resultater | MCP respekterer RBAC-tilladelser. Hvis en bruger har begrænset adgang, vil de kun se de kort, deres rolle tillader. |
| Forbindelsen afbrydes efter 1 time | MCP-containeren har ingen `SECRET_KEY` eller en anden end backendens, så der blev ikke udstedt noget opdateringstoken (MCP-loggen advarer om det). Sæt den til backendens værdi, genstart MCP-containeren, og forbind igen én gang. |
| En forbindelse oprettet før 2.219.0 holdt op med at virke efter opgraderingen | Indtil 2.219.0 blev forbindelser opbevaret i MCP-serverens hukommelse. Forbind hvert AI-værktøj igen én gang (i Copilot Studio: opret forbindelsen igen); herefter overlever forbindelser genstarter og opgraderinger. |
| Et AI-værktøj skal logge ind igen, selvom det virkede før | Forbindelsen er afsluttet: ubrugt i mere end `MCP_SESSION_IDLE_DAYS`, ældre end `MCP_SESSION_MAX_DAYS`, tilbagekaldt, kontoen deaktiveret eller et genbrugt opdateringstoken. Sikkerheds- og administrationsloggen viser *AI-værktøjsforbindelse tilbagekaldt* eller *Genbrugt MCP-opdateringstoken* i de sidste tilfælde. Log ind igen fra AI-værktøjet. |
| `400` med *Invalid HTTP request received* fra MCP-endpoints bag en login-proxy (for eksempel Azure App Service-godkendelse) | Proxyen tilføjer store token-headere og cookies til hver anmodning, mere end MCP-serveren accepterede. Opgrader til 2.217.1 eller nyere. |
| `400` med *Invalid HTTP request received* fra MCP-endpoints bag en login-proxy (for eksempel Azure App Service-godkendelse) | Proxyen tilføjer store token-headere og cookies til hver anmodning, mere end MCP-serveren accepterede. Opgrader til 2.217.1 eller nyere. |
| Copilot Studio melder "Connection creation failed" | Copilot Studio kalder fra Microsofts cloud. Tjek, at `https://your-domain.example.com/mcp` kan nås fra internettet med et offentligt betroet certifikat, og at `MCP_PUBLIC_URL` er netop den offentlige adresse. Nginx-loggen under et forsøg viser den sidste forespørgsel, der nåede frem; når der slet ingen kommer, kan instansen ikke nås. |
| Et Copilot Studio-værktøj holdt op med at virke efter opgradering til 2.175.2 | Værktøjer oprettet før 2.175.2 har et klient-id, der ikke overlevede en genstart. Slet værktøjet, og tilføj det igen én gang; det nye id overlever senere genstarter. |
| MCP-forbindelser fejler med `421 Misdirected Request`, og MCP-loggen viser `Invalid Host header` | En proxy foran Turbo EA videresender et andet værtsnavn end det offentlige. Tilføj navnet fra loglinjen til `MCP_ALLOWED_HOSTS`, og genstart MCP-containeren; se [Bag en proxy, der ændrer værtsnavnet](#proxy-host-name). |
