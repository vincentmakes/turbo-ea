# Udvidelser

**Udvidelsesbutikken** (Admin → Udvidelser) installerer udvidelser, der tilføjer funktioner til Turbo EA — ekstra metamodelindhold, integrationer, baggrundsjob og endda helt nye sider — uden at ændre Turbo EA's kerne («clean core»-princippet).

Udvidelser kan installeres på to måder: **med ét klik fra den indbyggede Butik** (når din instans har internetadgang) eller ved at **uploade filen direkte**. En udvidelse er en signeret `.teax`-pakke. Den filbaserede vej kræver hverken en butikskonto eller en udgående forbindelse, så hele forløbet fungerer identisk på **isolerede (air-gapped)** instanser.

Siden har to faner: **Butik** gennemser leverandørens udvidelseskatalog med installation med ét klik, efterfulgt af sektionen **Fællesskab**, og **Installerede** administrerer det installerede, installerer fra filer og rummer en licens, hvis du har en. På fanen Installerede bærer en udvidelse, der ikke kommer fra Butikken, en chip, der angiver, hvor den kommer fra: **Selvbygget**, **Tredjepart · *udgiver*** eller **Fællesskab · *udgiver***.

Udvidelserne i Butikken er **bygget og signeret af Turbo EA og gratis**: de installeres og kører uden licens. En licens, en signeret tekstfil, er kun nødvendig for en udvidelse, der sælges. Licenshåndteringen forbliver i produktet til det tilfælde, og siden viser kun licensprompter, når noget på din instans har brug for en.

