# Dashboard

Dashboardet er den første skærm, du ser efter login. Det giver et **hurtigt overblik** over hele enterprise-arkitekturstatussen.

![Dashboard - topvisning](../assets/img/da/01_dashboard.png)

## Topnavigationslinje

Øverst på skærmen finder du **hovednavigationslinjen** med følgende elementer:

- **Turbo EA** (logo): Klik for at vende tilbage til dashboardet fra en hvilken som helst sektion
- **Dashboard**: Oversigt over arkitekturstatussen
- **Lager**: Komplet fortegnelse over alle kort
- **Rapporter**: Visuelle og analytiske rapporter
- **BPM**: Business Process Management (hvis aktiveret)
- **Diagrammer**: Visuel arkitekturdiagrameditor
- **EA-levering**: Styring af arkitekturinitiativer
- **Opgaver**: Ventende opgaver og tildelte undersøgelser
- **Søg kort**: Hurtig søgelinje med autoudfyldning
- **+ Opret**: Knap til hurtigt at oprette nye kort
- **Notifikationsklokke**: Systemadvarsler og [notifikationer](notifications.md)
- **Profilikon**: Sprogvalg, temaskifter, notifikationspræferencer og adgang til administration
- **Støt**: En lilla-lyserød knap ved siden af versionsnummeret i profilmenuen åbner en dialog, der forklarer, hvorfor sponsorering er vigtig, med et link til bloggen og engangs- eller månedlige muligheder via GitHub Sponsors

## Dashboards og widgets

Startsiden består af **dashboards**, der vises som faner øverst på siden. Turbo EA leveres med tre dashboards:

