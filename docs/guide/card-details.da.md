# Kortdetaljer

Når du klikker på et kort i lageret, åbnes **detaljevisningen**, hvor du kan se og redigere alle oplysninger om komponenten.

![Kortdetalje­visning](../assets/img/da/04_card_detail.png)

## Kortets sidehoved { #card-header }

Toppen af kortet viser:

- **Type-ikon og etikette** — Farvekodet korttype-indikator
- **Kortnavn** — Redigerbar inline
- **Alias** — Kortets andet navn, vist under titlen når det er sat. Blyanten ved titlen ændrer navn og alias samtidig. Alias matches af alle søgefelter, så et kort kan findes med det navn, din organisation faktisk bruger.
- **Undertype** — Sekundær klassifikation (hvis relevant)
- **Oprindelses-chip** — Vises, når kortet ikke er oprettet i webgrænsefladen: **MCP** for et kort, en AI-assistent har oprettet via [MCP-serveren](../admin/mcp.md), **API** for et script eller en integration, **Udvidelse** for en installeret udvidelse, **System** for et baggrundsjob. Hold musen over den for at se, hvem der oprettede kortet og hvornår — personen er stadig skaberen; chippen angiver, hvilken kanal vedkommende brugte. Kort oprettet i webgrænsefladen og kort oprettet, før Turbo EA registrerede kanalen, viser ingen chip.
- **Godkendelsesstatus-badge** — Draft, Approved, Broken eller Rejected
- **AI suggest-knap** — Klik for at generere en beskrivelse med AI (synlig når AI er aktiveret for denne korttype, og brugeren har redigeringstilladelse)
- **Datakvalitets­ring** — Visuel indikator for informationsfuldstændighed (0–100%). Hold musen over den for at se de tre ting, der ville hæve scoren mest, hver med hvor mange point den ville tilføje (for eksempel *Udfyld Forretningskritikalitet +12,5%*). Klik på den (eller giv den fokus og tryk Enter) for at åbne den fulde opdeling som et panel til højre på siden, der forbliver åbent, mens du redigerer: hvert punkt, der stadig mangler, sorteret efter hvor meget det bidrager med, og en liste **Allerede talt med** over det, der er på plads. Hvert punkt, der stadig mangler, er et link: Et klik åbner det afsnit, hvor det udfyldes, **i redigeringstilstand** med det felt i fokus (eller dialogen **Tilføj relation** for relationstypen, tag-editoren eller tilføjelsesformularen under fanen **Stakeholders**), og panelet forbliver åbent. Uden ret til at redigere den del af kortet åbner linket kun afsnittet og ruller derhen. Så længe et obligatorisk felt er tomt, forbliver scoren 0%; opdelingen nævner disse felter og viser, hvad scoren ville være uden dem. Det samme gælder for en indbygget attribut — Beskrivelse, Livscyklus eller Undertype — som din administrator har gjort påkrævet for korttypen (se [Påkrævede indbyggede attributter](../admin/metamodel.md#required-built-in-attributes)), og for en interessentrolle, som korttypen kræver, så længe ingen har den på kortet, nævnt for eksempel som *Interessent: Business Application Owner* (se [Påkrævede interessentroller](../admin/metamodel.md#required-stakeholder-roles)). Luk panelet med knappen **Luk** i dets overskrift; din browser husker, om det er åbent, så det stadig er der på det næste kort. I et vindue, der er smallere end 900 px, åbner det i stedet som en skuffe, der lukker, når du følger et af dens links.

![Panel med opdeling af datakvaliteten](../assets/img/da/63_card_data_quality_breakdown.png)

Når en administrator slår [TurboRPG-tilstand](../admin/settings.md#turborpg-gamified-data-quality) (gamificeret datakvalitet) til, fejres hver gemning, der hæver scoren, som at få liv i et spil: et glødende **+X%** forlader den sektion, du netop har gemt, flyver til scoren og rammer den – ringen blinker og gløder, dens fyld vokser til den nye score, og tallet tæller op. Når du er scrollet forbi overskriften, holder en slank scorebjælke hæftet under den øverste bjælke scoren i syne, og gevinsten lander på den i stedet. Klik på barens score – chippen med pilen – for at åbne den samme opdeling som ved ringen. At nå det grønne bånd (80%) og at nå 100% er milepæle med et kort konfettiregn. Rydning eller fjernelse af data afspiller den dæmpede omvendte version: et rødt **−X%** flyver fra scoren tilbage til sektionen, og bjælken tømmes og tæller ned, uden blink og konfetti. Hvis reduceret bevægelse er slået til i dit operativsystem, flyver intet; du ser i stedet en statisk **+X%** eller **−X%**.
- **Handlingsmenu** — Arkivér, slet og godkendelseshandlinger. Indeholder også en ét-klik **Observe this card**-skifter (når korttypen definerer en Observer-rolle), så enhver bruger med læseadgang kan følge kortet uden at skulle gå gennem Stakeholders-fanen.

### Eget logo

Kort af en type, der tillader det, kan have deres eget **logo** i stedet for
det generiske typeikon — så et Application-kort for SAP, Kafka eller Jira viser
produktets eget mærke. Genkendelige logoer gør en fortegnelse langt hurtigere
at skimme, især for dem, der læser den frem for at vedligeholde den.

Hold musen over ikonet øverst til venstre på kortet og klik for at **uploade**,
**erstatte** eller **fjerne** billedet. Typeikonet forsvinder ikke: det flytter
ned som et lille mærke i hjørnet af logoet, så man stadig kan se med det samme,
hvilken slags kort man har foran sig.

- **Tilladte formater** — PNG, JPEG, WebP eller GIF på op til 1 MB. SVG
  accepteres ikke, da formatet kan indeholde scripts.
- **Hvor det vises** — i kortets overskrift, i den valgfri **Logo**-kolonne i
  [Inventory](inventory.md) og i enhver offentliggjort webportal bygget på den
  korttype.
- **Uden logo** — kortet falder tilbage til sit typeikon præcis som før.

Logoer er tilgængelige for de korttyper, en administrator har slået dem til
for; fra start er det Application og IT Component. Se
[Metamodel](../admin/metamodel.md).

Klik på logoet og vælg **Vælg et brandikon…** for at hente det fra et indbygget
sæt på flere tusinde brandmærker — søg efter produktet på navn og vælg det; der
skal ingen billedfil til. **Upload** bruger din egen fil i stedet. En
AI-assistent forbundet via [MCP](../admin/mcp.md) kan sætte logoer på samme måde
i stor skala, og er et produkt ikke i sættet, henter den selv mærket.

Den samme menu findes i **Logo**-kolonnen i [Inventory](inventory.md) — hold
musen over en logo-celle og klik — så et netop importeret landskab kan få
mærker uden at åbne hvert enkelt kort. Det er ét kort ad gangen med vilje: et
logo tilbydes hverken til udfyld-nedad eller Mass Edit.

### Godkendelses­arbejdsproces { #approval-workflow }

Kort kan gå gennem en godkendelses­cyklus:

| Status | Betydning |
|--------|-----------|
| **Draft** | Standardtilstand, endnu ikke gennemgået |
| **Approved** | Gennemgået og accepteret af en ansvarlig part |
| **Broken** | Var godkendt, men er blevet redigeret siden — kræver gen-gennemgang |
| **Rejected** | Gennemgået og afvist, kræver rettelser |

Når et godkendt kort redigeres, ændres dets status automatisk til **Broken** for at angive, at det kræver gen-gennemgang. Arkivering af et korts overordnede kort har samme virkning på de godkendte underordnede kort, det flytter i hierarkiet. Alle med en interessentrolle på kortet får besked — bortset fra den, der foretog ændringen — og skiftet registreres på kortets fane **Historik**. Én handling, der bryder flere kort, for eksempel en masseredigering, sender hver person én samlet besked i stedet for én pr. kort.

#### Hvad der kan blokere godkendelse { #what-can-block-approval }

Et kort kan kun godkendes, når det er komplet nok for sin korttype:

- **Obligatoriske relationer** og **obligatoriske tag-grupper** skal altid være på plads. En planlagt relation opfylder en obligatorisk relation, en afsluttet gør det kun på et kort, der selv har nået End of Life (se [Hvornår en relation gælder](#when-a-relation-applies)).
- Hvor din administrator har slået dem til for korttypen (se [Godkendelseskrav](../admin/metamodel.md#approval-requirements)), skal hvert **påkrævet felt** være udfyldt, og **datakvalitetsscoren** skal nå en minimumsprocent. En indbygget attribut, som korttypen gør påkrævet — Beskrivelse, Livscyklus eller Undertype (se [Påkrævede indbyggede attributter](../admin/metamodel.md#required-built-in-attributes)) — tæller som et påkrævet felt, og hver interessentrolle, som korttypen kræver, skal have en indehaver (se [Påkrævede interessentroller](../admin/metamodel.md#required-stakeholder-roles)).

Når noget mangler, er handlingen **Godkend** i menuen for godkendelsesstatus deaktiveret, og menuen viser, hvad der mangler: en relation, en tag-gruppe, et påkrævet felt eller en indbygget attribut, en påkrævet interessentrolle, eller hvor langt scoren ligger under minimummet. Hvert punkt fører dig derhen, hvor det udfyldes — feltet i redigeringstilstand, sektionen Beskrivelse eller Livscyklus, fanen **Stakeholders**, dialogen **Tilføj relation**, tag-editoren eller datakvalitetsoversigten. En manglende undertype vælges fra undertype-chippen i kortets overskrift. Når alt er på plads, er **Godkend** tilgængelig igen. **Afvis** og **Nulstil til kladde** blokeres aldrig.

Når korttypen har en minimumsscore, og kortet ligger under den, viser [datakvalitetsoversigten](#card-header) en ekstra linje, der angiver, hvad godkendelsen kræver, og hvor mange point der stadig mangler (for eksempel *Godkendelse kræver 70 % (12 point mangler)*).

Disse krav kontrolleres kun i det øjeblik, kortet godkendes. Et godkendt kort forbliver godkendt, hvis dets score senere falder, eller administratoren skærper kravene. Redigering af et godkendt kort ændrer det stadig til **Brudt**, som beskrevet ovenfor, og det skal derefter opfylde kravene for at blive godkendt igen.

## Detalje-fane (hoved)

Detalje-fanen er organiseret i **sektioner**, der kan omarrangeres og konfigureres af en administrator pr. korttype (se [Kortlayout-editor](../admin/metamodel.md#card-layout-editor)).

Et åbent kort holder sig selv opdateret: når en anden bruger, en integration eller en automatisering ændrer det, viser siden de nye værdier på et øjeblik uden genindlæsning. Det gælder kortets egne felter (herunder datoer afledt af dets relationer) og sektionerne **Relationer**, **Hierarki** og **Aner**. En sektion, du redigerer, røres ikke, før du gemmer eller annullerer, og den opdateres derefter. Fanerne — Historik, Interessenter, Kommentarer og de øvrige — viser det, der var der, da du åbnede dem; skift tilbage til fanen eller genindlæs siden for at se senere ændringer. Når en sådan ændring ændrer det, du ser på, fortæller en kort besked nederst på siden, hvad der er ændret, og når det kan afgøres, hvem der ændrede det – for eksempel *Jane Doe opdaterede Livscyklus og Omkostninger & ejerskab*, *Livscyklus blev opdateret* eller *Dette korts relationer blev opdateret* – og dens knap **Vis** åbner den ændrede sektion og ruller til den. Når siden har indhentet flere ændringer på én gang (efter at du er færdig med at redigere en sektion, er vendt tilbage til browserfanen eller har oprettet forbindelse igen), nævner den ingen. Dine egne ændringer udløser den aldrig.

### Beskrivelses-sektion

- **Description** — Rich text-beskrivelse af komponenten. Understøtter AI-forslagsfunktionen til automatisk generering
- **Yderligere beskrivelsesfelter** — En administrator kan placere et vilkårligt af korttypens egne felter i beskrivelses-sektionen, så den kan bære flere felter end selve beskrivelsen
- **Links** — En webadresse (`http://` eller `https://`) skrevet i beskrivelsen, i et vilkårligt tekstfelt, en kommentar eller en opgave bliver til et link, der åbner i en ny fane

### Livscyklus-sektion {: #lifecycle-section }

Livscyklus-modellen sporer en komponent gennem fem faser:

| Fase | Beskrivelse |
|------|-------------|
| **Plan** | Under overvejelse, endnu ikke startet |
| **Phase In** | Bliver implementeret eller udrullet |
| **Active** | Aktuelt operationel |
| **Phase Out** | Bliver afviklet |
| **End of Life** | Ikke længere i brug eller understøttet |

Hver fase har en **datovælger**, så du kan registrere, hvornår komponenten er trådt eller vil træde ind i den fase. En visuel tidslinje-bjælke viser komponentens position i sin livscyklus.

Hvis en fase er dateret efter en fase, der burde komme efter den — for eksempel **Phase Out** efter **End of Life** — vises et advarselsikon ved siden af datoen, og den samme advarsel vises under feltet under redigering. Det er kun et hint: datoerne kan stadig gemmes, som de er indtastet.

Et infoikon ved siden af hver fase på tidslinjen forklarer, hvad fasen betyder – hold musen over det for at læse definitionen. Det viser en standardforklaring, medmindre din administrator har ændret den, så den beskriver, hvordan din organisation bruger fasen, eller har fjernet den. Tidslinjen med dens ikoner forbliver synlig, mens du redigerer datoerne. Teksterne angives under **Administration → Metamodel → Livscyklusfaser** (se [Livscyklusfaser](../admin/metamodel.md#lifecycle-phases)).

**Automatisk angivne datoer** — En installeret udvidelse kan selv holde nogle af et korts livscyklusdatoer ajour, for eksempel ud fra datoerne på kortets relationer. En sådan fase har en **Automatisk**-chip på tidslinjen; hold musen over den for at se, hvilken udvidelse der angiver den. Mens du redigerer sektionen, er den fases datofelt gråt, og kun de andre faser kan ændres. Deres datovælgere holdes i rækkefølge med de automatiske datoer (en hjælpetekst under feltet siger det), og når du gemmer, kan Turbo EA flytte en dato, du har skrevet, så den forbliver i rækkefølge med en automatisk. Når alle faser angives automatisk, har sektionen ingen redigeringsknap. De samme datoer kan heller ikke ændres fra en regnearksimport, REST API'et eller en AI-assistent: en import lader dem være og melder, hvor mange den sprang over, de øvrige afvises med en besked, der nævner udvidelsen. Låsen varer kun, mens udvidelsen er aktiveret og licenseret — se [Livscyklusdatoer angivet af en udvidelse](../admin/extensions.md#lifecycle-dates-set-by-an-extension).

**Relationers livscyklusser** — Når nogle af kortets relationer har egne datoer (se [Hvornår en relation gælder](#when-a-relation-applies)), slutter livscyklussektionen med en blok **Relationers livscyklusser**. Den lægger dem på én tidsakse sammen med selve kortet: den øverste række, **Dette kort**, tegner kortets egne faser, og under den er hver relation en tynd fasebjælke for sig, grupperet under sit verbum, som det læses fra dette kort (for eksempel *bruges af*). En stiplet **I dag**-linje løber hen over hver række, så du med et blik kan se, hvilke relationer der er planlagt, hvilke der er gældende, og hvilke der er afsluttet — og om kortets relationer passer med dets egne faser. Overskriften tæller gældende, planlagte og afsluttede relationer. Hver række nævner det andet kort (klik på det for at åbne det) med samme chip som relationssektionen viser, og et advarselsikon, når relationen stadig er gældende efter dette korts egen **End of Life**. Hvor du må administrere relationer, og relationstypen sporer livscyklus, redigerer uret ved siden af en række dens datoer; en ændring, der foretages her eller i relationssektionen, vises straks begge steder. Afsluttede relationer er gemt bag **Vis afsluttede**, og en lang liste viser sine første otte rækker med **Vis alle**. Et kort uden daterede relationer viser ikke denne blok. Blokken vises også i kortets sidepanel.

![Relationers livscyklusser i et korts livscyklussektion](../assets/img/da/106_card_relation_lifecycles.png)

### Brugerdefinerede egenskabs-sektioner

Afhængigt af korttypen vil du se yderligere sektioner med **brugerdefinerede felter** konfigureret i metamodellen. Felttyper inkluderer:

- **Text** — Friform tekstindtastning
- **Multi-line Text** — Friform tekstindtastning, der bevarer linjeskift, gengivet som et auto-voksende tekstområde
- **Number** — Numerisk værdi
- **Cost** — Numerisk værdi vist med platformens konfigurerede valuta. Omkostningsfelter vises for brugere, hvis rolle har tilladelsen `costs.view` (angivet under **Costs** i rolleeditoren), og for et korts interessenter, når deres [interessentrolle](../admin/metamodel.md) tillader det. Alle andre ser *Begrænset* i stedet og kan ikke ændre værdien. At observere et kort viser ikke dets omkostninger
- **Boolean** — Valg fra en Ja/Nej-liste med **Ingen** til at rydde feltet; vises som en grøn *Ja*- eller blå *Nej*-mærkat, — når det ikke er angivet
- **Date** — Datovælger
- **URL** — Klikbart link (valideret for http/https/mailto)
- **Single select** — Dropdown med foruddefinerede muligheder
- **Multiple select** — Multi-valg med chip-visning

Hvor din administrator har skrevet en **hjælpetekst** til et felt, vises et infoikon ved siden af dets etiket: hold musen over det (eller tab til det med tastaturet) for at læse, hvad feltet betyder. Mens du redigerer sektionen, sidder det samme ikon ved siden af feltet. I Lageret vises den også, når du holder musen over feltets kolonneoverskrift.

Felter markeret som **calculated** viser et badge og kan ikke redigeres manuelt — deres værdier beregnes af [admin-definerede formler](../admin/calculations.md).

### Hierarki-sektion

For korttyper der understøtter hierarki (f.eks. Organization, Business Capability, Application):

- **Parent** — Kortets forælder i hierarkiet (klik for at navigere)
- **Children** — Liste over barnekort (klik på et for at navigere)
- **Åbn i ny fane** — Forælder, børn og brødkrumme er links: midterklik eller Ctrl/Cmd-klik på et (eller højreklik → *Åbn i ny fane*) for at åbne det kort i en ny browserfane, mens dette forbliver, hvor det er
- **Gruppér efter undertype** — Når et kort har mange underordnede kort af forskellige undertyper (for eksempel forretningsenheder, regioner og teams under ét selskab), grupperes de automatisk i sammenfoldelige undertypesektioner med et antal, med en afsluttende sektion **Ingen undertype** til uklassificerede kort. Brug gruppér/liste-knappen ved siden af antallet af **underordnede** kort til at skifte mellem grupperet visning og flad liste.
- **Hierarki-brødkrumme** — Viser den fulde sti fra rod til aktuelt kort
- **Forbindelsestype** — Når en administrator har konfigureret forbindelsestyper for denne korttype, kan hver forælder-barn-forbindelse få en etiket — for eksempel ét datterselskab, der er *kommercielt*, og et andet, der står for *salg*. Etiketten hører til barnekortet: forælderkortet viser den ud for hvert barn, og barnekortet ud for sin forælder. Fjernes et kort, eller flyttes det til øverste niveau, ryddes etiketten, og ændringen registreres under fanen **Historik**.

### Relations-sektion

Viser alle forbindelser til andre kort, grupperet efter relations­type. For hver relation:

- **Relateret kortnavn** — Klik for at navigere til det relaterede kort. Midterklik eller Ctrl/Cmd-klik (eller højreklik → *Åbn i ny fane*) åbner det i stedet i en ny browserfane — det samme virker i listen **+N i underelementer**, i lineage-listerne og i en interessents hover-kort
- **Relations­type** — Forbindelsens karakter (f.eks. "uses", "runs on", "depends on")
- **Tilføj relation** — Klik på **+** for at åbne dialogen for den relation. Den viser matchende kort, mens du skriver (de bedste match først, flere hentes, når du ruller), og skjuler dem, der allerede er tilknyttet, med en billedtekst der viser hvor mange. Et klik på et kort tilknytter det med det samme, og det vises som en chip øverst — klik på chippens **×** for at fortryde den tilføjelse. Dialogen forbliver åben, så du kan tilføje så mange du vil, og på telefon åbner den i fuld skærm. Relationer uden deres eget afsnit nås fra knappen **Tilføj relation** nederst i afsnittet. Når den tilknyttede type er hierarkisk (forretningsevne, organisation og lignende), viser dialogen den som et indrykket træ i stedet for en alfabetisk liste, så du kan vælge en underevne ud fra dens gren. Søgningen bevarer et træfs overordnede kort som kontekst, og kort du ikke kan vælge (allerede tilknyttet, netop tilføjet eller kortet selv) bliver liggende nedtonet, så niveauerne omkring dem stadig kan læses. Når relationstypen sporer livscyklus, lader en foldet blok **Relationens datoer** i dialogen dig datere de relationer, du tilføjer: datoerne følger med hvert kort, du tilføjer derefter, og en ændring opdaterer de relationer, der allerede er tilføjet ved den åbning (tomme datoer betyder altid gældende).
- **Sortering** — Relaterede kort vises alfabetisk efter navn
- **Fjern relation** — Klik på slet-ikonet for at fjerne en relation
- **Gruppér efter undertype** — Når en relationssektion har mange relaterede kort, grupperes de automatisk i sammenklappelige undertype-grupper (hver med et antal), med en afsluttende **Ingen undertype**-gruppe til uklassificerede kort. Brug gruppe/liste-knappen i sektionsoverskriften for at skifte mellem den grupperede og den flade visning.
- **Kort forbundet til underelementer** — Når et kort har underelementer, viser hver relationsgruppe en **+N i underelementer**-chip, der tæller de kort, som er forbundet længere nede i hierarkiet — for eksempel de applikationer, der er knyttet til en kapabilitets underkapabiliteter. Et klik åbner en skrivebeskyttet liste, hvor hver række angiver det underelement, der indeholder forbindelsen (et kort, der nås via flere underelementer, vises én gang med dem alle angivet). Tællingen omfatter kun kort, der ikke allerede står i gruppen ovenfor. Åbn det underelement, der ejer forbindelsen, for at ændre den. Listen er inddelt i sammenklappelige undertype-afsnit, så undertypen nævnes én gang pr. afsnit i stedet for på hver række. Inden for et afsnit vises kort, hvis livscyklusfase kræver opmærksomhed, først (slutning på levetid, derefter udfasning), og hvert korts fase vises som en farvet prik ved siden af navnet — hold musen over den for at se fasens navn.

#### Hvornår en relation gælder {: #when-a-relation-applies }

En relation kan have sin egen **livscyklus** — de samme fem faser som et kort (Plan, Phase In, Active, Phase Out, End of Life). Den bruges til forhold, der kun gælder i en periode: én global applikation, som flere organisationer bruger fra forskellige datoer, eller en organisation, der holder op med at bruge en applikation næste år, mens andre fortsætter. En relation uden datoer er blot gældende, som alle relationer var før.

- **Angivelse af datoer** — når en administrator har slået **Spor livscyklus** til for relationstypen (se [Relationstyper](../admin/metamodel.md#relation-types)), har hver relationsrække et **ur**-ikon ved siden af sin fjern-knap for alle, der må administrere relationer. Ikonet er nedtonet med stiplet kontur, så længe relationen ingen datoer har. Klik på det for at åbne ét datofelt pr. fase; gem for at anvende, eller brug **Ryd datoer** for at gøre relationen altid gældende igen. Du kan også datere relationer, mens du tilføjer dem (blokken **Relationens datoer** i tilføjelsesdialogen), og fra relationscellens popover i inventaret, som har det samme ur på hver relation. Felterne advarer — uden at blokere for gemning — når en fase er dateret efter en fase, der burde følge efter den, præcis som kortets livscyklus.
- **Planlagt** — en relation, hvis **Active**-dato stadig ligger forude (eller som har en Plan- eller Phase In-dato, men endnu ingen Active-dato), er ikke startet. Dens række bliver i listen med en chip som *Planlagt · fra 1. mar. 2027*.
- **Til** — en gældende relation, hvis **End of Life**-dato stadig ligger forude, viser *Til …* med den dato.
- **Afsluttet** — når **End of Life**-datoen indtræffer, er relationen afsluttet. Afsluttede relationer forbliver registreret, men er skjult væk: hver gruppe tilbyder **Vis afsluttede (N)** for at vise dem, med en chip *Afsluttet …*.

Rapporter, flaget for forældreløs, dashboards, beregnede felter og tallet ved siden af sektionens titel tæller kun relationer, der **gælder i dag**. En obligatorisk relation er undtagelsen: den opfyldes af en relation, der gælder **eller er planlagt**, så en planlagt relation blokerer ikke godkendelse og tæller med i datakvalitetsscoren for den obligatoriske relation. På et kort, der selv har nået End of Life, opfylder en afsluttet relation også den obligatoriske relation: dens historik er den fulde registrering. På et kort, der stadig er i brug, markeres en obligatorisk relation, hvis relationer alle er afsluttet, som manglende — gruppen siger det. Intet genberegnes i hånden: når en relations start- eller slutdato indtræffer, opdateres kortene i begge ender i løbet af natten, og det samme gør et kort, hvis egen End of Life-dato indtræffer.

Datoer på en relation vises, uanset hvor de kommer fra — en LeanIX-import, en arbejdsområdeoverførsel, API'et, en AI-assistent eller en udvidelse — selv om relationstypen ikke tilbyder uret. Et kortpar har én relation pr. relationstype, så en relation har kun én periode: en organisation, der holder op med at bruge en applikation og tager den i brug igen senere, kan ikke vises som to perioder på samme relation. Ændringer af en relations datoer vises under fanen **Historik** på begge kort, under den relation, de hører til. For at se et korts daterede relationer på en tidsakse skal du åbne dets sektion **Livscyklus** (se [Livscyklus-sektion](#lifecycle-section)) eller [Livscyklusrapport](reports.md#lifecycle-report), som viser hvert korts daterede relationer under det.

![Relationsgrupper med chippen for underelementer](../assets/img/da/59_card_subitem_chip.png)

![Kort forbundet via underelementer, grupperet efter undertype](../assets/img/da/60_card_subitem_relations.png)

### Afhængighedssektion

En [Layered Dependency View](reports.md) af kortet og alt, hvad der ligger ét hop væk, grupperet i de fire arkitekturlag. Shift-klik på et kort for at centrere visningen på ny og gennemgå landskabet uden at forlade siden.

Ikonet **åbn i ny fane** i værktøjslinjen åbner den fulde [afhængighedsrapport](reports.md) i en ny fane, centreret om det kort, visningen er centreret om i det øjeblik — altså det kort, du har navigeret til, ikke nødvendigvis det, du startede fra. Brug det, når du har brug for det, rapporten tilføjer omkring det samme billede: tidsrejse, overgangsmarkeringerne, tabelvisningen og at gemme visningen som en rapport.

### Tags-sektion

Anvend tags fra de konfigurerede [tag-grupper](../admin/tags.md). Afhængigt af gruppe-tilstanden kan du vælge ét tag (single select) eller flere tags (multi select).

### Resources-fane {: #resources-tab }

**Resources**-fanen konsoliderer al understøttende materiale for et kort:

- **Filvedhæftninger** — Upload og administrer filer (dokumenter, regneark, præsentationer, OpenDocument- og ældre Office-filer, billeder, arkiver, Outlook- og e-mailbeskeder, CSV, Markdown, JSON og XML — op til 20 MB). Når du uploader, skal du vælge en **dokumentkategori** fra: Architecture, Security, Compliance, Operations, Meeting Notes, Design eller Other. Filer grupperes efter kategori. Brug erstat-ikonet ved siden af en fil til at uploade en ny version i dens sted — posten dateres og tilskrives derefter som en ny upload, og den tidligere version findes kun under kortets fane Historik — og blyantikonet til at omdøbe den eller ændre dens kategori; filtypen skal forblive den samme.
- **Dokumentlinks** — URL-baserede dokumentreferencer. Når du tilføjer et link, skal du vælge en **linktype** fra: Documentation, Security, Compliance, Architecture, Operations, Support eller Other. Links grupperes efter linktype, og ikonet skifter baseret på den valgte type. Brug blyantikonet ved siden af et link til at ændre dets navn, URL eller linktype; URL'en skal begynde med `http://`, `https://` eller `mailto:`, og hver ændring registreres under kortets fane Historik.
- **Diagrams** — Link eksisterende [diagrammer](diagrams.md) til dette kort. Linkede diagrammer vises som miniature-forhåndsvisninger, som du kan klikke på for at åbne i diagramredaktøren. Brug knappen **Link Diagram** til at søge efter og vedhæfte et eksisterende diagram, eller klik på afkoblingsikonet for at fjerne tilknytningen.

#### Gruppering og sortering {: #resource-order }

Filvedhæftninger og dokumentlinks vises under en overskrift for hver kategori eller linktype med antallet af poster ved siden af. Grupperne følger den rækkefølge, en administrator fastlægger i [metamodelkonfigurationen](../admin/metamodel.md); poster uden kategori eller type kommer sidst. Når ingen post i en sektion har en, er sektionen en almindelig liste uden overskrifter.

Når der er to eller flere poster i en sektion, ordner menuen **Sortering** over listen posterne inden for hver gruppe efter **Navn**, **Nyeste først** eller **Ældste først**. Hver sektion har sin egen indstilling, og din browser husker den for alle kort. Links er som udgangspunkt sorteret efter navn, filer med de nyeste først.

Under navnet viser hvert link det websted, det peger på, datoen for tilføjelsen og hvem der tilføjede det. Hver fil viser sin størrelse, datoen for upload og hvem der uploadede den.

#### Forhåndsvisning af filer {: #file-preview }

Klik på en fils navn eller på øje-ikonet ved siden af for at se filen uden at downloade den. Forhåndsvisningen åbnes i en dialog med en knap **Download**:

- **Billeder** — PNG, JPEG, GIF, WebP og SVG.
- **PDF** — alle sider i én rullende visning med zoom ind, zoom ud og **Tilpas til bredde**. Adgangskodebeskyttede PDF-filer kan ikke forhåndsvises.
- **Tekst** — TXT, Markdown, JSON og XML, vist som skrevet (Markdown gengives ikke; JSON indrykkes påny). Kun det første megabyte af en lang fil vises.
- **Regneark** — CSV, XLSX, XLS og ODS som et skrivebeskyttet gitter, én fane pr. ark, begrænset til de første 1.000 rækker og 100 kolonner i hvert ark.

Alle andre formater — Word, PowerPoint, OpenDocument-tekst, arkiver, e-mails — har intet øje-ikon, og et klik på deres navn downloader dem. En forhåndsvisning kræver samme tilladelse som en download, og filen forlader aldrig Turbo EA: den tegnes i din browser.

### EOL-sektion

Vises som standard på Applications og IT Components og på enhver anden korttype, hvor administratoren har [slået den til](../admin/eol.md#end-of-life-pa-andre-korttyper). Hvis kortet er linket til et [endoflife.date](https://endoflife.date/)-produkt (via [EOL-administration](../admin/eol.md)):

- **Produktnavn og version** – et brugerdefineret produkt navngives med sin titel og er markeret **Brugerdefineret**
- **Supportstatus** — Farvekodet efter samme regel som EOL-rapporten: Supporteret, Nærmer sig EOL (inden for seks måneder før EOL-datoen eller når den aktive support er ophørt), End of Life
- **Nøgledatoer** — Udgivelsesdato, aktiv supportafslutning, EOL-dato, den seneste version og dens udgivelsesdato
- **Udgivelsesnoter** — et link til produktets side på endoflife.date eller **Leverandørside** for et brugerdefineret produkt

**Tilknyt**, **Skift** og **Fjern tilknytning** vises kun, hvis du må redigere kortet. Brugere med tilladelsen **Administrer EOL** kan definere et [brugerdefineret EOL-produkt](../admin/eol.md) direkte fra denne sektion via linket **Definér det som et brugerdefineret produkt…** under produktsøgningen: Formularen åbner med kortets navn (eller det, du skrev) som produktnavn, og kortet tilknyttes det nye produkt ved gemning. De får også en genvej til **Administrer brugerdefinerede produkter** i indstillingerne og kan tilføje en manglende udgivelsescyklus fra cykluslisten. Alle andre ser et tip om at bede en EOL-manager, når endoflife.date ikke har noget match. Brugerdefinerede produkter opfører sig som endoflife.date-produkter alle andre steder.

## Kommentarer-fane

![Kortets kommentar­sektion](../assets/img/da/05_card_comments.png)

- **Tilføj kommentarer** — Efterlad noter, spørgsmål eller beslutninger om komponenten
- **Tidsstempler** — Se hvornår hver kommentar blev sendt og af hvem. En kommentar, som en AI-assistent har sendt via MCP-serveren, har en **MCP**-chip ved siden af forfatteren
- **Links** — En webadresse i en kommentar kan klikkes på og åbner i en ny fane
- **Slet kommentarer** — En kommentar kan slettes af sin forfatter og af enhver, der må administrere kommentarer, enten gennem sin rolle eller gennem en interessentrolle, der giver det på kortet. Knappen **Slet** sidder til højre for kommentaren og beder om bekræftelse, før noget fjernes. Når en kommentar slettes, slettes svarene under den også, uanset hvem der har skrevet dem, og bekræftelsen angiver, hvor mange der er. Sletning er permanent: kommentaren, dens svar og de notifikationer i appen, der citerede dem, er væk (e-mails, der allerede er sendt, kan ikke kaldes tilbage), og kortets **Historik** registrerer kun, at en kommentar blev slettet, ikke hvad der stod i den

## Todos-fane

![Todos tilknyttet et kort](../assets/img/da/06_card_todos.png)

- **Opret todos** — Tilføj opgaver linket til dette specifikke kort
- **Tildel** — Sæt en ansvarlig person for hver opgave
- **Forfaldsdato** — Sæt frister
- **Status** — Skift mellem Open og Done
- **Tilbagevendende** — Slå **Gentag** til, så en opgave gentages efter en tidsplan (hver N dage, uger, måneder eller år); når den fuldføres, oprettes den næste forekomst automatisk

## Stakeholders-fane

![Kortets interessenter](../assets/img/da/07_card_stakeholders.png)

Interessenter er personer med en specifik **rolle** på dette kort. De tilgængelige roller afhænger af korttypen (konfigureret i [metamodellen](../admin/metamodel.md)). Almindelige roller inkluderer:

- **Application Owner** — Ansvarlig for forretningsbeslutninger
- **Technical Owner** — Ansvarlig for tekniske beslutninger
- **Brugerdefinerede roller** — Yderligere roller som defineret af din administrator

Interessenttildelinger påvirker **tilladelser**: en brugers effektive tilladelser på et kort er kombinationen af deres app-niveau-rolle og enhver interessentrolle, de har på det kort.

Når en rolle har en **farve** angivet i metamodellen, markeres dens gruppe med den, så du med et enkelt blik kan skelne en ejer fra en observatør.

Roller vises i den rækkefølge, din administrator har fastsat for korttypen. Roller, der ikke gør nogen til ejer af kortet, fx **Observatør**, kommer sidst under **Følger dette kort**: de personer, der er opført der, følger kortet og holdes orienteret, men tæller ikke som kortets ejere eller med i dets datakvalitet.

En rolle, som korttypen kræver, er markeret med en rød stjerne ligesom et påkrævet felt. Så længe ingen har den, står en chip **Påkrævet** ved siden af *Ingen … tildelt*: kortets advarselsbanner nævner rollen, dets datakvalitetsscore forbliver på 0 %, og kortet kan muligvis ikke godkendes, før nogen er tildelt (se [Påkrævede interessentroller](../admin/metamodel.md#required-stakeholder-roles)).

Hvor en rolle har en **beskrivelse**, vises et infoikon ved siden af dens navn: hold musen over det for at læse, hvad rollen betyder. Beskrivelsen vises også under rollens navn i rollevælgeren, når du tilføjer en interessent.

### Søgning og invitation

Vælg en interessent via den **søgbare autocomplete** — begynd at skrive, og dropdownen filtrerer på både navn og e-mail (e-mail vises som den sekundære linje, så to brugere med samme navn kan skelnes med et øjekast).

Hvis den e-mail, du skriver, ikke matcher en eksisterende bruger, vises muligheden **"Invite «email» as a new user"** i slutningen af dropdownen. Vælger du den, udvides en inline mini-formular lige inde i vælgeren — rediger eventuelt visningsnavnet, og indsend. Den nye bruger får den **standardrolle**, der er angivet under [Brugere og roller](../admin/users.md#roles). Den nye bruger inviteres via standard-invitations-e-mailen **og** tildeles den valgte interessentrolle på kortet i én enkelt handling, så du aldrig behøver at forlade kortet for at onboarde en bidragsyder.

Invitations-stien kræver tilladelsen **`users.invite`**, en delegeret form af `admin.users`, som administratorer kan give til betroede medlemmer. En privilegie-eskalerings-vagt forhindrer ikke-administratorer i at invitere brugere ind i andre roller: uden `admin.users` kan en inviteret bruger kun få standardrollen, Member eller Viewer.

## History-fane

![Kortets ændringshistorik](../assets/img/da/08_card_history.png)

En ændring, der ikke kom fra webgrænsefladen, har en chip ved siden af personens navn: **MCP**, når en AI-assistent foretog den via [MCP-serveren](../admin/mcp.md) på personens vegne, ellers **API**, **Udvidelse** eller **System**.

En ændring, en udvidelse har foretaget, mens nogen brugte den — for eksempel ved at trykke på en knap på en udvidelsesside — kan registreres under den persons navn med chippen **Udvidelse** ved siden af. Ændringer, en udvidelse foretager af sig selv, såsom en planlagt synkronisering, viser **System** som forfatter.

Viser det **komplette audit-spor** over ændringer foretaget på kortet: **hvem** der foretog ændringen, **hvornår** den blev foretaget, og **hvad** der blev ændret (tidligere værdi vs. ny værdi). Dette giver fuld sporbarhed over alle ændringer over tid.

Alt, der flytter kortets **Ændret**-dato, vises her — en manuel redigering, et regnearksimport, en platformsmigrering eller ServiceNow-synkronisering, en tag-ændring, en masseredigering eller en hierarkiflytning, der trak dette kort med. Systemvedligeholdelse ændrer ingen af delene: genberegning af datakvalitetsscorer, genkørsel af beregnede felter og udfyldning af hierarkiniveauer eller kort-id'er lader både historikken og **Ændret**-datoen være i fred.

## ADRs-fane

Hvert kort har en **ADRs**-fane, der viser de [arkitekturbeslutninger](delivery.md), som er tilknyttet kortet — den aktuelle revision af hver beslutning samt en eventuel revision under udarbejdelse — med reference, titel, gyldighed (eller status, så længe beslutningen endnu ikke er underskrevet), alle tilknyttede kort og tidspunktet for seneste ændring. Klik på en række for at åbne beslutningen; tidligere revisioner nås derfra.

Hvis du må administrere ADR-tilknytninger, tilbyder fanen desuden **Tilknyt ADR** til at vedhæfte en eksisterende beslutning og **Opret ADR** til at oprette en ny, der på forhånd er tilknyttet dette kort, samt en frakoblingshandling på hver række. På kort uden tilknyttede beslutninger er fanen skjult, medmindre du har den tilladelse, så brugere med skrivebeskyttet adgang aldrig ser en tom fane.

Under listen viser **Omtalt i** de beslutninger og Statements of Architecture Work, hvis tekst omtaler dette kort, og dem, hvis diskussion omtaler det (markeret *i diskussionen*), med hvert dokuments reference eller revision og dets gyldighed eller status. En omtale tilknytter ikke kortet til beslutningen; den vises kun her. Listen viser kun de dokumenter, du kan åbne, og udelades, når der ingen er. Se [Omtaler](grc.md#decision-mentions).

## Risks-fane (GRC aktiveret, når til stede)

Når [GRC-modulet](grc.md) er aktiveret **og** kortet har mindst én linket risiko, vises en **Risks**-fane, der viser hver risiko linket til kortet med en ét-klik-vej tilbage til [Risikoregistret](risks.md). Fanen er auto-skjult, når ingen risiko er linket, så kort uden GRC-aktivitet ikke bærer en tom fane.

## Compliance-fane (GRC aktiveret, når til stede)

Når [GRC-modulet](grc.md) er aktiveret **og** kortet har mindst ét linket compliance-fund, vises en **Compliance**-fane, der viser hvert fund, der aktuelt er linket til kortet. De samme Acknowledge / Accept / **Create risk** / **Open risk**-handlinger som [GRC Compliance-gitteret](compliance.md) er tilgængelige, så kortets ejer kan triagere sine egne fund uden at forlade kortet. Auto-skjult, når intet fund er linket.

## Process Flow-fane (kun forretningsproceskort)

For **Business Process**-kort vises en yderligere **Process Flow**-fane med en indlejret BPMN-diagram-viewer/-editor. Se [BPM](bpm.md) for detaljer om procesflow-styring.

## PPM-fane (kun Initiative-kort)

Når [PPM-modulet](ppm.md) er aktiveret, viser **Initiative**-kort en yderligere **PPM**-fane som den sidste fane. Klikker du på denne fane, navigeres til PPM Initiativ-detaljevisningen, hvor du kan administrere statusrapporter, budgetter, risici, opgaver og Gantt-tidslinjer.

## Arkivering

Kort kan **arkiveres** (soft-deleted) via handlingsmenuen. Arkiverede kort:

- Er skjult fra standard-lager-visningen (synlige kun med "Show archived"-filteret)
- Bliver automatisk **permanent slettet efter 30 dage**
- Kan gendannes inden 30-dages-vinduet udløber