Du kan også **bygge din egen udvidelse** til din instans, signeret med din egen nøgle, på eget ansvar. Se [Selvbyggede udvidelser](#self-built-extensions).

Andre Turbo EA-brugere deler de udvidelser, de har bygget, i **fællesskabsbiblioteket**, som vises i en sektion **Fællesskab** på fanen Butik. Turbo EA bygger eller gennemgår dem ikke, og du installerer dem på eget ansvar. Se [Fællesskabsbibliotek](#community-library).

## Vejledninger til hver udvidelse

Hver udvidelse, der er offentliggjort i butikken, har sin egen brugervejledning — hvad den gør, hvordan den sættes op, og hvordan den bruges i det daglige. Se [Udvidelser](../extensions/index.md).

## Sådan fungerer tilliden

To uafhængige kontroller beskytter din installation:

1. **Oprindelse (signatur).** Hver pakke bærer en Ed25519-signatur. Turbo EA verificerer den ved upload *og igen ved hver backend-start*. Hver udvidelse kommer fra en af fire oprindelser, og hver oprindelse har sin egen signatar og sin egen form for udvidelsesnøgle:

    | Oprindelse | Signeret af | Udvidelsens nøgle |
    |---|---|---|
    | **Butik** | de leverandørnøgler, der er indbygget i Turbo EA | ingen af formerne nedenfor |
    | **Selvbygget** | en operatørnøgle, der er angivet i backend-indstillingen `EXTENSION_LOCAL_PUBLIC_KEYS` (tom, medmindre du udfylder den) | begynder med `local-` og indeholder ikke `--` |
    | **Tredjepart** (en fuld udvidelse fra [fællesskabsbiblioteket](#community-library)) | forfatterens nøgle, når du [har tillid til denne udgiver](#trusting-a-publisher) på denne side eller på serveren | `local-<publisher>--<name>` |
    | **Fællesskab** (en ren datapakke fra fællesskabsbiblioteket) | fællesskabsbibliotekets nøgle, indbygget i de Turbo EA-udgivelser, der tilbyder rene datapakker | `community-<publisher>--<name>` |

    Udvidelsens nøgle skal passe til signataren, i begge retninger: en nøgle af én form afvises af enhver anden signatar. En udgivers nøgle signerer kun denne udgivers udvidelser, dine egne operatørnøgler signerer aldrig nogen af dem, og fællesskabsbibliotekets nøgle signerer kun rene datapakker. Usignerede eller manipulerede pakker, pakker signeret af en anden nøgle og pakker, der bryder denne regel, afvises. En udvidelse, der installeres, er præcis det, dens signatar har bygget.
2. **Aktivering (licens), for en betalt udvidelse.** En gratis udvidelse, hvilket omfatter enhver selvbygget, tredjeparts- og fællesskabsudvidelse, kører, så snart den er installeret. En udvidelse, der sælges, kører kun, så længe en signeret licensfil angiver en brugbar ret til den. Hver ret har sin egen udløbsdato. Licenser er **bundet til dit instans-ID**: en licens udstedt til en anden instans afvises. Kun leverandørnøglerne kan signere en licens: operatørnøgler, udgivernøgler og fællesskabsbibliotekets nøgle kan aldrig gøre det.

   Den indsatte licensfil gemmes krypteret med din instans' `SECRET_KEY`. Hvis du roterer `SECRET_KEY`, eller gendanner en databasebackup på en vært konfigureret med en anden, viser hver betalt udvidelse *Den gemte licens kunne ikke dekrypteres* og sættes på pause, indtil du indsætter dens licensfil igen; ingen udvidelsesdata berøres.

Hvor denne side siger, at en udvidelse skal være *licenseret*, mener den, at den har en brugbar ret. En gratis, selvbygget, tredjeparts- eller fællesskabsudvidelse har altid en; en betalt udvidelse har en, mens dens licens er gældende eller i sin henstandsperiode.

## Gratis udvidelser

En **gratis** udvidelse kræver slet ingen licens. Den installeres og kører med det samme: der er intet købstrin og ingen licensfil at indsætte. Handlingerne **Køb** og **Forny** er skjult for dem. Et **Gratis**-mærke markerer dem på fanerne Butik og Installerede kun, mens noget på din instans eller i Butikken kræver en licens; når alle udvidelser er gratis, ville et mærke på hver af dem ikke sige noget, så der vises intet. Signaturkontrollen gælder præcis som for betalte udvidelser, så oprindelsen er garanteret i begge tilfælde. Da de ikke kræver en rettighed, udløber gratis udvidelser aldrig og går aldrig i en henstandsperiode.

Udvidelserne i Butikken er gratis fra en bestemt udgivelse af hver. En ældre version, du installerede under en licens, har fortsat brug for den licens, indtil du opdaterer den til en gratis udgivelse; siden for hver udvidelse under [Udvidelser](../extensions/index.md) angiver udgivelsen. En [selvbygget udvidelse](#self-built-extensions) er altid gratis.

## Selvbyggede udvidelser {: #self-built-extensions }

Din organisation kan bygge en udvidelse til sin egen Turbo EA-instans og signere den med sin egen nøgle. Turbo EA er ikke involveret: du bygger, signerer og installerer den selv. Den ingeniør, der bygger den, følger [vejledningen til udvikling af udvidelser](extension-authoring.md); et lille fungerende eksempel findes i [`examples/extensions/local-hello`](https://github.com/vincentmakes/turbo-ea/tree/main/examples/extensions/local-hello) i repositoriet.

### Hvad den kan, og den risiko du tager {: #what-it-can-do-and-the-risk-you-take }

En selvbygget udvidelse kan alt, hvad en Butik-udvidelse kan: tilføje felter og undertyper til korttyper, levere indhold, tilføje sider, kortpaneler og anden brugerflade, køre backend-ruter og planlagte job og deklarere ethvert dataadgangs-grant.

Det er også risikoen. Læs det, før du aktiverer det:

- **Backend-kode kører inde i Turbo EA's backend.** Den importeres i backend-processen og har samme rækkevidde som Turbo EA's egen kode: databasen, instansens hemmeligheder og netværket.
- **UI-kode kører i hver indlogget brugers browsersession** med den brugers adgang.
- **At begrænse en udvidelse til SDK'et er en konvention, ikke en sandkasse.** `teax lint` rapporterer et backend-import af Turbo EA-interne dele ud over SDK'et, men intet under kørsel forhindrer kode i at gøre det.
- **Turbo EA gennemgår, supporterer eller garanterer ikke selvbyggede udvidelser.** En Turbo EA-opgradering kan ødelægge en, der rækker uden for SDK'et.

Installer kun kode, du ville være parat til at køre som en del af selve Turbo EA.

### Aktivering {: #enabling-it }

At registrere en nøgle er en operatørindstilling og bevidst ikke noget, en administrator kan slå til i appen: den, der kontrollerer nøglen, kan køre kode på serveren.

1. Generer et nøglepar med `python scripts/extension-tools/teax.py keygen`. Hold den udskrevne `TEAX_PRIVATE_KEY` hemmelig; den signerer dine pakker.
2. Sæt backend-miljøvariablen `EXTENSION_LOCAL_PUBLIC_KEYS` til den udskrevne `TEAX_PUBLIC_KEY`. Adskil flere nøgler med kommaer eller mellemrum. Med Docker Compose tilføjer du den til din `.env` (compose-filen sender den videre til backend'en); med Helm sætter du den under `backend.extraEnv`.
3. Genstart backend'en.

En post, der ikke er en gyldig offentlig nøgle, eller som er en af leverandørens nøgler, ignoreres og logges én gang.

### Reglerne

- **Udvidelsens nøgle skal begynde med `local-`** (for eksempel `local-risk-sync`). Turbo EA kræver det præfiks på enhver pakke signeret med en nøgle fra `EXTENSION_LOCAL_PUBLIC_KEYS` og afviser det på en leverandørsigneret pakke. Det kontrolleres ved installation og igen ved hver backend-start. En selvbygget udvidelse kan derfor aldrig erstatte, opdatere eller udgive sig for at være en Butik-udvidelse. En nøgle, der indeholder `--`, såsom `local-alice--sync`, er forbeholdt den udgiver, den nævner: dine egne nøgler signerer den aldrig, selv om du ikke har stolet på den udgiver.
- **Der kræves ingen licens.** En `local-`-udvidelse kører, så snart den er installeret.
- **Den installeres fra en fil.** Upload `.teax` med **Installer fra fil…** på fanen Installerede. Den dukker aldrig op i Butikken, og Butikken kan ikke installere en `local-`-nøgle.
- **Dine nøgler signerer kun udvidelser.** De bruges aldrig til at kontrollere en licens.

På fanen Installerede bærer en selvbygget udvidelse en **Selvbygget**-chip. Dens værktøjstip lyder *Bygget og signeret af din egen organisation. Ikke bygget eller gennemgået af Turbo EA.*

### Fjernelse af en nøgle {: #removing-a-key }

Hvis du fjerner en nøgle fra `EXTENSION_LOCAL_PUBLIC_KEYS`, består de udvidelser, den signerede, ikke signaturkontrollen ved næste backend-start. De markeres som fejlede og indlæses ikke; fejlen vises på fanen Installerede. Deres data, tabeller og kortværdier bevares. Sæt nøglen tilbage og genstart backend'en, så indlæses de igen.

## Fællesskabsbibliotek {: #community-library }

**Fællesskabsbiblioteket** er stedet, hvor Turbo EA-brugere deler de udvidelser, de bygger. Det er et offentligt GitHub-repository, [turbo-ea-community-extensions](https://github.com/vincentmakes/turbo-ea-community-extensions), og dets udvidelser vises i sektionen **Fællesskab** nederst på fanen **Butik**, under beskeden *Disse udvidelser deles af andre Turbo EA-brugere. De er ikke bygget eller gennemgået af Turbo EA: installér dem på eget ansvar.*

Hvad biblioteket er, og hvad det ikke er:

- **Det er et sted, hvor forfattere udgiver deres eget arbejde.** Automatiske kontroller kører ved hver indsendelse. Ingen hos Turbo EA gennemgår, tester, supporterer eller garanterer det, der udgives dér.
- **Det er ikke Butikken.** Butikkens udvidelser bygges og signeres af Turbo EA. Butikken viser aldrig en fællesskabsudvidelse, og sektionen Fællesskab viser aldrig en Butiksudvidelse.
- **Hver udvidelse i det tilhører den GitHub-konto, der udgav den først.** Kun den konto kan udgive en ny version af den.

For at dele en udvidelse af din egen, se [Udgivelse i fællesskabsbiblioteket](extension-authoring.md#publishing-to-the-community-library) i forfattervejledningen.

### De to slags fællesskabsudvidelser

Hver post bærer en af to chips.

**Tilføjer kun data.** En datapakke tilføjer til din metamodel og dit inventar: korttyper, relationstyper, interessentroller, principper, compliance-forordninger, ressourcetyper, tag-grupper, tags, kort, relationer samt ekstra felter og undertyper på eksisterende korttyper. Biblioteket kontrollerer og udgiver disse pakker automatisk og signerer dem med sin egen nøgle. Turbo EA stoler ikke på disse kontroller: det anvender selv følgende begrænsninger, når pakken installeres, og kontrollerer pakkens filer igen ved hver backend-start.

- **Den kan ikke køre kode.** En pakke, der indeholder backend- eller UI-kode eller en hvilken som helst fil ud over sine data og en readme-, changelog- eller licensfil, afvises.
- **Den tilføjer kun.** Hvis installationen ville ændre noget, der allerede findes på din instans, såsom en korttype, et kort eller et tag, afvises installationen, og intet skrives. En række, der er identisk med en, du allerede har, accepteres, så installation af den samme pakke to gange ændrer intet.
- **Den kan ikke knytte noget til dine egne data.** Dens relationer og tags må kun forbinde kort og tag-grupper, som selve pakken medbringer, og et kort, den tilføjer, må kun ligge under et overordnet kort, som selve pakken medbringer.
- **Den leverer hverken beregninger eller undersøgelser.** En beregning omskriver værdier på eksisterende kort, og en undersøgelse henvender sig til personer.
- **Felter, den tilføjer til eksisterende korttyper, bruger kun de indbyggede felttyper.**

En Turbo EA-udgivelse, der ikke indeholder fællesskabsbibliotekets nøgle, tilbyder ingen datapakker: sektionen Fællesskab viser da kun fulde udvidelser, og en datapakke afvises, hvis du uploader den som fil.

**Fuld udvidelse.** En fuld udvidelse kan gøre alt, hvad en Turbo EA-udvidelse kan: køre backend-kode, tilføje sider og anden UI, bruge enhver [dataadgangs-grant](#data-access-grants) og ændre data gennem den. Den har præcis samme rækkevidde som en [selvbygget udvidelse](#self-built-extensions) og de samme risici. Dens forfatter signerer den med sin egen nøgle; biblioteket signerer aldrig nogen. Din instans installerer en fuld udvidelse først, når der er [givet tillid til dens udgiver](#trusting-a-publisher). Indtil da tilbyder dens felt **Stol på udgiver…** i stedet for **Installer**.

### Installation af en fællesskabsudvidelse

Enhver, hvis rolle giver `admin.manage_extensions`, kan installere fra sektionen Fællesskab.

1. Åbn **Admin → Udvidelser**, bliv på fanen **Butik** og rul til **Fællesskab**. Klik på et felt for at se udvidelsens beskrivelse, dens **Udgiver**, **Version**, hvad den **Indeholder**, dens **Størrelse**, hvornår den blev **Udgivet**, og hvilken Turbo EA-version den **Kræver**, med et **Kilde**-link til dens filer i biblioteket og et **Rapportér**-link til at rapportere et problem med den.
2. Tryk på **Installer**. En bekræftelse siger, hvem der har delt udvidelsen, og hvad den kan. Sæt kryds ved *Jeg forstår, at denne udvidelse ikke er bygget eller gennemgået af Turbo EA, og jeg installerer den på eget ansvar.* og tryk på **Fortsæt til forhåndsvisning**.
3. Turbo EA downloader udvidelsen, kontrollerer, at filen er præcis den, biblioteket angiver, verificerer dens signatur og åbner installationsdialogen med en forhåndsvisning af alt, hvad den ville tilføje. Intet skrives endnu.
4. Gennemgå forhåndsvisningen og tryk på **Installer udvidelse**. En Butiksinstallation kan anvendes med ét klik; en fællesskabsinstallation stopper altid ved forhåndsvisningen.

Et felt viser **Kræver en nyere Turbo EA**, når udvidelsen kræver en nyere version end din, og **Nøglen passer ikke** i det tilfælde, der er beskrevet under [Nøglens fingeraftryk](#the-key-fingerprint).

Du kan også installere en fællesskabsudvidelse med **Installer fra fil…**, for eksempel på en instans uden internetadgang. Samme signaturkontrol og samme begrænsninger gælder, og der skal først [gives tillid til udgiveren](#trusting-a-publisher) af en fuld udvidelse. At give tillid på siden kræver adgang til biblioteket, så en instans uden internetadgang bruger [servervariablen](#trusting-a-publisher-on-the-server).

### At stole på en udgiver {: #trusting-a-publisher }

En fuld udvidelse kører kode på din server, så det at stole på dens udgiver er en selvstændig beslutning med sin egen tilladelse: **Stol på udvidelsesudgivere** (`admin.trust_extension_publishers`). Admin-rollen har den. En brugerdefineret rolle, der kan administrere udvidelser, har den ikke, medmindre du tildeler den; en person med en sådan rolle ser dialogen uden knappen og må spørge en administrator.

1. På den fulde udvidelses felt eller i dens detaljer skal du trykke på **Stol på udgiver…**. Dialogen viser udgiveren, **Nøglens fingeraftryk** og en advarsel om, hvad tilliden betyder.
2. Kontrollér fingeraftrykket (se [nedenfor](#the-key-fingerprint)).
3. Tryk på **Stol på og installer**. Turbo EA læser biblioteket igen og stoler kun på udgiveren, hvis den nøgle, der er angivet dér, stadig har det fingeraftryk, du fik vist.
4. Den sædvanlige installationsvisning åbnes. Gennemgå den, og tryk på **Installer udvidelse**. Intet installeres før det.

At stole på en udgiver kræver ingen genstart. En udvidelse med backend-kode kræver stadig én genstart af backend, efter at den er installeret, som enhver udvidelse med backend-kode. Når udvidelsen kræver en nyere Turbo EA end din, står der **Stol på udgiver** på knappen, og intet installeres.

Du stoler på en nøgle, ikke på én udvidelse. **Hver udvidelse, som den udgiver signerer, og hver senere version af den, kan derefter installeres på din instans**, med den adgang, der vises i dens installationsvisning. Du ser stadig hver versions forhåndsvisning, før den anvendes, men ingen hos Turbo EA har gennemgået den. Nøglen er begrænset til den udgiver: den signerer kun udvidelser med navnet `local-<publisher>--<name>` og aldrig en Butiksudvidelse, en selvbygget, en anden udgivers udvidelse eller en licens.

Kun udgivere, der er angivet i fællesskabsbiblioteket, kan der gives tillid til på siden, med den nøgle, biblioteket angiver for dem. Ingen kan skrive eller indsætte en nøgle dér. Nøgler til dine egne [selvbyggede udvidelser](#enabling-it) angives stadig på serveren. En udgiver eller en udvidelse, som biblioteket har [trukket tilbage](#withdrawn-extensions), kan der ikke gives ny tillid til fra siden.

Hver gang der gives tillid til en udgiver, eller en udgiver fjernes på siden, registrerer [Sikkerheds- og administrationsloggen](audit-log.md) det sammen med, hvem der gjorde det. Et forsøg, der blev afvist, fordi nøglen var ændret eller ikke kan gives tillid, registreres også.

### At stole på en udgiver på serveren {: #trusting-a-publisher-on-the-server }

Den, der driver din udrulning, kan også stole på en udgiver i backend-miljøvariablen `EXTENSION_LOCAL_PUBLIC_KEYS` med en post i formen `<publisher>=<key>`. Brug dette, når instansen ikke kan nå fællesskabsbiblioteket, eller når [tillid på siden er slået fra](#switching-in-app-trust-off): dialogen **Stol på udgiver…** viser da den præcise post med en **Kopiér**-knap.

1. Tilføj posten til variablen. Adskil flere poster med kommaer; nøgler, der allerede er angivet dér til dine selvbyggede udvidelser, forbliver, som de er. Med Docker Compose redigerer du din `.env`; med Helm sætter du den under `backend.extraEnv`.
2. Genstart backend. Feltet tilbyder nu **Installer**.

En post, der ikke er en gyldig nøgle, der gentager en nøgle, som allerede er angivet, eller som nævner en udgiver en anden gang, ignoreres, og backend-loggen siger det én gang. De to måder fungerer side om side.

For en udgiver, der er tillid til begge steder, er det serverens post, der gælder: ved næste start af backend fjernes den tillid, der blev givet på siden, og det registreres i [Sikkerheds- og administrationsloggen](audit-log.md). Fjernes serverens post senere, ophører tilliden til den udgiver derfor også reelt. Så længe en post nævner en udgiver dér, selv en, der ikke er en gyldig nøgle, kan der ikke gives tillid til den udgiver på siden.

### Fjernelse af en betroet udgiver {: #removing-a-trusted-publisher }

Fanen **Installerede** viser hver betroet udgiver under **Betroede udgivere** med nøglens fingeraftryk og de udvidelser, der er installeret fra den udgiver. For en udgiver, der er givet tillid til på siden, vises også, hvem der gjorde det og hvornår. En udgiver, der er tillid til i servervariablen, er markeret **Angivet på serveren**.

For at holde op med at stole på en udgiver, der er givet tillid til på siden, skal du trykke på **Fjern**. Det kræver samme tilladelse som at give tillid. En udgiver, der er angivet på serveren, kan kun fjernes dér: tag posten ud af `EXTENSION_LOCAL_PUBLIC_KEYS`, og genstart backend.

Fra da af kan intet nyt fra den udgiver installeres eller opdateres. **Allerede installerede udvidelser kører videre indtil næste genstart af backend.** Derefter fejler de signaturkontrollen: de markeres som fejlede og indlæses ikke, og deres data bevares, som når du [fjerner en nøgle](#removing-a-key) af din egen. Afinstaller en udvidelse for at stoppe den med det samme.

Fanen Installerede markerer hver installeret udvidelse, hvis udgiver der ikke længere er tillid til. Hvis du ombestemmer dig, skal du trykke på **Stol på udgiver…** på udvidelsens felt i sektionen Fællesskab: gives tilliden igen før næste genstart, indlæses udvidelsen fortsat. Efter en genstart, hvor den ikke blev indlæst, skal du stole på udgiveren igen og genstarte backend én gang til.

### Nøglens fingeraftryk {: #the-key-fingerprint }

Fingeraftrykket er en kort sammenfatning af udgiverens nøgle (dens SHA-256-hash, vist i grupper på fire tegn). Det lader dig kontrollere, at den nøgle, du er ved at stole på, er den, udgiveren faktisk bruger, uden at sammenligne selve den lange nøgle. Hvis du kender udgiveren, kan du bede om vedkommendes fingeraftryk via en anden kanal end biblioteket og sammenligne de to.

Et felt viser **Nøglen passer ikke**, når biblioteket angiver en anden nøgle for en udgiver end den, der er tillid til på din instans: udgiveren har skiftet nøgle, eller den angivne nøgle er ikke deres. Intet fra den udgiver kan installeres eller opdateres fra biblioteket, før dette er afklaret. Turbo EA erstatter aldrig selv den betroede nøgle. Tjek først med udgiveren, og derefter:

- **Hvis der blev givet tillid til udgiveren på siden**, skal du trykke på **Fjern** under **Betroede udgivere** på fanen Installerede og derefter stole på den nye nøgle fra udvidelsens felt.
- **Hvis udgiveren er angivet på serveren**, erstatter operatøren posten i `EXTENSION_LOCAL_PUBLIC_KEYS` og genstarter backend.

Installerede udvidelser, som den gamle nøgle signerede, fejler kontrollen ved næste genstart, indtil du installerer deres versioner signeret med den nye nøgle.

### Slå tillid i appen fra {: #switching-in-app-trust-off }

Backend-miljøvariablen `EXTENSION_IN_APP_PUBLISHER_TRUST` angiver, om der kan gives tillid til udgivere på siden. Den er `true` som standard. Slå den fra på hostede eller låste udrulninger, hvor administratorer ikke må kunne bestemme, hvis kode der kører på serveren.

For at slå den fra skal du sætte den til `false` (i din `.env` med Docker Compose, under `backend.extraEnv` med Helm) og genstarte backend:

- Knappen **Stol på og installer** forsvinder, og dialogen viser i stedet [posten, der skal tilføjes på serveren](#trusting-a-publisher-on-the-server).
- Der er ikke længere tillid til udgivere, der blev givet tillid til på siden. Deres udvidelser fejler signaturkontrollen ved den start og indlæses ikke; deres data bevares.
- Udgivere, der er angivet i `EXTENSION_LOCAL_PUBLIC_KEYS`, påvirkes ikke.

Sæt den tilbage til `true`, og genstart backend, så er der igen tillid til de udgivere, der blev givet tillid til på siden.

### Hvor listen over betroede udgivere opbevares {: #where-the-list-of-trusted-publishers-is-kept }

De udgivere, der er givet tillid til på siden, opbevares i en fil på backendens datavolumen, `data/extension_trust/publishers.json`, krypteret med en nøgle afledt af din instans' `SECRET_KEY`. De er ikke i databasen. Det betyder:

- **En workspace-import eller en databasegendannelse giver aldrig tillid til en udgiver.** På en ny vært skal du give tillid til hver udgiver igen.
- **Listen sikkerhedskopieres med datavolumenet**, ligesom de installerede udvidelser.
- **Ændres `SECRET_KEY`, tømmes listen.** Giv tillid til udgiverne igen; indtil da fejler deres udvidelser signaturkontrollen, når backend starter.

### Opdateringer

Når biblioteket udgiver en nyere version af en udvidelse, du har installeret, viser dens felt **Installeret *version* · opdatering tilgængelig**, og dens knap lyder **Opdater til *version***. En opdatering gennemgår den samme bekræftelse og forhåndsvisning som en første installation. En datapakkes opdatering må også kun tilføje, så den aldrig ændrer det, en tidligere version har lagt på din instans.

Kun den GitHub-konto, der udgav en udvidelse først, kan udgive en ny version af den. Biblioteket gør en ny udvidelse eller en ny version tilgængelig 48 timer efter, at den er accepteret. Turbo EA sender ikke en notifikation, når en fællesskabsudvidelse har en nyere version: åbn sektionen Fællesskab for at se den.

### Tilbagetrukne udvidelser {: #withdrawn-extensions }

Biblioteket kan trække en udvidelse tilbage, nogle af dens versioner eller alt, hvad en udgiver har udgivet, og angiver en årsag. En tilbagetrukket udvidelse forsvinder fra sektionen Fællesskab og kan ikke længere installeres eller opdateres derfra. Når din instans har læst bibliotekets liste, afvises en tilbagetrukket datapakke også fra en fil; en fuld udvidelse, der uploades som fil, afvises ikke, fordi du selv bestemmer, hvilke udgivere du stoler på.

Hvor en tilbagetrukket udvidelse er installeret, viser dens række på fanen Installerede *Trukket tilbage fra fællesskabsbiblioteket. Den kører fortsat her; overvej at deaktivere eller afinstallere den.* efterfulgt af årsagen. **Turbo EA deaktiverer den aldrig for dig**: du afgør, om du beholder, deaktiverer eller afinstallerer den.

Én gang om dagen, mens en fællesskabs- eller tredjepartsudvidelse er installeret, læser instansen bibliotekets liste over tilbagetrækninger. Når en udvidelse, du kører, er blevet trukket tilbage, får enhver, hvis rolle giver `admin.manage_extensions`, én notifikation i klokken for den version, under typen **Udvidelsesopdatering tilgængelig**. Denne kontrol kører sammen med Butikkens daglige kontrol og slås fra med den, under [Admin → Indstillinger → Opdateringsnotifikationer](settings.md#update-notifications).

### Fællesskabsudvidelser på fanen Installerede

En datapakke bærer en **Fællesskab · *udgiver***-chip, og en fuld udvidelse en **Tredjepart · *udgiver***-chip. Hold musen over chippen for at læse, hvor udvidelsen kommer fra, og at den ikke er bygget eller gennemgået af Turbo EA. Ingen af de to slags kræver en licens.

Deaktivering eller afinstallation af en datapakke fjerner de felter, den tilføjede til eksisterende korttyper (deres værdier bliver på kortene, som med enhver udvidelse). I modsætning til andre udvidelser skjuler den **ikke** de korttyper, dens indhold medbragte: de korttyper samt de kort, tags og relationer, den tilføjede, forbliver, som de er. Slet dem selv, hvis du ikke længere vil have dem.

### Slå sektionen fra

Backend-miljøvariablen `EXTENSION_COMMUNITY_URL` angiver, hvorfra bibliotekets indeks læses. Som standard peger den på det offentlige bibliotek.

- **For at slå sektionen fra** sætter du den til en tom værdi (`EXTENSION_COMMUNITY_URL=` i din `.env` med Docker Compose, en tom værdi under `backend.extraEnv` med Helm) og genstarter backend. Sektionen Fællesskab forsvinder, den daglige kontrol for tilbagetrukne udvidelser stopper, og instansen kontakter ikke længere biblioteket. Udvidelser, du har installeret, bliver ved med at køre.
- **For at bruge en kopi af biblioteket** sætter du den til adressen på den kopis `index.json`. Linkene **Kilde** og **Rapportér** vises da ikke.

En instans uden internetadgang, der beholder standarden, viser *Fællesskabsbiblioteket kunne ikke nås lige nu.* i sektionen; slå sektionen fra for at skjule det.

### Hvad der forbliver på eget ansvar

- **Automatiske kontroller beviser ikke, at en udvidelse er sikker.** Bibliotekets kontroller og Turbo EA's egne begrænsninger fanger kendte problemer. De kan ikke fortælle dig, hvad en fuld udvidelses kode vil gøre, eller om de data, en pakke tilføjer, er korrekte.
- **At stole på en udgiver er også at stole på deres fremtidige versioner**, så længe de står under **Betroede udgivere**.
- **En fuld udvidelse bærer alle risici ved en [selvbygget udvidelse](#what-it-can-do-and-the-risk-you-take)**, skrevet af en person uden for din organisation.
- **En datapakke kan ikke køre kode eller ændre dine eksisterende data, men den kan tilføje ting, du ikke ønsker.** Læs forhåndsvisningen, før du trykker på **Installer udvidelse**.
- **Afinstallation af en datapakke fjerner ikke det, den tilføjede.**

## Din instans-ID

Hver installation genererer én gang en unik **instans-ID** (`TEA-XXXX-XXXX-XXXX`), som vises øverst på Admin → Udvidelser med en kopieringsknap. Du har kun brug for den til en betalt udvidelse eller en licens, der er udstedt til dig. Det er din licensidentitet: Oplys den ved køb (den indbyggede Butik sender den automatisk; webbutikkens betaling beder om den), så hver udvidelse købt til denne instans — af enhver administrator, med enhver e-mail — ender i én samlet licens. Den identificerer kun din instans; den er aldrig en adgangsnøgle, så den kan trygt deles med din leverandør.

![Udvidelser — fanen Installerede med instans-id'et](../assets/img/da/93a_admin_extensions_installed.png)

ID'et følger med en workspace-overførsel, så flytning til en ny vært holder licensen gyldig. De installerede udvidelser følger ikke med: et workspace-bundt indeholder de felter, værdier og beregninger, en udvidelse har tilføjet, men ikke selve udvidelsen, så på den nye vært ser dens kort komplette ud, mens Butik tilbyder **Installér**. Installér hver udvidelse igen der (og indsæt licensen igen for en betalt; upload en selvbygget igen og registrer dens nøgle i `EXTENSION_LOCAL_PUBLIC_KEYS` på den nye vært; for en tredjepartsudvidelse skal du [stole på dens udgiver](#trusting-a-publisher) igen) — workspace-importen viser de udvidelser, den fandt, som den nye vært ikke har installeret. Efter en **fuld geninstallation** får instansen et nyt ID — bed din leverandør om at genudstede licensen til det (et hurtigt «re-key» hos leverandøren).

## Fanen Butik

Fanen **Butik** virker uden nogen konfiguration og viser leverandørens udgivne udvidelser som et gitter af kompakte felter — logo, navn, status (installeret version, licensstatus eller **Gratis**, når mærket gælder) og pris. Prisen på et gratis tilbud følger **Gratis**-mærket: den vises kun, mens noget på din instans eller i Butikken kræver en licens. Klik på et felt for at åbne et stort detaljevindue: på den ene side et galleri af skærmbilleder — bladr med pilene eller miniaturerne, og klik på et skærmbillede for at se det i fuld størrelse — og ved siden af den fulde beskrivelse, kategorimærkater, kilde- og licensangivelser og handlingerne. Når butikken udgiver udgivelsesnoter til udvidelsen, vises de to nyeste versioner under **Nyheder** med et link **Fuld ændringslog** til udvidelsens side i butikken. Udvidelser uden grafik får et genereret felt med deres initialer.

![Udvidelser — fanen Butik](../assets/img/da/93_admin_extensions_store.png)

Et gratis tilbud har kun **Installer**. Handlingerne Køb, plan og prøveperiode nedenfor vises kun på et tilbud, der sælges.

- **Køb** åbner betalingssiden i en ny browserfane. Så snart betalingen er bekræftet, anvendes din licens automatisk (en kopi ankommer også pr. e-mail).
- **Køb** tilbydes, når intet abonnement fornyer udvidelsen for dig: når du ikke har nogen licens til den, under og efter en prøveperiode, og også når du har en licens med slutdato, der er udstedt direkte til dig (en evaluerings- eller offlinelicens) — før denne dato, i dens henstandsperiode og efter. Så kan du tegne abonnement inden slutdatoen og aldrig få et hul. Det tilbydes ikke, mens et abonnement fornyer udvidelsen, eller for en licens uden slutdato.
- Nogle tilbud sælges på **to planer**: en månedlig og en årlig, hvor den årlige som regel er billigere. Detaljevinduet viser så **Køb månedligt** og **Køb årligt** i stedet for én knap; begge fører til den samme betaling.
- **Installer** (eller **Opdater**, når en nyere version er udgivet) downloader pakken. For en betalt udvidelse tjekker den først din licens — hvis udvidelsen endnu ikke er licenseret, tilbyder en dialog at købe eller indsætte en licens og fortsætter derefter automatisk. Downloadet gennemgår præcis den samme signaturkontrol og prøvekørselsforhåndsvisning som en manuel upload. Udvidelser med demo viser et **Se det i praksis**-link. Knappen hedder kun **Opdater** for en udvidelse, du allerede har installeret; ellers er det et almindeligt **Installer**, der henter den udgivne version.

Kataloget er inddelt i fem sektioner — **Strategi, planlægning & transformation**, **Governance & automatisering**, **Integrationer**, **Regulering** og **Tjenester** — hver med sin egen overskrift, så du med det samme kan se, hvilken slags tilbud det er; alt, hvad kataloget ikke har klassificeret, vises under **Andre** til sidst. Inden for sektionerne fungerer tag-piller (kommerciel, emner som integration og gratis, mens noget i Butikken eller på din instans kræver en licens) som filter: en filterbjælke vises over listen, klik på piller indsnævrer den (flere piller kombineres), sektioner uden match forsvinder, og **Alle** nulstiller visningen.

Et **tjenestetilbud** — noget, der ikke installeres, fx et supportabonnement — sælges og licenseres som en udvidelse, men uden bundle. Dets flise og detaljevindue tilbyder kun **Køb**, viser ingen version og siger det ligeud; når købet er bekræftet, vises den samme licenschip (*Fornyes den …*) på flisen, og din bekræftelsesmail forklarer, hvordan du bruger det, du har købt.

Butikken viser eller installerer aldrig en selvbygget udvidelse eller en fællesskabsudvidelse: Butikken afviser en udvidelsesnøgle, der begynder med `local-` eller `community-`, og det samme gør en downloadet pakke, hvis udvidelsesnøgle afviger fra det tilbud, du installerede. Selvbyggede udvidelser uploades på fanen Installerede, og fællesskabsudvidelser installeres fra sektionen Fællesskab under Butikkens egne tilbud.

Fanen Butik er skrivebeskyttet og anonym: ingen konto, intet token, og intet om din instans sendes nogen steder hen — kun leverandørens offentlige katalog læses. Isolerede instanser behøver ingen konfiguration — fanen viser i stedet blot et venligt hint — og bruger det filbaserede forløb nedenfor; leverandørens butikswebsted tilbyder de samme køb og downloads fra enhver browser med internetadgang. Hvis noget mellem din instans og butikken blokerer anmodningen — en proxy, en firewall eller botbeskyttelse foran butikken — siger fanen det og nævner den HTTP-status, den fik tilbage, så en blokeret instans aldrig forveksles med en isoleret.

Instansen **tjekker desuden kataloget én gang om dagen** og fortæller, hvad der er ændret, så en ny udvidelse — eller en sikkerhedsrettelse til en, du allerede kører — ikke skal vente på, at nogen tilfældigvis åbner denne side. Administratorer (alle, hvis rolle giver `admin.manage_extensions`) får en notifikation i klokken, når en ny udvidelse udgives i butikken, og en anden, når en installeret udvidelse har en nyere version. Hver ændring annonceres én gang, og en travl udgivelsesdag ankommer som én notifikation pr. type frem for én pr. udvidelse. Intet hentes eller installeres — notifikationen bringer dig blot hertil. Det daglige tjek kan slås helt fra under [Admin → Indstillinger → Opdateringsnotifikationer](settings.md#update-notifications).

Fanen viser også, hvornår butikken sidst blev læst, og en **Tjek nu**-knap, der kører tjekket med det samme og rapporterer, hvad det fandt — så du kan bekræfte, at det daglige tjek virker, uden at vente et døgn. Mislykkedes et tjek, vises årsagen her i stedet for at forblive tavs.

## Prøveperioder

Prøveperioder gælder kun for en udvidelse, der sælges. En sådan udvidelse kan tilbyde en **gratis 30-dages prøveperiode** — kig efter knappen **Start 30-dages prøveperiode** på Butik-fanen (eller prøvemuligheden på butikkens websted). At starte en prøveperiode fungerer som et køb uden betaling: der kræves intet kreditkort, din licens opdateres automatisk (en kopi ankommer også via e-mail til isolerede installationer), og udvidelsen kører med fuld funktionalitet i 30 dage.

- Hver Turbo EA-instans kan prøve en given udvidelse **én gang**.
- En prøveperiode slutter præcis på slutdatoen — der er ingen henstandsperiode. Udvidelsen holder derefter op med at køre, indtil du abonnerer; **dine data slettes aldrig**, og alt vender tilbage, i det øjeblik en abonnementslicens anvendes.
- Fanen «Installerede» viser prøverettigheder som **Prøveperiode indtil …**.
- Prøveperioder slutter af sig selv — der er intet at opsige, og der opkræves aldrig noget.

## Installer en udvidelse

1. For en betalt udvidelse skal du først anvende din licens, hvis du ikke allerede har gjort det (se nedenfor). En gratis eller selvbygget udvidelse kræver ingen.
2. Åbn **Admin → Udvidelser**, tryk på **Installer fra fil…** over kataloget på fanen Butik eller over listen på fanen Installerede (og inde i den besked, der vises, når butikken ikke kan nås), og upload den `.teax`-fil, du har modtaget eller bygget.
3. Turbo EA verificerer signaturen og åbner en **installationsdialog** med en **forhåndsvisning**: for indholdsbærende udvidelser er det en prøvekørsel af hver korttype, tag-gruppe, kort og relation, som udvidelsen ville oprette eller opdatere — intet skrives endnu.
4. Gennemgå forhåndsvisningen — den ruller inde i dialogen — og tryk på **Installer udvidelse** nederst i dialogen, hvor knappen bliver stående, uanset hvor lang forhåndsvisningen er.
5. Hvis udvidelsen indeholder backend-kode, beder et banner dig om at genstarte backend-containeren (`docker compose restart backend`). Indholds- og UI-udvidelser er aktive med det samme — brugerne ser den nye brugerflade ved næste sideindlæsning.

Det er sikkert at uploade den samme pakke igen — forhåndsvisningen viser alt som «sprunget over», og anvendelse ændrer intet.

## Opdatering af en udvidelse

Når butikken udgiver en nyere version af en installeret udvidelse, viser fanen Installerede en chip **Opdater til X** ved siden af versionen (og knappen på fanen Butik bliver til **Opdater**). På fanen Butik angiver udvidelsens felt begge dele i én chip — den version, du har, og at en opdatering er tilgængelig, for eksempel **Installeret 1.0.0 · opdatering tilgængelig** — så en installeret udvidelse aldrig ligner en, du stadig skal installere. Et klik på **Opdater til X** eller **Opdater** kontrollerer signaturen og henter bundtet og viser dig derefter **hvad versionen indeholder** — udvidelsens egne udgivelsesnoter med et link **Fuld ændringslog** til resten — med **Installér** og **Annullér**. Der skrives intet, før du trykker **Installér**; **Annullér** kasserer det hentede. En førstegangsinstallation har ingen tidligere version at sammenligne med og anvendes stadig med ét klik. Mens en installation eller opdatering kører, viser knappen (eller chippen) en indikator og forbliver deaktiveret, indtil den er færdig, og installationsdialogen viser forløbet, uanset hvor du startede det fra. To sikkerhedsforanstaltninger gælder:

- Opdatering af en udvidelse, du bevidst har **deaktiveret**, holder den deaktiveret — den nye version lander på disken, men dens indhold forbliver skjult, og intet kører, før du aktiverer den igen.
- Installation af en pakke, der er **ældre** end den installerede version, kræver først en udtrykkelig bekræftelse: en nedgradering forstår muligvis ikke data skrevet af den nyere version. Intet slettes i nogen af tilfældene.

Når der venter opdateringer fra butikken, vises knappen **Opdater alle (N)** ved siden af **Installer fra fil…** på begge faner. Den åbner én samlet gennemgang af dem alle: hver udvidelse med dens installerede og nye version og dens udgivelsesnoter, når du åbner dens række. Tryk på **Opdater N udvidelser**, så opdaterer Turbo EA dem én efter én uden at spørge igen. Hvis en fejler, opdateres de andre stadig. **Stop** afslutter kørslen, når den aktuelle udvidelse er færdig. Hold siden åben, indtil opsummeringen vises: kørslen afsluttes også, hvis du forlader siden. Kørslen afsluttes desuden, når en opdatering hverken bliver færdig eller fejler, så to opdateringer aldrig kører samtidig; de efterfølgende er ikke blevet rørt, og du kan trykke på **Opdater alle** igen, når den opdatering er afklaret. Opsummeringen til sidst viser, hvad der blev opdateret, hvad der fejlede og hvorfor, hvad der blev sprunget over, og om backend skal genstartes. En opdatering, der først kræver en licens, vises på listen, men er ikke medtaget: opdater den udvidelse for sig. Udvidelser fra [fællesskabsbiblioteket](#community-library) er aldrig en del af **Opdater alle**, fordi hver af deres opdateringer stopper ved sin egen forhåndsvisning.

Når opdateringen er anvendt, får alle, der kan bruge udvidelsen, en **Udvidelsen er opdateret**-notifikation i klokken og kan åbne de samme udgivelsesnoter derfra. En fællesskabsdatapakke er undtagelsen: dens opdatering sender ingen notifikation, og kun administratorer kan læse dens udgivelsesnoter. Den er slået til som standard og sendes aldrig på e-mail; hver enkelt kan slå den fra under sine notifikationsindstillinger.

## Licenser og fornyelse

Dette afsnit gælder for en betalt udvidelse eller en licens, der er udstedt direkte til dig. Gratis og selvbyggede udvidelser har ikke brug for noget af det.

Når intet på din instans har brug for en licens (ingen er installeret, enhver installeret udvidelse er gratis, og Butikken sælger intet), viser fanen Installerede ingen licensmeddelelse, kun en almindelig knap **Indtast licens…**. Når noget har brug for en, og ingen licens endnu er installeret, viser fanen meddelelsen *Ingen licens installeret* med den samme knap. Købshintene på fanen Butik og ved instans-ID'et følger den samme regel.

Anvend en licens via **Indtast licens…** under fanen Installerede (indsæt teksten eller upload filen) — knappen vises også på hver udvidelsesrække, der mangler en. Siden viser derefter licenstageren og en chip pr. rettighed med udløbsdato.

Din instans har **kun én licens ad gangen** — at anvende en ny erstatter den forrige. Licenser udstedt via Store indeholder altid alle køb foretaget for din instans, så udskiftning er sikker. Hvis du også har manuelt udstedte licenser, så bed din leverandør om én samlet licens i stedet for at anvende filer pr. udvidelse; hvis en anvendt licens ville fjerne rettigheder, som den nuværende stadig dækker, viser Turbo EA dem og beder først om bekræftelse (der slettes under ingen omstændigheder data).

Når en rettighed passerer sin udløbsdato, starter en **henstandsperiode** (30 dage som standard): alt fungerer fortsat, og administratorer ser et advarselsbanner. Efter henstanden bliver udvidelsen **blødt deaktiveret** — dens sider forsvinder, dens API afviser forespørgsler, og dens baggrundsjobs pauser. **Der slettes aldrig data.** Anvendelse af en fornyet licensfil gendanner alt med det samme, uden genstart.

Licenser købt via Butikken fornyer sig selv på forbundne instanser: efter hver gennemført betaling henter din instans automatisk den forlængede licens — intet at indsætte. På en isoleret installation er fornyelse: indsæt den opdaterede licensfil fra fornyelses-e-mailen (eller anmod leverandøren om en) — intet andet.

### Fra en direkte udstedt licens til et abonnement

En licens, der er udstedt direkte til dig — fx til en evaluering — har en slutdato og fornyes ikke. For at holde udvidelsen kørende kan du til enhver tid før eller efter datoen tegne et abonnement fra fanen **Butik** (**Køb** på udvidelsens felt eller i dens detaljevindue). **Forny** på fanen Installerede fører til samme sted: når butikken ikke har en nyere licens til dig, tilbyder den dialog, der åbnes, **Køb** for den udvidelse ved siden af feltet til at indsætte en licens.

Den licens, dit køb medfører, erstatter den, du har. Hvis din nuværende licens også dækker andre udvidelser, som den købte licens ikke indeholder, stopper Turbo EA, før den anvendes, viser disse udvidelser og beder om bekræftelse — samme bekræftelse som for en indsat licens. Hvis du annullerer, ændres intet, og dit køb er ikke tabt: licensen findes i din bekræftelsesmail og kan indsættes, når du er klar. For at holde alt under én licens kan du først bede din leverandør tilføje de øvrige rettigheder til din butikslicens.

### Status for automatisk fornyelse og opsigelse

Hver rettigheds-chip fortæller, hvad der sker på datoen: **Fornyes den {dato}** for et aktivt abonnement eller **Udløber den {dato} — fornyes ikke** efter en opsigelse. Oplysningen kommer fra selve den signerede licens og er derfor også korrekt på isolerede installationer — licensfilen, der sendes pr. e-mail efter enhver abonnementsændring, bærer den opdaterede status; indsæt den, og chippen er aktuel.

For at se fornyelsesdatoen, opsige eller genoprette automatisk fornyelse, ændre betalingsmetode eller hente fakturaer skal du bruge **Administrér abonnement** ved siden af licenstagerens navn (vises for licenser købt i Butikken). Knappen åbner din faktureringsportal i en ny fane — ingen konto nødvendig. På en isoleret installation kan knappen ikke nå butikken; brug i stedet linket **Administrér abonnement** i enhver licens-e-mail (kun din browser behøver internetadgang, ikke din Turbo EA-installation).

En opsigelse slukker aldrig for noget med det samme: Udvidelsen fungerer indtil udgangen af den betalte periode, hvorefter det normale forløb med henstandsperiode + blød deaktivering gælder. **Dine data slettes aldrig**, og et nyt abonnement genopretter alt.

## Aktivér, deaktivér og afinstaller

- Kontakten **Aktiveret** deaktiverer en udvidelse blødt med det samme (ingen genstart) og kan slås til igen når som helst. For indholdspakker skjuler dette deres korttyper fra metamodellen — kort bliver, hvor de er.
- **Afinstaller** fjerner udvidelsens filer og skjuler dens korttyper fra metamodellen. Kort og udvidelsens egne tabeller bevares bevidst, og alt — typer inklusive — dukker op igen, hvis du geninstallerer.

## Tilladelser

Hele siden og alle dens API-ruter er beskyttet af den dedikerede tilladelse `admin.manage_extensions` (tildelt den indbyggede Admin-rolle). At stole på en fællesskabsudgiver, og at fjerne en, kræver en anden tilladelse, `admin.trust_extension_publishers`, som kun Admin-rollen har som standard (se [At stole på en udgiver](#trusting-a-publisher)). Udvidelser kan definere deres egne tilladelsesnøgler (`ext.<navn>.…`), som vises under **Admin → Brugere & roller**, når udvidelsen er indlæst.

## Avancerede feltfunktioner

Nogle udvidelser låser op for **brugerdefinerede felttyper** — nye felttyper ud over det indbyggede sæt (for eksempel en konfigurerbar bedømmelse fra 1–5 eller 0–10). De vises i metamodellens felteditor **kun, mens den udvidelse, der leverer dem, er installeret og licenseret**. Hvis en sådan udvidelse senere deaktiveres, eller dens licens udløber, vises de værdier, du allerede har indtastet, fortsat som almindelig skrivebeskyttet tekst — intet tømmes eller slettes — og de brugerdefinerede typer forsvinder blot fra felteditoren, indtil udvidelsen er aktiv igen.

### Felter, en udvidelse tilføjer til dine korttyper

En udvidelse kan tilføje en sektion med felter til en eksisterende korttype (for eksempel en blok af regulatoriske attributter på Applikationer). Disse felter kan **kun ændres, mens udvidelsen er aktiveret og licenseret** (et aktivt abonnement, dets respitperiode eller en gratis udvidelse). Når udvidelsen deaktiveres, eller dens licens udløber:

- bliver værdierne på hvert kort og forbliver synlige — intet tømmes eller slettes;
- bliver felterne **skrivebeskyttede** overalt: på kortet (markeret med en lås og en **skrivebeskyttet**-chip), i inventarets gitterredigering og masseredigering, i regnearksimport, via REST-API'et, MCP-serveren og andre udvidelser. En ændring af et af dem afvises med fejlen `extension_fields_locked`; at gemme et kort uden at røre dem bevarer deres værdier;
- lader importer fra ServiceNow eller en anden platform samt tilbagerulning af en batch i revisionsloggen et sådant felt stå på sin nuværende værdi og noterer, at det blev sprunget over, mens resten af posten anvendes.

At anvende en fornyet licens eller aktivere udvidelsen igen gør felterne redigerbare med det samme, uden genstart. I metamodel-editoren forbliver disse felter tilskrevet deres udvidelse: Det er ikke muligt at fjerne eller tilføje denne tilskrivning. Så længe udvidelsen er installeret og aktiveret, fjerner det aldrig den sektion, de felter eller undertyper, den har tilføjet, når du gemmer korttypen i metamodel-editoren eller importerer en workspace-pakke: editoren tilbyder ikke sletning af dem (en sektion af din egen, der indeholder et af dens felter, kan slettes, når du har flyttet feltet ud), og den eneste måde at fjerne dem på er at deaktivere eller afinstallere udvidelsen. Du kan stadig omdøbe sektionen, flytte dens felter til dine egne sektioner og ændre et felts label: Når korttypen gemmes, og ved en genstart, bevares disse ændringer. Felter, du har flyttet, bliver, hvor du har placeret dem, men når udvidelsen opdateres eller aktiveres igen, gendannes det sektionsnavn og de feltlabels, som udvidelsen definerer. Hvis et sådant felt er gået tabt på anden vis, gendannes det automatisk ved næste opstart. Det, en deaktiveret eller afinstalleret udvidelse har efterladt (for eksempel en sektion, der er bevaret, fordi den indeholder dit eget felt), kan slettes som enhver anden sektion.

### Livscyklusdatoer angivet af en udvidelse {: #lifecycle-dates-set-by-an-extension }

En udvidelse kan selv holde udvalgte livscyklusfaser på nogle kort ajour — for eksempel en regel, der udleder en applikations datoer for **Active** og **End of Life** ud fra datoerne på dens relationer. Så længe den gør det, angives disse datoer **automatisk**: kortets livscyklussektion markerer dem med en **Automatisk**-chip, der angiver udvidelsen, og ingen kan ændre dem manuelt — hverken på kortet, i en regnearksimport (der springer dem over og melder, hvor mange), via REST API'et eller MCP-serveren (begge afviser med fejlen `lifecycle_maintained`). Kortets øvrige faser kan stadig redigeres og holdes i kronologisk rækkefølge med de automatiske. En udvidelse skal have tilladelsen `core.cards.maintain_lifecycle` (se nedenfor) for at gøre dette.

Låsen gælder **kun, mens udvidelsen er aktiveret og licenseret**. Hvis den deaktiveres eller afinstalleres, eller licensen udløber, kan alle datoer straks redigeres igen — uden genstart — og **ingen værdi slettes nogensinde**: de datoer, udvidelsen har angivet, bliver på kortet, indtil nogen ændrer dem. I al anden henseende er automatiske datoer almindelige livscyklusdatoer: de vises i kortets **Historik** under udvidelsen, kan bryde et godkendt korts godkendelse som enhver anden ændring, og rapporter, der læser livscyklussen — [Omkostningsrapporten](../guide/reports.md#cost-report), [Livscyklusrapporten](../guide/reports.md#lifecycle-report) og rapporterne med [tidsrejse](../guide/reports.md#time-travel) — følger dem.

**Felthjælpetekst** — en sammenklappelig vejledning under et felt under dataindtastning — kræver ingen udvidelse: Siden version 2.174.0 skriver enhver metamodel-administrator den i felteditoren (se [Metamodel](metamodel.md)). En udvidelse kan stadig levere hjælpetekst med de felter, den bidrager med; den hjælpetekst vises skrivebeskyttet i felteditoren.

## Dataadgangs-grants {: #data-access-grants }

De fleste udvidelser arbejder kun med deres egne data. En udvidelse, der integrerer med kernedata — for eksempel en connector, der synkroniserer todos med et eksternt opgavesystem som Jira eller MS Planner ([#921](https://github.com/vincentmakes/turbo-ea/discussions/921)) — skal deklarere **grants** i sit signerede manifest:

- `core.todos.read` / `core.todos.write` — læs eller ændr todos gennem udvidelses-SDK'et. Skriveadgang omfatter læseadgang. På system-todos (såsom underskriftsanmodninger) kan en synkroniseringsudvidelse kun sætte den eksterne reference, der vises som en chip — den kan aldrig fuldføre, redigere, omfordele eller slette dem, og todos, der ejes af en anden udvidelse, forbliver urørlige.
- `core.events.todo` — modtag hændelser om todo-ændringer, så en connector reagerer med det samme i stedet for at vente på næste polling-cyklus.
- `core.users.read` — slå brugere op (kun navn, e-mail og aktiv-status), så en connector kan matche ansvarlige med konti i det eksterne værktøj. Ingen data om roller, login eller præferencer eksponeres, og udvidelser kan aldrig ændre brugere.
- `core.cards.read` — læse kort, relationer og metamodellen, fx så en connector kan matche jeres applikationer med poster i et eksternt system. Arkiverede kort forbliver ude af syne.
- `core.cards.write` — oprette, opdatere eller arkivere kort og tilføje relationer, med præcis den validering appens egen editor anvender. Opdateringer fletter feltværdier i stedet for at erstatte dem, så en udvidelse aldrig kan slette data, den ikke administrerer, og der findes **ingen permanent sletning** — arkivering, med sit gendannelsesvindue, er den eneste fjernelse en udvidelse kan udføre.
- `core.events.card` — modtage ændringshændelser for kort og relationer, så en connector reagerer på ændringer i inventaret med det samme i stedet for ved næste afstemningscyklus.
- `core.notifications.channel` — levere de notifikationer, du slår til, på en kanal, der tilhører udvidelsen selv, for eksempel en chatbesked. Udvidelsen modtager en notifikations titel, besked og link samt dit bruger-id; den modtager ikke din e-mailadresse, medmindre den også erklærer `core.users.read`, og den modtager aldrig en type, du ikke har slået til for den. Notifikationer, der kun bliver i klokken, sendes aldrig til en udvidelseskanal. Hver udvidelseskanal starter **slået fra** for alle notifikationstyper — også de administrative meddelelser (ny udvidelse, opdatering af udvidelse, Turbo EA-opdatering): åbn dine notifikationsindstillinger fra klokken, og slå kanalens kolonne til for de typer, du vil have der. En meddelelse, der allerede blev vist i klokken, før kanalen blev slået til, sendes ikke igen.
- `core.adr.read` — læse arkitekturbeslutninger (reference, titel, status, tilknyttede kort og udvidelsens egne data på dem).
- `core.adr.write` — oprette en arkitekturbeslutning som **kladde** og knytte den til aktive kort, for eksempel en udvidelse der registrerer resultatet af en analyse som en beslutning til gennemsyn. Skrivning indebærer læsning. En udvidelse kan aldrig underskrive en beslutning, sende den til gennemsyn eller ændre dens status — det bliver hos jeres brugere — og kan kun gemme data på posten under sine egne nøgler `ext.<key>.*`. Hver oprettelse registreres i Admin → Revisionslog som en `ext:<key>`-batch.
- `core.risks.read` — læse risikoregistret (reference, titel, kategori, niveau, status, ejer, tilknyttede kort).
- `core.risks.write` — oprette en risiko og knytte den til kort, for eksempel en regel der registrerer en risiko, når en applikation uden ejer overskrider en omkostningsgrænse. Skrivning indebærer læsning. En risiko oprettet på denne måde viser **Udvidelse** som kilde i registret, får sin reference fra samme sekvens som alle andre, og dens ejer modtager den sædvanlige opgave og notifikation. En udvidelse kan senere ændre titel, beskrivelse, ejer og måldato for de risici, **den** selv oprettede — aldrig andres, og aldrig en risikos status: at flytte den gennem forløbet, acceptere og lukke den bliver hos jeres brugere.
- `core.notifications.send` — sende en notifikation til navngivne personer, for eksempel »en regel, du har sat op, blev netop udløst«. Den ankommer som typen **Udvidelsesbesked** eller som en type, udvidelsen selv erklærer, og som så får sin egen række i hver persons notifikationsindstillinger (i appen slået til, e-mail slået fra som standard) — i begge tilfælde bestemmer hver person selv, om den når klokken, indbakken eller en udvidelseskanal, og kan slå den fra. Nogle af disse notifikationer åbner deres detaljer i appen ved klik og tilbyder kun det relaterede kort og udvidelsens egen side til dem, der må åbne dem. Linket i sådan en notifikation kan kun pege ind i Turbo EA.
- `core.cards.maintain_lifecycle` — angive udvalgte livscyklusfaser på kort automatisk og låse dem mod manuel redigering, mens udvidelsen er aktiv (se [Livscyklusdatoer angivet af en udvidelse](#lifecycle-dates-set-by-an-extension)). Deaktivering af udvidelsen eller en udløbet licens ophæver låsen og beholder værdierne.
- `core.stakeholders.write` — tildele eller fjerne interessentroller på kort med præcis de roller, korttypen definerer. Det er en særskilt grant fra `core.cards.write`, fordi en interessentrolle giver personen rettigheder på kortet.
- `core.surveys.read` — læse en undersøgelses navn, status og svarandel.
- `core.surveys.write` — sende en datavedligeholdelsesundersøgelse til interessenterne på et sæt kort, for eksempel en planlagt regel der beder ejerne af hver forretningskritisk applikation under datakvalitetsmålet om at udfylde deres kort — én anmodning pr. person i stedet for én opgave pr. kort. Skrivning indebærer læsning. Undersøgelsen vises i **Admin → Undersøgelser** uden ophavsmand, dens felter er præcis dem, korttypen definerer, og hver person får den sædvanlige undersøgelsesnotifikation. En udvidelse kan aldrig lukke en undersøgelse eller anvende dens svar — det bliver hos jer — og en tilbagerulning af den kørsel, der sendte den (Admin → Revisionslog), lukker undersøgelsen og trækker de anmodninger tilbage, som ingen endnu havde besvaret.
- `core.agent.tools` — tilbyde nogle af udvidelsens egne operationer til AI-assistenter via [MCP-serveren](mcp.md#extension-operations), for eksempel at vise eller oprette udvidelsens poster. En assistent ser dem kun, mens udvidelsen er installeret, aktiveret og licenseret, og kun dem, brugerens tilladelser giver adgang til; den kalder dem med denne brugers egen login, så udvidelsens tilladelseskontrol gælder som i webappen. Udvidelsens konfiguration — indstillinger, legitimationsoplysninger, forbindelsestest, demodata — tilbydes aldrig, og det gør fildownloads heller ikke.

Grants er en del af det signerede bundle: de fastlægges ved pakningen og er synlige før installation. De gælder kun, mens udvidelsen er installeret, aktiveret og licenseret — deaktivering eller en udløbet licens tilbagekalder adgangen med det samme, uden genstart. Enhver ændring foretaget af en udvidelse registreres i **Admin → Auditlog** under oprindelsen **Udvidelse**, og en todo, der spejles fra et eksternt system, viser en chip med link til det eksterne element.

Hver ændring en udvidelse foretager, vises i **Admin → Auditlog** som en `ext:<nøgle>`-batch med felt-for-felt-forskelle og kan rulles tilbage derfra som enhver anden batch. Operatører har det sidste ord: miljøvariablen `EXTENSION_WRITES_ENABLED=false` sætter alle udvidelsers skrivninger på pause (læsninger fortsætter), når backenden er startet igen — med Docker Compose skal du sætte den i `.env` og køre `docker compose up -d` — og `EXTENSION_MAX_WRITES_PER_BATCH` / `EXTENSION_MAX_BATCHES_PER_MINUTE` begrænser, hvor meget en enkelt udvidelse kan ændre pr. batch og pr. minut.

## Hvor udvidelsessider vises

Udvidelsessider vises i navigationen, når udvidelsen er installeret og licenseret — normalt som deres eget menupunkt på øverste niveau, selvom nogle placeres inde i en kernemenu sammen med de indbyggede punkter: rapporter under **Rapporter**, og sider om governance, risiko eller compliance under **GRC**. En grupperet side falder tilbage til et menupunkt på øverste niveau, når dens menu ikke er tilgængelig — modulet er slået fra, eller du mangler tilladelsen — så den forsvinder aldrig fra navigationen.
