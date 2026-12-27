# Brugere og roller

![Bruger- og rolleadministration](../assets/img/da/21_admin_users.png)

Siden **Brugere og roller** har to faneblade: **Brugere** (administrer konti) og **Roller** (administrer tilladelser).

#### Brugertabel

Brugerlisten er et **AG Grid** (samme Quartz-layout som bruges på siden [Lager](../guide/inventory.md)) med en sidebar med ændringsbar bredde til venstre. De viste kolonner er:

| Kolonne | Beskrivelse |
|--------|-------------|
| **Navn** | Brugerens visningsnavn |
| **E-mail** | E-mailadresse (bruges til login) |
| **Rolle** | Tildelt rolle (kan vælges inline via dropdown) |
| **Auth** | Autentificeringsmetode: "Local", "SSO", "SSO + Password" eller "Pending Setup" |
| **Sidste login** | Dato og tidspunkt for brugerens seneste login eller seneste brug af en logget ind-session (en session, der er åben i browseren, fornyer sig selv hvert par minutter). Viser "—", hvis brugeren aldrig har logget ind. |
| **Status** | Aktiv eller Deaktiveret |
| **Handlinger** | Rediger, aktivér/deaktivér eller slet brugeren |

#### Filtersidebar

En to-faneblads-sidebar (**Filtre** og **Kolonner**) sidder til venstre for gittret:

- **Søg** — delstrengsmatch på tværs af navn og e-mail.
- **Rolle** — multi-select-chips med rollens farve, så du kan afgrænse til f.eks. "alle medlemmer + viewere".
- **Status** — Aktiv / Deaktiveret.
- **Auth-metode** — Local / SSO / SSO + Password / Pending Setup.
- **Kun afventende adgangskodeopsætning** — hurtig omskifter til at finde inviterede brugere, der endnu ikke har gennemført onboarding.
- Fanebladet **Kolonner** — vis/skjul individuelle kolonner.

Filtertilstand, synlige kolonner, kolonnebredder, sidebarens bredde og dens sammenklappede tilstand gemmes **pr. bruger** i `localStorage` under nøglen `turboea_usersAdmin` — de overlever logout og sidegenindlæsninger. **Nulstil** → **Nulstil bredder** under fanen **Kolonner** sætter alle kolonner tilbage til standardbredden, og en celle, hvis tekst er afskåret, viser hele teksten, når du holder musen over den.

#### Oprettelse af en bruger

1. Klik på knappen **Opret bruger** (øverst til højre). At sende en invitationsmail er blot én mulighed i dialogen — den primære handling er at oprette kontoen.
2. Udfyld formularen:
   - **Visningsnavn** (påkrævet): Brugerens fulde navn
   - **E-mail** (påkrævet): E-mailadressen, de vil bruge til at logge ind
   - **Adgangskode** (valgfrit): Lad feltet være tomt, så brugeren selv vælger sin adgangskode ved første login. Hvis SSO er aktiveret, kan en bruger uden adgangskode i stedet logge ind via deres SSO-udbyder
   - **Rolle**: Vælg den rolle, der skal tildeles (Admin, Member, Viewer eller en hvilken som helst brugerdefineret rolle). Rollen markeret som **Standard** på fanen **Roller** er forvalgt.
   - **Send invitationsmail**: Sæt flueben her for at sende en e-mailnotifikation til brugeren med login-instruktioner
3. Klik på **Opret bruger** for at oprette kontoen.

**Hvad der sker bag kulisserne:**
- En brugerkonto oprettes i systemet
- En SSO-invitationspost oprettes også, så hvis brugeren logger ind via SSO, modtager de automatisk den forhåndstildelte rolle
- Hvis der ikke er angivet en adgangskode (en konto med «Afventer opsætning»), genereres et engangslink til at angive adgangskode. Det er gyldigt i **7 dage**. Når du sætter flueben ved **Send invitationsmail**, leveres det som et link til at angive adgangskode; ellers angiver brugeren sin adgangskode ved første login via muligheden **Glemt adgangskode?** på loginsiden, som virker, selvom brugeren aldrig har haft en adgangskode

