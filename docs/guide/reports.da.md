# Rapporter

Turbo EA indeholder et kraftfuldt **visuelt rapporteringsmodul**, der gør det muligt at analysere virksomheds­arkitekturen fra forskellige perspektiver. Alle rapporter kan [gemmes til genbrug](saved-reports.md) med deres aktuelle filtre og visningsindstillinger.

![Menu over tilgængelige rapporter](../assets/img/da/09_reports_menu.png)

## Omkostninger i rapporter { #costs-in-reports }

En rapport viser kun et korts omkostninger for personer, der må se dem på selve kortet: brugere, hvis rolle har `costs.view`, og indehavere af en [interessentrolle](../admin/metamodel.md), der viser omkostninger. For alle andre udelades omkostningsfelterne på kort og relationer fra rapporterne Afhængigheder og Matrix, kapabilitetsvarmekortet, proceskortet og BPM-matricerne; en total tæller kun de omkostninger, du må se, og filtrering på en omkostning har ingen virkning.

## Porteføljerapport

![Porteføljerapport](../assets/img/da/10_report_portfolio.png)

**Porteføljerapporten** (**Rapporter → Applikationsportefølje**) viser dine applikationer som farvede chips, grupperet i bokse. To valg i værktøjslinjen styrer den:

- **Gruppér efter** — et hvilket som helst single-select- eller ja/nej-felt på korttypen (f.eks. Forretningskritikalitet, TIME-model) eller en relateret korttype (f.eks. Organisation, Forretningskompetence). Hver værdi bliver til en boks med et antal og en bjælke, der viser dens farvefordeling; applikationer uden værdi havner i en boks *Ikke tildelt nogen …*.
- **Farvelæg apps efter** — et hvilket som helst select-, multi-select- eller ja/nej-felt (f.eks. TIME-model) eller *Ingen farve*.

Ved siden af dem finder du et **Søg**-felt, de sammenfoldelige filtre (**Relateret via**, **Tags**, **Felter**, **Relationsundertyper**), kolonnevælgeren og skiftet mellem **Diagramvisning** / **Tabelvisning**, der viser de samme kort i en sorterbar tabel.

**Farvning og filtrering efter ja/nej- og multi-select-felter** — Ethvert select-, multi-select- og ja/nej-felt på korttypen kan farve kortene og filtrere dem — her, i den fleksible portefølje, på kapabilitetskortet (*Farvelæg apps efter*), i livscyklusrapportens datointervalvisning og i et diagrams *Farvelæg efter*-menu. Et ja/nej-felt vises som **Ja** og **Nej**, et kort med flere værdier i et multi-select-felt vises som **Flere**, og en mulighed, som en administrator har ladet være uden farve, får sin egen farve i forklaringen i stedet for gråtonen for *Ikke angivet*. Ja/nej-felter kan også gruppere kortene — her, i tabellen i omkostningsrapporten og i [inventaret](inventory.md); et multi-select-felt kan ikke, fordi et kort med to værdier ville høre til to grupper.

**Filtrering efter undertype** — Når korttypen har undertyper, begynder filterrækken **Felter** med et filter **Undertype**. Vælg en eller flere undertyper, eller *(tom)* for de kort, der ikke har nogen. Filteret gemmes sammen med rapporten og tages med af **Vis i lageret**.

En typisk anvendelse: gruppér efter **Forretningskritikalitet** og farvelæg efter **TIME-model**. Kritiske applikationer markeret *Migrér* er dine første moderniseringsprioriteter, og administrative applikationer markeret *Eliminér* eller *Migrér* er dine kandidater til udfasning og konsolidering. [EA-begyndervejledningen](../beginners-guide/your-first-analysis.md) viser, hvordan du udleder TIME-model af egnethedsvurderingerne med en beregning.

### AI Portfolio Insights

Når AI er konfigureret, og porteføljeindsigter er aktiveret af en administrator, viser porteføljerapporten en **AI Insights**-knap. Klikker du på den, sendes et resumé af din aktuelle visning til AI-udbyderen, som returnerer strategiske indsigter om koncentrationsrisici, modernisations­muligheder, livscyklus­bekymringer og porteføljebalance. Indsigtspanelet kan foldes sammen og kan regenereres efter ændring af filtre eller gruppering.

### Fra rapport til lager

