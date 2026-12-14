# Udvidelser

**Udvidelser** tilføjer funktionalitet til Turbo EA uden at ændre kernen — ekstra
metamodelindhold, integrationer med de værktøjer jeres teams allerede bruger,
regulatorisk indberetning og helt nye sider. De bygges og signeres af Turbo EA og
installeres fra **Admin → Udvidelser**. De er gratis: hver udvidelse nedenfor
kræver ingen licens fra den version, der er nævnt i dens række. En version, der
tidligere er installeret under en licens, har fortsat brug for den, indtil I
opdaterer.

Dette afsnit beskriver, *hvad* hver offentliggjort udvidelse gør, og hvordan den
bruges. Hvordan selve butikken fungerer — tillid og signaturer, licenser,
instans-id'er, installation, opdateringer og prøveperioder — er beskrevet under
[Administration → Udvidelsesbutik](../admin/extensions.md).

## Tilgængelige udvidelser

### Strategi, planlægning & transformation

| Udvidelse | Hvad den gør | Licens |
|-----------|--------------|--------|
| [Digital Autonomy Assessment](digital-autonomy.md) | Vurderer hver applikation efter Utrecht Universitets Digital Autonomy Assessment Framework — 22 vægtede indikatorer, en automatisk autonomi-score fra 1 til 10 og en risiko/afbødnings-kvadrant | Ingen licens påkrævet |
| [EA Value Tracker](value-savings.md) | Gør arkitekturbeslutninger til et revisionsegnet økonomisk regnskab: kategoriserede besparelser, godkendelse af realiseringen efter fire-øjne-princippet og et værdi-dashboard | Ingen licens påkrævet fra 1.12.0 |
| [Roadmap Studio](roadmap-studio.md) | Planlægger alternative fremtider for landskabet som scenarier, går gennem overgangsplateauer, sammenligner dem på omkostning og end-of-life-eksponering og fører dem gennem gennemgang til et udvalgs beslutning | Ingen licens påkrævet fra 1.38.0 |
| [Automations](automations.md) | Kører governance-regler bygget af dropdowns — når et kort, en relation eller en opgave ændres, eller en tidsplan indtræffer, hvis betingelserne er opfyldt, så sættes felter, tags og roller, oprettes opgaver, rejses risici, arkiveres beslutningsudkast, gives personer besked eller kaldes en webhook — hver kørsel en auditbatch med tilbagerulning | Ingen licens påkrævet fra 1.10.0 |

### Integrationer

| Udvidelse | Hvad den gør | Licens |
|-----------|--------------|--------|
| [Jira Todo Sync](jira-todos.md) | Holder Turbo EA-todos og et Jira Cloud-projekt afstemt i begge retninger — status, titel, frist og ansvarlig | Ingen licens påkrævet fra 1.2.0 |
| [Slack Notifications](slack-notify.md) | Leverer den enkeltes Turbo EA-notifikationer som direkte besked i Slack, med frivillig tilmelding pr. person og pr. type | Ingen licens påkrævet fra 1.4.0 |

### Regulering

| Udvidelse | Hvad den gør | Licens |
|-----------|--------------|--------|
| [DORA Register of Information](dora-roi.md) | Fører informationsregistret efter DORA art. 28 på jeres eksisterende kort, kontrollerer det mod EBA's skemaer og de EBA-regler, der kan køre offline, og eksporterer en xBRL-CSV-rapportpakke bygget efter taksonomien i EBA-rammen 4.0 | Ingen licens påkrævet fra 2.8.0 |
| [EU AI Act Register](eu-ai-act.md) | Registrerer, hvilke af jeres systemer der er AI-systemer, og hvilket risikoniveau hvert enkelt har, med en klassificeringsguide, der citerer artiklerne, følger de deraf følgende forpligtelser og deres trinvise frister på jeres eksisterende kort og fryser registret til øjebliksbilleder med eksport til Excel, Annex IV og FRIA | Ingen licens påkrævet fra 1.9.0 |

## Det alle udvidelser har til fælles

- **Signeret af leverandøren.** Hver pakke bærer en Ed25519-signatur, som Turbo EA
  kontrollerer ved upload *og* ved hver opstart af backend'en. Det, der lader sig
  installere, er præcis det, leverandøren har bygget.
- **Ingen licens nødvendig** fra de versioner, der er nævnt ovenfor. En udvidelse,
  der sælges, kører kun, så længe dens licens er gyldig: Udløber licensen, bliver
  udvidelsen blidt deaktiveret — dens sider forsvinder og dens job sættes på
  pause — men **jeres data slettes aldrig**. En fornyet licens genskaber alt.
- **Færrest mulige rettigheder.** Alt, hvad en udvidelse læser eller skriver ud
  over sine egne data, er erklæret som en **tilladelse** inde i den signerede
  pakke og kan derfor ses før installation. Se
  [Tilladelser til dataadgang](../admin/extensions.md).
- **Egne rettigheder.** Hver udvidelse definerer rettighedsnøgler i formen
  `ext.<navn>.…`, som dukker op under **Admin → Brugere og roller**, når den er
  indlæst: I bestemmer, hvem der må bruge den.
- **Sporbare.** Enhver ændring, som en udvidelse foretager i jeres inventar,
  registreres i **Admin → Auditlog** med oprindelsen **Udvidelse** og kan rulles
  tilbage.

## Før I installerer

Kontrollér den **mindste Turbo EA-version**, der er angivet på hver udvidelses
side — på en ældre kerne kan den ikke installeres. Udvidelser med backend-kode
kræver én genstart af backend'en efter installation; Turbo EA viser en besked, når
det er tilfældet.