**Hvor længe et invitationslink virker:** syv dage. Det holder op med at virke tidligere, hvis kontoens e-mailadresse ændres, eller hvis kontoen skiftes til SSO, deaktiveres eller har passeret sin slutdato for adgang. Sendes invitationen igen fra brugerens række, eller bruges **Glemt adgangskode?** på loginsiden, oprettes et nyt link, og det forrige ophører. **Glemt adgangskode?** sender ikke noget til en SSO-konto, som ikke har en adgangskode at nulstille.

#### Redigering af en bruger

Klik på **redigeringsikonet** på enhver brugerrække for at åbne dialogen Rediger bruger. Du kan ændre:

- **Visningsnavn** og **E-mail**
- **Autentificeringsmetode** (synlig kun når SSO er aktiveret): Skift mellem "Local" og "SSO". Dette giver administratorer mulighed for at konvertere en eksisterende lokal konto til SSO eller omvendt. Når der skiftes til SSO, vil kontoen automatisk blive tilknyttet, når brugeren næste gang logger ind via deres SSO-udbyder
- **Adgangskode** (kun for lokale brugere): Indstil en ny adgangskode. Lad være tom for at beholde den nuværende adgangskode. En ny adgangskode logger brugeren ud overalt, og det gør en ændring af godkendelsesmetoden også (se [Hvor længe en session varer](operations.md#how-long-a-session-lasts))
- **Rolle**: Skift brugerens applikationsrolle

!!! note "Du kan ikke nedgradere eller deaktivere dig selv"
    På din egen række er rullelisten **Rolle** og knappen **Deaktivér** slået fra, og API'et afviser også begge ændringer. En administrator, der opgiver sin egen rolle, mister administrationsskærmene med samme klik, og kun en anden administrator kan give dem tilbage. Vil du træde tilbage, så bed en anden administrator om at ændre din rolle. Kan ingen længere logge ind som administrator, så følg [Gendan administratoradgang](operations.md#recovering-administrator-access).

#### Tilknytning af en eksisterende lokal konto til SSO

Hvis en bruger allerede har en lokal konto, og din organisation aktiverer SSO, vil brugeren se fejlen "A local account with this email already exists", når de forsøger at logge ind via SSO. For at løse dette:

1. Gå til **Admin > Brugere**
2. Klik på **redigeringsikonet** ud for brugeren
3. Skift **Autentificeringsmetoden** fra "Local" til "SSO"
4. Klik på **Gem ændringer**
5. Brugeren kan nu logge ind via SSO. Deres konto vil automatisk blive tilknyttet ved første SSO-login

En konto, der allerede er knyttet til en anden identitet hos udbyderen, afvises også. Se [Konti er knyttet til én identitet](sso.md#sso-account-link) for, hvordan tilknytningen nulstilles.

#### Bulk-handlinger

Brug række-checkboksene i brugergittret til at vælge flere brugere på én gang. En bulk-handlingsværktøjslinje vises over gittret med disse muligheder:

- **Skift rolle** — tildel en enkelt rolle til hver valgt bruger
- **Aktivér** / **Deaktivér** — vend `is_active` for udvælgelsen
- **Slet** — slet permanent de valgte brugere (kun deaktiverede brugere fjernes; aktive brugere i udvælgelsen springes over med en forklaring)

Vagten "sidste admin" gælder: bulk-rolleændringer, der ville efterlade nul aktive admins, afvises, og det samme gælder for deaktivering eller sletning af den sidste admin. Af samme grund springes din egen konto over ved bulk-rolleændringer og bulk-deaktivering.

Sletning af en bruger, enkeltvis eller i bulk, fjerner også brugeren fra alle kort, hvor vedkommende har en interessentrolle. Hver fjernelse registreres på kortets fane **Historik**, og kortets datakvalitetsscore genberegnes straks — et kort, hvis eneste indehaver af en [påkrævet interessentrolle](metamodel.md#required-stakeholder-roles) blev slettet, mangler derefter den rolle.

#### Import af brugere fra et regneark

1. Klik på knappen **Import** (øverst til højre). Guiden åbner med et træk-og-slip-område til `.xlsx`-filer.
2. Slip eller gennemse en Excel-fil. De forventede kolonner er:

   | Kolonne | Påkrævet | Beskrivelse |
   |--------|----------|-------------|
   | `email` | Ja | Bruges som brugerens identitet (uafhængig af store/små bogstaver). |
   | `display_name` | Ja | Brugerens fulde navn vist i hele appen. |
   | `role` | Nej | Rollenøgle (f.eks. `admin`, `member`, `viewer`). Standard er `viewer`, når den er tom. |
   | `password` | Nej | Kun lokale konti. Lad være tom, så inviterede brugere kan indstille deres egen adgangskode via invitationslinket. |
   | `locale` | Nej | UI-lokalitet (f.eks. `en`, `de`, `fr`). |
   | `is_active` | Nej | `TRUE` / `FALSE` — overstyrer det aktive flag på eksisterende brugere. |

3. Guiden validerer filen og viser en rapport: rækker, der skal oprettes, rækker, der skal opdateres (med en per-felt-diff), fejl, der blokerer importen, og advarsler, der ikke gør.
4. Hvis der er nye rækker, så slå **Send invitationsmails til nye brugere** til. Når den er slået til, modtager hver ny bruger en invitationsmail med et login- eller adgangskode-opsætningslink.
5. Klik på **Import** for at anvende. En statuslinje viser per-række-status; den endelige skærm viser oprettelser, opdateringer og fejl.

Den hurtigste måde at starte på er at klikke på **Eksport** først, redigere den resulterende `.xlsx` og genimportere den samme fil — guiden vil registrere eksisterende e-mails som opdateringer i stedet for oprettelser.

#### Eksport af brugerlisten

Klik på knappen **Eksport** (øverst til højre) for at downloade den aktuelt filtrerede brugerliste som en Excel-fil (`users_export_YYYY-MM-DD_HHMM.xlsx`). Eksporten respekterer alle filtre og søgetermer, der er angivet i sidebaren, så du kan afgrænse eksporten til en delmængde (f.eks. kun inviterede brugere eller kun én rolle).

#### Afventende invitationer

Under brugertabellen viser et afsnit **Afventende invitationer** alle invitationer, der endnu ikke er accepteret. Hver invitation viser e-mail, forhåndstildelt rolle og invitationsdato. Du kan tilbagekalde en invitation ved at klikke på sletteikonet.

#### Roller { #roles }

![Rolle- og tilladelsesadministration](../assets/img/da/39_admin_roles.png)

Fanebladet **Roller** giver mulighed for at administrere applikationsroller. Hver rolle definerer et sæt tilladelser, der styrer, hvad brugere med den rolle kan gøre. Standardroller:

| Rolle | Beskrivelse |
|------|-------------|
| **Admin** | Fuld adgang til alle funktioner og administration |
| **BPM Admin** | Alle BPM-tilladelser plus lageradgang, ingen admin-indstillinger |
| **Member** | Opret, rediger og administrer kort, relationer og kommentarer. Ingen admin-adgang |
| **Viewer** | Skrivebeskyttet adgang på tværs af alle områder |

Brugerdefinerede roller kan oprettes med granulær tilladelseskontrol over lager, relationer, interessenter, kommentarer, dokumenter, diagrammer, BPM, rapporter og mere.

Én rolle kan markeres som **standardrolle**. Alle nye konti starter på den: brugere, der registrerer sig eller logger ind første gang via SSO, brugere inviteret fra et korts fane **Interessenter**, og den forvalgte rolle i dialogen **Opret bruger**. En rolle med fuld administrativ adgang kan ikke være standardrollen.

**Kommentér arkitekturbeslutninger** (`adr.comment`) og **Kommentér SoAW-dokumenter** (`soaw.comment`) lader en rolle oprette, besvare, løse og genåbne tråde i diskussionen om en beslutning eller en Statement of Architecture Work. Begge er slået til for rollerne Admin, BPM Admin og Member og slået fra for Viewer; på en opgraderet installation har hver eksisterende rolle, der allerede kunne redigere eller underskrive disse dokumenter, fået dem. Et dokuments underskrivere kan altid kommentere det, uanset deres rolle. Se [Diskussion](../guide/grc.md#decision-discussion).

Nogle tilladelser virker sammen, fordi den ændring, de tillader, afgør, hvem der kan logge ind, hvad en rolle må, eller hvad et kort siger:

- **Indstillinger** (`admin.settings`): e-mailafsendelse (alt undtagen afsenderadressen), identitetsudbyderen og selvregistrering kræver også **Administrer brugere** (`admin.users`).
- **Import af arbejdsområde** (`admin.import_workspace`): roller importeres kun med `admin.roles`, tilladelser på korttyper og interessentroller kun med `admin.metamodel`, og nye brugere kun med `admin.users`; interessenttildelinger og webportaler kræver også deres egne tilladelser. Se [Overførsel af arbejdsområde](workspace-transfer.md#permissions).
- **Undersøgelser** (`surveys.manage`): at anvende et svar kræver også retten til at foretage ændringen på kortet.
- **PPM** (`ppm.view`, `ppm.manage`): et projekts budget og omkostninger kræver også retten til at se omkostningerne på dets kort (`costs.view` eller en interessentrolle, der viser dem).
- **Andre brugeres opgaver** (`admin.todos`): nødvendig for at få vist alles opgaver, i applikationen og via API'et.

**Vis som rolle…** i brugermenuen (`admin.impersonate`) viser applikationen, som en anden rolle ser den. En bruger med fuld administrativ adgang kan vælge enhver rolle undtagen Admin; alle andre kun en rolle uden tilladelser, som deres egen rolle mangler. Visningen slutter, så snart brugerens egen rolle ændres eller mister tilladelsen.

Tilladelsen **Administrer dashboards på startsiden** (`admin.dashboards`, som standard givet til Admin-rollen) lader en rolle tilpasse startsiden: redigere widgets og layout for alle dashboards, oprette, duplikere, skjule, omarrangere, nulstille og slette dashboards og vælge, hvilke roller der ser hvert enkelt. At se et dashboard kræver ingen særlig tilladelse — hver widget på det kræver stadig sin egen (for eksempel `reports.ea_dashboard` for diagrammerne i Oversigt). Se [Tilpasning af dashboards](../guide/dashboard.md#customizing-dashboards).

Tilladelser gælder for adresselinjen såvel som for menuen. En side, som en rolle ikke må åbne, viser meddelelsen **Adgang nægtet** med et link tilbage til dashboardet — uanset om den nås fra navigationen, et bogmærke eller et delt link. At skjule et menupunkt og at blokere siden er dermed altid den samme beslutning.
En rolles tilladelser gælder som standard for alle korttyper. En administrator kan indsnævre dem pr. korttype — tillade eller nægte **Vis**, **Opret**, **Rediger**, **Arkivér** og **Slet** — på fanen **Tilladelser** for korttypen i [Metamodellen](metamodel.md#permissions). At nægte **Vis** går videre: kort af den type forsvinder overalt for rollen, undtagen de kort, hvor dens brugere har en interessentrolle (se [Skjul en korttype for en rolle](metamodel.md#hiding-a-card-type-from-a-role)).

#### Deaktivering af en bruger

Klik på **omskifterikonet** i kolonnen Handlinger for at aktivere eller deaktivere en bruger. Deaktiverede brugere:

- Kan ikke logge ind og logges ud med det samme, AI-værktøjer inklusive
- Bevarer deres data (kort, kommentarer, historik) til revisionsformål
- Kan genaktiveres til enhver tid

#### Kontolåsning

Fem mislykkede logins med adgangskode i træk låser en lokal konto i **15 minutter**; indtil da afvises selv den rigtige adgangskode. Låsningen ophæves af sig selv, når de 15 minutter er gået, og et vellykket login nulstiller tælleren.

Mens en konto er låst, viser dens række i brugertabellen en **Låst**-chip — hold musen over den for at se, hvornår låsningen ophører — og kolonnen Handlinger tilbyder **Lås op**. Lås op fjerner låsningen og nulstiller fejltælleren med det samme, så brugeren kan logge ind med det samme. Hver låsning registreres i [revisionsloggen](audit-log.md) som `auth.login.locked`, og hver oplåsning som `admin.user.unlocked`.