| Dashboard | Hvad det viser |
|-----------|----------------|
| **Oversigt** | Tilstanden for hele landskabet: KPI-felter, diagrammer, de korttyper, der kan gennemses, og den seneste aktivitet |
| **Mit arbejdsområde** | Alt, der er tildelt dig — favoritter, roller, opgaver, undersøgelser og dine seneste ændringer (se [Arbejdsområde-fane](#workspace-tab)) |
| **Administration** | Brugeraktivitet, interessentdækning, ventende godkendelser og interessentkataloget (se [Admin-fane](#admin-tab-stakeholder-directory)) |

Hvert dashboard er et gitter af **widgets**. Du ser kun de widgets, som din rolle tillader — widgets i Oversigt kræver tilladelsen `reports.ea_dashboard`, admin-widgets kræver `admin.users` — og en fane forsvinder, når ingen af dens widgets er synlige for dig. Administratorer kan ændre de indbyggede dashboards og tilføje deres egne (se [Tilpasning af dashboards](#customizing-dashboards)).

Klik på **nåle**-ikonet på en fane for at gøre den til det dashboard, du lander på, når du åbner Turbo EA.

## KPI-felter

Rækken af felter øverst på dashboardet Oversigt viser landskabets nøgletal:

- **Kort i alt**: Antal af alle komponenter, der er registreret på platformen
- **Gennemsnitlig datakvalitet**: Den gennemsnitlige fuldstændighed af alle kort — klik på den for at åbne [datakvalitetsrapporten](reports.md)
- **Godkendt** og **Brudt**: Hvor mange kort der har den pågældende godkendelsesstatus

Hvert felt viser en **tendenspil**, der sammenligner dagens værdi med værdien ved starten af sammenligningsvinduet — 30 dage eller færre, mens historikken stadig indsamles. Billedteksten under felterne angiver det vindue, der faktisk er brugt. Der tages et øjebliksbillede hver dag kl. 02:00 UTC. Tendenser beskriver hele landskabet og vises derfor kun for brugere, der kan læse alle kort; en bruger, hvis rolle skjuler nogle kort, ser værdien uden pilen.

![Dashboard - bundvisning med diagrammer](../assets/img/da/02_dashboard_bottom.png)

## Diagrammer og lister

Under felterne viser dashboardet Oversigt:

- **Kort efter type**: Andelen af hver korttype i dit landskab
- **Godkendelsesstatus**: Hvor mange kort der er godkendte, afventende, brudte eller afviste
- **Fordeling af fuldstændighed**: Hvor mange kort der falder i hvert datakvalitetsinterval
- **Livscyklusoversigt**: Hvor mange kort der er i hver livscyklusfase
- **Gennemse efter type**: Hver korttype med sit antal — klik på en for at åbne [Inventar](inventory.md) forhåndsfiltreret til den type
- **Seneste aktivitet**: Et feed med de seneste ændringer — hvem der redigerede hvad og hvornår
- **Rangliste over datakvalitet**: De personer, der holder deres kort fuldstændige (se nedenfor)
- **Datakvalitet efter korttype**: Et radardiagram over den gennemsnitlige datakvalitet for hver korttype, så de svageste typer træder frem
- **Applikationer efter TIME-model**: Et donut-diagram over applikationerne efter deres TIME-klassificering (Tolerate, Invest, Migrate, Eliminate) — klik på et udsnit for at åbne disse applikationer i Inventar

De sidste to kom i version 2.232.0. En eksisterende installation beholder den oversigt, den har: tilføj dem fra **Tilføj widget**, eller brug **Nulstil til standard** (se [Administrer dashboards](#managing-dashboards)). Applikationer efter TIME-model udelades, hvor korttypen Applikation eller dens felt TIME-model ikke længere findes.

**Seneste aktivitet** viser også, hvad der sker med beslutninger og Statements of Architecture Work — en beslutning oprettet eller tilknyttet et kort, underskrifter anmodet, underskrevet, tilbagekaldt eller afvist, en kommentar sendt — for læsere, der må åbne dem: beslutningshændelser kræver `adr.view` og SoAW-hændelser `soaw.view`. Gennemgangshændelser gemmes fra version 2.200.0; tidligere blev de aldrig gemt.

Ændringer af frit tegnede [diagrammer](diagrams.md) — oprettet, opdateret eller slettet — vises også, og et klik åbner diagrammet (et slettet diagram nævnes ved navn uden link). De vises kun for læsere, der må se diagrammer (`diagrams.view`).

Et klik på en søjle eller et udsnit i et diagram åbner det, der ligger bag: [Inventar](inventory.md) filtreret til de kort for en korttype eller en godkendelsesstatus, livscyklusrapporten for en livscyklusfase og datakvalitetsrapporten for et fuldstændighedsinterval.

### Rangliste over datakvalitet

**Ranglisten over datakvalitet** rangerer de personer, der har en interessentrolle på kort. Som standard rangerer den dem efter den **gennemsnitlige datakvalitet** af deres kort; skift til **antal kort** for at se, hvem der har flest. Hver række viser personens placering, navn, en bjælke i farven for datakvalitetsbåndet for deres gennemsnit, gennemsnittet og antallet af kort, de har. Personer med samme tal deler en placering.

En person vises, når vedkommende har et **minimum antal kort** (som standard tre), så ét enkelt perfekt kort ikke placerer nogen i toppen. Et kort tæller én gang pr. person, uanset hvor mange roller vedkommende har på det, og kun aktive kort tæller. Som standard tæller kun de roller, der tæller med i datakvaliteten — en passiv rolle som *Observer* giver aldrig en plads; widgettens indstillinger kan indsnævre ranglisten til nogle korttyper eller roller eller tælle alle roller. Deaktiverede brugere vises aldrig. Ranglisten beregnes for dig: Et kort, du ikke må se, lægger hverken til nogens antal eller ændrer deres gennemsnit, så to læsere med forskellige tilladelser kan se forskellige tal. Kun navne vises, aldrig e-mailadresser.

Ranglisten kræver tilladelsen `reports.ea_dashboard`, ligesom resten af Oversigts-dashboardet, og et dashboard kan indeholde flere — for eksempel én pr. korttype.

![Dashboard - Rangliste over datakvalitet](../assets/img/en/04_dashboard_quality_leaderboard.png)

## Arbejdsområde-fane { #workspace-tab }

Dashboardet **Mit arbejdsområde** samler alt, der er tildelt dig: favoritter, gemte rapporter, opgaver, ventende undersøgelser, de kort, du har oprettet, seneste aktivitet på dine kort og sektionen **Kort, hvor jeg har en rolle**. Hver af disse er en widget, så en administrator kan omarrangere dem eller placere dem på et andet dashboard.

Den sidste sektion grupperer kort efter den interessentrolle, du har (Application Owner, Business Owner osv.), og viser kortene under hver rolle. Hvis din rolle giver tilladelsen `stakeholders.view` (roller som admin, member og viewer som standard), lader et lille **personsøgnings**-ikon ved siden af sektionens titel dig pege den mod **en anden** — vælg en bruger i autofuldførelsen, og sektionen genindlæses med den brugers roller og kort. Titlen skifter til «Roller, som {name} har». Klik på det lille lukkeikon for at vende tilbage til dine egne roller. Nyttigt til at besvare «hvad ejer den person?» med ét klik.

### Inventarvisninger

Widgetten **Inventarvisninger** viser dine gemte [inventarvisninger](inventory.md) på et dashboard. Den findes på ingen af de indbyggede dashboards: Tilføj den fra skuffen **Tilføj widget** (se [Tilføjelse og gendannelse af widgets](#tilfjelse-og-gendannelse-af-widgets)), hvor den ligger sammen med widgets under **Mit arbejdsområde**.

Den viser op til seks visninger, de nyeste først. Hver række har visningens korttype-ikon, dens navn og på en anden linje dens korttype — eller for en [forespørgselsvisning](inventory.md#query-views) dens sti efterfulgt af antallet af dens betingelser. En terning markerer en forespørgselsvisning, eller en robot, når en AI-assistent har oprettet den, og et globus- eller gruppeikon markerer en offentlig eller delt visning. Klik på en række for at åbne visningen i inventaret; **Vis alle** åbner inventaret.

![Widgetten Inventarvisninger](../assets/img/da/04b_dashboard_inventory_views.png)

Dens tandhjulsknap indstiller **Visninger, der skal vises** — **Alle visninger, jeg kan åbne**, **Mine visninger** eller **Visninger delt med mig** — og en kontakt **Kun forespørgselsvisninger** med en live-forhåndsvisning af resultatet. Et dashboard kan indeholde widgetten mere end én gang, for eksempel **Mine visninger** ved siden af **Visninger delt med mig**. En rolle, der ikke kan åbne gemte visninger, ser en kort besked i stedet for listen.

## Admin-fane — interessentkatalog { #admin-tab-stakeholder-directory }

Dashboardet **Administration** vises for roller med `admin.users`. Ud over sine KPI-felter (aktive brugere, kort uden interessenter, forfaldne opgaver, fastlåste godkendelser, samlet kvalitet) og lister (de mest aktive bidragydere, interessentdækning, inaktive brugere, godkendelsespipeline, systemaktivitet, ikke-tildelte opgaver) slutter det med en widget, **Interessentkatalog**. Den viser hver korttype, der har mindst én interessent, med antallet af forskellige indehavere. Udvid en korttype for at se dens roller, og inde i hver rolle de brugere, der har den, sammen med antallet af kort, de dækker. Klik på en brugers chip for at udvide dennes kortliste direkte — hvert kortnavn er selv et link til kortets detaljeside. Hele træet (korttype → rolle → bruger → kort) hentes i ét enkelt kald, så navigationen er øjeblikkelig. **Aktive brugere** og **Inaktive brugere** går efter samme tidspunkt som **Sidste login** i Brugere og roller: en brugers seneste login eller seneste brug af en logget ind-session.

Et **navnefilter** øverst i widgetten indsnævrer træet til brugere, hvis navn eller e-mail matcher det indtastede; matchende korttyper udvides automatisk, så resultaterne er synlige uden et ekstra klik. Brug det til at besvare «hvor optræder Alice i organisationen?» på et sekund.

Ud over kataloget åbner en lille **hover-popover**, når markøren hviler på en interessents navn andre steder i appen — på et korts fane Interessenter, på en risikoejer i risikoregisteret eller på risikoens detaljeside — og viser den brugers fulde interessentportefølje grupperet efter rolle. Klik på et vilkårligt kort i popoveren for at springe til det. Popoveren henter data én gang pr. bruger pr. session.

## Tilpasning af dashboards { #customizing-dashboards }

Brugere, hvis rolle giver `admin.dashboards` (**Administrer dashboards på startsiden** — som standard Admin-rollen), kan ændre alle dashboards og oprette nye. Alle andre ser dashboards, som de er konfigureret.

![Dashboard - Tilpasningstilstand](../assets/img/da/03_dashboard_customize.png)

### Tilpasningstilstand

Klik på **Tilpas** ved siden af dashboardfanerne for at redigere det aktuelle dashboard. Layoutet er 12 kolonner bredt; i et smallere vindue omarrangeres widgets til seks kolonner, og på en telefon til én, i den rækkefølge de er placeret. I tilpasningstilstand:

- **Flyt** en widget ved at trække i dens håndtag; gitteret er 12 kolonner bredt, og de andre widgets giver plads.
- **Tilpas størrelsen** på en widget fra dens højre kant, nederste kant eller hjørnet, med mus eller berøring (på en telefon eller tablet holdt lodret er layoutet skrivebeskyttet). Widgetten ved siden af tilpasser sig, mens du trækker: den bliver smallere, når naboen vokser, og bredere igen, når naboen skrumper; kan den ikke blive smallere, flyttes den til næste række. Rækkerne nedenunder flytter sig ned og op igen af sig selv. Widgetten flugter med gitteret, mens du trækker, og i tilpasningstilstand holder siden fire tomme rækker fri under den sidste widget, så den nederste række kan trækkes højere; rul først, indtil håndtaget sidder godt inde i vinduet.
- **Fjern** en widget med dens lukkeknap.
- **Konfigurer** et KPI-felt, et diagram, aktivitetsfeedet eller en rangliste over datakvalitet eller en widget med [Inventarvisninger](#inventarvisninger) med tandhjulsknappen.
- **Fortryd** og **gentag** ændringer: **Fortryd** og **Gentag** gennemgår trin for trin de ændringer, der er foretaget, siden Tilpas blev åbnet (ét flyt, én størrelsesændring, tilføjelse, fjernelse eller konfiguration ad gangen) — med de to knapper på værktøjslinjen eller med Ctrl+Z / Ctrl+Shift+Z (⌘ på Mac). **Kassér** fjerner stadig alle på én gang.

Klik på **Gem** for at beholde ændringerne for alle, eller **Kassér ændringer** for at vende tilbage til dashboardet, som det var.

### Tilføjelse og gendannelse af widgets

**Tilføj widget** åbner en skuffe med alle widgets, grupperet som **KPI'er**, **Diagrammer**, **Oversigt**, **Mit arbejdsområde** og **Administration**. Klik på en for at tilføje den til dashboardet; et KPI-felt eller et diagram åbner først sin konfiguration. Nogle widgets findes kun i kataloget og på intet indbygget dashboard — listen med [Inventarvisninger](#inventarvisninger), for eksempel. Hver indbygget widget forbliver i kataloget, så en widget, der er fjernet ved en fejl — for eksempel **Seneste aktivitet** — gendannes ved at tilføje den igen. Widgets, der kun kan forekomme én gang på et dashboard, er nedtonede og markeret som allerede tilføjet, når de er der.

En widget beholder sin egen tilladelse, uanset hvor den placeres: En admin-widget, der er tilføjet til dashboardet Oversigt, vises stadig kun for brugere med `admin.users`.

### Konfiguration af et KPI-felt

Et KPI-felt viser enten en af de indbyggede målinger (kort i alt, datakvalitet, åbne opgaver osv.) eller et tal, du selv definerer:

- **Korttype** (valgfri): Tæl kun kort af én type, eventuelt indsnævret til en undertype, en godkendelsesstatus, en livscyklusfase eller [filtrene](#filters) nedenfor.
- **Måling**: **Antal** kort, **Sum** eller **Gennemsnit** af et tal-, omkostnings- eller procentfelt for den type eller af et [mål](#measures), eller en **Andel** — det indsnævrede antal som procent af de samme kort uden filtrene (for eksempel andelen af godkendte applikationer).
- **En stigning er**: **God** eller **Dårlig** — bestemmer, om en stigende tendens vises i grønt eller rødt.
- **Sparkline**: tegner feltets seneste 30 daglige værdier under tallet.
- **Sekundært tal**: for et indsnævret antal vises **af N** (det ufiltrerede antal) eller **andelen af det samlede** ved siden af tallet.

Et nyt KPI-felt registrerer sin første værdi i det øjeblik, dashboardet gemmes, så dets tendens starter den følgende dag. En sum eller et gennemsnit af et omkostningsfelt vises kun for brugere, der må se omkostninger, tæller kun de kort, der er aktive i det nuværende regnskabsår (reglen i omkostningsrapporten), og nævner det år under værdien. Et initiativs budget eller realiserede omkostning tæller kun dets PPM-linjer for det år, når det har sådanne linjer, som i [omkostningsrapporten](reports.md). Tendensen for en sådan flise blev genstartet én gang med den ændring (version 2.203.2): historik, der var registreret på den gamle måde, blev fjernet, så flisen viser ingen tendens, før et nyt sammenligningspunkt er registreret.

Felter, der får data fra en modulrapport (åbne risici, forfaldne risici, compliancescore, initiativer i fare, processer uden diagram), står i kataloget, når modulet er aktiveret, og du har dets tilladelse; de viser ingen tendens, fordi modulrapporterne ikke gemmer nogen historik.

### Konfiguration af et diagram

Et diagram grupperer kort efter én **dimension** og måler hver gruppe med en **måling**:

| Dimension | Grupperer kort efter |
|-----------|----------------------|
| **Korttype** | Korttype |
| **Undertype** | Undertype for den valgte korttype |
| **Godkendelsesstatus** | Godkendt, afventende, brudt, afvist |
| **Livscyklusfase** | Den aktuelle livscyklusfase |
| **Datakvalitet** | Datakvalitetsinterval (0–25 %, 25–50 %, …) |
| **Oprettelsesmåned** | Måneden, hvor kortet blev oprettet |
| **Et felt** | Ethvert enkeltvalgs- eller ja/nej-felt for den valgte korttype |
| **Hvert kort** | Én gruppe pr. kort af den valgte type — et trækort over omkostning pr. applikation, de applikationer med flest IT-komponenter. De største grupper beholdes (**Viste kategorier (højst)**, som standard tyve, op til to hundrede), og resten samles under *Andet* — eller udelades fra et gennemsnit eller en andel, som ikke kan summeres. Widgetten fortæller det under diagrammet: «Viser de 20 største kort; 37 mere er i «Andet»». Et klik på et kort åbner det |
| **Relateret kort** | Kortet i den anden ende af en relationstype — applikationer pr. organisation, IT-komponenter pr. leverandør, omkostninger pr. forretningsevne. Et kort, der er knyttet til flere relaterede kort, tælles under hvert af dem; kort uden nogen falder under *Ingen*; de tyve største grupper beholdes, og resten samles under *Andre* |
| **EOL-dækning** | Om en applikation eller IT-komponent har et link til endoflife.date, en manuel end-of-life-dato eller ingen af delene |
| **Go-live-måned** / **Måned for livscyklusafslutning** | Den måned, kortets aktive dato eller slutdato for livscyklus falder i, over 18 måneder: seks tilbage og elleve frem — go-lives pr. måned eller en kalender for livscyklusafslutning |

Dimensionsmenuen er grupperet: **Kort**, **Datoer**, **Felter**, **Relaterede kort** og **Sundhed**.

#### Mål { #measures }

Målingen er **Antal kort**, **Sum** eller **Gennemsnit** af et tal-, omkostnings- eller procentfelt eller af et af disse mål: **relationer af en type** på hvert kort (hvor mange IT-komponenter en applikation bruger) eller dets **datakvalitets**score. **Andel** viser det indsnævrede antal som procent af det ufiltrerede pr. gruppe. Kun de korttyper, du kan læse, tilbydes, og omkostningsfelter kun til brugere, der må se omkostninger; en omkostning tæller kun de kort, der er aktive i det nuværende regnskabsår, og diagrammet nævner det år. Et initiativs budget eller realiserede omkostning tæller kun dets PPM-linjer for det år, når det har sådanne linjer.

#### Filtre { #filters }

Ud over en godkendelsesstatus og en livscyklusfase kan et diagram eller en KPI indsnævres til kort, der er **forladte** (ingen relation overhovedet), **forældede** (ikke opdateret i 90 dage), **uden interessenter**, med et **manglende** end-of-life, eller som **har** eller **mangler** en relation af en given type — med de samme definitioner som Inventar-filtrene og datakvalitetsrapporten bruger.

| Diagram | Bedst til |
|---------|-----------|
| **Vandret søjle** / **Søjle** | Sammenligning af grupper, vandret eller lodret |
| **Stablet søjle** | To dimensioner som stablede søjler med en signaturforklaring — korttype efter livscyklusfase, evneniveau efter godkendelsesstatus |
| **Stablede vandrette søjler** | Den vandrette form af stablede søjler, til to dimensioner hvor den første har lange navne — applikationer pr. organisation efter livscyklusfase |
| **Linje** | En tendens over tid, f.eks. kort oprettet pr. måned |
| **Areal** | En linje med det udfyldte område under sig — en tendens over tid, også et KPI's historik |
| **Cirkel** / **Donut** | Andele af en helhed |
| **Radar** | Flere kategorier sammenlignet på én form — den gennemsnitlige datakvalitet for hver korttype; med en anden dimension én form pr. værdi (se nedenfor) |
| **Boble** | Kortene af én type placeret på to mål, med et valgfrit tredje til størrelsen af hver boble (se nedenfor) |
| **Kalender-heatmap** | Hvor mange kort der blev ændret hver dag de seneste tre måneder (se nedenfor) |
| **Verdenskort** | Hvor kort befinder sig: ét punkt pr. by eller land, læst fra et placeringsfelt — organisationer med størrelse efter antal medarbejdere, én division ad gangen (se nedenfor) |
| **Måler** | En rate i forhold til et mål: en andel (de godkendte applikationer), den gennemsnitlige datakvalitet, et procentfelt eller en compliance-score på en skala fra 0–100, eller et antal eller en sum i forhold til et **Mål**. To tærskler (**Advarsel over**, **God over**) deler skalaen i røde, ravgule og grønne bånd, omvendt når en stigning er dårlig; to færdige målere, **Datakvalitet** og **Godkendte applikationer**, findes i kataloget |
| **Heatmap** | To dimensioner på én gang — for eksempel livscyklusfase mod godkendelsesstatus; **Vis værdier på diagrammet** skriver tallet i hver celle |
| **Treemap** | Andele, når der er mange grupper; **Vis værdier på diagrammet** skriver tallet på hver flise |
| **Sankey** | Strømmen af en relationstype mellem de kort, den forbinder, med en dimension efter eget valg i hver ende |

Et Sankey-diagram tager en relationstype og grupperer **hver ende** for sig: efter korttype, undertype, godkendelsesstatus, livscyklusfase, datakvalitet, et felt for den ende af typen eller **selve kortene** — Organisation → Applikation viser, hvilke organisationer der bruger hvilke applikationer, hvor de tyve største kort i hver ende beholdes, og resten samles under *Andet*; widgetten fortæller det under diagrammet, og **Viste kategorier (højst)** hæver grænsen. Et klik på en kortknude åbner kortet.

Et **radardiagram** tegner én form over værdierne i sin dimension på en fælles skala (0–100 for en procent). **Derefter efter** er valgfri: med en anden dimension tegnes én form pr. værdi af den, højst de seks største, hver i sin egen farve med en signaturforklaring. Med færre end tre kategorier tegnes det i stedet som søjler — et radardiagram over to dimensioner som stablede søjler. Et klik på et radardiagram åbner intet.

Et **boblediagram** viser hvert kort af den valgte **Korttype** som én boble, så korttypen er påkrævet:

- **Vandret akse (X)** og **Lodret akse (Y)**: de to mål, der placerer boblen — et tal-, omkostnings- eller procentfelt, antallet af relationer af en type eller datakvalitetsscoren. Et kort uden værdi for en af dem udelades.
- **Boblestørrelse** (valgfri): et tredje mål; større værdier tegner større bobler. Uden mål er alle bobler lige store.
- **Farvelæg efter** (valgfri): en værdi, som hvert kort har én gang — undertype, godkendelsesstatus, livscyklusfase, datakvalitet, EOL-dækning eller et enkeltvalgsfelt — med en signaturforklaring.
- **Viste bobler (højst)**: kortene med de største værdier beholdes, som standard 100 og op til 500 — efter størrelse, når der er et størrelsesmål, ellers efter det vandrette mål; widgetten oplyser, hvor mange flere der ikke vises.

Stiplede linjer markerer midten af hver akse (50 for en procent) og deler diagrammet i fire kvadranter — teknisk mod funktionel pasform, omkostning mod datakvalitet. Når du holder musen over en boble, vises kortet og dets tal; med klik-igennem slået til åbner et klik kortet. Diagrammets filtre indsnævrer kortene som for ethvert diagram. Et omkostningsmål tilbydes kun brugere, der må se omkostninger, og tæller kun de kort, der er aktive i det aktuelle regnskabsår, som alle omkostningsdiagrammer.

Et **kalender-heatmap** har én celle pr. dag de seneste 92 dage, skraveret efter, hvor mange forskellige kort der blev ændret den dag; billedteksten under det angiver antallet af kort ændret over hele perioden. Det tælles fra ændringshistorikken, så et kort redigeret på tre forskellige dage tæller på hver af dem. En ændring er, at selve kortet oprettes, redigeres, arkiveres eller gendannes, dets godkendelsesstatus, relationer, tags, interessenter eller dokumenter; en kommentar, en opgave eller en undersøgelse sendt om kortet tæller ikke. Dets eneste indstilling er en valgfri **Korttype**; det viser kun de kort, du må se, og et klik på en dag åbner intet.

Et **verdenskort** placerer kortene af én **Korttype** på et kort over verden, ét punkt pr. sted, læst fra et tekstfelt på kortet:

- **Placeringsfelt**: tekstfeltet med hvert korts placering, skrevet som **By, Land** — `Munich, Germany`, `Chicago, USA`. Et land alene (`Germany`), eller et fuldt udskrevet land efter et sted, som listen ikke kender (`Flaach, Switzerland`), placerer kortet på det land, tegnet svagere; en placering med flere byer (`Munich & Berlin, Germany`) bruger den første. En amerikansk delstat, en canadisk provins, en australsk delstat eller en britisk landsdel kan stå i stedet for landet (`Austin, TX`, `London, Ontario`, `Perth, Scotland`); når den sidste del kan betyde to lande (`CA` er Canada og Californien), afgør byen, og ligger den i ingen af dem, placeres kortet ikke. En to- eller trebogstavskode, som byen ikke bekræfter, lægges til side i stedet for at blive læst som et land, da en kanton, et Land eller en provins ofte deler bogstaver med et: `Genève, GE` er Genève, ikke Georgien, og `Milano, MI` er Milano. Af samme grund placerer en kode efter et sted, som listen ikke kender, intet (`Satigny, GE`, `Smalltown, US`): kortet tælles som ikke placeret, indtil landet er skrevet ud. `St.` læses som *Saint* eller *Sankt* (`St. Gallen`), og det kinesiske, japanske og arabiske komma adskiller delene ligesom det latinske. En pladsholder som `NA` eller `APAC`, eller en tekst på over 200 tegn, placeres ikke. Steder matches offline mod en medfølgende liste over verdens byer med 15.000 indbyggere eller flere og alle lande, på engelsk og med de almindelige lokale stavemåder (`München`, `Köln`), så et verdenskort virker uden internetforbindelse, og intet sendes ud. Byernes positioner stammer fra [GeoNames](https://www.geonames.org/), licenseret under CC BY 4.0. Kun korttyper med et tekstfelt kan vises på kortet.
- **Punktstørrelse** (valgfri): et tal-, omkostnings- eller procentfelt. Kort på samme sted deler ét punkt, og dets størrelse lægger feltet sammen over de kort, der **ikke har andre placerede kort under sig** i deres hierarki — så en divisions medarbejderantal ikke tælles igen oven i dens teams. Et team uden egen værdi (eller, for en omkostning, uden værdi i det aktuelle regnskabsår) skjuler ikke sin divisions. Med **Antal kort** afhænger punktets størrelse af, hvor mange kort der er der.
- **Kun nedenunder** (valgfri): vælg ét kort for at vise det og alt under det i dets hierarki. Vælgeren viser kortene som et indrykket træ, så et team findes under sin division. To verdenskort side om side, hvert under sin egen division, viser, hvor hver division befinder sig. Kortet gemmes med sin navnesti (`NexaTech Industries / Sales`) som hierarkiet viser det for dig, ikke med et internt id, så widgetten bliver ved med at virke efter en overførsel af arbejdsområdet; hvis kortet omdøbes eller flyttes, eller du ikke må se det, siger widgetten det — vælg det igen. Fordi navnet gemmes sammen med widgetten, kan alle, der kan åbne dashboardet, læse det, også personer, der måske ikke må se selve kortet: indsnævr ikke et bredt delt dashboard til et kort, hvis navn er fortroligt.

Verdenskortet zoomer, så det passer til punkterne; træk for at panorere. Musehjulet ruller stadig dashboardet og zoomer ikke kortet. Når du holder musen over et punkt, vises stedet, dets størrelse og kortene dér; med klik-igennem slået til åbner et klik på et punkt med ét enkelt kort det. Under verdenskortet tæller widgetten de kort, den ikke kunne placere — hold musen over tallet for at se de placeringer, den ikke genkendte — og kortene uden nogen placering. Diagrammets filtre indsnævrer kortene som for ethvert diagram, og en omkostningsstørrelse tæller kun de kort, der er aktive i det aktuelle regnskabsår.

Diagrammer kan også tegne en modulrapport: risici efter niveau eller status, compliancescorer efter regulering, tidsplansstatus i PPM og BPM-modenhed står i kataloget, når modulet er aktiveret, og du har dets tilladelse. En modulrapport kan tegnes som ethvert diagram med én dimension, radar og areal inklusive, men ikke som heatmap, stablet diagram, Sankey, boblediagram, kalender-heatmap eller verdenskort. Tags kan endnu ikke bruges som dimension eller filter.

Færdige diagrammer findes i familien **Diagrammer** i kataloget, hvert tilbudt, når din metamodel har de nødvendige dele:

- **Applikationer pr. organisation**, **Kalender for livscyklusafslutning**, **Forældede kort efter type** og Sankey-diagrammet **Organisation → Applikation**
- **Applikationer efter TIME-model**: et donut-diagram over applikationerne efter TIME-model — tilbydes, når korttypen Applikation har sit felt TIME-model
- **Funktionel vs. teknisk pasform**: et heatmap over applikationernes tekniske egnethed mod deres funktionelle egnethed med antallet i hver celle — tilbydes, når korttypen Applikation har begge felter
- **Datakvalitet efter korttype**: radardiagrammet fra dashboardet Oversigt
- **Kort opdateret pr. dag**: et kalender-heatmap over alle korttyper
- **Organisationer på et verdenskort**: hver organisation placeret efter sin placering, med størrelse efter antal medarbejdere — tilbydes, når Organisation-typen har et tekstfelt **location** (og et talfelt **headCount** til størrelsen)

Slå klik-igennem til, så læsere kan åbne [Inventar](inventory.md) eller rapporten bag en søjle eller et udsnit (søjle-, stablede søjle-, stablede vandrette søjle-, linje-, areal-, cirkel-, donut- og treemap-diagrammer samt kortknuderne i et Sankey-diagram boblerne i et boblediagram og enkeltkortpunkterne i et verdenskort). **Vis værdier på diagrammet** skriver tallet på hver søjle, flise eller celle (søjle-, stablede søjle-, stablede vandrette søjle-, treemap- og heatmap-diagrammer). En forhåndsvisning i dialogen viser diagrammet, som det vil se ud.

### Administration af dashboards { #managing-dashboards }

Menuen **⋮** ved siden af fanerne virker på det aktuelle dashboard:

| Handling | Hvad den gør |
|----------|--------------|
| **Nyt dashboard** | Opretter et tomt dashboard, klar til at blive fyldt med widgets |
| **Duplikér** | Kopierer dashboardet med alle dets widgets — en hurtig start på en variant af et indbygget dashboard |
| **Indstillinger** | Navn, beskrivelse, ikon og **Adgang**: de roller, der må se dashboardet. Lad adgang være tom for at vise det for alle; det indbyggede Admin-dashboard leveres med adgang sat til de roller, der må administrere brugere (Admin-rollen på en ny installation). Under feltet står de rettigheder, dashboardets widgets har brug for: en rolle uden dem ser intet der, uanset hvad adgang er sat til. Brugere med `admin.dashboards` ser altid alle dashboards |
| **Skjul** / **Vis** | Fjerner dashboardet fra alle andres faner uden at slette det |
| **Flyt til venstre** / **Flyt til højre** | Ændrer rækkefølgen af fanerne |
| **Nulstil til standard** | Kun indbyggede dashboards: gendanner de widgets og det layout, Turbo EA leveres med — og for Admin-dashboardet de roller, dets adgang angiver |
| **Slet** | Kun brugerdefinerede dashboards: sletter dashboardet for alle |

En opgradering af Turbo EA overskriver aldrig et dashboard, du har ændret. Når en udgivelse forbedrer et indbygget dashboard, henter **Nulstil til standard** den nye version. En standardwidget bygget på en korttype eller et felt, som din metamodel ikke længere har — Applikationer efter TIME-model uden korttypen Applikations felt TIME-model — udelades ved nulstillingen.

Enhver ændring af et dashboard — oprettet, redigeret, duplikeret, nulstillet eller slettet, herunder hvilke widgets der blev tilføjet eller fjernet — registreres i [revisionsloggen](../admin/audit-log.md#administrative-actions). Dashboards følger med en [overførsel af arbejdsområde](../admin/workspace-transfer.md).