Et klik på en gruppe åbner et panel med gruppens kort. Panelets knap **Vis i lageret** åbner lageret på præcis dette udsnit. Når rapporten er grupperet efter et af korttypens egne felter, ankommer lageret grupperet efter samme felt: den valgte gruppe er foldet ud, alle andre er foldet sammen (antallene er stadig synlige), og rapportens søgning samt undertype-, attribut-, relations-, tag- og interessentfiltre følger med — klar til «vælg alle» og [masseredigering](inventory.md#mass-edit). Relationsundertypefiltre, tekst-, tal- og datobetingelser og tidslinjens dato følger ikke med, og det gør et interessentvalg heller ikke, når du ikke må se, hvem der er tildelt kort. Ved gruppering efter en relateret korttype (for eksempel Organisation) ankommer lageret i stedet filtreret til det relaterede kort. Knappen skjules, når *indlejrede grupper* er aktive: et sammenlagt undertræ svarer ikke til ét enkelt lagerfilter.

### Sammenfoldning af filtrene

Rækken **Filtre** kan foldes sammen: klik på dens overskrift for at skjule filterkontrollerne og give diagrammet den lodrette plads tilbage. Indstillingen huskes sammen med resten af rapportens konfiguration, så en rapport åbnes igen, præcis som du forlod den. Mens rækken er foldet sammen, viser overskriften stadig, hvor mange filtre der er aktive, og **Ryd alle** er stadig inden for rækkevidde — en sammenfoldet sektion skjuler aldrig, at data er filtreret.

### Filtrering efter interessenter {: #stakeholder-filter }

Rækken **Interessenter** filtrerer kort efter, hvem der har en interessentrolle på dem, for eksempel «Executive Sponsor er Anna, Ben eller Carla». Den har ét valgfelt pr. rolle for korttypen (de første to vises, resten bag en **+N mere**-chip); hvert felt viser de personer, der har rollen på mindst ét kort i rapporten. Vælg flere personer for at beholde de kort, hvor en af dem har rollen, eller **(tom)** for at beholde de kort, hvor ingen har den. Valg i forskellige roller skal alle matche. Rækken vises kun for personer, der må se, hvem der er tildelt et kort, og den læser altid dagens tildelinger, også når porteføljerapporten flyttes frem eller tilbage i tiden med tidslinjen. En person valgt i en gemt rapport, som ikke længere har rollen, bliver stående i valgfeltet, så valget kan ses og fjernes. En gemt rapports eller et delt links interessentfilter ignoreres for en læser uden tilladelsen til at se, hvem der er tildelt kort; gemmer denne læser rapporten, bliver filteret i den.

### Tilføjelse af felter at filtrere på {: #add-filter }

Rækken **Felter** viser korttypens valg- og ja/nej-felter. En administrator kan slå en sektion af felter fra med **Skjult fra filtre** i [kortlayout-editoren](../admin/metamodel.md), hvilket er nyttigt, når en type har mange felter, der sjældent filtreres på. Disse felter vises ikke, men er ikke væk: den stiplede **Tilføj filter**-chip i enden af rækken åbner en liste over alle felter, rækken endnu ikke viser, grupperet efter sektion. Skriv i dens søgefelt for at finde et felt ud fra dets eget navn eller sektionens navn; de bedste match kommer først. Brug piletasterne og Enter, eller klik på et felt, for at føje det til rækken.

- Et tilføjet felt får en lille **×**-knap. Den fjerner rækken og rydder de værdier, der er valgt i den.
- **Ryd alle** rydder værdierne, men beholder de felter, du har tilføjet, så du straks kan vælge nye værdier.
- De tilføjede felter huskes sammen med rapporten: de kommer tilbage, når du åbner den igen, og gemmes i en gemt rapport. **Nulstil til standarder** og valg af en anden korttype fører rækken tilbage til typens standardfelter.
- Et felt med en værdi vises altid, også fra en skjult sektion, så en gemt rapport aldrig filtrerer på noget, du ikke kan se.
- Chippen vises kun, når der er et felt tilbage at tilføje.

**Tilføj filter** lister også typens tekst-, tal- og datofelter, som aldrig vises som standard. Hver art får sin egen kontrol:

| Felttype | Kontrol | Beholder de kort… |
|----------|---------|-------------------|
| Tekst, flerlinjet tekst, URL | et søgefelt | hvis værdi indeholder det, du skriver, uanset store og små bogstaver |
| Tal, procent, omkostning | et **fra**- og et **til**-felt | hvis værdi ligger mellem de to tal, begge inklusive; lad det ene være tomt for «mindst» eller «højst» |
| Dato | en **fra**- og en **til**-dato | hvis dato ligger mellem de to dage, begge inklusive; lad den ene være tom for «fra og med» eller «til og med» |

Et kort uden værdi i det felt matcher ikke et tekst-, tal- eller datofilter. Rapporten indsnævres, mens du skriver; en dato gælder, når du forlader dens felt. Disse filtre tælles i overskriften, nævnes i overskriften på en udskrift eller eksport (fx *Kode: indeholder «ORG-12»*), ryddes af **Ryd alle** og gemmes med rapporten som alle andre.

Omkostningsfelter tilbydes kun til dem, der må se omkostninger. En gemt rapport eller et delt link med et omkostningsfilter indsnævrer intet for en uden denne tilladelse, og filteret vises eller tælles ikke for vedkommende. **Vis i lager** i porteføljerapporten udelader tekst-, tal- og datofiltre, ligesom relationsundertyper, fordi lageret ikke har noget tilsvarende.

Rapporterne Portefølje, Fleksibel portefølje, Kapabilitetskort og Livscyklus, [PPM-tavlen](ppm.md) og webportalernes filterdialog tilbyder alle **Tilføj filter**.

### Tidsrejse { #time-travel }

Tidslinje-skyderen bærer de samme transformationsinstrumenter som [Afhængighedsrapporten](#dependencies-report): markeringer ved hver dato, hvor en applikation går i drift (blå) eller udfases (rød), piller, der navngiver de applikationer, der ændrer sig, mens skyderen står på en markering, pileknapper, der springer fra ændring til ændring, og chips, der opsummerer transformationen, når du kigger fremad («+4 kommer til · −7 udfases» — de indgår også i print- og eksportoverskrifter). Et klik på en markering eller en pille fremhæver de applikationer, der ændrer sig dér — resten af visningen nedtones, mens de pulserer, og en applikation, der allerede er væk på den valgte dato, vises kun under pulseringen og skjules derefter igen.

En relations egne [livscyklusdatoer](card-details.md#when-a-relation-applies) tæller også. Overalt hvor en applikation placeres eller filtreres efter et relateret kort — gruppering efter organisation eller kapabilitet, relationsfiltre, farvning efter en relationsværdi, tabellens gruppekolonne — læses kun de relationer, der gælder på den valgte dato. En applikation, en organisation begynder at bruge i 2027, står under den organisation fra 2027 og frem, og før da bliver den i rapporten under sine andre grupper. Mens rapporten er grupperet efter et relateret kort, er tidslinjen også markeret, hvor disse relationer starter (blå) eller slutter (rød), talt som relationer og ikke som applikationer.

## Fleksibel portefølje

![Fleksibel portefølje — Data Object-portefølje grupperet efter Application, farvet efter Data Sensitivity](../assets/img/da/57_report_flexible_portfolio.png)

**Fleksibel portefølje** bruger samme kontroller som Application Portfolio, men tilføjer en **Card type**-vælger øverst i værktøjslinjen. Brug den til at analysere en portefølje af Business Capabilities, Initiatives, IT Components eller en hvilken som helst anden synlig korttype med samme grupperings-, farvelægnings- og filteroplevelse.

Skærmbilledet ovenfor viser en typisk use case: vælg **Data Object** som korttype, **Group by → Application** for at se hvilke apps der ejer hvilke data, og **Color by → Data Sensitivity** for med et øjekast at fremhæve, hvor fortrolige data ligger.

Ved skift af korttype ryddes valg af gruppering, farvelægning og filtre (de refererer til feltnøgler, der ikke findes på den nye type), og rapporten genindlæses med de felter, relationer og tags, der gælder for den valgte type. Rapporten deler samme tilladelse som Application Portfolio (`reports.portfolio`) og gemmes uafhængigt af den.

### Relationsundertyper

Når et korts relationer bærer en «type»-værdi — for eksempel **anvendelsestypen** (Ejer / Bruger / Interessent) på Organisation→Applikation-relationer eller **supporttypen** på Applikation→Forretningskapabilitet-relationer — kan du farve kortene efter den værdi og filtrere på den. **Gruppér rapporten efter den relaterede korttype** for at bruge dem (f.eks. *Gruppér efter → Organisation* for at låse op for *anvendelsestype*): undertypen vises derefter under gruppen **Relationsundertyper** i *Farvelæg efter*-rullelisten og som sin egen filterrække. Da hvert kort vises under ét relateret kort, farves det efter *den* relation — en applikation, der er *Bruger* af én organisation, vises som Bruger der, selv om den ejes af en anden.

### Medtag underkort

Når en relateret korttype har et hierarki (som Business Capability eller Organisation), har rækken **Relateret via** en **Medtag underkort**-kontakt. Når den er slået til, dækker et valg også alt under det: en overordnet kompetence finder så de kort, der er knyttet til en af dens underkompetencer, og overordnede kort uden egen direkte relation kan også vælges. Kontakten gemmes med rapporten og gælder også i livscyklusrapporten. Så længe den udvider et valg, er knappen **Vis i lageret** i gruppepanelet skjult, fordi inventaret kun filtrerer på direkte relationer.

### Indlejrede grupper

Når du grupperer efter en relateret korttype, der understøtter hierarki (såsom Forretningskompetence eller Organisation), vises en **Indlejrede grupper**-kontakt ved siden af *Gruppér efter*-vælgeren. Aktivér den for at vise grupperne som bokse i bokse efter den relaterede types forælder/barn-hierarki — ligesom kompetencekortet. Vælgeren **Visningsdybde** styrer, hvor mange niveauer der udfoldes: hvert kort vises under sin dybeste synlige gruppe, og grupper under dybdegrænsen ruller deres kort op i den nærmeste synlige forfader. Grene uden kort skjules.

### Vælg antal kolonner

Kortgitteret i rapporterne **Portefølje**, **Fleksibel portefølje**, **Kapabilitetskort** og **Proceskort** har en **kolonnevælger** i værktøjslinjen — tre knapper for én, to eller tre kolonner. Vælg færre kolonner, når kortene er tætpakkede og skal være brede nok til at læses; vælg tre for at se mere af landskabet på én gang. Valget huskes pr. rapport, følger med en [gemt rapport](saved-reports.md) og bruges ved udskrift og eksport. Smalle skærme falder fortsat af sig selv tilbage til én eller to kolonner. Valget forplanter sig nedad: hvert niveau under det første får én kolonne færre. Med én kolonne står niveau 2 i tre kolonner og niveau 3 i to; med tre kolonner forbliver alt derunder stablet i fuld bredde. Et niveau reducerer stadig sig selv, når et kort reelt er for smalt.

## Kompetencekort

Et klik på en kapabilitet åbner et sidepanel med alle applikationer i dens undertræ. På nederste niveau tilbyder panelet **Vis i inventar**, som fører til de applikationer, der er knyttet til den.


![Forretningskompetencekort](../assets/img/da/11_capability_map.png)

**Kompetencekortet** viser et hierarkisk **heatmap** over organisationens forretningskompetencer. Hver blok repræsenterer en kompetence med:

- **Hierarki** — Hovedkompetencer indeholder deres underkompetencer
- **Heatmap-farvelægning** — Blokke er farvet baseret på en valgt metrik (f.eks. antal understøttende applikationer, gennemsnitlig datakvalitet eller risikoniveau)
- **Klik for at udforske** — Klik på en kompetence for at drille ned i dens detaljer og understøttende applikationer

**Afgrænsning til bestemte kapabiliteter** — Som standard tegner kortet alle kapabiliteter. Brug kapabilitetschippen i værktøjslinjen til at åbne en vælger og markere en eller flere kapabiliteter; kortet viser derefter kun disse og alt under dem. Underkapabiliteter medtages automatisk, så hvis du vælger en kapabilitet på øverste niveau, får du hele dens gren. **Visningsdybde** tælles fra de valgte kapabiliteter, så *Niveau 2* altid betyder to niveauer under det, du kigger på. Omfanget gemmes sammen med rapporten, så en gemt rapport åbnes igen på den samme gren.

**Tidsrejse** — Tidslinje-skyderen bærer de samme transformationsinstrumenter som [Afhængighedsrapporten](#dependencies-report): markeringer ved hver dato, hvor en applikation går i drift (blå) eller udfases (rød), piller, der navngiver de applikationer, der ændrer sig, mens skyderen står på en markering, pileknapper, der springer fra ændring til ændring, og chips, der opsummerer transformationen, når du kigger fremad (de indgår også i print- og eksportoverskrifter). Et klik på en markering eller en pille sætter spot på ændringen: med **Vis applikationer** slået til pulserer de ændrede applikationers chips, mens resten nedtones, og en applikation, der allerede er væk på den valgte dato, vises kun under pulseringen; med den slået fra falder fremhævningen på de kompetenceblokke, der indeholder de applikationer, der ændrer sig — blå hvor de kun kommer til, røde hvor de kun udfases, lilla hvor begge dele sker. En applikation står kun under en kapabilitet, så længe relationen mellem dem gælder på den valgte dato, efter relationens egne [livscyklusdatoer](card-details.md#when-a-relation-applies): en applikation, der begynder at understøtte en kapabilitet i 2027, vises under den fra 2027, og en, hvis forbindelse er afsluttet, forlader den, selv om selve applikationen stadig er i drift. Tællinger og omkostninger følger med — **Fordel ligeligt** deler en applikations omkostning kun mellem de kapabiliteter, den understøtter på den dato — og en forbindelse, der starter eller slutter, markeres på tidslinjen som en relation, ikke som en applikation.

**Fordeling af samlede omkostninger** — Med metrikken **Samlede omkostninger** tæller en applikation, der understøtter flere kapabiliteter, fuldt ud på hver af dem (**Fuld**) eller fordeles ligeligt mellem dem (**Fordel ligeligt**). Underkapabiliteter rulles op i deres overordnede kapabiliteter uden at tælle en applikation to gange. Vælgeren **Fordeling** vises ved siden af Heatmap-metrik kun for Samlede omkostninger og gemmes sammen med rapporten.

**Sammenfoldning af filtrene** — Rækken **Applikationsfiltre** kan foldes sammen; klik på dens overskrift for at få pladsen tilbage. Tilstanden gemmes sammen med rapporten, antallet af aktive filtre er stadig synligt på den sammenfoldede overskrift, og **Ryd alle** er stadig inden for rækkevidde uden først at folde ud.

## Livscyklusrapport {: #lifecycle-report }

![Livscyklusrapport](../assets/img/da/12_lifecycle.png)

**Relationers livscyklusser** — Når et kort har relationer med egne datoer (se [Hvornår en relation gælder](card-details.md#when-a-relation-applies)), vises en pil og et tal ved siden af dets navn. Klik på pilen for at vise disse relationer under kortet: hver række begynder med det andet korts navn med relationens verbum under, og tegner relationens egne faser som en tyndere bjælke på den samme tidsakse — planlagte relationer foran i dag, afsluttede nedtonet. Et klik på en relationsrække åbner det andet kort. Knappen i overskriften på navnekolonnen åbner eller folder alle kort på én gang; kort er foldet som standard, og hvilke du har åbnet, gemmes med rapporten. Det virker både med *Alle typer* og med en valgt korttype, og et kort uden egne datoer vises, når det har daterede relationer, så du for eksempel kan se, fra hvornår hver organisation bruger en applikation. I tabelvisningen har hvert kort med daterede relationer den samme pil, og de åbnede relationer vises som egne rækker med det andet korts type, om relationen i dag er *Gældende*, *Planlagt* eller *Afsluttet*, og dens fem datoer. Udskrifter og slide-eksport viser de åbne rækker; Excel-eksporten af tabelvisningen viser hver som *andet kort · verbum* under dets kort. Tallet ved siden af et korts navn tæller dets daterede relationer — hold musen over det for at se hele sætningen. Relationsrækker vises ikke i datointervalvisningen. Kun relationer, hvis andet kort du må se, vises.

![Livscyklusrapport med daterede relationer vist under deres kort](../assets/img/da/105_lifecycle_relations.png)

**Livscyklusrapporten** viser en **tidslinje­visualisering** af, hvornår teknologikomponenter blev introduceret, og hvornår de er planlagt til at blive pensioneret. Kritisk for:

- **Pensionerings­planlægning** — Se hvilke komponenter der nærmer sig end-of-life
- **Investerings­planlægning** — Identificer huller, hvor ny teknologi er nødvendig
- **Migrations­koordinering** — Visualiser overlappende phase-in- og phase-out-perioder

Komponenter vises som vandrette bjælker, der spænder over deres livscyklus-faser: Plan, Phase In, Active, Phase Out og End of Life.

**Afgrænsning til bestemte kort** — Når du har valgt en korttype, åbner chippen ved siden af en vælger: vælg et eller flere kort, og tidslinjen viser kun disse og alt under dem. Underkort medtages automatisk. Chippen er deaktiveret, så længe vælgeren står på *Alle typer*, fordi en afgrænsning kræver ét hierarki.

**Filtrering** — Når en korttype er valgt, tilbyder rapporten den samme **Filtre**-række som **Fleksibel portefølje**: relaterede kort (med *Medtag underkort*), [interessenter](#stakeholder-filter), tags, kortets undertype og dets valgfelter samt relationsundertyper, plus et søgefelt. Forskellige filtre virker sammen (et kort skal opfylde dem alle), mens værdierne valgt inden for ét filter er alternativer. En tekst viser, hvor mange kort der matcher, og **Ryd alle** fjerner alle filtre og beholder de felter, du har [tilføjet til rækken](#add-filter). Filtrene gemmes med rapporten og nævnes enkeltvis i overskriften på en udskrift eller eksport, så publikum ved, hvad tidslinjen dækker. En gemt rapports eller et delt links interessentfilter ignoreres for en læser uden tilladelsen til at se, hvem der er tildelt kort; gemmer denne læser rapporten, bliver filteret i den. Vælg for eksempel jeres driftskompetencer med *Medtag underkort* slået til og tagget *Egenudviklet* for kun at gennemgå de egenudviklede applikationer bag kernedriften — et udgiftsværktøj som Concur bliver i inventaret, men forsvinder fra denne visning. Under *Alle typer* er filtrene ikke tilgængelige, fordi de læser én korttypes felter, relationer og tags.

**Sortering** — Menuen **Sortér efter** ordner tidslinjen og tabellen ens: efter navn, type, undertype, aktuel fase, en fasedato (Planlagt, Indfasning, Aktiv, Udfasning, Udløb) eller et af korttypens enkeltvalgsfelter, som forretningskritikalitet, der følger rækkefølgen af feltets muligheder i stedet for alfabetet. I datointervalvisningen tilbydes i stedet startdato, slutdato og farvefeltet. Pilen ved siden af skifter mellem stigende og faldende; kort uden værdi kommer altid sidst, uanset retningen. Et klik på en kolonneoverskrift i tabellen sorterer på samme måde. Sorteringen gemmes med rapporten, og enhver sortering ud over efter navn står i eksportoverskriften.

## Afhængighedsrapport { #dependencies-report }

![Afhængighedsrapport](../assets/img/da/13_dependencies.png)

**Afhængighedsrapporten** visualiserer **forbindelser mellem komponenter** som en netværksgraf. Noder repræsenterer kort, og kanter repræsenterer relationer. Funktioner:

- **Dybde-kontrol** — Begræns hvor mange hop fra centerknuden der skal vises (BFS-dybde­begrænsning)
- **Type-filtrering** — Vis kun specifikke korttyper, og skjul i [Layered Dependency View](#layered-dependency-view) hele korttyper eller relations­typer
- **Interaktiv udforskning** — Klik på en node for at centrere grafen om det kort
- **Impact-analyse** — Forstå sprængradius af ændringer på en specifik komponent
- **Tidsrejse** — Når du har centreret på et kort (eller skiftet til tabelvisning), kan du trække i tidslinje-skyderen for at se landskabet, som det ser ud på en vilkårlig dato. Kort, der endnu ikke er gået i drift, skjules — et kort træder ind i landskabet på sin **Aktiv**-dato, så et kort, hvis Aktiv-dato stadig ligger forude, eller som slet ikke har en, bliver uden for standardvisningen. Kort, der **kommer til** mellem i dag og en fremtidig dato, er ganske enkelt en del af landskabet på den dato: de har en lilla ramme og intet mærke, for tidsrejsen viser tilstanden, som den bliver. **Udfasede** kort bliver på diagrammet — nedtonede og mærket *UDFASET* — på enhver dato efter deres udfasning, så en transformation viser både, hvad den fjerner, og hvad den efterlader. Kontakten **Behold udfasede kort** i værktøjslinjen skjuler dem, så kun de kort, der er aktive på den valgte dato, vises. Dens modstykke, **Forhåndsvis planlagte kort**, viser kort, der endnu ikke er startet — nedtonede og mærket *PÅ VEJ* — på enhver dato før deres start, så selv en nutids- eller fortidsvisning viser, hvad der kommer. Tidslinjen er markeret ved hver dato, hvor kort på det viste diagram går i drift (blå) eller udfases (rød); klik på en markering for at flytte skyderen direkte til den ændring, eller spring fra ændring til ændring med pilene ved siden af skyderen. Så længe skyderen står på en markering, vises de kort, den tæller, som piller under markeringerne, grupperet bag et **+** for dem, der går i drift, og et **−** for dem, der udfases — hver pille bærer farven fra sin korttype, og et klik fremhæver kun det kort. En markering er blå, hvor kort kun går i drift, rød hvor de kun udfases, og lilla hvor begge dele sker. Når ændringer ligger tæt, samler tidslinjen dem i én markering, der tegnes bredere og mærkes med det interval, den dækker; et kort, der både går i drift og udfases inden for intervallet, nævnes på begge sider. Pilene behandler en samlet markering som ét stop: ét tryk fører hele vejen forbi det, den dækker, i stedet for at gå datoerne bag den igennem én ad gangen. Når skyderen står på en samlet markering, vises landskabet, som det ser ud ved **slutningen** af dens interval — alt, den dækker, er sket — og datoen ved siden af skyderen nævner det interval frem for én enkelt dag. Et klik — og et spring med pilene — fremhæver også de berørte kort: lærredet nedtones et øjeblik, mens de pulserer i markeringens farve, og et udfaset kort, der er skjult af **Behold udfasede kort**, vises kun under pulseringen. Når du kigger fremad, opsummerer chips over skyderen transformationen (+4 kommer til · −7 udfases). Relationer til udfasede kort vises med røde streger — de afhængigheder, transformationen kapper — og så længe skyderen står på en markering, bliver de kort, der udfases der, på diagrammet — nedtonede og mærket *UDFASET* — selv med **Behold udfasede kort** slået fra. De kort, der bliver, markeres dér, hvor deres forbindelser ændrer sig: et rødt ikon for en brudt forbindelse, hvor en nabo udfases, et blåt, hvor en nabo går i drift, og begge, når begge dele sker. Markeringen bærer dem: forlader du den, forsvinder de, så én udfasning ikke længere mærker sine naboer på enhver senere dato. Skyderen gælder alle visninger, og datoen gemmes sammen med rapporten.

    En relation med egne [livscyklusdatoer](card-details.md#when-a-relation-applies) afgør, om det **kort**, den fører til, er en del af visningen, set fra det kort, du har centreret på. Et kort, som visningen kun når via relationer, der ikke gælder på den valgte dato, behandles nøjagtigt som et kort, der selv er planlagt eller udfaset på den dato: Når det kun nås via relationer, der endnu ikke er startet (eller som har en Planlagt- eller Indfasning-dato, men ingen Aktiv-dato, og derfor aldrig er startet), er det et kommende kort — skjult, medmindre **Forhåndsvis planlagte kort** er slået til, og så nedtonet og mærket *PÅ VEJ*; når det kun nås via afsluttede relationer — fra og med deres Udløb-dato — er det et udfaset kort, skjult, medmindre **Behold udfasede kort** er slået til, og så nedtonet og mærket *UDFASET*. Et kort, der nås via mindst én gældende relation, er simpelthen der, og en relation uden datoer gælder altid. Princippet er relativt til det centrerede kort: En applikation, som en organisation først begynder at bruge i 2027, er i dag skjult i den organisations visning, men forbliver synlig fra ethvert kort, den i dag har en gældende relation til. Kort længere ude — naboerne til et udvidet kort — er ikke mere til stede end det kort, de nås igennem, både i Layered Dependency View og i træet. Linjen til et nedtonet kort tegnes nedtonet, i sin egen farve (violet for endnu ikke startet, grå for afsluttet) og med sit eget stiplingsmønster; når du holder musen over den, står der *Planlagt · fra …* eller *Afsluttet …*. På tidslinjen markerer en relation, der bringer et kort ind i visningen, kortet som **går i drift** på sin startdato — nævnt i mærkets mærkater, *PÅ VEJ* før den — og afslutningen af den sidste relation, der når et kort, markerer kortet som **udfasende**; mens du står på det mærke, forbliver kortet på diagrammet, nedtonet og mærket *UDFASET*, selv med **Behold udfasede kort** slået fra, og forsvinder, når du går videre. Kun en relation, der starter eller slutter mellem to kort, som begge bliver i visningen, tælles som en relation frem for et kort og giver de to kort ikonet for vundet eller mistet forbindelse ved det mærke.

Det kort, du sætter i centrum, afgør, hvor meget du ser, så vælgeren viser for hver type de bedst forbundne kort først. En kapabilitet er som regel det mest oplysende valg, fordi det er den eneste korttype, der i ét spring når både målene over den og applikationerne under den. Vælgeren viser **alle kort i beholdningen** — bortset fra arkiverede — uanset hvilken dato tidslinjen står på: det er her, du vælger, hvad du vil se, og skyderen er skjult på dette trin, så et kort, der allerede er udfaset, eller som endnu ikke er gået i drift, kan stadig sættes i centrum. Kort, der har nået slutningen af deres levetid **pr. i dag** (ikke pr. tidslinjens dato), bærer mærket *UDFASET* med deres slutdato; kontakten **Skjul kort ved slutningen af deres levetid** ved siden af typechipsene filtrerer dem fra. Når du først har sat et kort i centrum, kan du skifte til et andet via værktøjslinjens **Centrér på**-liste: den liste er **alfabetisk**, for på det tidspunkt ved du, hvilket kort du er ude efter — de to ordner sig forskelligt med vilje.

### Lagdelt afhængighedsvisning { #layered-dependency-view }

![Lagdelt afhængighedsvisning](../assets/img/da/13b_dependencies_c4.png)

Skift til **lagdelt afhængighedsvisning** ved hjælp af view-mode-knapperne i værktøjslinjen. Dette er Turbo EA's husnotation til at vise afhængigheder mellem kort på tværs af de fire EA-lag — inspireret af ArchiMate's lagdeling og C4-modellens »good defaults«-filosofi, men adskilt fra begge. Den kan også tegnes i [ArchiMate-notation](#archimate-notation) fra menuen **Visningsindstillinger**. Den samme visning genbruges på Kortdetalje-siden (viser kortets umiddelbare afhængigheds­nabolag) og i [TurboLens Architect](turbolens.md#architecture-ai)-guiden, så afhængigheder ser ens ud overalt.

**Læsning af diagrammet**

- **Lagdelte svømmebaner** — Kort er grupperet efter arkitekturlag (Strategy & Transformation, Business Architecture, Application & Data, Technical Architecture) inden i stiplede grænse-rektangler, i fast rækkefølge.
- **Type-farvede noder med ikoner** — Hver node er farvet efter sin korttype og viser korttype-ikonet i sit øverste venstre hjørne, så typer er genkendelige med et øjekast, selv uden farve.
- **Retningsbestemte mærkede kanter** — Kanter følger metamodel-relations-retningen (source → target) og bærer relationens forward label (f.eks. *uses*, *supports*, *runs on*). Når en relation er kvalificeret med en værdi (såsom en Supporttype *Førende*), vises den i kantede parenteser efter etiketten — for eksempel *supports [Førende]*.
- **Foreslåede kort** — I TurboLens Architect-guiden har endnu-ikke-committede kort en stiplet kant og et grønt **NY**-badge.

**Udforskning og navigation**

- **Panorering, zoom, minimap** — Træk i lærredet for at panorere, scroll for at zoome, og brug minimappet til at navigere store diagrammer.
- **Klik for at inspicere** — Klik på en node for at åbne sidepanelet med kortdetaljer.
- **Re-centrér** — Shift-klik eller hold på et kort for at centrere diagrammet om det; værktøjslinjens knapper **Tilbage til kortvælger**, **Forrige kort** og **Næste kort** trinner gennem din navigationshistorik.
- **Fremhævningstilstand** — Hold musen over et kort for at fremhæve dets forbindelser; på touch-enheder slås **Fremhævningstilstand: klik på et kort for at fremhæve dets forbindelser** til i kontrolpanelet for at tap-fremhæve i stedet.
- **Udvidelsestilstand** — Slå **Udvidelsestilstand: klik på et kort for at afsløre alle dets relationer** til i kontrolpanelet, og klik derefter på et kort for at afsløre alle dets relationer efter behov. Det kort, diagrammet er centreret om, har en dobbelt ramme i sin korttypes farve, og hvert kort, du udvider, har en tyndere — så dine pejlemærker forbliver synlige, efterhånden som diagrammet vokser.
- **Vis forælder / Vis underordnede** — To målrettede alternativer til udvidelsestilstand. Slå **Vis forælder** (pil op) eller **Vis underordnede** (pil ned) til i kontrolpanelet, og klik derefter på et kort for kun at tilføje dets overordnede hierarkielement eller dets direkte underordnede til diagrammet. Viste kort bliver på diagrammet — så du kan kombinere forældre og underordnede — og fjernes, når du centrerer visningen igen eller nulstiller den.
- **Ingen centerkort påkrævet** — På Afhængighedsrapporten viser den lagdelte afhængighedsvisning alle kort, der matcher det aktuelle type-filter, så du behøver ikke at vælge et startkort først.

**Tilpasning af visningen** (fra værktøjslinjen)

- **Vis på kortet** — En dedikeret knap på værktøjslinjen (øje-ikonet) viser som **afkrydsningsfelter** alt, hvad et kort kan vise: **type**-etiketten, **undertypen**, **aliasset** (kun på kort der har et), en **livscyklusprik** og hvert tilgængeligt **attributfelt**, placeret under den korttype, det hører til. De første to afkrydsede linjer vises på selve kortet i den rækkefølge, menuen viser dem — typeetiketten tæller som en af de to — og hele sættet i værktøjstippet. Et mærke på knappen tæller, hvad der vises nu. Valgene huskes mellem besøg og følger med **Opret diagram**: et DrawIO-diagram genereret fra denne rapport åbner med de samme linjer, valgt fra den samme menu — dér dem alle, for en diagramfigur vokser, så der er plads, mens en rapportknude ikke gør. På en telefon åbnes listen i fuld skærm. **Ryd alle** fjerner alle flueben på én gang.
- **Filtrer visningen** — Tragtknappen åbner én menu, der afgør, hvad diagrammet overhovedet tegner, i to afsnit. Et mærke på knappen tæller alt, hvad der lige nu er skjult i begge. På en telefon åbner menuen som et fuldskærmsark med begge afsnit. Valgene huskes mellem besøg.
    - **Korttyper** viser hver korttype på diagrammet sammen med, hvor mange kort af den type der er. Fjern fluebenet ved en type for at tage dens kort, og alle relationer der rører dem, ud af visningen — nyttigt, når du vil læse, hvordan applikationer afhænger af it-komponenter, uden de kompetencer der følger med. Det centrerede kort vises altid, uanset type.
    - **Relationstyper**, nedenunder, viser hver relationstype, der er tegnet på diagrammet, navngivet efter sit verbum og de to korttyper, den forbinder (for eksempel *bruger · Applikation → It-komponent*), sammen med hvor mange linjer af den type der er. Fjern fluebenet ved en type for at tage dens linjer af visningen — nyttigt, når du kun vil læse, hvordan applikationer kører på it-komponenter, uden de kompetencer de understøtter. Et kort, der kun var forbundet med det centrerede kort via de skjulte linjer, forlader også visningen, sammen med alt, som kun det forbandt; et kort, der stadig er forbundet med det centrerede kort via relationstyper, du beholdt, bliver stående, og et kort, der slet ikke var forbundet med det (for eksempel fordi afsnittet **Korttyper** skjulte kortet imellem), lades som det er. Det centrerede kort vises altid. Afsnittet vises kun, når diagrammet har linjer.

    I begge afsnit bliver en skjult post stående på listen, så den kan hentes tilbage, afsnittets overskrift tæller, hvad afsnittet skjuler, og afsnittets eget **Vis alle** gendanner alt i afsnittet uden at røre det andet. Hvert afsnit tæller, hvad der er i visningen, før dets eget filter anvendes, så et antal kan være højere end det tegnede — at skjule en relationstype kan fjerne kort, som **Korttyper** stadig tæller, og en linje, hvis kort forlader visningen med dem, tælles stadig under sin relationstype. Menuen hører til Layered Dependency View og gælder derfor overalt, hvor visningen optræder: denne rapport, kortets afsnit Afhængigheder, TurboLens Architect-guiden og en gemt TurboLens-vurdering samt enhver udvidelsesside, der indlejrer visningen. Træ- og tabelvisningerne i denne rapport filtreres ikke. Hvis filtrene ikke efterlader noget at tegne, tilbyder den tomme visning **Vis alle**, som gendanner alle korttyper og relationstyper.
- **Notation** — Vælg, hvordan visningen tegnes: **Standardnotation** (standard), Turbo EA's egne farvede kort og navngivne pile, eller **ArchiMate-notation**, som tegner hvert kort og hver relation, hvis type har en ArchiMate®-tilknytning, som det pågældende ArchiMate-element eller den pågældende ArchiMate-relation — se [ArchiMate-notation](#archimate-notation) nedenfor. Valget står øverst i menuen **Visningsindstillinger**, huskes i din browser sammen med de andre visningsindstillinger og gælder overalt, hvor den lagdelte afhængighedsvisning vises: denne rapport, et korts Afhængigheder-sektion og TurboLens Architect-visningerne. Det gemmes ikke i en gemt rapport.
- **Vis kortlogoer** — Et kort med sit eget logo viser det i øverste venstre hjørne med korttypeikonet som et lille mærke oven på, så både produktet og korttypen kan aflæses. Slået til som standard; slå det fra i menuen **Visningsindstillinger** for et udsmykningsfrit diagram. Kort uden logo — og alle kort af en type, hvor en administrator har slået logoer fra — ser uændrede ud i begge tilfælde. Logoer kommer med i billedeksporter.
- **Vis kort ved slutningen af deres levetid** — Relaterede kort, der har nået slutningen af levetiden **på den dato, der er valgt på tidslinjen**, skjules som standard for at holde grafen fokuseret; slå denne til/fra (i menuen **Visningsindstillinger**) for at vise dem igen. Det kort, du er centreret om, vises altid, også hvis det selv er ved slutningen af sin levetid.
- **Saml relationer** — På et tæt diagram kan hver linje tegnet for sig skjule landskabets form. Slå dette til i menuen **Visningsindstillinger** for at samle de relaterede kort i kasser og tegne én forbindelse mellem to kasser, mærket med hvor mange relationer den står for: tallet sidder i en pille på linjen, og linjen tegnes kraftigere, jo flere relationer den bærer, så en afhængigheds vægt kan aflæses med ét blik. Vælg, hvad kasserne er: **Efter lag**, **Efter korttype** (én kasse pr. type, fx *Applikationer (8)*) eller **Efter undertype**. Relationer mellem to kort i samme kasse tegnes stadig inde i den, og det centrerede kort står fortsat for sig selv, så du med ét blik ser, hvordan det forholder sig til hver del af landskabet. Så længe relationer er samlet, sættes de fire lagbaner til side, og kasserne placeres efter, hvad de forbinder — det holder forbindelserne korte i stedet for at lade dem løbe hele diagrammets højde; **Efter lag** giver dig lagene igen. Hold musen over en forbindelse for at se de relationer, den har samlet, eller over et kort for kun at fremhæve dets egne. Kasserne kan trækkes ligesom lagbanerne, og deres kort følger med. **Opret diagram** virker også på en samlet visning, med et forbehold, der vises først — se nedenfor.
- **Vis relationsetiketter** — Hver relations udsagnsord (*understøtter*, *bruger*, …) tegnes på dens linje. Slået til som standard; slå det fra i menuen **Visningsindstillinger** for et renere lærred i et tæt landskab. Linjerne og deres pilespidser viser stadig, hvad der er forbundet med hvad, og i hvilken retning.
- **Vis relationsværdier** — Mange relationer kan kvalificeres med en værdi (f.eks. understøtter en applikation en kapabilitet som *Førende*, *Understøttende* eller *Ingen understøttelse*). Når den er slået til (standard), vises disse værdier i kantede parenteser ved siden af relationsetiketten (*supports [Førende]*) og inkluderes i billedeksporter. Slå den fra i menuen **Visningsindstillinger** for en renere visning; relationer uden værdi er uændrede uanset hvad. Afkrydsede ja/nej-oplysninger vises også, så en *CRUD*-relation læses som *CRUD [Opret · Læs]* med kun de felter, der er krydset af. En etiket, der er for lang til én linje, fortsætter på en anden linje med værdierne under verbet i stedet for at blive afkortet.
- **Linjestil** — Vælg, hvordan forbindelseslinjer tegnes i hvile: **massiv**, **prikket**, **stiplet** (standard) eller **lang stiplet**, fra menuen **Visningsindstillinger**. Når du holder markøren over en linje, tegnes den altid massiv, og en afbrudt afhængighed beholder sine egne streger. I **ArchiMate**-notation gælder linjestilen kun for relationer uden ArchiMate-tilknytning: En linje tegnet som en ArchiMate-relation beholder altid relationens egen linje.
- **Relationer, der ikke gælder** — En relation kan have egne [livscyklusdatoer](card-details.md#when-a-relation-applies). På den dato, visningen tegnes for — tidslinjens dato i denne rapport, i dag alle andre steder — skjuler en relation, der ikke gælder, det **kort**, den fører til, set fra det centrerede kort, medmindre en anden gældende relation når det kort: Kortet behandles som et planlagt eller udfaset kort. Kortets Afhængigheder-sektion viser landskabet i dag, så et sådant kort er simpelthen ikke der; denne rapport viser det nedtonet og mærket, når dens kontakt **Forhåndsvis planlagte kort** eller **Behold udfasede kort** beholder det. Linjen til et sådant kort tegnes nedtonet — violet med punktstreg, når relationen endnu ikke er startet, grå med fine prikker, når den er afsluttet — uanset linjestilen, og når du holder musen over den, står der *Planlagt · fra …* eller *Afsluttet …* før dens beskrivelse. **Opret diagram** tager de tegnede kort og linjer med.
- **Omarrangér** — Træk et kort for at flytte det inden for dets lag, eller træk en hel **lag-boks** for at flytte den med alle dens kort. **Nulstil visning** (i venstre værktøjslinje) gendanner den automatiske placering og rydder al udforskning. En lag-boks vokser af sig selv, når du trækker et kort mod dens kant, så et kort kan flyttes ud over det sted, hvor boksen oprindeligt sluttede. Den skrumper igen, når du trækker kortet tilbage, men aldrig under sin oprindelige størrelse. Kasserne under **Saml relationer** vokser og skrumper på samme måde. **Opret diagram** tager hver boks i dens aktuelle størrelse, og **Nulstil visning** gendanner de automatiske størrelser.
- **Baggrund** — Skift lærredsbaggrunden mellem gitter, prikker og ingen.
- **Eksport og fuldskærm** — Eksportér diagrammet til **PNG** eller **SVG**, eller åbn det i **fuldskærm**.
- **Opret diagram** — Forvandl den aktuelle visning til et nyt, redigerbart diagram i [diagrammodulet](diagrams.md). Kort, relationer og de fire arkitekturlag genskabes, og hver figur forbliver knyttet til sit inventarkort. Forbindelsernes føring følger også med: linjer beholder de knæk og tilslutningspunkter, rapporten har regnet ud, så diagrammet åbner med rapportens udseende i stedet for at blive ført om fra bunden. Knappen tilbyder to notationer. **Standardnotation** tegner kort og linjer, som rapporten gør. **ArchiMate-notation** tegner hvert kort, hvis korttype (eller undertype) er knyttet til et ArchiMate®-element, som dette elements ArchiMate 4-form i sit lags farve, og hver linje, hvis relationstype er knyttet, som den ArchiMate-relation uden verbum; et kort eller en relationstype uden tilknytning beholder standardudseendet, og lagbanerne, kasserne og forbindelserne er de samme i begge. Valget er uafhængigt af den **Notation**, der vises på skærmen: Begge visninger tilbyder begge notationer. Du bliver bedt om et navn og føres derefter direkte til det nye diagram, som åbner i den valgte notation. Tilgængelig for brugere, der kan oprette diagrammer. Fra en visning med **Saml relationer** slået til bliver hver kasse i diagrammet til en beholder med sine kort indeni — stadig knyttet til beholdningen — mens forbindelserne mellem kasser tegnes som pynt med dagens tal: de følger ikke beholdningen, kan ikke synkroniseres og markeres ikke, når relationer ændres. En dialog fortæller det, før du bliver bedt om navnet.

![Relationer samlet efter korttype](../assets/img/da/13c_dependencies_aggregate.png)

#### ArchiMate-notation {: #archimate-notation }

![Den lagdelte afhængighedsvisning i ArchiMate-notation](../assets/img/da/13d_dependencies_archimate.png)

Når **Notation** er sat til **ArchiMate-notation** i menuen **Visningsindstillinger**, tegner den lagdelte afhængighedsvisning landskabet, som et [ArchiMate®-diagram](diagrams.md#archimate-notation) gør, overalt hvor metamodellen siger hvordan:

- **Kort som ArchiMate-elementer.** Et kort, hvis korttype — eller undertype — er knyttet til et ArchiMate-element i [metamodellen](../admin/metamodel.md#archimate-mapping), tegnes som det ArchiMate 4-element i sit lags farve: den samme form og farve, som et ArchiMate-diagram i diagrammodulet bruger. Kortet beholder sit navn og de tekstlinjer, der er valgt under **Vis på kortet**, viser elementets symbol i sit øverste højre hjørne og livscyklusprikken i sit øverste venstre hjørne (også på sprog, der skrives fra højre mod venstre, da formen ikke spejles), og har hverken logo eller korttype-ikon — formen siger, hvilken slags ting kortet er. Formerne beholder deres lyse fyld og mørke tekst også i det mørke tema.
- **Tidslinjetilstande på omridset.** På tidslinjen får elementets eget omrids tilstandsfarven: massivt for et kort, der går i drift ved det valgte mærke, lang stiplet for et planlagt eller udfaset kort; et foreslået kort i TurboLens Architect-guiden har et lang stiplet omrids. Mærkerne (*NY*, *PÅ VEJ*, *UDFASET*, …) og nedtoningen forbliver som i standardnotation.
- **Relationer som ArchiMate-relationer.** En relation, hvis relationstype er knyttet til en ArchiMate-relation, tegnes med den relations linjeender og streger (Betjening, Realisering, Tildeling, Adgang, Flow, Udløsning, …) og viser intet verbum; hold markøren over linjen for at læse den, sammen med relationens flowretning, når den har en, og relationen ikke er *Flow*. Relationens egne streger går altid forud for **Linjestil** og for stregerne på en relation, der ikke gælder, så en planlagt, afsluttet eller afbrudt relation stadig kan kendes på sin farve og nedtoning. En relationstype, der er knyttet til *Flow*, peger den vej, relationens egen flowretning går.
- **Alt andet forbliver, som det er.** En kort- eller relationstype uden ArchiMate-tilknytning, forælder/barn-linjerne, lagbanerne og, med **Saml relationer** slået til, kasserne og de samlede forbindelser ser præcis ud som i standardnotation, verber inklusive.

En administrator knytter korttyper, undertyper og relationstyper til i metamodellens [ArchiMate®-tilknytning](../admin/metamodel.md#archimate-mapping). **Opret diagram** tilbyder stadig begge notationer, uanset hvilken der vises på skærmen.

## Omkostningsrapport { #cost-report }

![Omkostningsrapport](../assets/img/da/34_report_cost.png)

**Omkostningsrapporten** giver finansiel analyse af dit teknologilandskab:

- **Treemap-visning** — Indlejrede rektangler størrelses-justeret efter omkostning, med valgfri gruppering (f.eks. efter organisation eller kompetence)
- **Bar chart-visning** — Omkostnings­sammenligning på tværs af komponenter
- **Card Type** — Vælg hvilken korttype rapporten er bygget omkring (Application, IT Component, Provider, …).

Kun kort, hvis omkostninger du må se, vises og tælles. Det har betydning, når din rolle er nægtet **Vis** på en korttype, og en interessentrolle åbner enkelte kort af den: et kort, hvis omkostninger den rolle ikke viser, udelades af listen, grupperne og totalerne.

### Regnskabsår

Omkostninger er årlige, så rapporten viser dem for **det indeværende regnskabsår** — en chip i værktøjslinjen angiver det, for eksempel **Regnskabsår 2026 (indeværende)** (eller *Regnskabsår 2025–2026 (indeværende)*, når jeres regnskabsår ikke starter i januar). Et korts årlige omkostning tæller **fuldt ud**, når det indeværende regnskabsår ligger mellem det år, hvor kortet bliver **Aktiv**, og det år, hvor dets **Udløb** falder, begge inklusive. Intet fordeles forholdsmæssigt: En applikation, der udfases i november, bærer stadig hele sin årlige omkostning i år. Et kort, hvis udløb faldt i et tidligere regnskabsår, tælles ikke med.

Manglende livscyklusdatoer læses som i rapporterne med tidsrejse:

- **Ingen Aktiv-dato, men en Planlagt- eller Indfasning-dato** — kortet er stadig planlagt og tælles ikke med.
- **Ingen Udløb-dato** — kortet tæller fra det år, hvor det bliver aktivt.
- **Ingen livscyklusdatoer overhovedet** — kortet tæller.

Reglen gælder for alt på siden — totalerne, treemap'et, tabellen, **Omkostningskilde**-sammentællinger (en udfaset IT-komponent holder op med at tælle med i sin applikations total) og drill-down — og regnskabsåret udskrives i rapportens sidehoved. Der er ingen mulighed for at vælge andre år: Et kort har ét årligt beløb, og de reelle omkostninger ændrer sig fra år til år, så det samme tal vist for et andet år ville være misvisende. En administrator angiver, hvilken måned regnskabsåret starter i, under [Indstillinger → Generelt](../admin/settings.md).

**Initiativer med PPM-budget- eller omkostningslinjer.** Et initiativs felter **Budget** og **Realiseret omkostning** rummer summen af dets [PPM](ppm.md)-linjer på tværs af alle regnskabsår, så rapporten læser dem ikke som ét års omkostning. Når et initiativ har budgetlinjer, tæller dets budget kun linjerne for det aktuelle regnskabsår; når det har omkostningslinjer, tæller dets realiserede omkostning kun linjerne dateret i det aktuelle regnskabsår. En omkostningslinje uden dato hører ikke til noget regnskabsår og udelades. Reglen gælder overalt, hvor feltet læses — selve initiativet, en **Cost Source**-sammentælling op på forretningsevner eller applikationer og **Fordel ligeligt**, som deler årets tal. Når nogle af dets linjer falder i andre regnskabsår, tilføjer tabellen og treemap-værktøjstippet en note — *Fra PPM-linjer · tæller kun regnskabsår 2026 · … på tværs af alle år* — med året og summen af alle dets linjer på tværs af alle år; under **Fordel ligeligt** i en drill-down deles denne sum på samme måde som årets tal. Et initiativ uden den slags linjer tæller tallet, der er gemt på kortet, som det er. Når PPM-modulet er slået til, og tallet er indtastet på kortet, siger en anden note det: det er et tal for alle år, som tælles fuldt ud, og tilføjes der PPM-linjer, ville det blive talt pr. regnskabsår. Et tal, som et beregnet felt skriver, får ingen note og bruges, som det er — det kan allerede være årets tal, for eksempel en formel over `ppm.byYear` (se [Beregninger](../admin/calculations.md)). Med PPM-modulet slået til hedder de to felter **Budget (PPM)** og **Realiseret omkostning (PPM)** i vælgerne **Omkostningsfelt** og **Cost Source**. Hvert hjælpeikon og hver note på siden åbner ved et tryk såvel som ved hover, og et tryk på en note ved siden af et korts navn åbner ikke kortet. Selve kortet viser stadig denne sum på tværs af alle år. Livscyklusreglen ovenfor afgør stadig, om et initiativ overhovedet tæller med.

### Cost Source

Når den valgte korttype har mindst én relations­type, der peger på en type, der ejer et omkostningsfelt, vises en **Cost Source**-vælger ved siden af **Card Type**. Den lader dig vælge, hvor tallene kommer fra:

- **Direct (this card type)** — standard; summerer omkostningsfeltet på de viste kort selv. Brug dette, når du ser direkte på *Applications* eller *IT Components*.
- **Aggregate from related cards** — marker en eller flere `Type · Field`-poster (for eksempel `Application · Total Annual Cost`, `IT Component · Total Annual Cost`). Hvert primær-korts tal bliver så summen af det felt på tværs af dets relaterede kort.

Vælgeren er **multi-valg**, så en enkelt opsamling kan kombinere flere relaterede typer i én bevægelse. For eksempel, når du ser **Provider** for *Microsoft*, viser markering af både `Application · Total Annual Cost` og `IT Component · Total Annual Cost` leverandørens fulde fodaftryk — Teams, M365, Azure og enhver anden Microsoft-leveret komponent — som ét tal.

#### Fordeling: Fuld eller Fordel ligeligt

Inden for ét rektangel bliver intet talt to gange:

- Hver post er et unikt `(target type, cost field)`-par — dropdownen tilbyder hvert par præcis én gang, selv når flere relations­typer når den samme target-type.
- Inden for et enkelt par bidrager et kort, der er linket gennem flere relationstyper, stadig kun med sin omkostning én gang.

På tværs af rektangler kan et relateret kort være linket til flere af de viste kort — ét initiativ, der forbedrer to kapabiliteter, én IT-komponent, der betjener tre applikationer. Vælgeren **Fordeling** ved siden af Cost Source-vælgeren afgør, hvordan et sådant kort tælles:

- **Fuld** (standard) — det relaterede korts samlede omkostning tæller på hvert vist kort, det er linket til. Det er en effektvisning: hvert rektangel viser, hvor mange penge der afhænger af det kort. Tallet **Samlede omkostninger** tæller stadig hvert relateret kort én gang, så det er ikke summen af rektanglerne; en billedtekst under det gør opmærksom på det. Et rektangel, hvis kilder deles med andre kort, angiver hvor mange i sin tooltip, og tabellen markerer det med et link-ikon.
- **Fordel ligeligt** — det relaterede korts omkostning divideres med antallet af aktive kort af den viste type, det er linket til. Et initiativ på 50.000, der forbedrer to kapabiliteter, lægger 25.000 til hver, så rektanglerne tilsammen giver totalen.

Andelen er en egenskab ved landskabet, ikke ved visningen: at afgrænse rapporten til nogle få kort eller drille ned i et rektangel ændrer den ikke. Kort, du ikke har tilladelse til at se, tæller aldrig med — hverken som omkostningskilde eller i det antal, en omkostning deles med. Valget gemmes sammen med rapporten.

Et lille **hjælpe-ikon (?)** ved siden af vælgeren forklarer de to fordelingsvalg ved hover.

Listen over muligheder genereres fra din metamodel — relations­typer og omkostningsfelter opdages ved render-tid, så en hvilken som helst brugerdefineret korttype eller relation, du tilføjer, bliver automatisk en gyldig Cost Source.

### Dril ned i et rektangel

Når mindst én Cost Source er aktiv, er treemap-rektanglerne **klikbare**. Klik på et rektangel erstatter diagrammet med nedbrydningen af rektanglets omkostning — de relaterede kort, der bidrog til dens opsamling, størrelses-justeret efter deres direkte omkostning. En brødkrumme vises over diagrammet, f.eks. **All Applications › NexaCore ERP**; klik på et segment for at gå tilbage.

- **Enkelt Cost Source aktiv** — drill gengiver én treemap over de relaterede kort (f.eks. ved klik på *NexaCore ERP* med `IT Component · Total Annual Cost` markeret vises de IT Components, der er linket til NexaCore ERP, størrelses-justeret efter deres årlige omkostning).
- **Flere Cost Sources aktive** — drill gengiver **én treemap pr. kilde side om side** (1 kolonne på smalle viewports, 2 på brede). Hvert panel har sin egen overskrift, sit eget total og sit eget pr.-panel `% af total` i tooltip'en — så forskellige korttyper forbliver på deres egen skala i stedet for at blive presset ind i ét diagram.

Med **Fordel ligeligt** viser de drillede kort deres andel af det rektangel, du klikkede på, så panelets total svarer til rektanglets omkostning.

Cost Source-valget og andre filtre bevares, mens du driller, og det drillede niveau er en del af den gemte rapports konfiguration — at gemme en rapport, mens du har drillet ind, genåbner direkte på det niveau. Uden **nogen** Cost Source aktiv åbner klik på et rektangel kort-sidepanelet i stedet (der er intet at bryde ned).

**Afgrænsning til bestemte kort** — Chippen ved siden af korttypevælgeren åbner en vælger: vælg et eller flere kort, og træstrukturen, totalerne og tabellen afgrænses til disse og alt under dem. Chippen skjules, mens du er inde i et rektangel, da det allerede har flyttet dig til en anden korttype; forlad det, og afgrænsningen er der stadig.

## Matrixrapport

![Matrixrapport](../assets/img/da/35_report_matrix.png)

**Matrixrapporten** opretter et **krydsreference­gitter** mellem to korttyper. For eksempel:

- **Rækker** — Applications
- **Kolonner** — Business Capabilities
- **Celler** — Indikerer om en relation eksisterer (og hvor mange)

Dette er nyttigt til at identificere dækningshuller (kompetencer uden understøttende applikationer) eller redundanser (kompetencer understøttet af for mange applikationer).

Brug kontakten **Skjul ikke-relaterede kort** for at skjule rækker og kolonner for kort uden relationer, så kun kort, der indgår i mindst én relation, vises. Den fulde visning med alle kort forbliver standardindstillingen.

### Hvad hver celle viser

Kontrollen **Cellevisning** tilbyder fire muligheder:

- **Findes (prik)** — en prik alle steder, hvor der findes en relation.
- **Antal (heatmap)** — hvor mange relationer der er, tonet efter tæthed.
- **Værdier (koder)** — ét farvekodet bogstav pr. relationsværdi med en signaturforklaring over gitteret. Bedst til en stor matrix.
- **Værdier (etiketter)** — værdinavnene i fuld længde. Kolonnerne bliver bredere, så det passer til en mindre matrix.

Bogstaverne og navnene kommer fra de attributter, dine relationstyper erklærer, og vises på dit eget sprog. En CRUD-relation læses `C R U D`; en ejerskabsrelation viser sine egne værdier. Tilføj en værdi til en relationstype i [metamodellen](../admin/metamodel.md), så dukker den op her uden yderligere opsætning. En sammenklappet gruppecelle viser altid et antal, fordi den kan spænde over mange forskellige værdier — udvid et niveau for at se dem.

Et kort med underliggende kort i hierarkiet kan også bære sine egne relationer. Når det gør, får det sin egen række (eller kolonne) med etiketten **(selv)** lige under sin gruppeoverskrift, så de relationer har et sted at vise sig i stedet for at gå tabt mellem forælderen og dens børn. Klap niveauet sammen, og de tælles med i gruppens celle sammen med børnenes.

### Filtrering på relation

Filterlinjen over gitteret indsnævrer matricen til de relationer, du er interesseret i:

- **Relationstype** — når de to korttyper er forbundet i begge retninger.
- **Retning** — om rækkens kort er relationens kilde eller mål.
- **Værdier** — ét filter pr. attribut, som relationstyperne erklærer, inklusive «(tom)» for relationer, hvor værdien aldrig blev sat.

Filtrering tømmer cellerne for de kort, der ikke længere matcher, så **Skjul kort uden match** efterlader kun dem, der gør. Nogle eksempler:

- Applikation × Dataobjekt filtreret på *Opret* — hvilke applikationer der er kildesystem for hvert dataobjekt.
- Applikation × Grænseflade filtreret på retning — hvem der udstiller en grænseflade, og hvem der forbruger den.
- Organisation × Applikation filtreret på *Ejer* — ejerskabskortet, uden at brugerne fylder det op.

### At finde huller i dækningen

To felter tæller de kort på hver akse, der slet ingen relation har. **Vis kun huller** reducerer gitteret til netop dem — de kapabiliteter, ingen understøtter, og de dataobjekter, ingen vedligeholder.

### At finde rundt i en stor matrix

**Find række** og **Find kolonne** filtrerer akserne på navn; et overordnet element forbliver synligt, når et af dets underelementer matcher. Byt-knappen i titellinjen bytter om på de to akser.

### Eksport

Excel-eksport giver to ark: gitteret, som det ser ud på skærmen, og én række pr. relation med værdierne fordelt på kolonner — arket, du laver pivot på. PowerPoint-eksport fanger billedet.

**Afgrænsning af hver akse** — Hver akse har sin egen chip ved siden af typevælgeren, så du kan spørge om *disse kapabiliteter × disse applikationer*. Nøgletallene over gitteret følger afgrænsningen, så tallene altid beskriver det, du kigger på. Ændring af en akses korttype rydder den akses afgrænsning; ved transponering bytter de to afgrænsninger plads sammen med akserne.

## Datakvalitetsrapport { #data-quality-report }

![Datakvalitetsrapport](../assets/img/da/33_report_data_quality.png)

**Datakvalitetsrapporten** er et **fuldstændigheds-dashboard**, der viser, hvor godt dine arkitekturdata er udfyldt. Baseret på de vigtighedsniveauer, der er konfigureret i fanen **Datakvalitet** for hver korttype (hvert felt plus de indbyggede faktorer Beskrivelse, Livscyklus, obligatoriske relationer, obligatoriske tags og Interessenter):

- **Samlet score** — Gennemsnitlig datakvalitet på tværs af alle kort
- **Efter type** — Nedbrydning, der viser hvilke korttyper der har den bedste/dårligste fuldstændighed
- **Individuelle kort** — Liste over kort med den laveste datakvalitet, prioriteret til forbedring

Kort med et tomt **påkrævet felt** eller en tom påkrævet indbygget attribut, eller en påkrævet interessentrolle, som ingen har, scorer altid **0 %** — den vægtede beregning genoptages først, når alle påkrævede elementer er udfyldt — så listen med de laveste scorer viser præcis de kort, der stadig mangler påkrævede data.

### Bor ned i et tal

Hvert tal i rapporten er en indgang, ikke bare en aflæsning:

- **Klik på et bjælkesegment** i *Fuldstændighed efter type* — et panel åbner til højre med kortene af den type i det bånd (Komplet, Delvis eller Minimal).
- **Klik på en bjælke** i *Gennemsnitlig fuldstændighed efter type*, eller på en række i tabelvisningen, for at vise alle kort af den type.
- **Klik på feltet Forældreløse eller Forældede** for at vise kortene bag det tal.

Fra panelet kan du klikke på et kort for at åbne dets detaljepanel, eller trykke **Vis i inventar** for at fortsætte i [Inventaret](inventory.md) — som åbner grupperet efter datakvalitet med det valgte bånd foldet ud og de øvrige foldet sammen ved siden af, så du kan gå i gang med at rette poster med det samme. Panelerne Forældreløse og Forældede linker til inventarets tilsvarende filter på tværs af alle korttyper.

Rapporten slutter med diagrammet **End-of-life-dækning**: hvor mange applikationer og it-komponenter der har en end of life hentet fra endoflife.date, indtastet manuelt eller slet ikke registreret. Klik på et segment for at se kortene bag det; fra panelet **Ikke registreret** åbner **Vis i inventar** præcis de komponenter i [Inventaret](inventory.md), hvor filteret **End of life** lader dig arbejde dem igennem.

## End of Life (EOL)-rapport

![End of Life-rapport](../assets/img/da/32_report_eol.png)

**EOL-rapporten** viser support-status for teknologiprodukter linket via funktionen [EOL-administration](../admin/eol.md):

- **Status-fordeling** — Hvor mange produkter er Supported, Approaching EOL eller End of Life
- **Tidslinje** — Hvornår produkter mister support
- **Risiko­prioritering** — Fokuser på missionskritiske komponenter, der nærmer sig EOL
- **Kilde** — Hvert element kommer fra endoflife.date, fra et af dine [brugerdefinerede EOL-produkter](../admin/eol.md) (mærket **Brugerdefineret produkt**) eller fra en udløbsdato, der er indtastet manuelt (mærket **Manuel**). Filteret **Kilde** begrænser rapporten til én af dem.
- **Ingen EOL-data** — Kort af en type, der sporer End of Life (Applications og IT Components, medmindre en administrator har [ændret det](../admin/eol.md#end-of-life-pa-andre-korttyper)), uden hverken et link til endoflife.date (eller et brugerdefineret EOL-produkt) eller en selvangivet End of Life-dato. De vises med statussen **Ingen EOL-data**; tryk på feltet med samme navn for kun at vise dem, og tryk igen for at hente resten frem. En dato, du selv vedligeholder i livscyklussen, tæller som registreret, så en komponent, du allerede har vurderet, dukker ikke op igen her.

## Gemte rapporter

![Galleri af gemte rapporter](../assets/img/da/36_saved_reports.png)

Gem en hvilken som helst rapportkonfiguration til hurtig adgang senere. Gemte rapporter inkluderer en miniature og kan deles på tværs af organisationen.

## Eksport af rapporter

Hver rapport understøtter **Export to Excel (.xlsx)** og **Export to PowerPoint (.pptx)** fra **⋮**-menuen i titellinjen (sammen med Print og Copy link); [Initiativrapport](ppm.md#initiative-report) tilbyder kun PowerPoint.

- **Excel** — Producerer ét ark pr. datatabel, der aktuelt er gengivet, med auto-justerede kolonner og valuta- / talformatering bevaret. Skift til **Table view** før eksport for at fange de underliggende rækker.
- **PowerPoint** — Genererer et deck, hvis første slide kombinerer rapporttitlen, generationstidsstempel, aktivt filter-resumé og det levende diagram i præsentationskvalitet. I rapporter med lange diagrammer (som Porteføljerapport, Kompetencekort, Livscyklusrapport og Datakvalitetsrapport) fortsætter et diagram, der ikke kan være der, på flere slides, delt mellem rækker; selve datatabellerne hører til Excel-eksporten.

Mens en eksport bygges, viser **⋮**-knappen en spinner; hvis den mislykkes, vises en besked om det, og du kan prøve igen.

Aktive filtre og grupperingsindstillinger, der er anvendt på eksporttidspunktet, registreres på titel-sliden / overskriftsrækken, så eksporter forbliver selvforklarende.

## Procesmap

**Procesmappet** visualiserer organisationens forretningsproces-landskab som et struktureret kort, der viser proceskategorier (Management, Core, Support) og deres hierarkiske relationer.

**Afgrænsning til bestemte processer** — Chippen ved siden af *Visningsdybde* åbner en vælger: vælg en eller flere processer, og kortet viser kun disse og alt under dem. Underprocesser medtages automatisk, og **Visningsdybde** tælles fra dit valg. Klik-zoom virker stadig, nu inden for afgrænsningen. Det er et andet element end rækken **Omfang** nedenfor, som filtrerer efter relateret organisation eller forretningskontekst.
