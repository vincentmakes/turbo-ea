# Calcoli

La funzionalità **Calcoli** (**Admin > Metamodello > scheda Calcoli**) consente di definire **formule che calcolano automaticamente i valori dei campi** quando le card vengono salvate. Questo è potente per derivare metriche, punteggi e aggregazioni dai dati architetturali.

## Come funziona

1. Un amministratore definisce una formula che mira a un tipo di card e un campo specifico
2. Quando qualsiasi card di quel tipo viene creata o aggiornata, la formula viene eseguita automaticamente
3. Il risultato viene scritto nel campo target
4. Il campo target è contrassegnato come **sola lettura** nella pagina di dettaglio della card (gli utenti vedono un badge "calcolato")

## Creazione di un calcolo

![L'editor dei calcoli](../assets/img/it/83_admin_editor_calcolo.png)

Cliccate su **+ Nuovo calcolo** e configurate:

| Campo | Descrizione |
|-------|-------------|
| **Nome** | Nome descrittivo per il calcolo |
| **Tipo target** | Il tipo di card a cui si applica questo calcolo |
| **Campo target** | Il campo dove il risultato viene memorizzato. Può essere un campo numero, costo, percentuale, testo, selezione singola o booleano del tipo target (vedi [Cosa può avere come target un calcolo](#what-a-calculation-can-target)) |
| **Formula** | L'espressione da valutare (vedi la sintassi di seguito) |
| **Ordine di esecuzione** | Ordine di esecuzione quando esistono più calcoli per lo stesso tipo (il numero più basso viene eseguito per primo) |
| **Trattare i numeri vuoti come zero** | Un campo numerico vuoto viene valutato come `0` anziché fallire (vedi [Gestire i valori vuoti](#handling-empty-values)) |
| **Ricalcola ogni notte** | Riesegue il calcolo una volta al giorno su ogni card attiva del tipo, per una formula che legge la data (vedi [Lavorare con le date](#working-with-dates)) |

Un nuovo calcolo viene salvato come inattivo. Attivatelo con l'interruttore **Attivo** nell'elenco.
Fino ad allora non calcola nulla: il suo campo target resta modificabile, il salvataggio di una scheda non lo esegue e **Ricalcola** non è disponibile sulla sua riga.

### Cosa può avere come target un calcolo { #what-a-calculation-can-target }

L'elenco **Campo target** offre i campi del tipo di scheda selezionato il cui tipo è uno dei seguenti:

| Tipo di campo | Cosa deve restituire la formula |
|------------|--------------------------------|
| **Numero**, **Costo**, **Percentuale** | Un numero |
| **Testo** | Un testo |
| **Selezione singola** | La chiave di una delle opzioni del campo |
| **Booleano** | `True` o `False` |

Tutto il resto è escluso dall'elenco e non può essere calcolato:

* i campi **testo multilinea**, **data**, **URL** e **selezione multipla**;
* i **tag**. Un gruppo di tag non è un campo di un tipo di scheda, quindi un calcolo non può né impostare i tag di una scheda né leggerli. Per ricavare un'etichetta da altri valori, aggiungete al tipo di scheda un campo a selezione singola e usatelo come target.

## Sintassi delle formule

Le formule utilizzano un linguaggio di espressioni sicuro e sandboxed. Potete fare riferimento ai campi della card corrente, alle card correlate e figlie, alla card padre e alle date del ciclo di vita.

!!! warning "Usate la chiave del campo, non la sua etichetta"
    I campi si referenziano tramite la loro **chiave**, di solito in camelCase
    (`costTotalAnnual`), non tramite l'etichetta mostrata sulla card (`Costo annuale totale`).
    Un nome inesistente viene risolto in `None`, e qualsiasi operazione aritmetica su `None`
    fallisce con un **errore di valutazione** generico.

    Potete trovare la chiave in **Admin > Metamodello >** *(tipo di card)* aprendo il campo e
    leggendone la **Chiave**. Più semplice: nell'editor delle formule, i chip sotto il riquadro
    della formula elencano `data.<chiave>` per ogni campo del tipo selezionato, e digitando
    `data.` si apre il completamento automatico.

### Variabili di contesto

| Variabile | Descrizione | Esempio |
|-----------|-------------|---------|
| `data.<chiaveCampo>` | Qualsiasi campo personalizzato della card corrente, tramite la sua chiave | `data.costTotalAnnual` |
| `data.name`, `data.description`, `data.status`, `data.subtype`, `data.approval_status`, `data.reference` | Proprietà predefinite della card | `data.subtype` |
| `data.lifecycle.<fase>` | Date del ciclo di vita, dove la fase è `plan`, `phaseIn`, `active`, `phaseOut` o `endOfLife` | `data.lifecycle.endOfLife` |
| `relations.<chiaveTipoRelazione>` | Array delle card collegate da quel tipo di relazione, in entrambe le direzioni | `relations.relAppToITC` |
| `relation_count.<chiaveTipoRelazione>` | Numero di card collegate da quel tipo di relazione | `relation_count.relAppToITC` |
| `children` | Array delle card figlie dirette (tipi gerarchici) | `SUM(PLUCK(children, "attributes.costTotalAnnual"))` |
| `children_count` | Numero di figli diretti | `children_count` |
| `parent` | La card padre (oggetto con `id`, `name`, `type`, `subtype`, `attributes`, `lifecycle`), oppure `None` per una card radice | `IF(parent, parent.attributes.businessCriticality, data.businessCriticality)` |
| `parent.lifecycle.<phase>` | Una data del ciclo di vita della card padre, con le stesse fasi di `data.lifecycle` | `IF(parent, parent.lifecycle.endOfLife, None)` |
| `hierarchy_level` | Profondità della card corrente nella sua gerarchia padre-figlio (`1` = radice, senza limite). `1` per i tipi di card non gerarchici | `hierarchy_level * 10` |

La chiave del tipo di relazione è quella riportata in **Admin > Metamodello > Relazioni**, ad
esempio `relAppToITC` o `relInitiativeToApp`. La direzione non conta: una card trova un tipo
di relazione sotto la stessa chiave sia che si trovi all'estremità sorgente sia a quella di
destinazione. Le card archiviate sono escluse da `relations`, `relation_count` e `children`.

### Leggere i campi di una card correlata { #reading-fields-off-a-related-card }

Ogni elemento di `relations.<chiaveTipoRelazione>` e di `children` è un oggetto
contenitore, non direttamente i campi della card correlata:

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

* `attributes` contiene i valori dei campi propri della card correlata.
* `lifecycle` contiene le date del ciclo di vita della card correlata, con le stesse chiavi di
  fase di `data.lifecycle` (`plan`, `phaseIn`, `active`, `phaseOut`, `endOfLife`). Una card senza
  date ha un `lifecycle` vuoto.
* `rel_attributes` contiene i valori memorizzati **sul collegamento stesso**, se il tipo di
  relazione definisce uno schema di attributi. Ad esempio, `relAppToITC` porta con sé un
  proprio `costTotalAnnual`, così potete registrare quanto una singola applicazione spende per
  un singolo componente IT.
* `rel_lifecycle` contiene le date memorizzate **sul collegamento stesso**, se la relazione ne ha.
  `relations` elenca solo le relazioni in vigore oggi, quindi sono l'inizio e la fine di una
  relazione corrente: una già terminata, o non ancora iniziata, non è nell'elenco.

Anche una voce di `children` e `parent` portano `lifecycle`, ma non `rel_attributes` né
`rel_lifecycle`: un collegamento padre-figlio non è una relazione.

Questo conta per `PLUCK` e `FILTER`, che accettano un percorso di chiave e quindi richiedono
il prefisso `attributes.` per raggiungere un campo:

```
# Somma il costo annuale dei componenti IT usati da questa applicazione
SUM(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))

# Somma invece il costo registrato su ogni collegamento applicazione-componente
SUM(PLUCK(relations.relAppToITC, "rel_attributes.costTotalAnnual"))

# La prima data di fine vita tra questi IT Component
EARLIEST(PLUCK(relations.relAppToITC, "lifecycle.endOfLife"))
```

Estrarre una chiave semplice come `"costTotalAnnual"` la cerca sull'oggetto contenitore, non
trova nulla e restituisce un elenco di `None`, che `SUM` riporta come `0`. Una formula sulle
relazioni che restituisce ostinatamente `0` è quasi sempre un prefisso `attributes.` mancante.

### Gestire i valori vuoti { #handling-empty-values }

Un campo senza valore viene risolto in `None`, e `None` in un'espressione aritmetica genera un
errore. Racchiudete in `COALESCE` ogni campo che potrebbe essere vuoto:

```
COALESCE(data.licenseCost, 0) + COALESCE(data.supportCost, 0) + COALESCE(data.infraCost, 0)
```

`SUM`, `AVG`, `MIN` e `MAX` ignorano già le voci non numeriche, quindi non richiedono
protezione.

### Lavorare con le date { #working-with-dates }

Un campo data, e ogni data del ciclo di vita, arriva a una formula come testo nella forma `YYYY-MM-DD`. Queste funzioni lavorano con esse:

* `TODAY()` restituisce la data di oggi nella stessa forma.
* `DAYS_BETWEEN(start, end)` restituisce i giorni interi da `start` a `end`. È negativo quando `end` è la data precedente, e `None` quando uno dei due lati è vuoto o non è una data, così un campo data vuoto non fa fallire la formula.
* `YEAR(date)`, `MONTH(date)` e `DAY(date)` restituiscono una parte di una data come numero: l'anno, il mese (da 1 a 12) e il giorno del mese (da 1 a 31). Ciascuna restituisce `None` per un valore vuoto o che non è una data.
* `EARLIEST(list)` e `LATEST(list)` restituiscono la data più remota e quella più recente di un elenco, come quello che `PLUCK` costruisce dalle card correlate. Le voci vuote vengono ignorate e il risultato è `None` quando l'elenco non contiene date. `MIN` e `MAX` leggono solo numeri, quindi non possono farlo.

**Giorni mancanti a un campo data:**
```
DAYS_BETWEEN(TODAY(), data.endDate)
```

**Giorni da quando una card è diventata attiva:**
```
DAYS_BETWEEN(data.lifecycle.active, TODAY())
```

**Un flag invece di un numero:**
```
IF(data.endDate is None, None, IF(data.endDate < TODAY(), "expired", "current"))
```

**Una data cade nell'anno in corso?**
```
YEAR(data.endDate) == YEAR(TODAY())
```

**Il trimestre (da 1 a 4) in cui cade una data:**
```
IF(data.endDate is None, None, (MONTH(data.endDate) + 2) // 3)
```

**Giorni fino a quando il primo IT Component usato da un'applicazione raggiunge la fine vita:**
```
DAYS_BETWEEN(TODAY(), EARLIEST(PLUCK(relations.relAppToITC, "lifecycle.endOfLife")))
```

**Giorni fino a quando termina la prima di quelle relazioni:**
```
DAYS_BETWEEN(TODAY(), EARLIEST(PLUCK(relations.relAppToITC, "rel_lifecycle.endOfLife")))
```

Le date del ciclo di vita funzionano allo stesso modo ovunque compaiano: `data.lifecycle.<phase>` sulla card stessa, `parent.lifecycle.<phase>` sulla sua card padre e `"lifecycle.<phase>"` come percorso di chiave su card correlate o `children` (vedi [Leggere i campi di una card correlata](#reading-fields-off-a-related-card)). L'editor di formule elenca le cinque date di `data.lifecycle` sotto **Campi disponibili** e le suggerisce dopo `data.lifecycle.`.

Le date in questa forma si confrontano correttamente con `<`, `<=`, `>`, `>=` e `==`, come nell'ultimo esempio. Usate `DAYS_BETWEEN` per una differenza: sottrarre una data da un'altra è un errore.

!!! warning "Una formula che usa TODAY() richiede «Ricalcola ogni notte»"
    Un valore calcolato viene memorizzato e, per impostazione predefinita, viene ricalcolato solo quando la card viene salvata (vedi [Quando vengono eseguiti i calcoli](#when-calculations-run)). Un conto alla rovescia resterebbe quindi al numero del giorno in cui ogni card è stata salvata l'ultima volta. Attivate **Ricalcola ogni notte** sul calcolo per tenerlo aggiornato. L'elenco mostra un avviso su un calcolo che usa `TODAY()` senza di esso.

«Oggi» è il giorno del server in UTC, lo stesso per ogni utente: intorno alla mezzanotte può differire dalla data del vostro orologio.

### Dati PPM sulle card Initiative { #ppm-data-on-initiative-cards }

La radice `ppm` espone alle formule i dati del modulo PPM: le righe di budget e di costo, divise tra capex e opex e ripartite per esercizio — un dettaglio che gli attributi consolidati `data.costBudget` / `data.costActual` sulla card non possono fornire — e le cifre di realizzazione dell'iniziativa: il suo completamento complessivo, i suoi pacchetti di lavoro, attività e rischi, e l'ultimo report di stato.

| Variabile | Descrizione |
|----------|-------------|
| `ppm.capexBudget`, `ppm.opexBudget`, `ppm.totalBudget` | Budget previsto, dalle righe di budget PPM |
| `ppm.capexPlanned`, `ppm.opexPlanned`, `ppm.totalPlanned` | Importi previsti sulle righe di costo PPM |
| `ppm.capexActual`, `ppm.opexActual`, `ppm.totalActual` | Consuntivi sulle righe di costo PPM |
| `ppm.byYear` | Le stesse nove misure per esercizio, come elenco `{year, capexBudget, …}` |
| `ppm.currentFiscalYear` | L'esercizio in cui cade la data odierna |
| `ppm.unscheduledPlanned`, `ppm.unscheduledActual` | Righe di costo senza data: contano nei totali, ma non appartengono ad alcun esercizio |
| `ppm.unscheduledCapexActual` | Il consuntivo CapEx di quelle righe di costo senza data |
| `ppm.unscheduledOpexActual` | Il consuntivo OpEx di quelle righe di costo senza data |
| `ppm.completion` | Completamento complessivo in % — la media dei pacchetti di lavoro di primo livello, esattamente il numero mostrato dalla scheda Panoramica dell'iniziativa |
| `ppm.wbsCount`, `ppm.milestoneCount` | Numero di pacchetti di lavoro e di milestone |
| `ppm.taskCount`, `ppm.tasksTodo`, `ppm.tasksInProgress`, `ppm.tasksDone`, `ppm.tasksBlocked` | Conteggio delle attività, in totale e per stato |
| `ppm.tasksOverdue` | Attività oltre la data di scadenza e non completate |
| `ppm.riskCount`, `ppm.risksOpen`, `ppm.riskScoreMax` | Rischi PPM: tutti, ancora aperti e il punteggio di rischio più alto |
| `ppm.reportCount`, `ppm.reportDate` | Quanti report di stato esistono e la data del più recente (`None` finché non ce n'è uno) |
| `ppm.scheduleHealth`, `ppm.costHealth`, `ppm.scopeHealth` | Gli indicatori di salute dell'ultimo report di stato: `onTrack`, `atRisk` o `offTrack` (`None` finché non ce n'è uno) |

`data.costBudget` / `data.costActual` e `ppm.totalBudget` sono totali su tutti gli esercizi. Un campo di costo calcolato pensato come cifra di un solo anno dovrebbe leggere quell'anno da `ppm.byYear`, usando `ppm.currentFiscalYear` anziché un anno scritto nella formula, che diventerebbe obsoleto al cambio dell'esercizio. Il report Costi e la dashboard contano già il budget e il costo effettivo propri di un'iniziativa solo per l'esercizio corrente.

`byYear` è un elenco e non un oggetto indicizzato per anno, così le consuete funzioni `FILTER` e `PLUCK` vi funzionano sopra:

```
# Budget capex totale su tutti gli esercizi
ppm.capexBudget

# Solo il budget capex dell'esercizio corrente
SUM(PLUCK(FILTER(ppm.byYear, "year", ppm.currentFiscalYear), "capexBudget"))

# Budget capex di ogni Iniziativa collegata a questa card
SUM(PLUCK(relations.relInitiativeToApp, "ppm.capexBudget"))

# Avanzamento complessivo e un indicatore di realizzazione dall'ultimo report di stato
ppm.completion
IF(ppm.tasksOverdue > 0, "A rischio", COALESCE(ppm.scheduleHealth, "Nessun report"))
```

* **Un esercizio prende il nome dall'anno solare in cui termina.** Con inizio a ottobre, il 15 ott 2025 ricade nell'esercizio 2026 e il 30 set 2025 nel 2025. Con l'inizio a gennaio predefinito l'esercizio coincide con l'anno solare.
* **Righe di budget e righe di costo ricavano l'esercizio da fonti diverse.** Una riga di budget porta l'esercizio che avete inserito; quello di una riga di costo è dedotto dalla sua data. Se la vostra organizzazione denomina gli esercizi dall'anno di *inizio*, i due divergeranno.
* `total*` è la somma di tutte le righe, non `capex + opex`. Una riga la cui categoria non è né l'una né l'altra (da un'importazione, per esempio) conta comunque nel totale.
* Una card che non è un'Iniziativa legge tutte le misure `ppm` come `0` con `byYear` vuoto: una formula sul tipo sbagliato restituisce zero anziché fallire. I campi dell'ultimo report si leggono `None` e non `0` — «nessun report ancora» e «in corso» sono fatti diversi — quindi proteggeteli con `COALESCE`.

Modificare una riga di budget o di costo PPM, un pacchetto di lavoro, un'attività, un rischio o un report di stato riesegue i calcoli dell'iniziativa, quindi tutto ciò che ne deriva si aggiorna subito e la modifica compare nella scheda Cronologia della card. Le card che leggono i dati PPM di *un'altra* card tramite una relazione non vengono aggiornate — vedere [Quando vengono eseguiti i calcoli](#when-calculations-run).

#### Mostrare l'avanzamento di un'iniziativa su una card o in un portale { #show-initiative-progress-on-a-card-or-a-portal }

L'avanzamento di un'iniziativa vive nella sua scheda Panoramica; le card e i portali pubblicati mostrano soltanto attributi. Per portare lo stesso numero sulla card e in un [portale web](web-portals.md):

1. In **Admin → Metamodello**, aggiungete al tipo Iniziativa un campo di tipo **Percentuale** — ad esempio `progress`, con etichetta *Avanzamento*. Viene visualizzato come barra di avanzamento.
2. In **Admin → Calcoli**, aggiungete un calcolo su Iniziativa con la formula `ppm.completion`, indicate quel campo come destinazione e attivatelo.
3. Nelle proprietà del portale, spuntate il campo per l'elenco delle card e per la vista di dettaglio.

Da quel momento, completare un'attività, modificare il completamento di un pacchetto di lavoro o eliminarne uno sposta la barra ovunque la card sia mostrata.

#### Aggregare gli importi PPM lungo la gerarchia delle iniziative { #rolling-ppm-figures-up-the-initiative-hierarchy }

Il portafoglio PPM mostra su un padre senza righe di budget o di costo proprie il totale delle iniziative sottostanti, ma quell'importo esiste solo sulla bacheca. Per mostrare su un programma — nell'inventario, nei report e nei portali — il budget di tutto ciò che sta sotto, usate un unico calcolo che legga il risultato delle sue figlie:

1. In **Admin → Metamodello**, aggiungete al tipo Iniziativa un campo di tipo **Costo** — ad esempio `rolledUpBudget`, con etichetta *Budget aggregato*.
2. In **Admin → Calcoli**, aggiungete un calcolo su Iniziativa con la formula `ppm.totalBudget + SUM(PLUCK(children, "attributes.rolledUpBudget"))`, indicate quel campo come destinazione e attivatelo.
3. Eseguitelo una volta dall'elenco per valorizzare le iniziative già esistenti.

La stessa formula vale per ogni livello: un progetto somma il proprio budget a nulla, un programma somma il suo ai totali dei suoi progetti, e così via verso l'alto. Poiché ogni livello legge ciò che contengono le sue figlie, l'ordine conta, e Turbo EA se ne occupa: un'esecuzione manuale elabora la gerarchia partendo dal livello più profondo, e una modifica a una riga di budget, una riga di costo, un pacchetto di lavoro, un'attività, un rischio o un report di stato riesegue i calcoli degli antenati dell'iniziativa, a partire dal padre diretto. Sostituite `ppm.totalBudget` con `ppm.totalActual`, `ppm.capexBudget` o qualsiasi altra misura `ppm` per aggregare un altro importo — un campo per importo.

### Funzioni predefinite

| Funzione | Descrizione | Esempio |
|----------|-------------|---------|
| `IF(condizione, val_vero, val_falso)` | Logica condizionale. Viene valutato solo il ramo scelto | `IF(data.businessCriticality == "missionCritical", 100, 25)` |
| `SUM(array)` | Somma dei valori numerici | `SUM(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))` |
| `AVG(array)` | Media dei valori numerici | `AVG(PLUCK(children, "attributes.numberOfUsers"))` |
| `MIN(array)` | Valore minimo | `MIN(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))` |
| `MAX(array)` | Valore massimo | `MAX(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))` |
| `COUNT(array)` | Numero di elementi | `COUNT(relations.relAppToInterface)` |
| `ROUND(valore, decimali)` | Arrotonda un numero | `ROUND(data.costTotalAnnual / 12, 2)` |
| `ABS(valore)` | Valore assoluto | `ABS(data.budgetVariance)` |
| `LN(valore)` | Logaritmo naturale. Restituisce `None` per zero, valori negativi e input non numerici | `LN(data.numberOfUsers)` |
| `COALESCE(a, b, ...)` | Primo valore non nullo | `COALESCE(data.customScore, 0)` |
| `LOWER(testo)` | Testo in minuscolo | `LOWER(data.productName)` |
| `UPPER(testo)` | Testo in maiuscolo | `UPPER(data.subtype)` |
| `CONCAT(a, b, ...)` | Unisce stringhe | `CONCAT(data.name, " (", data.subtype, ")")` |
| `CONTAINS(testo, ricerca)` | Verifica se il testo contiene una sottostringa | `CONTAINS(data.description, "legacy")` |
| `PLUCK(array, percorso)` | Estrae un percorso di chiave da ogni elemento | `PLUCK(relations.relAppToITC, "attributes.costTotalAnnual")` |
| `FILTER(array, percorso, valore)` | Mantiene gli elementi il cui percorso di chiave è uguale a un valore | `FILTER(relations.relOrgToApp, "attributes.hostingType", "onPremise")` |
| `MAP_SCORE(valore, mappatura)` | Mappa valori categorici a punteggi | `MAP_SCORE(data.businessCriticality, {"missionCritical": 3, "businessCritical": 2})` |
| `TODAY()` | Data di oggi (UTC) come `YYYY-MM-DD`, la forma in cui è memorizzato un campo data | `data.endDate < TODAY()` |
| `DAYS_BETWEEN(start, end)` | Giorni interi da `start` a `end`. Restituisce `None` se uno dei due è vuoto o non è una data | `DAYS_BETWEEN(TODAY(), data.endDate)` |
| `YEAR(date)` | Anno di una data. Restituisce `None` se è vuota o non è una data | `YEAR(data.endDate) == YEAR(TODAY())` |
| `MONTH(date)` | Mese di una data, da 1 a 12. Restituisce `None` se è vuoto o non è una data | `(MONTH(data.endDate) + 2) // 3` |
| `DAY(date)` | Giorno del mese di una data, da 1 a 31. Restituisce `None` se è vuoto o non è una data | `DAY(data.lifecycle.active)` |
| `EARLIEST(array)` | Data più remota di un elenco, come `YYYY-MM-DD`. Le voci vuote vengono ignorate; `None` se non c'è alcuna data | `EARLIEST(PLUCK(relations.relAppToITC, "lifecycle.endOfLife"))` |
| `LATEST(array)` | Data più recente di un elenco, come `YYYY-MM-DD`. Le voci vuote vengono ignorate; `None` se non c'è alcuna data | `LATEST(PLUCK(children, "lifecycle.active"))` |

Sono disponibili anche le funzioni Python sicure `len`, `str`, `int`, `float`, `bool`, `abs`,
`round`, `min`, `max` e `sum`, oltre ai consueti operatori e confronti.

### Formule di esempio { #example-formulas }

**Somma di più campi di costo sulla stessa card:**
```
COALESCE(data.licenseCost, 0) + COALESCE(data.supportCost, 0) + COALESCE(data.infraCost, 0)
```

**Costo annuale totale dei componenti IT usati da un'applicazione:**
```
SUM(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))
```

**Punteggio di rischio basato sulla criticità:**
```
IF(data.businessCriticality == "missionCritical", 100, IF(data.businessCriticality == "businessCritical", 75, 25))
```

**Conteggio delle interfacce correlate:**
```
relation_count.relAppToInterface
```

**Conteggio delle applicazioni on-premise in un'organizzazione:**
```
COUNT(FILTER(relations.relOrgToApp, "attributes.hostingType", "onPremise"))
```

**Consolidare un costo dalle card figlie:**
```
SUM(PLUCK(children, "attributes.costTotalAnnual"))
```

**Posizionamento TIME Model (Tolerate / Invest / Migrate / Eliminate)**, lo stesso esempio che si vedrà nel pannello **Riferimento formule** all'interno di **Admin → Metamodello → Calcoli** quando si crea un nuovo calcolo. Tipo target = `Application`, campo target = `timeModel`. Legge i campi integrati **Idoneità funzionale** e **Idoneità tecnica**, quindi funziona su un'installazione standard senza aggiungere alcun campo:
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

Come mostra l'esempio, una formula può occupare più righe. Una riga nella forma
`nome = espressione` memorizza un valore intermedio riutilizzabile dalle righe successive, e
il valore dell'ultima riga è quello scritto nel campo target.

Questo è anche l'esempio funzionante referenziato dalla [Guida per principianti EA](../beginners-guide/customise-the-metamodel.md#option-derive-a-field-automatically-with-a-calculation).

**I commenti** sono supportati utilizzando `#`:
```
# Calcola il punteggio di rischio ponderato
IF(data.businessCriticality == "missionCritical", data.riskScore * 2, data.riskScore)
```

## Validare e testare

L'editor delle formule offre due controlli distinti, che si comportano in modo diverso:

* **Valida** esegue la formula su una card sintetica. Ogni campo numerico riceve il valore
  fittizio `1`, e la card **non ha relazioni, né figli, né dati propri del padre**. Conferma
  che la sintassi viene analizzata correttamente e che i nomi usati esistono, ma una formula
  che aggrega su `relations` o `children` mostrerà sempre `0` o un risultato vuoto in questa
  sede. È il comportamento atteso e non indica una formula difettosa.
* **Testa**, disponibile su un calcolo salvato, viene eseguito su una card reale a vostra
  scelta. È l'opzione da usare per tutto ciò che coinvolge relazioni, figli o la card padre.
  Nulla viene scritto sulla card, il risultato viene soltanto mostrato.

## Leggere i risultati di un'esecuzione manuale

Eseguire un calcolo dall'elenco lo valuta per ogni scheda del tipo di destinazione e riferisce
che cosa è successo, non solo quante schede sono state elaborate. Vengono eseguiti solo i calcoli
**attivi**: il pulsante **Ricalcola** non è disponibile sulla riga di uno inattivo, e un'esecuzione su
un tipo di scheda senza calcoli attivi indica che nulla è stato ricalcolato invece di riportare un
risultato. **Vedi dettagli** nel banner del risultato apre il dettaglio:

* **Un blocco per calcolo**, con il numero di schede calcolate senza errori e quelle non
  riuscite. Tutti i calcoli attivi del tipo vengono eseguiti insieme, quindi è questo a indicare
  quale sia in difetto.
* **Una riga per ogni errore distinto**, con il numero di schede su cui si è verificato. Una
  formula sbagliata lo è allo stesso modo ovunque: ventuno errori sono di solito una sola
  correzione, non ventuno.
* **Le schede stesse**, elencate sotto ciascun errore e collegate, così da aprirne una e vedere
  i dati che l'hanno fatta fallire. Ne sono elencate al massimo dieci per errore; se sono di
  più, il resto è indicato come conteggio.

**Copia il rapporto** mette l'intero dettaglio negli appunti come testo semplice.

Il chip di stato nell'elenco dei calcoli riflette la stessa esecuzione: rosso se una scheda non
è riuscita, verde solo quando tutte sono state calcolate.

## Quando vengono eseguiti i calcoli { #when-calculations-run }

I calcoli di una card vengono rivalutati quando:

* la card viene creata o salvata;
* una relazione che tocca la card viene creata, modificata o eliminata (entrambe le estremità
  della relazione vengono ricalcolate);
* la card viene riassegnata a un nuovo padre, il che ricalcola l'intero sottoalbero;
* eseguite il calcolo manualmente dall'elenco, il che lo valuta per ogni card del tipo target
  e ne salva i risultati;
* cambia una riga di budget, una riga di costo, un pacchetto di lavoro, un'attività, un rischio
  o un report di stato PPM sulla card, per un'Iniziativa;
* la modifica precedente avviene su un'Iniziativa più in basso nella gerarchia: anche tutte
  le Iniziative sopra di essa vengono ricalcolate, a partire dal padre diretto, così
  un'[aggregazione](#rolling-ppm-figures-up-the-initiative-hierarchy) segue la modifica;
* passa la notte, per un calcolo con **Ricalcola ogni notte** attivato (vedi
  [Ricalcolare ogni notte](#recalculating-every-night)).

Un'esecuzione manuale valuta le card di un tipo gerarchico partendo dal livello più profondo,
le figlie prima del padre, così una formula che legge i valori calcolati delle figlie arriva al
risultato in un'unica esecuzione. Un'esecuzione notturna fa lo stesso.

**Non** vengono rivalutati quando viene modificata un'altra card da cui la formula legge. Se
cambiate un costo su un componente IT, l'applicazione che lo aggrega non si muoverà finché
quell'applicazione non viene salvata, non cambia una sua relazione o non eseguite il calcolo
per il tipo. Per le aggregazioni su dati mantenuti da altri, eseguite il calcolo
periodicamente o dopo un'importazione massiva, oppure attivate per esso **Ricalcola ogni notte**.

!!! note "Nota"
    Lo stesso vale per i valori derivati da `parent` e `hierarchy_level`: si aggiornano alla
    riassegnazione del padre e a un'esecuzione manuale, non a ogni modifica della card padre.
    Proteggete sempre un riferimento a `parent` con `IF(parent, …)` in modo che le card
    radice, dove `parent` è `None`, non generino errori.

### Ricalcolare ogni notte { #recalculating-every-night }

**Ricalcola ogni notte** è un interruttore di ogni calcolo, disattivato per impostazione predefinita. Quando è attivo, il calcolo viene rieseguito una volta al giorno, poco dopo la mezzanotte UTC, su ogni card attiva del suo tipo target. Serve per le formule che leggono la data, come un [conto alla rovescia verso una data di fine](#working-with-dates), il cui risultato cambia anche se nessuno salva nulla.

* **Vengono rieseguiti solo i calcoli con l'interruttore attivo.** Ogni altro calcolo dello stesso tipo conserva il valore dell'ultima esecuzione. Un calcolo che legge il risultato di un calcolo notturno ha quindi bisogno a sua volta dell'interruttore, con un [ordine di esecuzione](#execution-order) più alto.
* **L'esecuzione non è una modifica.** La data di *Modifica* di una card non cambia e nulla viene aggiunto alla sua cronologia. Il suo punteggio di qualità dei dati viene aggiornato, perché un campo calcolato vi contribuisce.
* **Attivarlo non lo esegue.** I valori compaiono con la prossima esecuzione notturna. Per averli subito, usate **Ricalcola** nell'elenco.
* **Ultima esecuzione** nell'elenco mostra quando il calcolo è stato eseguito l'ultima volta, comprese le esecuzioni notturne.

L'esecuzione copre ogni notte tutte le card del tipo, quindi riservate l'interruttore ai calcoli che ne hanno bisogno.

## Ordine di esecuzione { #execution-order }

Quando più calcoli mirano allo stesso tipo di card, vengono eseguiti nell'ordine specificato dal loro valore di **ordine di esecuzione**. Questo è importante quando un calcolo dipende dal risultato di un altro: impostate la dipendenza per essere eseguita per prima (numero inferiore).

Turbo EA rifiuta un insieme di calcoli che formerebbe un ciclo, ad esempio un campo A calcolato a partire dal campo B mentre B è calcolato a partire da A.
