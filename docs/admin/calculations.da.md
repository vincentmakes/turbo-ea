# Beregninger

Funktionen **Beregninger** (**Admin > Metamodel > Beregninger**-fanebladet) lader dig definere **formler, der automatisk beregner feltværdier**, når kort gemmes. Dette er kraftfuldt til at udlede metrikker, scores og aggregeringer fra dine arkitekturdata.

## Sådan fungerer det

1. En admin definerer en formel rettet mod en specifik korttype og felt
2. Når et hvilket som helst kort af den type oprettes eller opdateres, kører formlen automatisk
3. Resultatet skrives til målfeltet
4. Målfeltet markeres som **skrivebeskyttet** på kortdetaljesiden (brugere ser et "calculated"-badge)

## Oprettelse af en beregning

![Beregningseditoren](../assets/img/da/83_admin_calculation_editor.png)

Klik på **+ Ny beregning** og konfigurer:

| Felt | Beskrivelse |
|-------|-------------|
| **Navn** | Beskrivende navn for beregningen |
| **Måltype** | Den korttype, denne beregning gælder for |
| **Målfelt** | Feltet, hvor resultatet gemmes. Det kan være et tal-, omkostnings-, procent-, tekst-, enkeltvalgs- eller boolesk felt på måltypen (se [Hvad en beregning kan målrette](#what-a-calculation-can-target)) |
| **Formel** | Udtrykket, der skal evalueres (se syntaks nedenfor) |
| **Udførelsesrækkefølge** | Udførelsesrækkefølge, når flere beregninger eksisterer for samme type (lavere kører først) |
| **Behandl tomme tal som nul** | Et tomt talfelt beregnes som `0` i stedet for at fejle (se [Håndtering af tomme værdier](#handling-empty-values)) |
| **Genberegn hver nat** | Kører beregningen igen en gang i døgnet på hvert aktivt kort af typen, for en formel, der læser datoen (se [Arbejde med datoer](#working-with-dates)) |

En ny beregning gemmes som inaktiv. Slå den til med kontakten **Aktiv** på listen.
Indtil da beregner den ikke noget: dens målfelt kan stadig redigeres, lagring af et kort kører den ikke, og **Genberegn** er utilgængelig på dens række.

### Hvad en beregning kan målrette { #what-a-calculation-can-target }

Listen **Målfelt** tilbyder felterne på den valgte korttype, hvis type er en af følgende:

| Felttype | Hvad formlen skal returnere |
|------------|--------------------------------|
| **Tal**, **Omkostning**, **Procent** | Et tal |
| **Tekst** | En tekst |
| **Enkeltvalg** | Nøglen til en af feltets muligheder |
| **Boolesk** | `True` eller `False` |

Alt andet er udeladt fra listen og kan ikke beregnes:

* felter af typen **flerlinjet tekst**, **dato**, **URL** og **flervalg**;
* **tags**. En taggruppe er ikke et felt på en korttype, så en beregning kan hverken sætte et korts tags eller læse dem. Hvis du vil udlede en etiket fra andre værdier, så tilføj et enkeltvalgsfelt til korttypen og målret det.

## Formel-syntaks

Formler bruger et sikkert, sandboxet udtrykssprog. Du kan referere til det aktuelle korts felter, relaterede kort og underkort, det overordnede kort samt livscyklusdatoer.

!!! warning "Brug feltets nøgle, ikke feltets etiket"
    Felter refereres via deres **nøgle**, typisk i camelCase (`costTotalAnnual`), ikke via den
    etiket, der vises på kortet (`Samlede årlige omkostninger`). Et navn, der ikke findes,
    opløses til `None`, og enhver regneoperation på `None` fejler med en generisk
    **evalueringsfejl**.

    Du finder nøglen under **Admin > Metamodel >** *(korttype)* ved at åbne feltet og aflæse
    dets **Nøgle**. Nemmere: I formeleditoren viser chipsene under formelfeltet
    `data.<nøgle>` for hvert felt i den valgte type, og når du skriver `data.`, åbner
    autofuldførelsen.

### Kontekstvariabler

| Variabel | Beskrivelse | Eksempel |
|----------|-------------|---------|
| `data.<feltNøgle>` | Ethvert brugerdefineret felt på det aktuelle kort, via dets nøgle | `data.costTotalAnnual` |
| `data.name`, `data.description`, `data.status`, `data.subtype`, `data.approval_status`, `data.reference` | Indbyggede kortegenskaber | `data.subtype` |
| `data.lifecycle.<fase>` | Livscyklusdatoer, hvor fasen er `plan`, `phaseIn`, `active`, `phaseOut` eller `endOfLife` | `data.lifecycle.endOfLife` |
| `relations.<relationstypeNøgle>` | Array af kort forbundet via den relationstype, i begge retninger | `relations.relAppToITC` |
| `relation_count.<relationstypeNøgle>` | Antal kort forbundet via den relationstype | `relation_count.relAppToITC` |
| `children` | Array af direkte underkort (hierarkiske typer) | `SUM(PLUCK(children, "attributes.costTotalAnnual"))` |
| `children_count` | Antal direkte underkort | `children_count` |
| `parent` | Overordnet kort (objekt med `id`, `name`, `type`, `subtype`, `attributes`, `lifecycle`) eller `None` for et rodkort | `IF(parent, parent.attributes.businessCriticality, data.businessCriticality)` |
| `parent.lifecycle.<phase>` | En livscyklusdato for det overordnede kort, med de samme faser som `data.lifecycle` | `IF(parent, parent.lifecycle.endOfLife, None)` |
| `hierarchy_level` | Dybden af det aktuelle kort i dets forælder-barn-hierarki (`1` = rod, ikke begrænset). `1` for ikke-hierarkiske korttyper | `hierarchy_level * 10` |

Relationstypens nøgle er nøglen fra **Admin > Metamodel > Relationer**, for eksempel
`relAppToITC` eller `relInitiativeToApp`. Retningen betyder ingenting: Et kort finder en
relationstype under den samme nøgle, uanset om det står i kilde- eller målenden. Arkiverede
kort er udeladt af `relations`, `relation_count` og `children`.

### Læsning af felter på et relateret kort { #reading-fields-off-a-related-card }

Hvert element i `relations.<relationstypeNøgle>` og i `children` er et indpakningsobjekt, ikke
det relaterede korts felter direkte:

```json
{
  "id": "8f1c…",
  "name": "NexaCore ERP",
  "type": "Application",
  "attributes":     { "costTotalAnnual": 45000, "businessCriticality": "missionCritical" },
  "lifecycle":      { "active": "2021-03-01", "endOfLife": "2029-12-31" },
  "rel_attributes": { "costTotalAnnual": 12000 },
  "rel_lifecycle":  { "active": "2024-01-01" }
}
```

* `attributes` indeholder det relaterede korts egne feltværdier.
* `lifecycle` indeholder det relaterede korts livscyklusdatoer under de samme fasenøgler som
  `data.lifecycle` (`plan`, `phaseIn`, `active`, `phaseOut`, `endOfLife`). Et kort uden datoer har
  et tomt `lifecycle`.
* `rel_attributes` indeholder værdier, der er gemt **på selve forbindelsen**, hvis
  relationstypen definerer et attributskema. `relAppToITC` bærer for eksempel sit eget
  `costTotalAnnual`, så du kan registrere, hvad én applikation bruger på én IT-komponent.
* `rel_lifecycle` indeholder de datoer, der er gemt **på selve forbindelsen**, hvis relationen har
  nogen. `relations` viser kun de relationer, der er gældende i dag, så det er start og slut på en
  nuværende relation: en, der er afsluttet eller endnu ikke er begyndt, er ikke på listen.

En post i `children` og `parent` har også `lifecycle`, men hverken `rel_attributes` eller
`rel_lifecycle`: en forælder-barn-forbindelse er ikke en relation.

Det har betydning for `PLUCK` og `FILTER`, som tager en nøglesti og derfor har brug for
præfikset `attributes.` for at nå et felt:

```
# Summér de årlige omkostninger for de IT-komponenter, denne applikation bruger
SUM(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))

# Summér i stedet den omkostning, der er registreret på hver applikation-komponent-forbindelse
SUM(PLUCK(relations.relAppToITC, "rel_attributes.costTotalAnnual"))

# Den første end-of-life-dato blandt disse IT-komponenter
EARLIEST(PLUCK(relations.relAppToITC, "lifecycle.endOfLife"))
```

En bar nøgle som `"costTotalAnnual"` bliver søgt på indpakningsobjektet, findes ikke og giver
en liste af `None`, som `SUM` rapporterer som `0`. En relationsformel, der stædigt returnerer
`0`, mangler næsten altid præfikset `attributes.`.

### Håndtering af tomme værdier { #handling-empty-values }

Et felt uden værdi opløses til `None`, og `None` i et regneudtryk udløser en fejl. Pak hvert
felt, der kan være tomt, ind i `COALESCE`:

```
COALESCE(data.licenseCost, 0) + COALESCE(data.supportCost, 0) + COALESCE(data.infraCost, 0)
```

`SUM`, `AVG`, `MIN` og `MAX` springer allerede ikke-numeriske poster over og behøver derfor
ingen beskyttelse.

### Arbejde med datoer { #working-with-dates }

Et datofelt og hver livscyklusdato når frem til en formel som tekst på formen `YYYY-MM-DD`. Disse funktioner arbejder med dem:

* `TODAY()` returnerer dagens dato på samme form.
* `DAYS_BETWEEN(start, end)` returnerer de hele dage fra `start` til `end`. Den er negativ, når `end` er den tidligere dato, og `None`, når en af siderne er tom eller ikke en dato, så et tomt datofelt ikke får formlen til at fejle.
* `YEAR(date)`, `MONTH(date)` og `DAY(date)` returnerer en del af en dato som et tal: året, måneden (1 til 12) og dagen i måneden (1 til 31). Hver af dem returnerer `None` for en tom værdi eller en, der ikke er en dato.
* `EARLIEST(list)` og `LATEST(list)` returnerer den tidligste og den seneste dato på en liste, f.eks. den, som `PLUCK` bygger ud fra relaterede kort. Tomme poster springes over, og resultatet er `None`, når listen ikke indeholder nogen dato. `MIN` og `MAX` læser kun tal, så de kan ikke dette.

**Dage tilbage til et datofelt:**
```
DAYS_BETWEEN(TODAY(), data.endDate)
```

**Dage siden et kort blev aktivt:**
```
DAYS_BETWEEN(data.lifecycle.active, TODAY())
```

**Et flag i stedet for et tal:**
```
IF(data.endDate is None, None, IF(data.endDate < TODAY(), "expired", "current"))
```

**Falder en dato i det indeværende år?**
```
YEAR(data.endDate) == YEAR(TODAY())
```

**Kvartalet (1 til 4), en dato falder i:**
```
IF(data.endDate is None, None, (MONTH(data.endDate) + 2) // 3)
```

**Dage, til den første IT-komponent, som en applikation bruger, når sin end of life:**
```
DAYS_BETWEEN(TODAY(), EARLIEST(PLUCK(relations.relAppToITC, "lifecycle.endOfLife")))
```

**Dage, til den første af disse relationer selv slutter:**
```
DAYS_BETWEEN(TODAY(), EARLIEST(PLUCK(relations.relAppToITC, "rel_lifecycle.endOfLife")))
```

Livscyklusdatoer fungerer ens overalt, hvor de optræder: `data.lifecycle.<phase>` på selve kortet, `parent.lifecycle.<phase>` på dets overordnede kort og `"lifecycle.<phase>"` som nøglesti over relaterede kort eller `children` (se [Læsning af felter på et relateret kort](#reading-fields-off-a-related-card)). Formeleditoren viser de fem `data.lifecycle`-datoer under **Tilgængelige felter** og foreslår dem efter `data.lifecycle.`.

Datoer på denne form sammenlignes korrekt med `<`, `<=`, `>`, `>=` og `==`, som i det sidste eksempel. Brug `DAYS_BETWEEN` til en forskel: at trække en dato fra en anden giver en fejl.

!!! warning "En formel, der bruger TODAY(), kræver «Genberegn hver nat»"
    En beregnet værdi gemmes, og som standard genberegnes den kun, når kortet gemmes (se [Hvornår beregninger kører](#when-calculations-run)). En nedtælling ville derfor blive stående på tallet fra den dag, hvor hvert kort sidst blev gemt. Slå **Genberegn hver nat** til på beregningen for at holde den ajour. Listen viser en advarsel på en beregning, der bruger `TODAY()` uden den.

«I dag» er serverens dag i UTC, den samme for alle brugere: omkring midnat kan den afvige fra datoen på dit eget ur.

### PPM-data på Initiative-kort { #ppm-data-on-initiative-cards }

Roden `ppm` gør PPM-modulets data tilgængelige for formler: budget- og omkostningslinjerne, opdelt i capex og opex og fordelt på regnskabsår — detaljer, som de sammenlagte attributter `data.costBudget` / `data.costActual` på kortet ikke kan give — samt initiativets leverancetal: dets samlede fuldførelse, dets arbejdspakker, opgaver og risici og den seneste statusrapport.

| Variabel | Beskrivelse |
|----------|-------------|
| `ppm.capexBudget`, `ppm.opexBudget`, `ppm.totalBudget` | Planlagt budget, fra PPM-budgetlinjerne |
| `ppm.capexPlanned`, `ppm.opexPlanned`, `ppm.totalPlanned` | Planlagte beløb på PPM-omkostningslinjerne |
| `ppm.capexActual`, `ppm.opexActual`, `ppm.totalActual` | Faktiske beløb på PPM-omkostningslinjerne |
| `ppm.byYear` | De samme ni mål pr. regnskabsår, som en liste `{year, capexBudget, …}` |
| `ppm.currentFiscalYear` | Det regnskabsår, dagens dato falder i |
| `ppm.unscheduledPlanned`, `ppm.unscheduledActual` | Omkostningslinjer uden dato: tæller med i totalerne, men hører til intet år |
| `ppm.unscheduledCapexActual` | Det realiserede CapEx for disse omkostningslinjer uden dato |
| `ppm.unscheduledOpexActual` | Det realiserede OpEx for disse omkostningslinjer uden dato |
| `ppm.completion` | Samlet fuldførelse i % — gennemsnittet af arbejdspakkerne på øverste niveau, præcis det tal, initiativets Overview-fane viser |
| `ppm.wbsCount`, `ppm.milestoneCount` | Antal arbejdspakker og antal milepæle |
| `ppm.taskCount`, `ppm.tasksTodo`, `ppm.tasksInProgress`, `ppm.tasksDone`, `ppm.tasksBlocked` | Antal opgaver, i alt og pr. status |
| `ppm.tasksOverdue` | Opgaver, hvis forfaldsdato er overskredet, og som ikke er udført |
| `ppm.riskCount`, `ppm.risksOpen`, `ppm.riskScoreMax` | PPM-risici: alle, stadig åbne og den højeste risikoscore |
| `ppm.reportCount`, `ppm.reportDate` | Hvor mange statusrapporter der findes, og datoen for den seneste (`None`, indtil der findes én) |
| `ppm.scheduleHealth`, `ppm.costHealth`, `ppm.scopeHealth` | Den seneste statusrapports sundhedsflag: `onTrack`, `atRisk` eller `offTrack` (`None`, indtil der findes én) |

`data.costBudget` / `data.costActual` og `ppm.totalBudget` er totaler på tværs af alle regnskabsår. Et beregnet omkostningsfelt, der skal være ét års tal, bør læse det år fra `ppm.byYear` med `ppm.currentFiscalYear` i stedet for et årstal skrevet i formlen, som bliver forældet, når regnskabsåret skifter. Omkostningsrapporten og dashboardet tæller allerede et initiativs eget budget og realiserede omkostning kun for det aktuelle regnskabsår.

`byYear` er en liste og ikke et objekt indekseret efter år, så de sædvanlige funktioner `FILTER` og `PLUCK` virker på den:

```
# Samlet capex-budget på tvaers af alle aar
ppm.capexBudget

# Kun indevaerende regnskabsaars capex-budget
SUM(PLUCK(FILTER(ppm.byYear, "year", ppm.currentFiscalYear), "capexBudget"))

# Capex-budget for hvert initiativ, der er knyttet til dette kort
SUM(PLUCK(relations.relInitiativeToApp, "ppm.capexBudget"))

# Samlet fremdrift og et leveranceflag fra den seneste statusrapport
ppm.completion
IF(ppm.tasksOverdue > 0, "At risk", COALESCE(ppm.scheduleHealth, "No report"))
```

* **Et regnskabsår har navn efter det kalenderår, det slutter i.** Med start i oktober falder 15. okt. 2025 i RÅ2026 og 30. sep. 2025 i RÅ2025. Med standardstarten i januar er regnskabsåret blot kalenderåret.
* **Budgetlinjer og omkostningslinjer henter deres år fra hver sin kilde.** En budgetlinje bærer det regnskabsår, du har indtastet; en omkostningslinjes år udledes af dens dato. Navngiver din organisation regnskabsår efter *startåret*, vil de to være uenige.
* `total*` er summen af alle linjer, ikke `capex + opex`. En linje med en anden kategori (fra en import, for eksempel) tæller stadig med i totalen.
* Et kort, der ikke er et initiativ, læser alle `ppm`-mål som `0` med et tomt `byYear`, så en formel på den forkerte korttype returnerer nul i stedet for at fejle. Felterne fra den seneste rapport læses som `None` og ikke `0` — "ingen rapport endnu" og "på sporet" er to forskellige ting — så beskyt dem med `COALESCE`.

Redigering af en PPM-budget- eller omkostningslinje, en arbejdspakke, en opgave, en risiko eller en statusrapport kører initiativets beregninger igen, så alt afledt af disse data opdateres med det samme, og ændringen vises på kortets **History**-fane. Kort, der læser et *andet* korts PPM-data via en relation, opdateres ikke — se [Hvornår beregninger kører](#when-calculations-run).

#### Vis initiativets fremdrift på et kort eller en portal { #show-initiative-progress-on-a-card-or-a-portal }

Et initiativs fremdrift bor på dets Overview-fane; kort og udgivne portaler viser kun attributter. Sådan får du det samme tal frem på kortet og i en [webportal](web-portals.md):

1. Tilføj under **Admin → Metamodel** et felt af typen **Procent** til Initiative-typen — fx `progress` med etiketten *Fremdrift*. Det vises som en fremgangsbjælke.
2. Tilføj under **Admin → Beregninger** en beregning på Initiative med formlen `ppm.completion`, vælg feltet som mål, og aktivér den.
3. Markér feltet i portalens egenskaber for både kortlisten og detaljevisningen.

Fra da af flytter bjælken sig, overalt hvor kortet vises, når en opgave markeres som udført, en arbejdspakkes fuldførelse redigeres, eller en af dem slettes.

#### Summér PPM-tal op gennem initiativhierarkiet { #rolling-ppm-figures-up-the-initiative-hierarchy }

PPM-porteføljen viser et overordnet initiativ uden egne budget- eller omkostningslinjer summen af initiativerne under det, men det tal findes kun på tavlen. For at vise budgettet for alt under et program på selve programmet — i inventaret, rapporter og portaler — bruger du én beregning, der læser resultatet fra de underordnede:

1. Tilføj under **Admin → Metamodel** et felt af typen **Omkostning** til Initiative-typen — fx `rolledUpBudget` med etiketten *Summeret budget*.
2. Tilføj under **Admin → Beregninger** en beregning på Initiative med formlen `ppm.totalBudget + SUM(PLUCK(children, "attributes.rolledUpBudget"))`, vælg feltet som mål, og aktivér den.
3. Kør den én gang fra listen for at udfylde de initiativer, der allerede findes.

Den samme formel gælder for alle niveauer: et projekt lægger sit eget budget til ingenting, et program lægger sit til sine projekters totaler, og så videre opad. Fordi hvert niveau læser det, de underordnede indeholder, har rækkefølgen betydning, og det sørger Turbo EA for: en manuel kørsel behandler hierarkiet fra det dybeste niveau, og en ændring af en budgetlinje, omkostningslinje, arbejdspakke, opgave, risiko eller statusrapport kører initiativets forfædre igen, startende med det nærmeste overordnede. Udskift `ppm.totalBudget` med `ppm.totalActual`, `ppm.capexBudget` eller en anden `ppm`-måling for at summere et andet tal — ét felt pr. tal.

### Indbyggede funktioner

| Funktion | Beskrivelse | Eksempel |
|----------|-------------|---------|
| `IF(condition, true_val, false_val)` | Betinget logik. Kun den valgte gren evalueres | `IF(data.businessCriticality == "missionCritical", 100, 25)` |
| `SUM(array)` | Sum af numeriske værdier | `SUM(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))` |
| `AVG(array)` | Gennemsnit af numeriske værdier | `AVG(PLUCK(children, "attributes.numberOfUsers"))` |
| `MIN(array)` | Minimumværdi | `MIN(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))` |
| `MAX(array)` | Maksimumværdi | `MAX(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))` |
| `COUNT(array)` | Antal elementer | `COUNT(relations.relAppToInterface)` |
| `ROUND(value, decimals)` | Afrund et tal | `ROUND(data.costTotalAnnual / 12, 2)` |
| `ABS(value)` | Absolut værdi | `ABS(data.budgetVariance)` |
| `LN(value)` | Naturlig logaritme. Returnerer `None` for nul, negative og ikke-numeriske input | `LN(data.numberOfUsers)` |
| `COALESCE(a, b, ...)` | Første ikke-null værdi | `COALESCE(data.customScore, 0)` |
| `LOWER(text)` | Små bogstaver | `LOWER(data.productName)` |
| `UPPER(text)` | Store bogstaver | `UPPER(data.subtype)` |
| `CONCAT(a, b, ...)` | Sammensæt strenge | `CONCAT(data.name, " (", data.subtype, ")")` |
| `CONTAINS(text, search)` | Tjek om tekst indeholder delstreng | `CONTAINS(data.description, "legacy")` |
| `PLUCK(array, nøglesti)` | Udtræk en nøglesti fra hvert element | `PLUCK(relations.relAppToITC, "attributes.costTotalAnnual")` |
| `FILTER(array, nøglesti, value)` | Behold de elementer, hvis nøglesti er lig en værdi | `FILTER(relations.relOrgToApp, "attributes.hostingType", "onPremise")` |
| `MAP_SCORE(value, mapping)` | Map kategoriske værdier til scores | `MAP_SCORE(data.businessCriticality, {"missionCritical": 3, "businessCritical": 2})` |
| `TODAY()` | Dagens dato (UTC) som `YYYY-MM-DD`, den form et datofelt gemmes i | `data.endDate < TODAY()` |
| `DAYS_BETWEEN(start, end)` | Hele dage fra `start` til `end`. Returnerer `None`, når en af dem er tom eller ikke en dato | `DAYS_BETWEEN(TODAY(), data.endDate)` |
| `YEAR(date)` | Året i en dato. Returnerer `None`, når den er tom eller ikke en dato | `YEAR(data.endDate) == YEAR(TODAY())` |
| `MONTH(date)` | Måneden i en dato, 1 til 12. Returnerer `None`, når den er tom eller ikke en dato | `(MONTH(data.endDate) + 2) // 3` |
| `DAY(date)` | Dagen i måneden i en dato, 1 til 31. Returnerer `None`, når den er tom eller ikke en dato | `DAY(data.lifecycle.active)` |
| `EARLIEST(array)` | Tidligste dato på en liste, som `YYYY-MM-DD`. Tomme poster springes over; `None`, når der ikke er nogen dato | `EARLIEST(PLUCK(relations.relAppToITC, "lifecycle.endOfLife"))` |
| `LATEST(array)` | Seneste dato på en liste, som `YYYY-MM-DD`. Tomme poster springes over; `None`, når der ikke er nogen dato | `LATEST(PLUCK(children, "lifecycle.active"))` |

De sikre Python-indbyggede funktioner `len`, `str`, `int`, `float`, `bool`, `abs`, `round`,
`min`, `max` og `sum` er også tilgængelige sammen med de sædvanlige operatorer og
sammenligninger.

### Eksempelformler { #example-formulas }

**Sum af flere omkostningsfelter på samme kort:**
```
COALESCE(data.licenseCost, 0) + COALESCE(data.supportCost, 0) + COALESCE(data.infraCost, 0)
```

**Samlede årlige omkostninger for de IT-komponenter, en applikation bruger:**
```
SUM(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))
```

**Risikoscore baseret på kritikalitet:**
```
IF(data.businessCriticality == "missionCritical", 100, IF(data.businessCriticality == "businessCritical", 75, 25))
```

**Antal relaterede grænseflader:**
```
relation_count.relAppToInterface
```

**Antal on-premise-applikationer i en organisation:**
```
COUNT(FILTER(relations.relOrgToApp, "attributes.hostingType", "onPremise"))
```

**Rul en omkostning op fra underkort:**
```
SUM(PLUCK(children, "attributes.costTotalAnnual"))
```

**TIME Model-placering (Tolerate / Invest / Migrate / Eliminate)**, det samme eksempel, som du vil se i panelet **Formelreference** inde i **Admin → Metamodel → Beregninger**, når du opretter en ny beregning. Måltype = `Application`, målfelt = `timeModel`. Den læser de indbyggede felter **Funktionel egnethed** og **Teknisk egnethed**, så den virker på en standardinstallation uden at tilføje noget felt:
```
# ── TIME Model (Tolerate / Invest / Migrate / Eliminate) ──
# Target: Application → TIME Model. Uses the built-in fields
# functionalSuitability and technicalSuitability.
#
# Each rating maps to a 1-4 score (4 = best); threshold 2.5:
#   Invest    = high functional + high technical
#   Migrate   = high functional + low technical
#   Tolerate  = low functional  + high technical
#   Eliminate = low functional  + low technical
#
ff = MAP_SCORE(data.functionalSuitability, {"perfect": 4, "appropriate": 3, "insufficient": 2, "unreasonable": 1})
tf = MAP_SCORE(data.technicalSuitability, {"fullyAppropriate": 4, "adequate": 3, "unreasonable": 2, "inappropriate": 1})
IF(ff is None or tf is None, None, IF(ff >= 2.5, IF(tf >= 2.5, "invest", "migrate"), IF(tf >= 2.5, "tolerate", "eliminate")))
```

Som eksemplet viser, kan en formel strække sig over flere linjer. En linje på formen
`navn = udtryk` gemmer en mellemværdi, som senere linjer kan genbruge, og værdien af den
sidste linje er det, der skrives til målfeltet.

Dette er også det gennemarbejdede eksempel, der henvises til af [EA Beginner's Guide](../beginners-guide/customise-the-metamodel.md#option-derive-a-field-automatically-with-a-calculation).

**Kommentarer** understøttes ved hjælp af `#`:
```
# Calculate weighted risk score
IF(data.businessCriticality == "missionCritical", data.riskScore * 2, data.riskScore)
```

## Validering og test

Formeleditoren tilbyder to forskellige kontroller, og de opfører sig ikke ens:

* **Validér** kører formlen mod et syntetisk kort. Hvert numerisk felt får dummyværdien `1`,
  og kortet har **ingen relationer, ingen underkort og ingen egne forælderdata**. Det
  bekræfter, at syntaksen kan fortolkes, og at de anvendte navne findes, men en formel, der
  aggregerer over `relations` eller `children`, vil altid vise `0` eller et tomt resultat her.
  Det er forventet og ikke tegn på en defekt formel.
* **Test**, som er tilgængelig på en gemt beregning, kører mod et rigtigt kort, du vælger. Det
  er den kontrol, du skal bruge til alt, der involverer relationer, underkort eller det
  overordnede kort. Der skrives intet til kortet, resultatet vises kun for dig.

## Sådan læser du resultatet af en manuel kørsel

At køre en beregning fra listen evaluerer den for hvert kort af måltypen og rapporterer, hvad
der skete — ikke bare hvor mange kort den berørte. Kun **aktive** beregninger kører: knappen
**Genberegn** er utilgængelig på rækken for en inaktiv, og en kørsel på en korttype uden aktiv
beregning siger, at intet blev genberegnet, i stedet for at rapportere et resultat. **Vis detaljer**
i resultatbanneret åbner opdelingen:

* **Én blok pr. beregning**, med antallet af kort der blev beregnet uden fejl og antallet der
  mislykkedes. Alle aktive beregninger på typen kører sammen, så det er her, du kan se hvilken
  der fejler.
* **Én række pr. distinkt fejl**, med antallet af kort den optrådte på. En forkert formel er
  forkert på samme måde overalt, så enogtyve fejl er som regel én rettelse, ikke enogtyve.
* **Selve kortene**, angivet under hver fejl som links, så du kan åbne et og se de data der fik
  det til at fejle. Højst ti angives pr. fejl; er der flere, vises resten som et antal.

**Kopiér rapport** lægger hele opdelingen i udklipsholderen som almindelig tekst.

Statusmarkeringen på beregningslisten afspejler samme kørsel: rød hvis blot ét kort mislykkedes,
grøn kun når alle blev beregnet.

## Hvornår beregninger kører { #when-calculations-run }

Et korts beregninger evalueres igen, når:

* kortet oprettes eller gemmes;
* en relation, der berører kortet, oprettes, opdateres eller slettes (begge ender af
  relationen genberegnes);
* kortet får en ny forælder, hvilket genberegner hele dets undertræ;
* du kører beregningen manuelt fra listen, hvilket evaluerer den for hvert kort af måltypen og
  gemmer resultaterne;
* en PPM-budgetlinje, omkostningslinje, arbejdspakke, opgave, risiko eller statusrapport på
  kortet ændres, for et Initiative;
* ændringen ovenfor sker på et Initiative længere nede i hierarkiet: hvert Initiative over
  det genberegnes også, startende med det nærmeste overordnede, så en [summering](#rolling-ppm-figures-up-the-initiative-hierarchy)
  følger ændringen;
* natten går, for en beregning med **Genberegn hver nat** slået til (se
  [Genberegning hver nat](#recalculating-every-night)).

En manuel kørsel evaluerer kortene af en hierarkisk type fra det dybeste niveau, de
underordnede før deres overordnede, så en formel, der læser de underordnedes beregnede værdier,
når sit resultat i én kørsel. En natlig kørsel gør det samme.

De evalueres **ikke** igen, når et andet kort, som formlen læser fra, redigeres. Ændrer du en
omkostning på en IT-komponent, flytter en applikation, der aggregerer den, sig ikke, før den
applikation gemmes, en af dens relationer ændres, eller du kører beregningen for typen. For
aggregeringer over data, som andre vedligeholder, bør du køre beregningen med jævne mellemrum
eller efter en masseimport, eller slå **Genberegn hver nat** til for den.

!!! note "Bemærk"
    Det samme gælder værdier afledt af `parent` og `hierarchy_level`: De opdateres, når kortet
    får en ny forælder, og ved en manuel kørsel, ikke ved hver redigering af det overordnede
    kort. Beskyt altid en `parent`-reference med `IF(parent, …)`, så rodkort, hvor `parent` er
    `None`, ikke giver fejl.

### Genberegning hver nat { #recalculating-every-night }

**Genberegn hver nat** er en kontakt på hver beregning, som er slået fra som standard. Når den er slået til, kører beregningen igen en gang i døgnet, kort efter midnat UTC, på hvert aktivt kort af sin måltype. Den findes til formler, der læser datoen, som en [nedtælling til en slutdato](#working-with-dates), hvis resultat ændrer sig, selv om ingen gemmer noget.

* **Kun beregninger med kontakten slået til køres igen.** Enhver anden beregning af samme type beholder værdien fra sin seneste kørsel. En beregning, der læser resultatet af en natlig beregning, har derfor også brug for kontakten, med en højere [udførelsesrækkefølge](#execution-order).
* **Kørslen er ikke en redigering.** Et korts *Ændret*-dato flytter sig ikke, og intet føjes til dets historik. Dets datakvalitetsscore opdateres, da et beregnet felt tæller med i den.
* **At slå den til kører den ikke.** Værdierne vises ved den næste natlige kørsel. Brug **Genberegn** på listen for at få dem med det samme.
* **Sidst kørt** på listen viser, hvornår beregningen sidst kørte, natlige kørsler medregnet.

Kørslen omfatter hvert kort af typen hver nat, så brug kun kontakten på de beregninger, der har brug for den.

## Udførelsesrækkefølge { #execution-order }

Når flere beregninger er rettet mod den samme korttype, kører de i den rækkefølge, der er specificeret af deres **udførelsesrækkefølge**-værdi. Dette er vigtigt, når én beregning afhænger af resultatet af en anden: Sæt afhængigheden til at køre først (lavere nummer).

Turbo EA afviser et sæt beregninger, der ville danne en cyklus, for eksempel et felt A, der beregnes ud fra felt B, mens B beregnes ud fra A.
