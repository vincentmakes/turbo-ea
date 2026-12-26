# Overførsel af arbejdsområde

Overførsel af arbejdsområde (**Admin → Indstillinger → Migrering → Overførsel af arbejdsområde**) flytter et helt Turbo EA-arbejdsområde fra én instans til en anden som ét enkelt, selvstændigt bundt. Den drivende anvendelse: du opbygger et arbejdsområde på en **lokal** instans og har brug for at forfremme alt til **produktion**.

![Overførsel af arbejdsområde](../assets/img/da/58_workspace_transfer.png)

## Hvad er inkluderet

Eksporten fanger hele arbejdsområdet som et `.zip`-bundt, der indeholder én Excel-projektmappe (alle strukturerede data, ét ark pr. domæne) og, hvor det er relevant, en `assets/`-mappe til ustrukturerede filer:

- **Metamodel** — korttyper og relationstyper, inklusive alle brugerdefinerede felter, undertyper, sektioner og oversættelser.
- **Konfiguration** — roller, per-type-interessentroller, tag-grupper og tags, beregnede felter, EA-principper og compliance-regulativer.
- **Indstillinger** — valuta, datoformat, feature-flags, login-branding, aktiverede sprog, opbevaringsperioder, hvilke korttyper der tilbyder AI-forslag, og de øvrige workspace-præferencer. Ikke de indstillinger, der forbinder en instans med omverdenen: se [Hvad er aldrig inkluderet](#hvad-er-aldrig-inkluderet).
- **Brugere** — e-mail, visningsnavn, rolle og aktiv-flag (bruges til at genlinke ejerskab og tildelinger på målet). Ingen adgangskoder eller SSO-identiteter.
- **Inventar** — hvert kort (med dets hierarki, livscyklus og egenskaber), kort-tags og relationer.
- **Kort-kontekst** — interessenter, dokumentlinks, kommentarer, todos og filvedhæftninger.
- **Moduldata** — BPM (procesdiagrammer, elementer, flow-versioner, vurderinger), PPM (statusrapporter, omkostninger, budgetter, risici, opgaver, WBS, afhængigheder), GRC-risikoregistret (risici, afhjælpningsopgaver og forekomster, kort-links), GRC-compliance-fund (med de analysekørsler, de refererer til), arkitekturbeslutninger (med deres links til fritegnede diagrammer) og Statements of Architecture Work (med billederne i deres tekst), fritegnede diagrammer, gemte rapporter, bogmærker (gemte inventarvisninger, inklusive deres delinger), webportaler og spørgeundersøgelser.
- **Aktiver** — binære filvedhæftninger, billeder i beslutnings- og SoAW-tekst, diagram- og BPMN-XML samt logoet/favicon rejser som separate filer inde i bundtets `assets/`-mappe.

## Hvad er aldrig inkluderet

**Hvordan en instans logger folk ind, når sin AI-udbyder og sender mail, tilhører den instans.** Intet af det skrives i et bundt, og en import ændrer det aldrig på målet:

- **Single sign-on** — hele konfigurationen: udbyder, klient-id, tenant eller domæne, OIDC-endepunkterne, om SSO er slået til, og rollemapningen fra kataloget.
- **AI-udbyder** — om AI er slået til, udbyderen, dens URL, modellen og API-versionen. (Hvilke korttyper der tilbyder forslag, og kontakten til porteføljeindsigt er workspace-præferencer og overføres.)
- **E-mail** — hele konfigurationen: leveringsmetode, SMTP-vært, port, bruger og afsender, OAuth-tenant og -klient samt den **offentlige basis-URL**, der bruges i de links, Turbo EA sender.
- **Adgangskontakter** — selvregistrering og kontakten til MCP-integrationen.
- **Alle adgangskoder og nøgler** — SMTP-adgangskoden, SSO-klienthemmeligheden, AI-udbyderens API-nøgle, OAuth-hemmeligheder til mail og udvidelseshemmeligheder.
- **ServiceNow** — forbindelser, legitimationsoplysninger og mapninger.

En produktionsinstans bliver derfor ved med at logge ind via sin egen identitetsudbyder og sende mail via sin egen server, efter at du har importeret et bundt fra en testinstans, og et bundt siger intet om, hvor kilden logger ind. Et nyt mål konfigureres i hånden under **Admin → Indstillinger**; adgangskoder og nøgler kunne under alle omstændigheder ikke overføres, fordi krypterede værdier er bundet til kildeinstansens `SECRET_KEY`.

!!! note "Bundter fra 2.239.0 eller tidligere"
    Et bundt eksporteret før 2.239.1 indeholder stadig kildens SSO-, AI- og e-mailindstillinger (uden adgangskoder og nøgler). Import på 2.239.1 eller senere ignorerer dem. For også at holde dem ude af selve filen skal du eksportere igen fra en opgraderet kilde.

Nogle få andre ting bliver bevidst tilbage:

- **Notifikationsstatus** — hvad instansen senest har tjekket og annonceret om opdateringer og nye udvidelser.
- **TurboLens-analyseresultater** (leverandøranalyse, dubletklynger, moderniseringsvurderinger, gemte arkitekturvurderinger) og dashboardets KPI-historik er instans-lokale — kør analyserne igen på målet. Compliance-fund er undtagelsen og overføres.
- **Diagrammers versionshistorik.** Hvert diagram overføres, som det er nu; dets tidligere versioner bliver på kilden, da de ville gøre pakken op til tyve gange større pr. diagram. På målet starter historikken med diagrammets næste gemning.
- **Installerede udvidelser og udvidelseslicensen.** Det, en udvidelse har tilføjet til dit workspace, følger med — dens felter og sektioner på korttyper, værdierne på kort og dens beregninger —, men selve den installerede udvidelse gør ikke. Installér den igen på målet under **Admin → Udvidelser**, og indsæt licensen igen for en betalt udvidelse; instans-ID'et følger med bundtet, så licensen forbliver gyldig. Importforhåndsvisningen og dens resultat viser hver udvidelse, som workspacet bruger, og som ikke er installeret på målet, med et link til **Admin → Udvidelser**.
- **Browser-lokal tilstand** overføres aldrig: inventar-gitterets ad hoc-kolonnerækkefølge ligger i din browsers lokale lager, ikke i databasen. Kolonnelayout, som du har gemt **inde i en gemt visning**, overføres derimod med visningen.

## Eksport

1. Åbn **Admin → Indstillinger → Migrering → Overførsel af arbejdsområde**.
2. (Valgfrit) markér **Inkludér arkiverede kort** for at tilføje arkiveret inventar til bundtet.
3. Klik på **Eksportér bundt**. Din browser downloader `workspace_export_<timestamp>.zip`.

## Import

1. På **mål**-instansen skal du åbne **Admin → Indstillinger → Migrering → Overførsel af arbejdsområde**.
2. Under **Importér arbejdsområde** skal du klikke på **Vælg bundt…** og vælge den `.zip`, du eksporterede.
3. Turbo EA parser bundtet og viser en **dry-run-forhåndsvisning** — en tabel per sektion over, hvor mange entiteter der ville blive oprettet, opdateret, sprunget over eller er i konflikt. Intet skrives endnu.
4. Gennemgå forhåndsvisningen, og klik derefter på **Anvend import**.

Import er **idempotent**: metamodel og konfiguration matches efter nøgle, kort efter ekstern id eller efter type + hierarkisti, og brugere efter e-mail. Genimport af samme bundt er sikkert — allerede tilstedeværende entiteter springes over i stedet for at blive dublerede. Eksisterende indbyggede metamodel-typer bevarer deres identitet; kun deres redigerbare skema fusioneres. Det gælder også arkiverede kort i bundtet: de genkendes i stedet for at blive oprettet igen.

### Sådan læses forhåndsvisningen

- **Sprunget over betyder »allerede til stede — ingen handling nødvendig«.** På en frisk installation vil du typisk se oversprungne poster for indhold, der leveres med Turbo EA (interessentroller, ressourcetyper, standardindstillinger), fordi bundtets kopi er identisk med det, målet allerede har. Udvid en sektionsrække (pilen til venstre) for at se opdelingen pr. årsag samt eventuelle konflikt- eller fejlmeddelelser.
- **Udeladt på grund af manglende tilladelse.** Roller, tilladelser, nye brugere, interessenttildelinger og webportaler kræver [yderligere tilladelser](#permissions). Det, du ikke må importere, tælles som en konflikt med en besked om, hvilken tilladelse der mangler; resten af pakken importeres.
- **Billeder kontrolleres.** Et logo, favicon eller kortlogo, der i virkeligheden ikke er et PNG-, JPEG-, GIF- eller WebP-billede, udelades og rapporteres.
- **Versionsadvisering.** Forhåndsvisningen viser, hvilken Turbo EA-version bundtet blev eksporteret fra, og advarer, når den afviger fra den importerende instans. Advarslen er kun vejledende — importen kører stadig — men at eksportere og importere på samme version er den sikreste vej.
- **Referencer følger kortene.** Kort, relationer og tags får nye interne id'er på målet. Alt, der henviser til dem — kort og relationer tegnet på et diagram, et procesforløbs tilknyttede kort og kaldte processer, en gemt rapports omfang og filtre, en undersøgelses målgruppe og svar, tagfilteret på en portal eller gemt visning, en opgaves link — oversættes til målets id'er. Fold en sektion ud for at se opdelingen **Referencer**. En post talt som *ikke i pakken* peger på et kort, der blev arkiveret eller slettet i kilden, og efterlades uændret; markér **Inkludér arkiverede kort** ved eksport for at tage arkiverede kort og alt, der er knyttet til dem, med.
- **Bundter fra en tidligere version.** Et bundt eksporteret før Turbo EA 2.158.13 indeholder ingen interne id'er. Dets diagrammer genforbindes efter korttype og navn, og de kort, hvert diagram er knyttet til, bruges til at skelne mellem to kort med samme navn; en figur, der stadig matcher flere kort, efterlades uændret og nævnes i meddelelserne. De øvrige referencer i et sådant bundt kan ikke oversættes, så eksportér om muligt igen fra en kilde med 2.158.13 eller nyere.
- **Reparation af en tidligere import.** Hvis du importerede et bundt med en tidligere version, og dets diagrammer nu viser deres kort som slettede, så importér det samme bundt igen. Rækker, der stadig er præcis, som den første import efterlod dem, repareres og tælles som *Rækker fra en tidligere import repareret*; alt, der er redigeret siden, røres ikke.

## Efter import

- På et **nyt** mål skal du opsætte single sign-on, AI-udbyderen og e-mail under deres indstillingsfaneblade og beslutte, om selvregistrering og MCP er slået til. Et mål, der allerede havde dem, beholder dem; der er intet at indtaste igen.
- Brugere, som målet endnu ikke har, oprettes **deaktiveret**, fordi adgangskoder aldrig overføres. Forhåndsvisningen og importresultatet angiver hvor mange; aktivér dem under **Admin → Brugere** efter behov.
- **Brugerejede data følger brugeren, matchet efter e-mail.** Todos, gemte visninger, favoritter og andre personlige data tilhører den konto, hvis e-mail matcher den i bundtet. Hvis du logger ind på målet med en anden e-mail, end du brugte på kilden, vil dine personlige elementer se ud til at mangle — de er knyttet til den (muligvis deaktiverede) matchende konto. Log ind med den samme e-mail, eller aktivér den matchede konto under **Admin → Brugere**.
- Private gemte visninger er kun synlige for deres ejer; delte og offentlige visninger følger deres synlighedsindstillinger.

## Start forfra

Der findes ingen indbygget »fortryd import«. For at nulstille en målinstans og importere forfra skal du genstarte den én gang med `RESET_DB=true` (dropper og genopretter alle tabeller og seeder derefter igen) og derefter sætte den tilbage til `RESET_DB=false` **før** næste genstart, så du ikke sletter de netop importerede data.

## Tilladelser { #permissions }

Overførsel af arbejdsområde er bevogtet af to dedikerede tilladelser, begge tildelt administratorer:

- `admin.export_workspace` — eksportér bundtet.
- `admin.import_workspace` — forhåndsvis og anvend en import.

En import gør intet, som den, der importerer, ikke selv kunne gøre i applikationen: det, der afgør, hvem der må hvad, eller hvem der må læse arbejdsområdet, kræver tilladelsen til den side, hvor det indstilles. Kun de rettigheder, man havde før importen, tæller, ikke dem, pakken medbringer. Administratorer har dem alle; for en brugerdefineret rolle, der kan importere, gælder:

| Del af pakken | Kræver også | Uden den |
|--------------------|------------|------------|
| Roller | `admin.roles` | Ingen rolle oprettes eller ændres |
| Rolletilladelser på korttyper, tilladelser for interessentroller | `admin.metamodel` | De forbliver, som de er på målet. En ny korttype har ingen undtagelser, en ny interessentrolle giver ingenting, og en arkiveret interessentrolle forbliver arkiveret |
| Brugere, som målet ikke har | `admin.users` | De oprettes ikke. Eksisterende brugere matches stadig |
| Interessenter på kort | `stakeholders.manage` eller en interessentrolle på det kort, der må administrere dets interessenter | Tildelingen springes over |
| Tildelinger til en arkiveret eller ukendt interessentrolle | `admin.metamodel` | Tildelingen springes over |
| Nye webportaler | `web_portals.manage` | De ankommer som lukkede kladder, se nedenfor |
| Interessentfiltrene på en ny webportal | `stakeholders.view` på portalens korttype | Portalen ankommer uden sin interessentforudindstilling og uden interessentfilteret for besøgende, og ikke offentliggjort, hvis forudindstillingen begrænsede de viste kort |

En **lukket kladde** er ikke offentliggjort, beder besøgende om at logge ind og har budgettet, personerne, links fra proceselementer og interessentfilteret for besøgende slået fra. Før du offentliggør en, skal du åbne den under [Webportaler](web-portals.md) og gennemgå, hvad den viser: felter, interessenter og relationer.

Uanset hvem der kører den, vil en import aldrig:

- give eller fjerne fuld administrativ adgang;
- ændre rollen for en bruger, der allerede findes;
- ændre eller fjerne en eksisterende interessenttildeling;
- ændre, om en eksisterende portal er offentliggjort, hvem der må åbne den, eller hvad den viser.
