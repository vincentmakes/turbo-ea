# Lager

**Lageret** er hjertet i Turbo EA. Her listes alle **kort** (komponenter) i virksomheds­arkitekturen: applikationer, processer, forretningskompetencer, organisationer, leverandører, grænseflader og mere.

![Lager-visning med filterpanel](../assets/img/da/23_inventory_filters.png)

## Lager-skærmens struktur

### Venstre filterpanel

Det venstre sidepanel lader dig **filtrere** kort efter forskellige kriterier:

- **Søg** — Friform tekstsøgning på tværs af kortnavne, allerede fra første bogstav. De bedste match står øverst: eksakte navne, derefter navne der begynder med det, du skrev, så dem hvor det begynder et ord, og til sidst resten. Alle søgefelter i Turbo EA sorterer sådan — den globale søgning (**Ctrl+K** / **⌘K** — undtagen i beslutnings- eller SoAW-tekst, du er ved at redigere, hvor genvejen åbner [linkdialogen](grc.md#decision-text-links)), enhver kortvælger, risikoregistret, beslutninger og publicerede portaler — medmindre du selv har valgt en sortering, som altid vinder. Et korts **alias** og dets beskrivelse matches også, så et kort kan findes med det navn, din organisation faktisk bruger — og et alias, der matcher eksakt, rangerer lige så højt som et navn, der gør
- **Typer** — Filtrer efter en eller flere korttyper, grupperet efter det arkitekturlag, hver type hører til: Strategy & Transformation (Objective, Platform, Initiative), Business Architecture (Organization, Business Capability, Business Context, Business Process), Application & Data (Application, Interface, Data Object) og Technical Architecture (IT Component, Tech Category, Provider). En type, som din administrator placerer i sit eget lag, får sin egen overskrift efter de fire, og enhver type uden lag vises til sidst under **Ukategoriseret**
- **Undertyper** — Når en type er valgt, kan du filtrere yderligere efter undertype (f.eks. Application → Business Application, Microservice, AI Agent, Deployment)
- **Godkendelsesstatus** — Draft, Approved, Broken eller Rejected
- **Oprindelse** — Den kanal, hvert kort blev oprettet via: **Webgrænseflade**, **MCP** (en AI-assistent forbundet via [MCP-serveren](../admin/mcp.md)), **API** (et script eller en integration), **Udvidelse** eller **System** (et baggrundsjob). Vælg **MCP** for at gennemgå alt, en agent har tilføjet. Kort oprettet, før Turbo EA registrerede kanalen, matcher ingen af mulighederne
- **Livscyklus** — Filtrer efter livscyklus-fase: Plan, Phase In, Active, Phase Out, End of Life
- **Datakvalitet** — Båndfiltrering (multivalg): Komplet (≥80%), Delvis (40–79%), Minimal (under 40%). Samme bånd som [Datakvalitetsrapporten](reports.md#data-quality-report), så et klik på et bjælkesegment der lander her.
- **Forældreløse** — Kun kort uden relationer i nogen retning. Vurderes på serveren og virker derfor uden en valgt korttype.
- **Forældede** — Kun kort, der ikke er opdateret de seneste 90 dage. Begge spejler felterne i [Datakvalitetsrapporten](reports.md#data-quality-report), så et klik på et felt lander her.
- **End of life** — For de korttyper, der sporer End of Life (som standard applikationer og it-komponenter, se [End of life på andre korttyper](../admin/eol.md#end-of-life-pa-andre-korttyper)), kan du filtrere efter den supportstatus, Turbo EA udleder af kortets [EOL-link](../admin/eol.md): End of life, På vej, Understøttet eller Ukendt. **(tom)** viser de kort, hvor intet er registreret. Den tilhørende kolonne **End of life** viser datoen ved siden af en statusprik og sorteres og eksporteres som en dato.
- **Forbindelsestype** — Når der er valgt én hierarkisk korttype, og en administrator har defineret [forbindelsestyper](../admin/metamodel.md) for den, kan du filtrere efter typen af hvert korts forbindelse til sit overordnede kort — for eksempel de datterselskaber, der er *kommercielle* frem for *salg*. **(tom)** viser de kort, hvis forbindelse ikke bærer nogen type, samt kortene på øverste niveau, da der ikke er registreret noget for nogen af dem. Den tilhørende kolonne **Forbindelsestype** viser værdien som en farvet chip og kan redigeres i gitterets redigeringstilstand.
- **Tags** — Filtrer efter tags fra en hvilken som helst tag-gruppe
- **Interessenter** — Behold de kort, hvor en interessentrolle varetages af en af de personer, du vælger: én liste pr. rolle med de personer, der har rollen på kortene af de valgte korttyper (alle indlæste kort, når ingen type er valgt). Valg inden for én rolle matcher en hvilken som helst af disse personer; valg i flere roller skal alle matche. **(tom)** viser de kort, hvor ingen har rollen. Med én korttype valgt får du den types roller; med flere typer, eller ingen, får du alle roller, som disse typer definerer, og et valg viser kun kort af de typer, der har rollen — «ingen Executive Sponsor» viser aldrig korttyper, der ikke har en sådan rolle, og det gør en person, der stadig er registreret på en rolle, som kortets type ikke længere har, heller ikke. Ændring af korttypevalget rydder dette filter, fordi hver type har sine egne roller. Et valg på en rolle, som de viste korttyper ikke har — eller ethvert valg, når rollerne ikke kunne indlæses — forbliver vist som **ikke anvendt** med en knap til at fjerne det; en ændring af valget af korttyper rydder det også. Filteret gemmes med en visning
- **Relationer** — Filtrer efter relaterede kort på tværs af relations­typer
- **Brugerdefinerede attributter** — Filtrer efter værdier i brugerdefinerede felter (tekstsøgning, select-muligheder)
- **Vis kun arkiverede** — Skift for at se arkiverede (soft-deleted) kort
- **Ryd alle** — Nulstil alle aktive filtre på én gang. For kun at nulstille én gruppe skal du bruge ryd-knappen, der vises ved siden af gruppens antal, så snart noget i den er valgt — rydning af **Typer** nulstiller også de filtre, der kun gælder for den valgte type (undertyper, linktyper, end of life, attributter, relationer og interessenter).

> **Find kort uden værdi.** Filtrene Undertype, Livscyklus, Tags, Interessenter, Relationer og brugerdefinerede valg-attributter har hver en **(tom)**-mulighed. Vælg den for kun at vise de kort, der *ikke* har en værdi for det felt — for eksempel alle kort uden en angivet livscyklus. Den kan kombineres med normale værdier (matcher en af dem) og på tværs af flere filtre (matcher alle).

Et **aktivt-filter-tæller**-badge viser, hvor mange filtre der aktuelt er anvendt.

### Cellehandlinger

Højreklik på en vilkårlig celle i tabellen (langt tryk på berøringsenheder) for at åbne en kontekstmenu med hurtige handlinger på det, der er under markøren, i stil med ServiceNow:

- **Forhåndsvis kort** — åbn det kort, cellen peger på, i sidepanelet uden at forlade tabellen; panelet lader tabellen forblive brugbar, så du kan blive ved med at rulle, filtrere og klikke på andre rækker, mens det er åbent, og lukke det med dets lukkeknap; hvis et afsnit indeholder ændringer, du ikke har gemt, spørger panelet, før de kasseres, når du forhåndsviser et andet kort, lukker panelet eller forlader siden
- **Vis matchende** — behold kun de rækker, hvis værdi svarer til den valgte celles
- **Filtrér fra** — skjul de rækker, hvis værdi svarer til den valgte celles
- **Kopiér værdi** — kopiér cellens tekst til udklipsholderen
- **Ryd kolonnefilter** — fjern kolonnens filter (vises kun, mens et filter er aktivt)

På en celle med flere værdier (tags, relationer, interessenter, attributter med flere valg) viser menuen først de enkelte værdier, så du kan filtrere på én af dem eller på hele cellen. **Forhåndsvis kort** vises på enhver celle, der peger på et kort — kolonnen **Navn** (rækkens eget kort), kolonnen **Overordnet** og relationskolonnerne — og når cellen peger på flere kort, viser menuen dem på samme måde, så du kan vælge, hvilket der skal åbnes. Disse filtre lander i tabellens egne kolonnefiltre og bruger den tekst, cellen viser — personens navn i **Oprettet af**, etiketten på et valgfelt, livscyklusfasen som du læser den: de kombineres med sidepanelets filtre, tælles med i knappen **Ryd filtre** i værktøjslinjen og gemmes sammen med din visning. Den samme menu findes i alle tabeller i Turbo EA — Beslutninger, Risikoregister, Compliance og administrationstabellerne. På ressourcetabellen, hvor filtreringen sker på serveren, styrer **Vis matchende** direkte sidepanelets filtre, så det indsnævrer hele resultatsættet og ikke kun den side, du ser på. Når kolonnen har et tilsvarende filter i venstre panel — korttype, undertype, livscyklus, godkendelsesstatus, datakvalitet eller en attribut med enkeltvalg eller Ja/Nej — vælger **Vis matchende** den værdi i panelet i stedet for at tilføje et kolonnefilter (for datakvalitet det bånd, scoren falder i), og **Ryd kolonnefilter** rydder det dér. Et panelfilter virker på samme måde for alle, der åbner din visning, uanset sprog. **Filtrér fra** på de kolonner tilføjer stadig et kolonnefilter.

![Kontekstmenu for en lagercelle](../assets/img/da/62_inventory_cell_menu.png)

### Kolonner-fane

**Kolonner**-fanen i sidepanelet lader dig vælge, hvilke yderligere kolonner der skal vises i gitteret. Tilgængelige kolonner ændres dynamisk baseret på de valgte korttyper:

- **Enkelt type valgt** — Alle egenskabsfelter defineret for den type er tilgængelige, plus relations­kolonner og metadata-kolonner
- **Flere typer valgt** — Kun felter, der er **fælles på tværs af alle valgte typer**, er tilgængelige
- **Ingen type valgt** — Standard-, metadata- og interessentkolonnerne er tilgængelige; en antydning beder dig vælge en enkelt korttype for at tilføje dens felter og relationer

Kolonner er grupperet i fem kategorier:

| Kategori | Beskrivelse |
|----------|-------------|
| **Standardkolonner** | Altid-aktive kolonner: Type, Name, Path, Description, Subtype, Lifecycle, Approval Status, Data Quality. Afmarker en hvilken som helst af disse for at skjule dem fra gitteret — nyttigt ved stramning af en gemt visning til bare de kolonner, du faktisk bruger. |
| **Metadata** | Created, Modified, Created by, Modified by, Created via, Modified via. **Modified** er, hvornår kortets indhold sidst blev ændret — af en person eller en integration, aldrig når systemet sidst genberegnede en score — så du kan filtrere på datoen for at finde kort, der trænger til et gennemsyn af deres ejer. **Created via** og **Modified via** viser kanalen bag oprettelsen og den seneste ændring: en chip for MCP, API, Udvidelse og System og den almindelige tekst *Webgrænseflade* for webgrænsefladen. En celle forbliver kun tom for en ændring foretaget, før kanalen blev registreret. |
| **Attributes** | Brugerdefinerede felter defineret i metamodellen (text, number, cost, date, select, osv.) |
| **Relationer** | Én kolonne pr. relation, navngivet efter dens verbum og den relaterede korttype — for eksempel *bruger IT-komponent* eller *understøttes af Applikation*. Når to relationstyper forbinder de samme korttyper, får hver sin egen kolonne, og en relationstype mellem kort af samme type (en applikation, der *sender data til* en anden) får én kolonne for hver retning. Søg i listen efter verbet eller korttypen. |
| **Interessenter** | Én kolonne pr. interessentrolle (f.eks. *Interessenter: Responsible*), der viser de tildelte brugere som chips. Med én korttype valgt er det den types roller; med flere typer valgt, eller ingen, er der én kolonne pr. rolle, som en af disse typer definerer, og overskriftens værktøjstip nævner de korttyper, der har den. Et kort, hvis type ikke har en sådan rolle, viser en tom celle, der ikke kan redigeres. I gitter-redigeringstilstand kan du dobbeltklikke på en celle for at tildele eller fjerne brugere for rollen direkte fra gitteret (kræver tilladelsen til at administrere interessenter). Kolonner for flere typer slås aldrig til som standard; en interessentkolonne, du markerer, huskes på tværs af typevalg ligesom alle andre kolonnevalg. |

Kolonnen **Overordnet** viser kun kortet lige ovenover, mens **Path** viser hele kæden. I gitterredigeringstilstand kan du dobbeltklikke på en Overordnet-celle for at flytte kortet eller rydde feltet for at flytte det til øverste niveau. Kolonnen kan kun redigeres, når gitteret er filtreret til én korttype, der understøtter hierarki. Hvis en flytning afvises — fordi den ville skabe en løkke, kollidere med et kort med samme navn under målet eller overskride den maksimale dybde — vises årsagen nederst på skærmen, og cellen føres tilbage.

Kolonnen **Path** viser kortets hierarki-brødkrumme (f.eks. `North America / Sales / Inside Sales`) uden at inkludere kortets eget navn, så du kan beholde både Name og Path på skærmen samtidig.

Kolonnen **Logo** viser kortets eget logo, eller dets typeikon når der ikke er sat et, så et landskab kan skimmes efter produktmærker frem for navne. Den tilbydes kun for korttyper, der tillader logoer (som standard Application og IT Component), er slået fra som standard og gør rækkerne højere, mens den vises, så mærkerne forbliver læsbare. Hvis du må redigere kortet, kan du holde musen over dets logo-celle og klikke for at uploade, erstatte, vælge et brand-ikon eller fjerne logoet uden at forlade gitteret — samme menu som på kortsiden. Logoer er bevidst udeladt fra udfyld-nedad og Mass Edit: ét mærke pr. kort, sat med vilje.

Kolonnen **Alias** viser kortets andet navn — det interne, din organisation omtaler det med. Den er slået fra som standard, da de fleste landskaber ikke har nogen: slå den til i fanen **Kolonner**. Den redigeres i cellen i gitterets redigeringstilstand og fyldes nedad som enhver anden tekstkolonne, og den følger med Excel-eksport og -import, så en liste af alias kan indlæses i én omgang.

Hver kategori har et **Vælg alle**-afkrydsningsfelt til hurtigt at skifte alle kolonner i den gruppe. Et søgefelt øverst lader dig finde specifikke kolonner efter navn. Badget på hver sektionsoverskrift viser, hvor mange kolonner fra den gruppe der aktuelt er synlige.

Når en korttype vælges første gang, er **alle egenskabs-, relations- og interessentkolonner aktiveret som standard**. Du kan derefter afmarkere kolonner, du ikke har brug for. En **Nulstil**-knap nederst på Kolonner-fanen gendanner standard-kolonnevalget.

En **ændrings-indikator-prik** vises på Kolonner-fanens overskrift, når kolonnevalget afviger fra standarderne. Den samme indikator vises på **Filtre**-fanen, når filtre er aktive, hvilket gør det let med et øjekast at se, hvilke indstillinger der er ændret.

Dit kolonnevalg, **kolonnelayout** (rækkefølge fra venstre til højre, bredder og fastgjorte kolonner), aktive filtre og sorteringsrækkefølge **gemmes automatisk** i din browser. Når du vender tilbage til lager-siden, gendannes din tidligere konfiguration. Gemte visninger (bogmærker) bevarer også dette fulde layout, så når du skifter mellem visninger, gendannes præcis de kolonner, du havde konfigureret — og i samme arrangement, hvilket er vigtigt, når du deler en organiseret visning med interessenter.

**Kolonnebredder** huskes pr. kolonne. Træk i højre kant af en overskrift for at gøre en kolonne bredere eller smallere, eller dobbeltklik på kanten for at tilpasse kolonnen til indholdet; bredden bevares, når du skifter korttype, viser eller skjuler kolonner, slår redigeringstilstand for gitteret til, omarrangerer eller fastgør kolonner, og når du vender tilbage senere. En gemt visning gemmer kun de bredder, som dens forfatter har ændret fra en kolonnes standard: når den åbnes, anvendes de, og alle andre kolonner beholder din egen bredde. En visning, der blev gemt med en tidligere version, angiver bredden for hver kolonne; når den åbnes, anvendes kun dem, der afviger fra en kolonnes standardbredde. **Nulstil** → **Nulstil bredder** under fanen **Kolonner** (tilgængeligt, så snart du har ændret en kolonnes bredde) sætter alle kolonner tilbage til standardbredden.

### Hovedtabel

Lageret bruger en **AG Grid**-datatabel med kraftfulde funktioner:

| Kolonne | Beskrivelse |
|---------|-------------|
| **Type** | Korttype med farvekodet ikon |
| **Name** | Komponent-navn (klik for at åbne kortdetalje). Hver navne-celle har et 👁 øje-ikon — klik på det for at åbne kortdetaljen i et sidepanel uden at forlade gitteret. Ctrl/Cmd-klik på navnet for at åbne kortet i en ny browser-fane. |
| **Logo** | Kortets eget logo, eller dets typeikon når det ikke har et. Slået fra som standard — slå den til under fanen Kolonner; klik på en celle for at ændre logoet |
| **Alias** | Kortets andet navn. Slået fra som standard — slå den til under fanen Kolonner; matches af alle søgefelter |
| **Path** | Hierarki-brødkrumme op til kortets forælder — tom for rod-kort |
| **Description** | Kort beskrivelse — en webadresse i den er et klikbart link |
| **Lifecycle** | Aktuel livscyklus-tilstand |
| **Approval Status** | Gennemgangs-status-badge |
| **Data Quality** | Fuldstændigheds-procent med visuel ring |
| **Relations** | Én kolonne pr. relation med dens verbum og den relaterede korttype som overskrift (f.eks. *bruger IT-komponent*): navnene på de kort, der er knyttet via den relation, sorteret alfabetisk, med en klikbar popover til at tilføje eller fjerne relationer af den slags — kort, der allerede er tilknyttet, skjules fra dens vælger, undtagen ved en hierarkisk type, hvor vælgeren viser hele hierarkiet som et indrykket træ og lader de kort blive liggende nedtonet. Cellen samt relationsfiltrene og deres tællere viser kun de relationer, der gælder i dag efter deres egne [livscyklusdatoer](card-details.md#when-a-relation-applies); popoveren viser alle cellens relationer, med en chip som *Planlagt · fra …* eller *Afsluttet …* på en, der ikke gælder, så en relation, der blot er afsluttet, ikke tilføjes igen. Gemte visninger og kolonnelayouts fra før relationskolonnerne blev opdelt pr. Når relationstypen sporer livscyklus, har hver relation i popoveren også det ur, der sætter eller redigerer dens [datoer](card-details.md#when-a-relation-applies). relation, åbner med de nye kolonner i stedet for den gamle |

**Tabel-funktioner:**

- **Sortering** — Klik på en kolonneoverskrift for at sortere stigende/faldende. En kolonne sorteres efter den tekst, den viser; **Livscyklus** sorteres i fasernes rækkefølge (Planlagt, Indfasning, Aktiv, Udfasning, Udløb)
- **Kolonnefiltre** — Hver kolonneoverskrift har et filter, som i alle kolonner matcher den tekst, der vises i cellen — navne og etiketter, aldrig interne koder — så hvis du skriver en persons navn i **Oprettet af**, finder du de kort, vedkommende har oprettet. **Datakvalitet** og procentkolonner filtrerer som tal, på det viste tal. Et kolonnefilter matcher teksten på dit visningssprog, så et filter gemt i en delt visning gælder, som det blev skrevet: en kollega, der bruger et andet sprog, skal måske skrive det igen, mens filtrene i venstre panel virker på alle sprog
- **Inline-redigering** — I gitter-redigeringstilstand redigeres feltværdier direkte i tabellen
- **Udfyld en kolonne nedad** — I gitter-redigeringstilstand klikker du på en celle og trækker den lille firkant i hjørnet op eller ned for at kopiere værdien til alle de rækker, du dækker. Før noget gemmes, oplyser en bekræftelse kolonne, værdi og antal rækker; afviser serveren en række, vises den med årsag og et link, og de rækker der lykkedes forbliver gemt. Bevægelsen virker med en finger såvel som med musen, og med tastaturet — sæt fokus på firkanten, udvid med piletasterne, bekræft med Enter. Kun de rækker, der aktuelt vises efter dine filtre og din sortering, udfyldes (en række, hvis celle ikke kan redigeres, f.eks. en interessentkolonne på et kort, hvis type ikke har en sådan rolle, springes over og tælles ikke med), og kolonnen Navn er bevidst udeladt, så to kort ikke kan ende med samme navn.
- **Multi-valg** — Vælg flere rækker til masse­operationer
- **Hurtig forhåndsvisning** — Brug øje-ikonet ved siden af et navn for at åbne kortdetaljen i et sidepanel
- **Åbn i ny fane** — Ctrl/Cmd-klik på et navn for at åbne kortet i en ny browser-fane; hoved-nav-links understøtter dette også
- **Kolonne-konfiguration** — Vis, skjul og omarrangér kolonner (inklusive de altid-aktive standardkolonner)
- **Se hele teksten** — Når en kolonne er for smal til et navn, en sti, et alias, en beskrivelse eller en anden tekstværdi, kan du holde musen over cellen for at se hele teksten i et værktøjstip. Gør kolonnen bredere, hvis du har brug for den på skærmen: dens bredde huskes (se ovenfor)
- **Frys en kolonne** — Hold musen over en kolonneoverskrift og klik på nåle-ikonet for at fryse kolonnen til venstre kant (højre kant på arabisk), så den bliver stående, mens du ruller til siden. Klik på nålen igen for at frigive den. Hver kolonne har også den samme nål i fanen **Kolonner** i filterpanelet, så du kan fryse en kolonne uden at lede efter dens overskrift. Frosne kolonner huskes pr. tabel, og den samme funktion findes i alle datatabeller i Turbo EA (Risikoregister, Beslutninger, Compliance-fund, Brugere, Ressourcer, Auditlog, PPM-risikostyring). Huskede kolonnebredder, **Nulstil** → **Nulstil bredder** og den fulde tekst ved hover fungerer på samme måde i alle datatabeller.
- **Skift kolonnerækkefølge** — Træk en kolonneoverskrift for at flytte kolonnen, eller åbn afsnittet **Kolonnerækkefølge** øverst i fanen **Kolonner** og træk en række i dens håndtag. Den liste *er* tabellens rækkefølge, så de to stemmer altid overens, og frosne kolonner er samlet forrest, fordi de altid vises først — frigiv en kolonnes nål dér, hvis du vil flytte den ud af gruppen. Håndtaget virker også med tastaturet (mellemrum for at tage en kolonne op, piletaster for at flytte den, mellemrum for at slippe den) og med berøring, så rækkefølgen kan ændres på en telefon. Din kolonnerækkefølge huskes pr. tabel i alle datatabeller i Turbo EA.

### Værktøjslinje

- **Grid Edit** — Skift inline-redigerings-tilstand for at redigere flere kort i tabellen
- **Export** — Download data som en Excel (.xlsx)-fil
- **Import** — Bulk-upload data fra Excel-filer
- **+ Create** — Opret et nyt kort

![Opret kort-dialog](../assets/img/da/22_create_card.png)

## Sådan opretter du et nyt kort

1. Klik på knappen **+ Create** (blå, øverste højre hjørne)
2. I dialogen, der vises:
   - Vælg **Type** af kort (Application, Process, Objective, osv.)
   - Indtast **Name** på komponenten
   - Tilføj eventuelt en **Description**
3. Klik eventuelt på **Suggest with AI** for at generere en beskrivelse automatisk (se [AI-beskrivelsesforslag](#ai-description-suggestions) nedenfor)
4. Klik på **CREATE**

## Masseredigering { #mass-edit }

Markér to eller flere rækker med afkrydsningsfelterne i første kolonne, og klik derefter på **Masseredigering** i markeringsværktøjslinjen. Dialogen anvender én ændring på hvert markeret kort.

Rullelisten **Felt** grupperer det, du kan ændre:

- **Generelt** — godkendelsesstatus, undertype, tags og overordnet
- **Attributter** — ethvert redigerbart felt, der er defineret for den valgte korttype
- **Relationer** — én post pr. relationstype og retning (for eksempel *kører på → It-komponent*)

![Dialogen Masseredigering](../assets/img/da/98_inventory_mass_edit.png)

Tags, relationer og overordnet har hver en **tilføj / fjern**-knap, så du udvider eller beskærer eksisterende værdier i stedet for at erstatte dem.

Når du vælger **Tilføj link** for en relationstype med detaljer — strømningsretningen mellem to applikationer, hvordan en organisation bruger en applikation, opret- / læs- / opdatér- / slet-markeringerne på et dataobjekt — viser dialogen også de felter. Det, du angiver, gemmes på hvert link, der tilføjes. Kort, der allerede er linket til et valgt mål, får også detaljerne, så at køre **Tilføj link** igen er måden at opdatere detaljerne på eksisterende links; en detalje, du lader stå tom, ændres ikke.

Værdifeltet retter sig efter felttypen: et multivalgsfelt viser sine valgmuligheder med afkrydsningsfelter, et ja/nej-felt en Ja/Nej-liste og et datofelt en datovælger. Lader du værdien stå tom – **Ingen** i et ja/nej-felt – ryddes feltet på alle de valgte kort. Felter, der beregnes af en formel, og omkostningsfelter, du ikke har tilladelse til at se, tilbydes ikke.

Når godkendelsesstatus sættes til **Godkendt**, gælder de samme kontroller som ved godkendelse af et enkelt kort (se [Hvad der kan blokere godkendelse](card-details.md#what-can-block-approval)). De kort, der opfylder dem, godkendes. For hvert kort, der ikke gør, forbliver dialogen åben og viser, hvad der blokerede det: manglende relationer, manglende tag-grupper, tomme påkrævede felter eller påkrævede indbyggede attributter, påkrævede interessentroller, som ingen har, eller en datakvalitetsscore under korttypens minimum.

### Omstrukturering af hierarkiet { #mass-edit-parent }

Feltet **Overordnet** vises, når du har filtreret tabellen til én korttype, der understøtter hierarki. Et kort har præcis ét overordnet kort, så dette ene felt dækker begge retninger af en omstrukturering:

- **Angiv overordnet** — vælg et kort af samme type; alle markerede kort flyttes ind under det. Sådan gør du mange kort til underordnede af ét overordnet kort.
- **Fjern overordnet** — alle markerede kort flyttes tilbage til øverste niveau.

Kortene flyttes ét ad gangen, så en flytning, der ikke er tilladt, blokerer kun det pågældende kort. Dialogen forbliver åben og viser, hvilke kort der blev blokeret og hvorfor. De almindelige årsager er:

- Der findes allerede et kort med samme navn under det valgte overordnede kort.
- Det valgte overordnede kort er en efterkommer af et af de kort, der flyttes, hvilket ville skabe en løkke.
- Flytningen ville føre en forretningsevne ud over grænsen på fem niveauer.

Et kort tager sine egne underordnede kort med sig, når det flyttes, og godkendte kort falder tilbage til **Brudt**, så ændringen bliver gennemgået igen.

## Gruppér lageret { #group-by }

Klik på **Gruppér efter** i værktøjslinjen (ved siden af antallet af elementer) for at organisere tabellen i sammenfoldelige grupper. Livscyklusfase og godkendelsesstatus er altid tilgængelige; når tabellen er filtreret til én korttype, kommer dens undertype og alle attributter med enkeltvalg til.

![Lageret grupperet efter TIME-model](../assets/img/da/98a_inventory_group_by.png)

- Kort uden værdi i det valgte felt havner i gruppen **Ikke angivet** øverst — det naturlige udgangspunkt for at klassificere uklassificerede kort.
- Klik på en gruppeoverskrift for at folde gruppen sammen eller ud. Overskriften viser antallet af kort i gruppen.
- Når du ruller gennem en lang gruppe, forbliver dens overskrift fastgjort lige under kolonneoverskrifterne, så du altid ved, hvilken gruppe du læser; den næste gruppes overskrift skubber den væk, når den når frem. Det er hele overskriften inklusive afkrydsningsfeltet, så du kan vælge en lang gruppe uden at rulle tilbage til dens begyndelse.
- Afkrydsningsfeltet i overskriften vælger alle kort i gruppen: for at omklassificere en stak skal du folde **Ikke angivet** ud, markere overskriften og sætte værdien med [Masseredigering](#mass-edit). Der er bevidst ingen træk-og-slip — vælg og sæt fungerer ens på computer, tablet og telefon.
- Sortering gælder inden for hver gruppe; grupperingen huskes efter genindlæsning, gemmes i gemte visninger og kan deles via URL-parameteren `group_by`.

### Indryk børn under forældre { #group-by-parents }

Sæt kryds ved **Forælder** øverst i menuen **Gruppér efter** for at vise kortene som et træ: hver forælder først og dens børn indrykket nedenunder. Den virker alene (hele gitteret bliver ét træ) eller oven på en vilkårlig gruppering (hver gruppe bliver sit eget træ). Menuen forbliver åben, når du sætter krydset, så du kan vælge en gruppering lige bagefter.

![Lager med børn indrykket under forældre](../assets/img/da/98c_inventory_group_by_parents.png)

- Et kort forlader aldrig sin egen gruppe. Et barn, hvis forælder ligger i en anden gruppe, er skjult af et kolonnefilter eller ikke er indlæst, starter sin egen gren, hvor de manglende forfædre vises i gråt før navnet (for eksempel *SAP S/4HANA / SAP FI /* før modulets navn). Gruppetællinger, afkrydsningsfeltet i overskriften og masseredigering svarer derfor altid til det, gruppen indeholder.
- Klik på pilen foran en forælders navn for at skjule eller vise dens gren. En sammenfoldet forælder tæller stadig sine skjulte kort med i antallet af elementer og i gruppeoverskriften. Grene, du folder sammen med pilen, huskes ikke, og en ændring af et kolonnefilter åbner dem alle igen; når du rydder det sidste kolonnefilter, vender visningen tilbage til det niveau, du valgte med trinvælgeren.
- Mens forældrelaget er slået til, lukker eller åbner et **−** / **+**-par ved siden af knappen Gruppér efter hele træet ét niveau ad gangen. Det valgte niveau huskes ved genindlæsning, gemmes i gemte visninger og kan deles med `group_tree_level=<n>`; det viste niveau følger også det, du åbner og lukker manuelt.
- Sorteringen gælder blandt søskende: forældrene sorteres, og hver forælders børn sorteres under den.
- Indstillingen tilbydes kun, når en korttype i visningen har et hierarki. Den huskes ved genindlæsning, gemmes i gemte visninger og kan deles med URL-parameteren `group_tree=1`.
- **Eksport** følger trærækkefølgen og udelader kortene i sammenfoldede grene, som den også gør for sammenfoldede grupper.

## AI-beskrivelsesforslag { #ai-description-suggestions }

Turbo EA kan bruge **AI til at generere en beskrivelse** for ethvert kort. Dette virker på både Opret kort-dialogen og eksisterende kortdetaljesider.

**Sådan virker det:**

1. Indtast et kortnavn og vælg en type
2. Klik på **stjerne-ikonet** i kortets sidehoved eller knappen **Suggest with AI** i Opret kort-dialogen
3. Systemet udfører en **websøgning** efter element-navnet (ved hjælp af type-bevidst kontekst — f.eks. "SAP S/4HANA software application"), og sender derefter resultaterne til en **LLM** for at generere en kortfattet, faktuel beskrivelse
4. Et forslagspanel vises med:
   - **Redigerbar beskrivelse** — gennemgå og rediger teksten før anvendelse
   - **Konfidens-score** — angiver, hvor sikker AI'en er (High / Medium / Low)
   - **Klikbare kilde-links** — websiderne, beskrivelsen blev udledt fra
   - **Model-navn** — hvilken LLM der genererede forslaget
5. Klik på **Apply description** for at gemme, eller **Dismiss** for at kassere

**Nøglekarakteristika:**

- **Type-bevidst**: AI'en forstår korttype-konteksten. En "Application"-søgning tilføjer "software application", en "Provider"-søgning tilføjer "technology vendor" osv.
- **Privacy-first**: Når du bruger Ollama, kører LLM'en lokalt — dine data forlader aldrig din infrastruktur. Kommercielle udbydere (OpenAI, Google Gemini, Anthropic Claude osv.) understøttes også
- **Admin-styret**: AI-forslag skal aktiveres af en administrator i [Indstillinger > AI-forslag](../admin/ai.md). Administratorer vælger, hvilke korttyper der viser forslags-knappen, konfigurerer LLM-udbyderen og vælger websøgnings-udbyderen
- **Tilladelsesbaseret**: Kun brugere med tilladelsen `ai.suggest` kan bruge denne funktion (aktiveret som standard for Admin-, BPM Admin- og Member-roller)

## Gemte visninger (bogmærker)

Du kan gemme din aktuelle filter-, kolonne- og sorteringskonfiguration som en **navngivet visning** til hurtig genbrug.

### Oprettelse af en gemt visning

1. Konfigurer lageret med dine ønskede filtre, kolonner og sortering
2. Klik på **bogmærke**-ikonet i filterpanelet
3. Indtast et **navn** for visningen
4. Vælg **synlighed**:
   - **Privat** — Kun du kan se den
   - **Delt** — Synlig for specifikke brugere (med valgfri redigerings­tilladelser)
   - **Offentlig** — Synlig for alle brugere

### Brug af gemte visninger

Gemte visninger vises i filterpanelets sidepanel. Klik på en visning for øjeblikkeligt at anvende dens konfiguration. Visninger er organiseret i:

- **My Views** — Visninger du har oprettet
- **Shared with Me** — Visninger andre har delt med dig
- **Public Views** — Visninger tilgængelige for alle

### Forespørgselsvisninger { #query-views }
<a id="mcp-views"></a>

En **forespørgselsvisning** er en gemt visning, hvis filtre er en **forespørgsel med flere led** — en kæde af relationer med betingelser i hvert trin, for eksempel *Organisationer, der bruger en aktiv Applikation, som er berørt af et Initiativ med status On Track*. Flere sådanne forespørgsler kan stables i én visning og kombineres med **OG** og **ELLER** (se nedenfor). Visningen gemmer forespørgslen, ikke dens resultater: Den køres igen, hver gang visningen åbnes, så listen altid afspejler det aktuelle landskab.

![En forespørgselsvisning i inventaret](../assets/img/da/98d_inventory_mcp_view.png)

**Opbygning af en forespørgselsvisning.** I fanen **Visninger** i filtersidebjælken skal du klikke på **Ny forespørgselsvisning** ved siden af *Gem aktuelle* (vises for alle, der må administrere visninger). Hvis et filter er aktivt, også den valgte korttype, beder en bekræftelse om lov, før de ryddes; **Annuller** på kladden henter dem tilbage. Strimlen over gitteret åbner som en forespørgselsbygger:

1. Klik på startchippen (*Vælg en type*), og vælg den korttype, forespørgslen starter fra — den type, den lister.
2. Klik på **+ relation** efter det sidste kort for at tilføje et led. Menuen lister hvert relationsverbum med den korttype, det fører til; en relation mellem kort af samme type tilbydes i begge retninger. Hver forespørgselslinje er en enkelt kæde på op til tre led.
3. Klik på **+ betingelse** under et kort for at indsnævre det: **Livscyklus**, **Undertyper**, **Godkendelsesstatus**, **Datakvalitet** (*Komplet*, *Delvis* eller *Minimal*, de samme bånd som sidebjælkens filter), **End of life** (se nedenfor), **Tags**, **Bestemte kort** eller et valg- eller ja/nej-felt for den korttype. For tags matcher et kort, hvis det har et vilkårligt af de valgte tags i en gruppe, og det skal matche hver gruppe, du tilføjer; kun taggrupper, der gælder for den korttype, tilbydes. **Bestemte kort** åbner kortvælgeren for kort af den type, og trinnet matcher så kun de valgte kort; for en hierarkisk korttype får en kontakt **Medtag underkort** også kortene under hvert valg til at matche. Et valgt kort, du ikke kan se, vises som *(skjult kort)*.
4. Klik på **Gem**. Den sædvanlige dialog til at gemme visninger åbnes med navn, synlighed, deling og OData-indstilling. **Annullér** kasserer forespørgslen.

![Opbygning af en forespørgselsvisning](../assets/img/da/98e_inventory_query_builder.png)

Mens du bygger, filtreres gitteret live, og antallet i værktøjslinjen viser, hvor mange kort der matcher, så du kan se effekten af hvert led og hver betingelse, før du gemmer.

**Filtrering på End of Life.** Betingelsen **End of life** tilbydes for en korttype, der sporer End of Life — som standard Applikation og IT-komponent; den følger typens afsnit om End of Life i metamodellen. Dens værdier er **Udløb**, **Nærmer sig udløb**, **Understøttet**, **Ukendt** og *(tom)* for kort uden End-of-Life-data. Statussen er den, som inventarets kolonne **End of life** viser: Den kommer fra det tilknyttede endoflife.date-produkt eller et brugerdefineret EOL-produkt, eller fra en manuelt indtastet End-of-Life-dato, og den er uafhængig af kortets livscyklusfase. Betingelsen virker på startkortet og i ethvert relationstrin, i både OG- og ELLER-linjer — for eksempel *Applikationer, der bruger en IT-komponent ved End of Life*. Så længe en forespørgsel filtrerer på den på startkortet, viser gitteret kolonnen End of life, så du kan se, hvorfor hvert kort matchede; de kolonner, du har valgt, ændres ikke. Hvis endoflife.date ikke kan nås, og intet er cachet, læses tilknyttede kort som *Ukendt*, som i kolonnen End of life.

Betingelsen kræver tilladelsen til at se End-of-Life-data (**Vis EOL-data**, `eol.view`). Uden den tilbydes betingelsen ikke, og åbning, forhåndsvisning eller lagring af en visning, der bruger den, afvises med *Denne visning filtrerer på End-of-Life-status, som din rolle ikke kan se.*

**Filtrering på en omkostning.** En betingelse på et omkostningsfelt tæller kun for personer, hvis rolle må se omkostninger på den korttype. For alle andre indsnævrer den intet, og resten af forespørgslen gælder stadig.

**Ændring af led og betingelser.** Klik på et leds verbumschip for at åbne dets menu: **har ingen** gør leddet til et krav om, at kortet **ikke** har nogen sådan relation, og **Fjern dette led** fjerner det sammen med alle efterfølgende led. Klik på en betingelseschip for at ændre dens værdier, eller på dens **×** for at fjerne den.

**Kombinér forespørgsler med OG og ELLER.** En visning kan rumme flere forespørgselslinjer stablet oven på hinanden. Hver linje er en komplet forespørgsel — startkort, relationer og betingelser — bygget præcis som den enkelte forespørgsel ovenfor. Linjerne er grupperet:

- **OG** tilføjer en linje til samme gruppe: Et kort vises kun, når det matcher **hver** linje i gruppen. En OG-linje starter fra samme korttype som sin gruppe, vist som en fast chip, og gruppens første linje kan ikke skifte korttype, så længe den har OG-linjer.
- **ELLER** starter en ny gruppe under en **ELLER**-skillelinje: Dens resultater **føjes til** listen. En ny gruppe kan starte fra en anden korttype, så én visning kan f.eks. liste applikationer og organisationer sammen. Når en visning lister flere korttyper, viser gitteret de kolonner, som typerne har til fælles.

I redigeringstilstand spørger et **plus** i en cirkel under hver gruppe om **OG** eller **ELLER**: OG tilføjer en linje til gruppen, ELLER åbner en ny gruppe efter den. **×** for enden af en linje fjerner den; det vises, når visningen har mere end én linje.

Demovisningen *Active apps on aging tech, and the organizations using apps* har f.eks. en applikationsgruppe med to linjer — en aktiv applikation, der bruger en IT-komponent i udfasning eller ved livets afslutning, **OG** en applikation, der er berørt af et initiativ — **ELLER** en organisation, der bruger en applikation. Listen viser de applikationer, der opfylder begge linjer, sammen med hver organisation, der bruger en applikation.

![Kombinér forespørgsler med OG og ELLER](../assets/img/da/98f_inventory_query_stack.png)

En visning rummer højst **seks** forespørgselslinjer, **tolv** relationer på tværs af alle linjer og **tre** relationer i dybden på hver linje. Linjerne i en OG-gruppe mødes kun ved deres startkort: IT-komponenten i den ene linje og initiativet i den anden kan være forskellige kort. To krav til **det samme** kort midt i en linje — f.eks. at den samme IT-komponent leveres af en leverandør **og** tilhører en teknologikategori — kan ikke bygges i forespørgselseditoren; en AI-assistent kan skrive en sådan forespørgsel via [MCP-serveren](../admin/mcp.md#multi-hop-card-queries), og striben viser den derefter.

**Redigering af en gemt forespørgselsvisning.** Når en forespørgselsvisning er åben, viser strimlen dens sti: korttyperne som chips, forbundet af det relationsverbum, der knytter hvert trin (for eksempel *Organisation → bruger Applikation → er berørt af Initiativ*), med hvert korts betingelser nedenunder. En visning med flere linjer viser den samme stak med sine OG-markører og ELLER-skillelinjer, men uden redigeringsknapperne. Hvis du ejer visningen eller har redigeringsrettigheder til den, skifter en **blyant** i strimlen den til den samme bygger; **Gem** opdaterer visningen. Knappen **×** (*Forlad denne visning*) vender tilbage til det normale inventar. **Gem aktuel visning**, mens en forespørgselsvisning er åben, gemmer en ny forespørgselsvisning med samme forespørgsel.

**Fold striben sammen.** Pilen i starten af striben folder forespørgselslinjerne sammen i dens titelrække, som så kun viser visningens navn og antallet af linjer, så der bliver mere plads til gitteret; klik igen for at folde dem ud. Inventaret husker dit valg til den næste visning, du åbner. En visning med mange linjer beholder dem, i striben eller i buildere, i et område med begrænset højde, der ruller for sig, så gitteret nedenunder altid beholder sin plads, og blyanten, **×**, **Gem** og **Annuller** forbliver inden for rækkevidde.

#### Se kortene bag et match { #query-view-matches }

En forespørgselsvisning viser kun det første kort i sin forespørgsel. For at se, hvilke kort længere henne i kæden der fik en række til at matche, skal du klikke på deres korttype i forespørgslens sti. I *Organisationer, der bruger en applikation, der bruger en IT-komponent ved eller nær livets afslutning* klikker du på **Applikation**, og en kolonne viser for hver organisation de applikationer, den matcher igennem; klik på **IT-komponent**, og en anden kolonne viser de kvalificerende IT-komponenter. Klik på korttypen igen for at fjerne dens kolonne.

![En forespørgselsvisning med dens matchende kolonner](../assets/img/da/98g_inventory_query_matches.png)

- **Sådan ser en kontakt ud.** En korttype, du kan klikke på, viser en markør og værktøjstippet *Vis disse i en kolonne*. Når dens kolonne er slået til, er chippen udfyldt i korttypens farve og har et lille kolonneikon; dens værktøjstip lyder *Skjul kolonnen*.
- **Hvilke korttyper er kontakter.** Hver korttype efter den første i sin linje. Den første korttype i en linje er ikke en, fordi dens kort er rækkerne, og det er en korttype bag **har ingen** heller ikke, da den står for en manglende relation. I en visning med flere linjer er korttyperne i hver linje kontakter; med **ELLER** viser en række kun kort for de linjer, den matcher. Kontakterne er ikke tilgængelige, mens du redigerer forespørgslen, og kolonnerne er skjult, indtil du gemmer eller annullerer.
- **Hvor kolonnen vises.** Lige efter **Navn**, med korttypen og *matchende* som titel — for eksempel *Applikation · matchende* — så den ikke forveksles med en relationskolonne som *bruger Applikation*, der viser alle applikationer, der er relateret på den måde. Når to trin har samme korttype, nummereres titlerne. Hold markøren over titlen for at se den sti, kolonnen følger.
- **Hvad en celle viser.** Navnene på de matchende kort, adskilt af semikoloner; hold markøren over cellen for at se hele listen. En celle viser højst **100** navne; en længere liste slutter med *…*, og dens værktøjstip angiver, at de første 100 vises. Du kan sortere og filtrere kolonnen som en tekstkolonne, og **Eksportér aktuel visning** medtager den.
- **Hvert kort langs kæden, ikke hvem der fører til hvem.** En række viser hvert matchende kort på det trin: alle organisationens kvalificerende applikationer og alle de kvalificerende IT-komponenter for disse applikationer. Den viser ikke, hvilken IT-komponent der hører til hvilken applikation. For at vise selve IT-komponenterne, én pr. række, skal du i stedet skrive forespørgslen med IT-komponent som start.
- **Gemt med visningen.** De kolonner, du slår til, gemmes med visningen (**blyanten** i visningslisten, derefter **Opdatér**), så de er der igen, når du åbner den. Når du redigerer forespørgslen, bevares en kolonne, så længe dens trin stadig findes, og den fjernes, når du fjerner trinnet eller ændrer dets korttype.

Du ser kun kort, du har lov til at se: et kort, der er skjult for dig, nævnes aldrig i en celle, og en række, der kun matcher gennem skjulte kort, vises ikke.

Demovisningen *Organizations on applications with components at or near end of life* åbner med begge kolonner slået til.

**Visninger oprettet af en AI-assistent.** En assistent, der er forbundet via [MCP-serveren](../admin/mcp.md), kan også oprette forespørgselsvisninger. En sådan visning viser en **MCP**-chip og noten *Oprettet via MCP* i sin strimmel og et robotmærke i visningslisten; den redigeres som enhver anden forespørgselsvisning. I visningslisten har hver forespørgselsvisning et lille forespørgselsvisningsmærke (en terning; robotmærket, når en assistent har oprettet den) og sin kompakte sti (*Organisation › bruger Applikation › er berørt af Initiativ*) som anden linje; en stablet visning læses som *… OG … ELLER …*. Har visningen betingelser, følger deres antal efter stien (*… › er berørt af Initiativ · 2 betingelser*).

**Åbning af en visning via link.** Når en assistent gemmer en visning, returnerer den et link på formen `/inventory?view=<view id>`; når du åbner det, anvendes den gemte visning direkte. Det samme link virker for enhver gemt visning, du kan se.

**OData.** OData-feedet for en forespørgselsvisning returnerer de samme kort som inventaret: Forespørgslen anvendes også på feedet. Feedet er sorteret efter visningens sortering, når den bygger på en indbygget kolonne (fx navn, type eller seneste ændring), og ellers efter navn.

Se [Forespørgsler på kort med flere led](../admin/mcp.md#multi-hop-card-queries) for forespørgselsgrammatikken, dens grænser og MCP-værktøjerne (`query_cards`, `list_inventory_views`, `save_inventory_view`, `list_tag_groups`).

## Excel-import / -eksport { #excel-import }

Lager-eksporter og -importer bruger en **Excel-projektmappe med flere ark**, der rund-tur dit landskab — kort på tværs af et hvilket som helst antal typer plus relationerne mellem dem — uden nogensinde at kræve, at du kopierer en UUID.

### Projektmappe-layout

En enkelt eksport producerer:

- **Ét ark pr. korttype** til stede i eksporten (Application, Business Capability, IT Component, …). Hvert ark bærer typens kerne-kolonner, dets brugerdefinerede `attr_<field_key>`-kolonner, dets livscyklus-kolonner dets `rel:<relation_type_key>`-relations-kolonner og dets `stakeholder:<role_key>`-interessent-kolonner.
- **Et `Relations`-ark** med de **værdier**, relationer bærer — én række pr. relation, hvis type har værdier at udfylde.

Delingen er enkel og uden undtagelser: **kortarket siger, hvilke kort der er forbundet; `Relations`-arket siger, hvad de forbindelser indeholder.** Hver relationstype får en `rel:`-kolonne på kortarket for den type, den udgår fra — uanset om den bærer værdier.
- **Et `_Meta`-ark**, der bærer projektmappens format-version. Importøren læser det for at detektere ældre formater og udskrive et banner.

### Identifikation af kort (ingen GUID'er nødvendige)

Kort matches efter **navn**, når det er entydigt inden for deres type, ellers efter deres fulde **`parent_path`**. En relations-celle kan liste `NexaCore ERP` direkte, når kun én Application har det navn; hvis to gør, har cellen brug for `Sales / Customer Mgmt / CRM` (samme sti-format, som `parent_path`-kolonnen bruger på kort-arkene, med `\` og `/` escapes for navne, der indeholder disse tegn).

Det samme prioritetsforhold styrer kort-opdaterings-matchning: rækker med en UUID i `id`-kolonnen opdaterer det kort; rækker uden et `id` matches efter `(type, parent_path, name)`; rækker, der ikke matcher noget, bliver til nye kort.

Importen sammenligner filen med hele lageret, ikke med det, gitteret viser, så gitterets filter, søgning eller visning ændrer ikke, hvilke kort der registreres som eksisterende. Et arkiveret kort matches via sit `id` som alle andre og forbliver arkiveret; forhåndsvisningen advarer, når filen ændrer et sådant kort.

#### Søskende-navne-entydighed

Fordi kort identificeres efter navn + sti, **kan to kort af samme type ikke dele både en forælder og et navn**. Nye kort, der ville skabe en sådan kollision, afvises ved oprettelses­tidspunktet (i Opret kort-dialogen, i inline-omdøbningen og under regneark-import). Kort, der allerede er i databasen, og som deler et navn med en søskende — fra tidligere seed-data eller importer — efterlades urørt; du kan redigere et hvilket som helst af deres felter, men at omdøbe ét tilbage til kollisionen (eller oprette et tredje) blokeres. Kontrollen er case- og whitespace-uafhængig for at matche importørens resolver. Når Opret kort-dialogen afviser en dublet, nævner advarslen det eksisterende kort og indeholder et **Vis eksisterende kort**-link, der fører dig direkte derhen.

### Inline relations-celler

På hvert kort-ark lader `rel:<relation_type_key>`-kolonner dig udtrykke udgående relationer som **semikolon-separerede** mål-referencer: Der er én kolonne pr. relationstype, der udgår fra arkets korttype — **alle**, også dem der bærer værdier. Mål sorteres alfabetisk, så en ny eksport af et uændret landskab giver en identisk fil.

```text
rel:supports     →  NexaCore ERP; BillingApp; Salesforce
rel:depends_on   →  Sales / Customer Mgmt / CRM
```

Semikoloner (ikke kommaer) separerer mål, fordi kortnavne almindeligvis indeholder `,` (f.eks. `Acme, Inc.`). Inde i et navn skal `/` og `\` undgås som `\/` og `\\`, og et `;` som `\;` — importøren læser cellen med de samme regler som `parent_path`, så et navn som `SAP S/4HANA` skrives som `SAP S\/4HANA`. Eksportøren gør dette automatisk for dig, og en escapet reference er altid entydig. En håndskrevet celle kan lade `/` stå uden escape: `SAP S/4HANA` læses først som en sti (et kort *4HANA* under *SAP S*), og når intet kort findes på den sti, læses den som ét navn, der findes, når netop ét kort af typen har det.

Celler er **deklarative**: sættet af mål i cellen bliver det komplette sæt af udgående relationer af den type fra den kilde efter import. **At fjerne et mål fra listen dropper den relation**; at tømme cellen dropper dem alle. At udelade kolonnen helt (ingen `rel:supports`-kolonne overhovedet) efterlader eksisterende relationer urørt.

I en projektmappe eksporteret af Turbo EA (den har et `_Meta`-ark) er et komma aldrig en separator, så en celle med ét mål som `This is X, it does Y` forbliver ét mål. Et ark uden `_Meta` (bygget i hånden eller eksporteret før 1.23) kan stadig adskille mål med kommaer: en celle, der indeholder et `;`, er semikolon-separeret, og en celle uden læses som ét mål, når hele cellen navngiver et kort, og ellers som komma-separeret.

Kolonnen `tags` følger samme regel: `Gruppe: Tag`-poster adskilt af `; ` (f.eks. `Vendor: Acme, Inc.; Region: EU`), hvor et `;` i et tagnavn skrives som `\;`. Projektmapper eksporteret før 2.156.1 adskilte tags med kommaer og importeres stadig som før.

#### Find en relationstypes nøgle

Navnet efter `rel:` er relationstypens **nøgle**, ikke dens verbum. Du kan se den under **Admin > Metamodel > Relationer**: åbn relationstypens redigeringsdialog, som viser nøglen under dens to korttyper. Kolonneoverskrifterne `rel:` i enhver eksport viser også nøglerne. En brugerdefineret relationstype fungerer præcis som en indbygget.

Links oprettes og fjernes kun i kolonnen `rel:` på arket for den korttype, relationen **starter fra**. En `rel:`-kolonne placeret på arket for den korttype, den peger på, ignoreres, og importens forhåndsvisning angiver det ark, den hører til på. En relationstype uden værdier har ingen rækker på arket `Relations`, da der ikke er noget at udfylde. Hvor arket `Relations` skal bruge en `relation_type`, skal du angive nøglen; skriver du i stedet et verbum, fortæller forhåndsvisningen dig, hvilken nøgle du skal bruge.

### Interessent-celler

På hvert kort-ark bærer `stakeholder:<role_key>`-kolonner de brugere, der er tildelt hver interessentrolle, som **semikolon-separerede e-mailadresser** (samme konvention som LeanIX' `subscriptions:<RoleType>`-kolonner), f.eks. `ada@corp.com; bob@corp.com`. **E-mailadressen er den eneste accepterede brugerreference** — visningsnavne kan kollidere og bruges aldrig til opslag; en post på formen `Navn <email>` tolereres (e-mailen i vinkelparenteser bruges), et navn alene giver en advarsel og springes over. Ligesom relations-celler er interessent-celler **deklarative pr. rolle**: De anførte brugere bliver det komplette sæt af tildelinger for rollen efter importen. Fjernes en bruger fra listen, fjernes tildelingen; en tom celle rydder rollen; udelades kolonnen helt, forbliver tildelingerne urørte. Poster uden matchende bruger giver en advarsel og springes over — de blokerer aldrig importen.

!!! note "Ark eksporteret før rollenøgler blev camelCase"
    Interessentrollenøgler følger samme camelCase-konvention som alle andre metamodelnøgler. Et ark eksporteret før den ændring har kolonneoverskrifter som `stakeholder:technical_application_owner`; de kan stadig importeres — overskriften matches til sin camelCase-rolle, når ingen rolle matcher bogstaveligt. Nyeksporterede ark bruger camelCase-formen.


**Livscyklus-datoceller** — kolonnerne `lifecycle_<phase>` (`lifecycle_plan`, `lifecycle_phaseIn`, `lifecycle_active`, `lifecycle_phaseOut`, `lifecycle_endOfLife`) følger samme regel, én dato pr. kolonne: **at tømme en celle fjerner datoen** fra kortet, og udelades kolonnen helt, forbliver datoen uændret. Almindelige værdiceller virker omvendt: en tom celle for beskrivelse, undertype, alias, eksternt ID, overordnet label eller attribut (`attr_<field>`) lader den gemte værdi stå uændret; ryd dem i stedet på kortet eller i Inventar-gitteret.

### Relations-ark

En relation kan bære sine egne værdier — en *brugstype* på en `Organization` → `Application`-forbindelse, en årlig omkostning eller en fritekstbeskrivelse. En `rel:`-celle er en navneliste uden plads til dem, så værdierne bor på `Relations`-arket, én række pr. relation, med kolonnerne `relation_type`, `source_type`, `source_ref`, `target_type`, `target_ref`, `attr_<felt>` og `description`.

Arket indeholder de relationer, hvis type rent faktisk har værdier — de øvrige har intet at udfylde og bor udelukkende på kortarkene. Relationer, der peger *på* et eksporteret kort, er også med; `source_ref` og `target_ref` viser retningen. `attr_<felt>`-kolonnerne er dem fra relationstyperne i denne projektmappe. Der sorteres efter kildekort, så relationstype, så mål.

**Dette ark sætter kun værdier. Det opretter og fjerner aldrig en relation** — det er kortarkets opgave: **at slette en række sletter ingenting**; at redigere dens værdier erstatter det, relationen indeholder; og en række, der nævner to kort, som ikke er forbundet, rapporteres i forhåndsvisningen og springes over — forbind dem i `rel:`-kolonnen, gerne i samme import.

Ældre projektmapper har en `action`-kolonne. Den ignoreres; en række med `action = delete` rapporteres og springes over. Er kortarket og `Relations`-arket uenige, **vinder fjernelsen**.

Arket viser **hver relation for de eksporterede kort**, uanset om typen bærer værdier lige nu — så en relationstype, du netop har givet en værdi, har allerede sin række der. Relationer, der peger *på* et eksporteret kort, er også med; `source_ref` og `target_ref` viser retningen. `attr_<felt>`-kolonnerne er dem fra relationstyperne i denne projektmappe, ikke alle dem, der er defineret i systemet.

En relationstype, der bærer værdier, har **ingen `rel:`-kolonne** — en navneliste kan ikke rumme dem; den redigeres på dette ark. Er kortarket og `Relations`-arket uenige, **vinder fjernelsen**, og forhåndsvisningen siger det.

| relation_type | source_ref | target_ref | action | attr_costTotalAnnual | description |
|---------------|------------|------------|--------|----------------------|-------------|
| app_to_itc    | NexaCore ERP | Oracle Database | upsert | 25000 | Production tier |
| app_to_itc    | OldApp | DB | delete |  |  |

`action` er som standard `upsert`. En række med `action = delete` fjerner den specifikke relation.

### Import

Klik på **Import** i værktøjslinjen, slip projektmappen, og gennemgå forhåndsvisningen før anvendelse. Forhåndsvisningen viser:

![Dialogen Importér kort](../assets/img/da/98b_inventory_import.png)

- **Kort der skal oprettes / opdateres** — samme som før
- **Relationer der skal tilføjes / fjernes** — hver relations-operation kø-stillet af projektmappen
- **Fejl og advarsler** — inklusive tvetydige relations-mål (med kandidat-stier, så du kan disambiguere)

Fejl blokerer anvendelsen. Advarsler (f.eks. ukendt tag, format-version-mismatch) gør det ikke.

### Eksport

Klik på **Export** i værktøjslinjen. Det aktuelle gitter-filter bestemmer indholdet:

- **Single-type-filter aktivt** → ét kort-ark for den type, plus Relations-arket for eventuelle egenskabs-bærende relationer, plus `_Meta`.
- **Intet filter eller multi-type-filter** → ét ark pr. type til stede, plus Relations-arket, plus `_Meta`. Projektmappen er fuldt redigerbar og kan re-importeres uden at miste pr.-type-egenskaber.

Du kan også vælge **Eksportér aktuel visning** i Export-menuen — et fladt enkelt-ark-øjebliksbillede, der afspejler det viste (kun de synlige kolonner, i deres aktuelle rækkefølge, for de filtrerede rækker). Det er beregnet til deling og er **ikke egnet til genimport**. Hvis relationskolonnerne stadig indlæses, venter eksporten på dem, så de aldrig kan ende med at være tomme.

En Excel-celle rummer højst 32.767 tegn. Når en værdi er længere — en meget lang beskrivelse eller ét kort med omkring tusind relationer af samme type — stopper eksporten og angiver kortet og kolonnen i stedet for at skrive en ødelagt fil.

En Excel-celle rummer højst 32.767 tegn. Når en værdi er længere — en meget lang beskrivelse eller ét kort med omkring tusind relationer af samme type — stopper eksporten og angiver kortet og kolonnen i stedet for at skrive en ødelagt fil.

### Round-trip-tips

- Rediger projektmappen i Excel, gem som `.xlsx`, re-importer. Kort lander via `(type, parent_path, name)`-matchning, selv hvis du ikke beholdt `id`-kolonnen.
- At omdøbe et kort bryder den navn-baserede match. Hold `id`-kolonnen udfyldt, når du planlægger at omdøbe og re-importere i den samme projektmappe.
- Nye kort, der refererer til hinanden (forælder-barn eller relation source-target), virker i begge rækkefølger — serveren topologisk-sorterer før anvendelse.
- **Kun `name` og `type` kræves for at oprette et kort.** Felter, der er markeret som *påkrævede* i metamodellen (også på Provider eller enhver anden type), blokerer ikke importen — kortet oprettes alligevel, og mangler afspejles i dets datakvalitetsscore i stedet for at føre til et stille spring.
- **En `/` i et korts egen `name`-kolonne skal ikke escapes.** Escaping (`\/` for en skråstreg, `\\` for en omvendt skråstreg) er kun nødvendig, når du *refererer* til kortet fra en `parent_path`-, `rel:<nøgle>`-, `source_ref`- eller `target_ref`-celle, hvor `/` er stiadskilleren — og selv dér læses en `/` uden escape som en del af navnet, når intet kort findes på den sti, den beskriver.
