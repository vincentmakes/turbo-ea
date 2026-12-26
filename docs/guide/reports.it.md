# Report

Turbo EA include un potente modulo di **reportistica visiva** che consente di analizzare l'enterprise architecture da diverse prospettive. Tutti i report possono essere [salvati per il riutilizzo](saved-reports.md) con i filtri e le impostazioni di visualizzazione attuali.

![Menu dei report disponibili](../assets/img/it/09_menu_report.png)

## I costi nei report { #costs-in-reports }

Un report mostra i costi di una scheda solo a chi può vederli sulla scheda stessa: gli utenti il cui ruolo possiede `costs.view` e i titolari di un [ruolo di stakeholder](../admin/metamodel.md) che mostra i costi. Per tutti gli altri, i campi di costo di schede e relazioni sono esclusi dai report Dipendenze e Matrice, dalla heatmap delle capacità, dalla mappa dei processi e dalle matrici BPM; un totale conta solo i costi che può vedere, e filtrare su un costo non ha effetto.

## Report Portfolio

![Report Portfolio](../assets/img/it/10_report_portfolio.png)

Il **Report Portfolio** (**Report → Portfolio applicazioni**) mostra le vostre applicazioni come chip colorati, raggruppati in riquadri. Due scelte nella barra degli strumenti lo determinano:

- **Raggruppa per** — qualsiasi campo a selezione singola o sì/no del tipo di card (es. Criticità aziendale, Modello TIME), oppure un tipo di card correlato (es. Organizzazione, Capacità aziendale). Ogni valore diventa un riquadro con un conteggio e una barra che ne mostra la composizione dei colori; le applicazioni senza valore finiscono in un riquadro *Non assegnato a nessun …*.
- **Colora applicazioni per** — qualsiasi campo di selezione, a selezione multipla o sì/no (es. Modello TIME), oppure *Nessun colore*.

Accanto si trovano una casella **Cerca**, i filtri comprimibili (**Correlato per**, **Tag**, **Campi**, **Sottotipi di relazione**), il selettore delle colonne e il selettore **Vista grafico** / **Vista tabella**, che elenca le stesse card in una tabella ordinabile.

**Colorare e filtrare per campi sì/no e a selezione multipla** — Ogni campo di selezione, a selezione multipla o sì/no del tipo di card può colorare le card e filtrarle — qui, nel Portfolio flessibile, nella Mappa delle capability (*Colora applicazioni per*), nella vista per intervallo di date del Report del ciclo di vita e nel menu *Colora per* di un diagramma. Un campo sì/no appare come **Sì** e **No**, una card con più valori di un campo a selezione multipla appare come **Multipli**, e un'opzione che un amministratore ha lasciato senza colore riceve un colore proprio nella legenda invece del grigio di *Non impostato*. I campi sì/no possono anche raggruppare le card — qui, nella tabella del Report dei costi e nell'[Inventario](inventory.md); un campo a selezione multipla no, perché una card con due valori apparterrebbe a due gruppi.

**Filtrare per sottotipo** — Quando il tipo di scheda ha dei sottotipi, la riga di filtri **Campi** inizia con un filtro **Sottotipo**. Scegliete uno o più sottotipi, oppure *(vuoto)* per le schede che non ne hanno. Il filtro viene salvato con il report e riportato da **Visualizza nell'inventario**.

Un uso tipico: raggruppate per **Criticità aziendale** e colorate per **Modello TIME**. Le applicazioni critiche contrassegnate come *Migrare* sono le vostre prime priorità di modernizzazione, mentre le applicazioni amministrative contrassegnate come *Eliminare* o *Migrare* sono le candidate alla dismissione e al consolidamento. La [Guida per principianti EA](../beginners-guide/your-first-analysis.md) mostra come ricavare il Modello TIME dalle valutazioni di idoneità con un calcolo.

### Analisi IA del portafoglio { #ai-portfolio-insights }

Quando l'IA è configurata e le analisi del portafoglio sono abilitate da un amministratore, il report del portafoglio mostra un pulsante **Analisi IA**. Cliccandolo viene inviato un riepilogo della vista corrente al provider IA, che restituisce analisi strategiche su rischi di concentrazione, opportunità di modernizzazione, problematiche del ciclo di vita e bilanciamento del portafoglio. Il pannello delle analisi è comprimibile e può essere rigenerato dopo aver modificato filtri o raggruppamenti.

### Dal report all'inventario

Facendo clic su un gruppo si apre un pannello con le schede di quel gruppo. Il suo pulsante **Visualizza nell'inventario** apre l'inventario esattamente su quella porzione. Quando il report è raggruppato per un campo proprio del tipo di scheda, l'inventario arriva raggruppato per lo stesso campo: il gruppo cliccato è espanso e tutti gli altri sono compressi (i conteggi restano visibili), e vengono trasferiti la ricerca e i filtri di sottotipo, attributi, relazioni, tag e stakeholder del report — pronto per «seleziona tutto» e la [modifica di massa](inventory.md#mass-edit). Non vengono trasferiti i filtri sui sottotipi di relazione, le condizioni su testo, numeri e date né la data della cronologia, e nemmeno una scelta di stakeholder quando non si ha il permesso di vedere chi è assegnato alle schede. Raggruppando per un tipo di scheda correlato (ad esempio Organizzazione), l'inventario arriva invece filtrato su quella scheda correlata. Il pulsante è nascosto quando i *gruppi annidati* sono attivi: un sottoalbero aggregato non corrisponde a un singolo filtro dell'inventario.

### Comprimere i filtri

La riga **Filtri** si può richiudere: un clic sulla sua intestazione nasconde i controlli di filtro e restituisce al grafico lo spazio verticale. L'impostazione viene memorizzata insieme al resto della configurazione del report, così un report si riapre come lo si è lasciato. Anche da chiusa, l'intestazione continua a indicare quanti filtri sono attivi e **Cancella tutto** resta raggiungibile: una sezione richiusa non nasconde mai il fatto che i dati sono filtrati.

### Filtrare per stakeholder {: #stakeholder-filter }

La riga **Stakeholder** filtra le schede in base a chi vi ricopre un ruolo stakeholder, ad esempio «Executive Sponsor è Anna, Ben o Carla». Ha una selezione per ogni ruolo del tipo di scheda (le prime due sono mostrate, le altre dietro un chip **+N altri**); ciascuna elenca le persone che ricoprono quel ruolo su almeno una scheda del report. Scegli più persone per mantenere le schede in cui una qualsiasi di esse ricopre il ruolo, oppure **(vuoto)** per mantenere le schede in cui nessuno lo ricopre. Le scelte in ruoli diversi devono corrispondere tutte. La riga è mostrata solo a chi può vedere chi è assegnato a una scheda e legge sempre le assegnazioni di oggi, anche quando il report del portafoglio viene spostato avanti o indietro nel tempo con la cronologia. Una persona scelta in un report salvato che non ricopre più il ruolo resta nella selezione, così la scelta si vede e può essere rimossa. Il filtro Stakeholder di un report salvato o di un link condiviso viene ignorato per un lettore senza il permesso di vedere chi è assegnato alle schede; se quel lettore salva il report, il filtro vi rimane.

### Aggiungere campi su cui filtrare {: #add-filter }

La riga **Campi** mostra i campi di selezione e sì/no del tipo di card. Un amministratore può disattivare una sezione di campi con **Nascosto dai filtri** nell'[editor del layout delle card](../admin/metamodel.md), utile quando un tipo ha molti campi su cui si filtra raramente. Quei campi non sono mostrati, ma non sono spariti: il chip tratteggiato **Aggiungi filtro** in fondo alla riga apre un elenco di tutti i campi che la riga non mostra ancora, raggruppati per sezione. Digitate nella sua casella di ricerca per trovare un campo dal suo nome o dal nome della sua sezione; le corrispondenze migliori vengono per prime. Usate le frecce e Invio, oppure fate clic su un campo, per aggiungerlo alla riga.

- Un campo aggiunto riceve un piccolo pulsante **×**. Rimuove la riga e cancella i valori scelti al suo interno.
- **Cancella tutto** cancella i valori, ma mantiene i campi che avete aggiunto, così potete scegliere subito nuovi valori.
- I campi aggiunti vengono ricordati con il report: tornano alla riapertura e sono memorizzati in un report salvato. **Reimposta predefiniti** e la scelta di un altro tipo di card riportano la riga ai campi predefiniti del tipo.
- Un campo che contiene un valore è sempre mostrato, anche se proviene da una sezione nascosta, così un report salvato non filtra mai su qualcosa che non vedete.
- Il chip è mostrato solo quando resta un campo da aggiungere.

**Aggiungi filtro** elenca anche i campi di testo, numero e data del tipo, che non sono mai mostrati per impostazione predefinita. Ogni genere ha il proprio controllo:

| Tipo di campo | Controllo | Mantiene le card… |
|---------------|-----------|-------------------|
| Testo, testo multilinea, URL | una casella di ricerca | il cui valore contiene ciò che digitate, senza distinguere maiuscole e minuscole |
| Numero, percentuale, costo | una casella **da** e una casella **a** | il cui valore è compreso tra i due numeri, estremi inclusi; lasciatene una vuota per «almeno» o «al massimo» |
| Data | una data **da** e una data **a** | la cui data è compresa tra i due giorni, estremi inclusi; lasciatene una vuota per «dal» o «fino al» |

Una card senza valore in quel campo non corrisponde a un filtro di testo, numero o data. Il report si restringe mentre digitate; una data si applica quando uscite dalla sua casella. Questi filtri sono conteggiati nell'intestazione, nominati nell'intestazione di una stampa o di un'esportazione (per esempio *Codice: contiene «ORG-12»*), cancellati da **Cancella tutto** e salvati con il report come ogni altro.

I campi di costo sono offerti solo a chi può vedere i costi. Un report salvato o un link condiviso che contiene un filtro di costo non restringe nulla per chi non ha quel permesso, e il filtro non gli viene mostrato né conteggiato. **Visualizza nell'inventario** nel report del portafoglio omette i filtri di testo, numero e data, come i sottotipi di relazione, perché l'inventario non ha un equivalente.

I report Portafoglio, Portafoglio flessibile, Mappa delle capacità e Ciclo di vita, la [bacheca PPM](ppm.md) e la finestra di filtri dei portali web offrono tutti **Aggiungi filtro**.

### Viaggio nel tempo { #time-travel }

Il cursore della linea temporale offre gli stessi strumenti di transizione del [Report Dipendenze](#dependencies-report): segni su ogni data in cui un'applicazione entra in produzione (blu) o viene dismessa (rosso), pastiglie che nominano le applicazioni che cambiano finché il cursore resta su un segno, pulsanti freccia per passare da un cambiamento all'altro e chip che riassumono la trasformazione quando si guarda al futuro («+4 in arrivo · −7 in uscita» — inclusi anche nelle intestazioni di stampa ed esportazione). Un clic su un segno o su una pastiglia mette in evidenza le applicazioni che cambiano in quel punto: il resto della vista si attenua mentre pulsano, e un'applicazione già dismessa alla data selezionata viene mostrata solo per la durata della pulsazione, poi nascosta di nuovo.

Contano anche le [date di ciclo di vita](card-details.md#when-a-relation-applies) proprie di una relazione. Ovunque un'applicazione sia collocata o filtrata in base a una scheda correlata — raggruppamento per organizzazione o capability, filtri di relazione, colore in base a un valore di relazione, colonna di gruppo della tabella — vengono lette solo le relazioni in vigore alla data selezionata. Un'applicazione che un'organizzazione inizia a usare nel 2027 compare sotto quell'organizzazione dal 2027 in poi e, prima, resta nel report sotto i suoi altri gruppi. Finché il report è raggruppato per una scheda correlata, la timeline è inoltre segnata dove queste relazioni iniziano (blu) o finiscono (rosso), contate come relazioni e non come applicazioni.

## Portfolio flessibile

![Portfolio flessibile — portfolio di Oggetti dati raggruppato per Applicazione e colorato per Sensibilità dei dati](../assets/img/it/57_report_portfolio_flessibile.png)

Il **Portfolio flessibile** utilizza gli stessi controlli del Portfolio applicazioni ma aggiunge un selettore **Tipo di scheda** in cima alla barra degli strumenti. Permette di analizzare portafogli di Capability di business, Iniziative, Componenti IT o qualsiasi altro tipo di scheda visibile con la stessa esperienza di raggruppamento, colorazione e filtri.

Lo screenshot mostra un caso d'uso tipico: scegli **Oggetto dati** come tipo di scheda, **Raggruppa per → Applicazione** per vedere quale applicazione possiede quali dati e **Colora per → Sensibilità dei dati** per individuare a colpo d'occhio dove risiedono i dati riservati.

Cambiare il tipo di scheda azzera le selezioni di raggruppamento, colore e filtri (referenziano chiavi di campo che non esistono nel nuovo tipo) e il report viene ricaricato con i campi, le relazioni e i tag applicabili al tipo scelto. Il report condivide lo stesso permesso del Portfolio applicazioni (`reports.portfolio`) e viene salvato in modo indipendente.

### Sottotipi di relazione

Quando le relazioni di una scheda portano un valore di «tipo» — ad esempio il **tipo di utilizzo** (Proprietario / Utente / Stakeholder) sulle relazioni Organizzazione→Applicazione, o il **tipo di supporto** sulle relazioni Applicazione→Capability di business — puoi colorare le schede in base a quel valore e filtrarle. **Raggruppa il report per il tipo di scheda correlato** per usarli (ad es. *Raggruppa per → Organizzazione* per abilitare il *tipo di utilizzo*): il sottotipo compare quindi sotto il gruppo **Sottotipi di relazione** nel menu *Colora per* e come riga di filtri dedicata. Poiché ogni scheda è mostrata sotto una scheda correlata, viene colorata in base a *quella* relazione: un'applicazione che è *Utente* di un'organizzazione appare come Utente lì, anche se appartiene a un'altra.

### Includere le sotto-schede

Quando un tipo di scheda correlato ha una gerarchia (come Business Capability o Organizzazione), la riga **Correlato per** mostra l'interruttore **Includi sotto-schede**. Se attivo, una selezione copre anche tutto ciò che sta sotto: una capability padre trova allora le schede collegate a una qualsiasi delle sue sotto-capability, e anche i padri senza un collegamento diretto proprio diventano selezionabili. L'interruttore viene salvato con il report e vale anche per il report del ciclo di vita. Finché amplia una selezione, il pulsante **Visualizza nell'inventario** del pannello di gruppo è nascosto, perché l'inventario filtra solo sui collegamenti diretti.

### Gruppi annidati

Quando si raggruppa per un tipo di scheda correlato che supporta la gerarchia (come Business Capability o Organizzazione), accanto al selettore *Raggruppa per* compare un interruttore **Gruppi annidati**. Attivandolo, i gruppi vengono visualizzati come riquadri annidati secondo la gerarchia padre/figlio del tipo correlato — come nella Mappa delle Capability. Il selettore **Profondità di visualizzazione** controlla quanti livelli vengono espansi: ogni scheda compare sotto il suo gruppo visibile più profondo e i gruppi oltre il limite di profondità riportano le proprie schede all’antenato visibile più vicino. I rami senza schede vengono nascosti.

### Scegliere il numero di colonne

La griglia di schede dei report **Portfolio**, **Portfolio flessibile**, **Mappa delle capability** e **Mappa dei processi** dispone di un **selettore di colonne** nella barra degli strumenti: tre pulsanti per una, due o tre colonne. Scegliete meno colonne quando le schede sono dense e devono restare abbastanza larghe da leggersi; scegliete tre per vedere più panorama in una sola volta. La scelta viene ricordata per report, accompagna un [report salvato](saved-reports.md) ed è usata in stampa e in esportazione. Gli schermi stretti continuano a ridursi da soli a una o due colonne. La scelta si propaga verso il basso: ogni livello sotto il primo riceve una colonna in meno. Con una colonna il livello 2 si dispone su tre e il livello 3 su due; con tre colonne tutto ciò che sta sotto resta impilato a piena larghezza. Un livello continua a ridursi da solo quando una scheda è davvero troppo stretta.

## Mappa delle Capability

Un clic su una capability apre un pannello laterale con tutte le applicazioni del suo sottoalbero. Al livello più basso il pannello offre **Vedi nell'inventario**, che porta alle applicazioni collegate.


![Mappa delle Business Capability](../assets/img/it/11_mappa_capacita.png)

La **Mappa delle Capability** mostra una **mappa di calore** gerarchica delle business capability dell'organizzazione. Ogni blocco rappresenta una capability, con:

- **Gerarchia** — Le capability principali contengono le loro sotto-capability
- **Colorazione a mappa di calore** — I blocchi sono colorati in base a una metrica selezionata (es. numero di applicazioni di supporto, qualità media dei dati o livello di rischio)
- **Cliccate per esplorare** — Cliccate su qualsiasi capability per approfondire i dettagli e le applicazioni di supporto

**Limitare a capacità specifiche** — Per impostazione predefinita la mappa disegna tutte le capacità. Usa il chip delle capacità nella barra degli strumenti per aprire un selettore e scegliere una o più capacità; la mappa mostrerà allora solo quelle e tutto ciò che si trova sotto di esse. Le sotto-capacità sono incluse automaticamente, quindi scegliendo una capacità di primo livello ottieni l'intero ramo. La **Profondità di visualizzazione** si conta a partire dalle capacità selezionate, perciò *Livello 2* significa sempre due livelli sotto ciò che stai guardando. L'ambito viene salvato con il report, così un report salvato si riapre sullo stesso ramo.

**Viaggio nel tempo** — Il cursore della linea temporale offre gli stessi strumenti di transizione del [Report Dipendenze](#dependencies-report): segni su ogni data in cui un'applicazione entra in produzione (blu) o viene dismessa (rosso), pastiglie che nominano le applicazioni che cambiano finché il cursore resta su un segno, pulsanti freccia per passare da un cambiamento all'altro e chip che riassumono la trasformazione quando si guarda al futuro (inclusi anche nelle intestazioni di stampa ed esportazione). Un clic su un segno o su una pastiglia mette in evidenza il cambiamento: con **Mostra applicazioni** attivo, i chip delle applicazioni che cambiano pulsano mentre il resto si attenua, e un'applicazione già dismessa alla data selezionata viene mostrata solo per la durata della pulsazione; con l'opzione disattivata, l'evidenziazione ricade sui blocchi delle capacità che contengono le applicazioni che cambiano — blu dove queste soltanto arrivano, rosso dove vengono soltanto dismesse, viola dove accadono entrambe le cose. Un'applicazione compare sotto una capability solo finché la relazione che le lega è in vigore alla data selezionata, secondo le [date di ciclo di vita](card-details.md#when-a-relation-applies) della relazione stessa: un'applicazione che inizia a supportare una capability nel 2027 vi compare dal 2027, e una il cui legame è terminato la lascia, anche se l'applicazione è ancora attiva. I conteggi e i costi seguono — **Ripartita equamente** divide il costo di un'applicazione solo tra le capability che supporta a quella data — e un legame che inizia o finisce è segnato sulla timeline come relazione, non come applicazione.

**Attribuzione del costo totale** — Con la metrica **Costo totale**, un'applicazione che supporta più capacità conta per intero su ciascuna di esse (**Intera**) oppure viene ripartita equamente tra di esse (**Ripartita equamente**). Le sotto-capacità confluiscono nelle capacità padre senza contare due volte un'applicazione. Il selettore **Attribuzione** compare accanto alla Metrica heatmap solo per il Costo totale e viene salvato con il report.

**Comprimere i filtri** — La riga **Filtri applicazioni** si può richiudere; un clic sulla sua intestazione recupera lo spazio. Lo stato viene salvato con il report, il numero di filtri attivi resta visibile sull'intestazione richiusa e **Cancella tutto** rimane raggiungibile senza doverla riaprire.

## Report Ciclo di vita {: #lifecycle-report }

![Report Ciclo di vita](../assets/img/it/12_ciclo_vita.png)

Il **Report Ciclo di vita** mostra una **visualizzazione temporale** di quando i componenti tecnologici sono stati introdotti e quando è previsto il loro ritiro. Fondamentale per:

- **Pianificazione del ritiro** — Vedete quali componenti si avvicinano alla fine del ciclo di vita
- **Pianificazione degli investimenti** — Identificate le lacune dove serve nuova tecnologia
- **Coordinamento delle migrazioni** — Visualizzate i periodi sovrapposti di phase-in e phase-out

I componenti sono visualizzati come barre orizzontali che attraversano le fasi del ciclo di vita: Plan, Phase In, Active, Phase Out e End of Life.

**Cicli di vita delle relazioni** — Quando una card ha relazioni che portano date proprie (vedi [Quando si applica una relazione](card-details.md#when-a-relation-applies)), accanto al suo nome compaiono una freccia e un numero. Cliccate la freccia per elencare quelle relazioni sotto la card: ogni riga inizia con il nome dell'altra card, con il verbo della relazione sotto, e disegna le fasi proprie della relazione come una barra più sottile sullo stesso asse temporale — le relazioni pianificate oltre oggi, quelle terminate in grigio. Cliccando una riga di relazione si apre l'altra card. Il pulsante nell'intestazione della colonna dei nomi apre o richiude tutte le card insieme; le card sono ripiegate per impostazione predefinita e quelle che avete aperto vengono salvate con il report. Funziona con *Tutti i tipi* come con un tipo di card scelto, e una card senza date proprie viene elencata quando ha relazioni con date, così potete vedere, per esempio, da quando ogni organizzazione usa un'applicazione. Nella vista tabella ogni card con relazioni con date ha la stessa freccia, e le relazioni aperte compaiono come righe a sé, con il tipo dell'altra card, se la relazione oggi è *In vigore*, *Pianificata* o *Terminata*, e le sue cinque date. Le stampe e le esportazioni in diapositive mostrano le righe aperte; l'esportazione Excel della vista tabella elenca ciascuna come *altra card · verbo* sotto la sua card. Il numero accanto al nome di una card conta le sue relazioni con date: passandoci sopra si vede la frase completa. Le righe di relazione non sono mostrate nella vista per intervallo di date. Sono elencate solo le relazioni la cui altra card potete vedere.

![Report del ciclo di vita con le relazioni con date elencate sotto le loro card](../assets/img/it/105_ciclo_vita_relazioni.png)

**Limitare a schede specifiche** — Una volta scelto un tipo di scheda, il chip accanto apre un selettore: scegli una o più schede e la cronologia mostrerà solo quelle e tutto ciò che si trova sotto di esse. Le schede figlie sono incluse automaticamente. Il chip resta disattivato finché il selettore è su *Tutti i tipi*, perché un ambito richiede una sola gerarchia.

**Filtrare** — Una volta scelto un tipo di scheda, il report offre la stessa riga **Filtri** del **Portfolio flessibile**: schede correlate (con *Includi sotto-schede*), [stakeholder](#stakeholder-filter), tag, il sottotipo della scheda e i suoi campi di selezione, sottotipi di relazione, più una casella di ricerca. Filtri diversi si combinano (una scheda deve soddisfarli tutti), mentre i valori scelti all'interno di un filtro sono alternative. Una didascalia mostra quante schede corrispondono e **Cancella tutto** rimuove ogni filtro mantenendo i campi che avete [aggiunto alla riga](#add-filter). I filtri vengono salvati con il report e citati uno per uno nell'intestazione di una stampa o di un'esportazione, così il pubblico sa cosa copre la cronologia. Il filtro Stakeholder di un report salvato o di un link condiviso viene ignorato per un lettore senza il permesso di vedere chi è assegnato alle schede; se quel lettore salva il report, il filtro vi rimane. Ad esempio, scegli le tue capability operative con *Includi sotto-schede* attivo e il tag *Sviluppo interno* per esaminare solo le applicazioni interne dietro le operazioni principali — uno strumento per le note spese come Concur resta nell'inventario ma esce da questa vista. Con *Tutti i tipi* i filtri non sono disponibili, perché leggono campi, relazioni e tag di un solo tipo di scheda.

**Ordinare** — Il menu **Ordina per** ordina la cronologia e la tabella allo stesso modo: per nome, tipo, sottotipo, fase corrente, la data di una fase (Pianificazione, Introduzione, Attivo, Dismissione, Fine vita) o uno dei campi a selezione singola del tipo di scheda, come la criticità di business, che segue l'ordine delle sue opzioni anziché l'alfabeto. Nella vista intervallo date propone invece la data di inizio, la data di fine e il campo colore. La freccia accanto alterna tra crescente e decrescente; le schede senza valore vengono sempre per ultime, in qualunque direzione. Un clic sull'intestazione di una colonna della tabella ordina allo stesso modo. L'ordinamento viene salvato con il report e qualsiasi ordinamento diverso da quello per nome compare nell'intestazione dell'esportazione.

## Report Dipendenze { #dependencies-report }

![Report Dipendenze](../assets/img/it/13_dipendenze.png)

Il **Report Dipendenze** visualizza le **connessioni tra componenti** come un grafo a rete. I nodi rappresentano le card e gli archi rappresentano le relazioni. Funzionalità:

- **Controllo della profondità** — Limitate quanti salti dal nodo centrale visualizzare (limitazione della profondità BFS)
- **Filtro per tipo** — Mostrate solo specifici tipi di card e, nella [Layered Dependency View](#layered-dependency-view), nascondete interi tipi di card o tipi di relazione
- **Esplorazione interattiva** — Cliccate su qualsiasi nodo per ricentrare il grafo su quella card
- **Analisi dell'impatto** — Comprendete il raggio d'azione delle modifiche a un componente specifico
- **Viaggio nel tempo** — Una volta centrata una scheda (o passati alla vista tabella), trascinate il cursore della linea temporale per vedere il panorama così com'è a una data qualsiasi. Le schede non ancora in esercizio vengono nascoste: una scheda entra nel panorama alla sua data **Attivo**, quindi se quella data è ancora futura, o manca del tutto, la scheda resta fuori dalla vista predefinita. Le schede che **arrivano** tra oggi e una data futura fanno semplicemente parte del panorama a quella data: hanno un contorno viola e nessuna etichetta, perché il viaggio nel tempo mostra lo stato come sarà. Le schede **dismesse** restano sul diagramma — attenuate e con l'etichetta *DISMESSA* — a qualsiasi data successiva alla dismissione: una trasformazione mostra così sia ciò che rimuove sia ciò che lascia. L'interruttore **Mantieni le schede dismesse**, nella barra degli strumenti, le nasconde per mostrare solo le schede attive alla data selezionata. Il suo speculare, **Anteprima delle schede pianificate**, mostra le schede non ancora avviate — attenuate e con l'etichetta *IN ARRIVO* — a qualsiasi data precedente al loro avvio: anche una vista presente o passata mostra così cosa arriverà. La linea temporale è segnata con ogni data in cui le schede del diagramma visualizzato entrano in produzione (blu) o vengono dismesse (rosso); cliccate su un segno per portare il cursore direttamente su quel cambiamento, oppure passate da un cambiamento all'altro con le frecce accanto al cursore. Finché il cursore resta su un segno, le schede che esso conta vengono elencate come pastiglie sotto i segni, raggruppate dietro un **+** quelle che entrano in produzione e un **−** quelle dismesse — ogni pastiglia porta il colore del proprio tipo di scheda e un clic evidenzia solo quella scheda. Ogni segno è blu quando vi entrano solo schede in produzione, rosso quando vengono solo dismesse e viola quando accadono entrambe le cose. Quando i cambiamenti sono ravvicinati, la linea temporale li unisce in un unico segno, disegnato più largo ed etichettato con l'intervallo che copre; una scheda che entra in produzione e viene dismessa in quell'intervallo è elencata su entrambi i lati. Le frecce trattano un segno unito come un'unica tappa: una pressione lo supera per intero invece di percorrere una a una le date che copre. Quando il cursore si trova su un segno unito, il panorama è quello della **fine** del suo intervallo — tutto ciò che copre è avvenuto — e la data accanto al cursore indica quell'intervallo anziché un singolo giorno. Il clic — come il salto con le frecce — evidenzia anche le schede coinvolte: la tela si attenua per un istante mentre pulsano nel colore del segno, e una scheda dismessa nascosta da **Mantieni le schede dismesse** viene mostrata solo per la durata della pulsazione. Guardando al futuro, dei chip sopra il cursore riassumono la trasformazione (+4 in arrivo · −7 in uscita). Le relazioni verso schede dismesse sono rese con tratteggio rosso — le dipendenze che la trasformazione recide — e finché il cursore si trova su un segno, le schede dismesse in quel punto restano sul diagramma — attenuate e con l'etichetta *DISMESSA* — anche con **Mantieni schede dismesse** disattivato. Le schede che restano sono contrassegnate dove cambiano le loro connessioni: un'icona rossa di collegamento spezzato dove una vicina viene dismessa, una blu dove una vicina entra in esercizio, ed entrambe quando accadono entrambe le cose. È il segno a portarle: allontanandosene spariscono, così una dismissione non contrassegna più le sue vicine a ogni data successiva. Il cursore si applica a tutte le viste e la data viene salvata con il report.

    Una relazione con proprie [date di ciclo di vita](card-details.md#when-a-relation-applies) decide se la **scheda** a cui conduce fa parte della vista, vista dalla scheda centrata. Una scheda che la vista raggiunge solo tramite relazioni non in vigore alla data selezionata è trattata esattamente come una scheda che è essa stessa pianificata o dismessa a quella data: se è raggiunta solo da relazioni non ancora iniziate (o che hanno una data di Pianificazione o di Introduzione ma nessuna data Attivo, e quindi non sono mai iniziate), è una scheda in arrivo — nascosta a meno che **Anteprima delle schede pianificate** sia attivo, e allora attenuata ed etichettata *IN ARRIVO*; se è raggiunta solo da relazioni terminate — a partire dalla loro data di Fine vita —, è una scheda dismessa, nascosta a meno che **Mantieni le schede dismesse** sia attivo, e allora attenuata ed etichettata *DISMESSA*. Una scheda raggiunta da almeno una relazione in vigore è semplicemente presente, e una relazione senza date è sempre in vigore. Il principio è relativo alla scheda centrata: un'applicazione che un'organizzazione inizierà a usare solo nel 2027 è nascosta oggi dalla vista di quell'organizzazione, ma resta visibile da qualsiasi scheda con cui è oggi in relazione in vigore. Le schede più lontane — i vicini di una scheda espansa — non sono più presenti della scheda tramite cui si raggiungono, sia nella Layered Dependency View sia nell'albero. La linea verso una scheda attenuata è disegnata attenuata, nel proprio colore (viola per non ancora iniziata, grigio per terminata) e con un proprio tratteggio; passandoci sopra la linea indica *Pianificata · dal …* o *Terminata il …*. Sulla timeline, una relazione che porta una scheda nella vista segna quella scheda come **in entrata in servizio** alla data di inizio — nominata nelle etichette del segno, *IN ARRIVO* prima —, e la fine dell'ultima relazione che raggiunge una scheda segna la scheda come **in dismissione**; finché vi trovate su quel segno la scheda resta sul diagramma, attenuata ed etichettata *DISMESSA*, anche con **Mantieni le schede dismesse** disattivato, e scompare quando vi allontanate. Solo una relazione che inizia o finisce tra due schede che restano entrambe nella vista è contata come relazione anziché come scheda, e dà a quelle due schede l'icona di connessione acquisita o persa su quel segno.

La scheda che mettete al centro determina quanto vedete: per questo il selettore elenca per primi, in ogni tipo, le schede meglio collegate. Una capability è di solito la scelta più rivelatrice, perché è l'unico tipo di scheda che raggiunge in un solo passo gli obiettivi sopra e le applicazioni sotto. Il selettore elenca **ogni scheda dell'inventario** — escluse quelle archiviate — qualunque sia la data su cui si trova la linea temporale: è qui che scegliete cosa guardare, e il cursore è nascosto in questa fase, quindi una scheda già dismessa, o non ancora in produzione, resta comunque centrabile. Le schede che hanno raggiunto il **fine vita a oggi** (non alla data della linea temporale) portano l'etichetta *DISMESSA* con la relativa data di fine vita; l'interruttore **Nascondi le schede a fine vita**, accanto ai chip di tipo, le filtra. Una volta centrata una scheda, l'elenco **Centra su** nella barra degli strumenti permette di passare a un'altra: quell'elenco è **alfabetico**, perché a quel punto sapete quale scheda cercate — i due ordinamenti differiscono di proposito.

### Layered Dependency View (vista delle dipendenze a livelli) { #layered-dependency-view }

![Layered Dependency View](../assets/img/it/13b_dipendenze_c4.png)

Passate alla **Layered Dependency View** usando i pulsanti di modalità di visualizzazione nella barra degli strumenti. È la notazione interna di Turbo EA per mostrare le dipendenze tra le schede sui quattro livelli EA — ispirata al principio di stratificazione di ArchiMate e alla filosofia dei «buoni valori predefiniti» del modello C4, ma distinta da entrambi. Può anche essere disegnata in [notazione ArchiMate](#archimate-notation) dal menu **Opzioni di visualizzazione**. La stessa vista viene riutilizzata nella pagina di dettaglio della scheda (mostrando il vicinato di dipendenze immediato della scheda) e nell'assistente [TurboLens Architect](turbolens.md#architecture-ai), così le dipendenze appaiono uguali ovunque.

**Leggere il diagramma**

- **Corsie per livello** — Le schede sono raggruppate per livello architetturale (Strategia e Trasformazione, Architettura di Business, Applicazione e Dati, Architettura Tecnica) all'interno di rettangoli di confine tratteggiati, in ordine fisso.
- **Nodi colorati per tipo con icone** — Ogni nodo è colorato in base al suo tipo di scheda e mostra l'icona del tipo di scheda nell'angolo in alto a sinistra, così i tipi sono riconoscibili a colpo d'occhio anche senza colore.
- **Archi orientati ed etichettati** — Gli archi seguono la direzione della relazione del metamodello (origine → destinazione) e portano l'etichetta diretta della relazione (per es. *usa*, *supporta*, *gira su*). Quando una relazione è qualificata con un valore (come un Tipo di supporto *Principale*), questo appare tra parentesi quadre dopo l'etichetta — ad esempio *supporta [Principale]*.
- **Schede proposte** — Nell'assistente TurboLens Architect, le schede non ancora confermate hanno un bordo tratteggiato e un badge verde **NUOVO**.

**Esplorare e navigare**

- **Spostamento, zoom, minimappa** — Trascinate il canvas per spostarvi, scorrete per zoomare e usate la minimappa per navigare diagrammi di grandi dimensioni.
- **Cliccate per ispezionare** — Cliccate su qualsiasi nodo per aprire il pannello laterale di dettaglio della scheda.
- **Ricentrare** — Maiusc+clic o pressione prolungata su una scheda per centrare il diagramma su di essa; i pulsanti **Torna al selettore di schede**, **Scheda precedente** e **Scheda successiva** della barra degli strumenti percorrono la cronologia di navigazione.
- **Modalità evidenziazione** — Passate il mouse su una scheda per evidenziare le sue connessioni; sui dispositivi touch, attivate la **Modalità evidenziazione** nel pannello dei controlli per evidenziare con il tocco.
- **Modalità espansione** — Attivate la **Modalità espansione** nel pannello dei controlli, quindi cliccate su una scheda per mostrare tutte le sue relazioni su richiesta. La scheda su cui il diagramma è centrato ha un doppio bordo nel colore del suo tipo, e ogni scheda che espandete ne ha uno più sottile: i vostri riferimenti restano visibili man mano che il diagramma cresce.
- **Mostra genitore / Mostra figli** — Due alternative mirate alla modalità espansione. Attivate **Mostra genitore** (freccia in su) o **Mostra figli** (freccia in giù) nel pannello dei controlli, quindi cliccate su una scheda per aggiungere al diagramma solo il suo elemento padre della gerarchia o i suoi figli diretti. Le schede mostrate rimangono nel diagramma — così potete combinare genitori e figli — e vengono rimosse quando ricentrate o reimpostate la vista.
- **Nessuna scheda centrale richiesta** — Nel report Dipendenze la Layered Dependency View mostra tutte le schede che corrispondono al filtro di tipo corrente, quindi non dovete scegliere prima una scheda di partenza.

**Personalizzare la vista** (dalla barra degli strumenti)

- **Mostra sulla scheda** — Un pulsante dedicato della barra degli strumenti (l'icona a forma di occhio) elenca come **caselle di spunta** tutto ciò che una scheda può mostrare: l'etichetta del **tipo**, il **sottotipo**, l'**alias** (solo sulle schede che ne hanno uno), un **indicatore di stato del ciclo di vita** e ogni **campo attributo** disponibile, raccolto sotto il tipo di scheda a cui appartiene. Le prime due righe selezionate compaiono sulla scheda stessa, nell'ordine in cui le elenca il menu — l'etichetta del tipo conta come una delle due — e l'insieme completo nel suggerimento. Un contrassegno sul pulsante conta ciò che è attualmente mostrato. Le scelte vengono ricordate tra una visita e l'altra e seguono **Crea diagramma**: un diagramma DrawIO generato da questo report si apre con le stesse righe, scelte dallo stesso menu — lì tutte, perché una forma del diagramma cresce per contenerle mentre un nodo del report no. Su un telefono l'elenco si apre a schermo intero. **Cancella tutto** toglie tutte le spunte in una volta.
- **Filtra la vista** — Il pulsante a imbuto apre un unico menu che decide cosa disegna il diagramma, in due sezioni. Un contrassegno sul pulsante conta tutto ciò che è attualmente nascosto in entrambe. Su un telefono il menu si apre come foglio a schermo intero con le due sezioni. Le scelte vengono ricordate tra una visita e l'altra.
    - **Tipi di scheda** elenca ogni tipo di scheda presente nel diagramma con quante schede di quel tipo ci sono. Deselezionane uno per togliere dalla vista le sue schede e ogni relazione che le tocca: utile per leggere come le applicazioni dipendono dai componenti IT senza le capacità che le accompagnano. La scheda al centro è sempre mostrata, qualunque sia il suo tipo.
    - **Tipi di relazione**, sotto, elenca ogni tipo di relazione disegnato nel diagramma, indicato dal suo verbo e dai due tipi di card che collega (ad esempio *usa · Applicazione → Componente IT*), con quante linee di quel tipo ci sono. Deselezionatene uno per togliere le sue linee dalla vista: utile per leggere solo come le applicazioni girano sui componenti IT, senza le capacità che supportano. Una card che era collegata alla card al centro solo tramite le linee nascoste esce anch'essa dalla vista, insieme a tutto ciò che solo essa collegava; una card ancora collegata alla card al centro tramite tipi di relazione mantenuti resta, e una card che non le era collegata fin dall'inizio (ad esempio perché la sezione **Tipi di scheda** ha nascosto la card intermedia) resta com'è. La card al centro è sempre mostrata. La sezione compare solo quando il diagramma contiene linee.

    In entrambe le sezioni una voce nascosta resta nell'elenco per poterla ripristinare, l'intestazione della sezione conta ciò che quella sezione nasconde, e il **Mostra tutto** della singola sezione ripristina tutto in quella sezione senza toccare l'altra. Ogni sezione conta ciò che è nella vista prima che si applichi il proprio filtro, quindi un conteggio può essere superiore a ciò che è disegnato: nascondere un tipo di relazione può togliere card che **Tipi di scheda** conta ancora, e una linea la cui card esce dalla vista con esse viene comunque contata sotto il proprio tipo di relazione. Il menu appartiene alla Layered Dependency View, quindi si applica ovunque la vista compaia: questo report, la sezione Dipendenze della card, la procedura guidata TurboLens Architect e una valutazione TurboLens salvata, e qualsiasi pagina di estensione che incorpori la vista. Le viste ad albero e a tabella di questo report non sono filtrate. Se i filtri non lasciano nulla da disegnare, la vista vuota offre **Mostra tutto**, che ripristina ogni tipo di card e di relazione.
- **Notazione** — Scegliete come viene disegnata la vista: **Notazione standard** (predefinita), le schede colorate e le frecce etichettate proprie di Turbo EA, oppure **Notazione ArchiMate**, che disegna ogni scheda e relazione il cui tipo ha una mappatura ArchiMate® come quell'elemento o quella relazione ArchiMate — vedete [Notazione ArchiMate](#archimate-notation) più sotto. La scelta si trova in cima al menu **Opzioni di visualizzazione**, viene ricordata nel browser insieme alle altre opzioni di visualizzazione e vale ovunque compaia la Layered Dependency View: questo report, la sezione Dipendenze di una scheda e le viste di TurboLens Architect. Non viene memorizzata in un report salvato.
- **Mostra i logo delle schede** — Una scheda che possiede un proprio logo lo mostra nell'angolo in alto a sinistra, con l'icona del tipo di scheda come piccolo badge sopra di esso, così restano leggibili sia il prodotto sia il tipo di scheda. Attivo per impostazione predefinita; disattivalo dal menu **Opzioni di visualizzazione** per un diagramma essenziale. Le schede senza logo — e tutte le schede di un tipo per cui un amministratore ha disattivato i logo — restano invariate in entrambi i casi. I logo sono inclusi nelle esportazioni di immagini.
- **Mostra schede a fine vita** — Le schede correlate che hanno raggiunto il fine vita **alla data scelta sulla linea temporale** vengono nascoste per impostazione predefinita per mantenere il grafico focalizzato; attivate questa opzione (nel menu **Opzioni di visualizzazione**) per farle ricomparire. La scheda su cui siete centrati viene sempre mostrata, anche se è essa stessa a fine vita.
- **Raggruppa le relazioni** — In un diagramma affollato, ogni linea tracciata singolarmente può nascondere la forma del panorama. Attiva questa opzione nel menu **Opzioni di visualizzazione** per raggruppare le schede collegate in riquadri e tracciare una sola connessione fra due riquadri, etichettata con quante relazioni rappresenta: il numero sta in una pillola sulla linea, e la linea è tracciata tanto più spessa quante più relazioni porta, così il peso di una dipendenza si legge a colpo d'occhio. Scegli cosa sono i riquadri: **Per livello**, **Per tipo di scheda** (un riquadro per tipo, come *Applicazioni (8)*) o **Per sottotipo**. Le relazioni fra due schede dello stesso riquadro restano disegnate al suo interno, e la scheda al centro resta a sé: così si vede a colpo d'occhio come si rapporta a ciascuna parte del panorama. Finché le relazioni sono raggruppate, le quattro corsie dei livelli vengono messe da parte e i riquadri sono collocati in base a ciò che collegano, il che tiene corte le connessioni invece di farle percorrere tutta l'altezza del diagramma; **Per livello** ti restituisce i livelli. Passa sopra una connessione per elencare le relazioni raggruppate, o sopra una scheda per illuminare solo le sue. I riquadri si possono trascinare come le corsie dei livelli, e le loro schede si spostano con essi. **Crea diagramma** funziona anche su una vista raggruppata, con un'avvertenza mostrata prima: vedi sotto.
- **Mostra le etichette delle relazioni** — Il verbo di ogni relazione (*supporta*, *usa*, …) è disegnato sulla sua linea. Attivo per impostazione predefinita; disattivatelo nel menu **Opzioni di visualizzazione** per una tela più pulita in un panorama denso. Le linee e le loro punte di freccia continuano a mostrare cosa è collegato a cosa, e in che direzione.
- **Mostra i valori delle relazioni** — Molte relazioni possono essere qualificate con un valore (ad es. un'applicazione *supporta* una capacità come *Principale*, *Secondario* o *Nessun supporto*). Quando è attivo (impostazione predefinita), questi valori appaiono tra parentesi quadre accanto all'etichetta della relazione (*supporta [Principale]*) e sono inclusi nelle esportazioni di immagini. Disattivatelo nel menu **Opzioni di visualizzazione** per una vista più pulita; le relazioni senza valore restano invariate in entrambi i casi. Anche i dettagli sì/no spuntati vengono elencati, così una relazione *CRUD* si legge *CRUD [Crea · Leggi]*, con le sole caselle spuntate. Un'etichetta troppo lunga per una riga prosegue su una seconda riga, con i valori sotto il verbo, invece di essere troncata.
- **Stile della linea** — Scegliete come vengono disegnate le linee di connessione a riposo: **continua**, **punteggiata**, **tratteggiata** (predefinita) o **tratto lungo**, dal menu **Opzioni di visualizzazione**. Al passaggio del mouse la linea è sempre continua e una dipendenza interrotta mantiene i propri trattini. Nella notazione **ArchiMate** lo stile della linea si applica solo alle relazioni senza mappatura ArchiMate: una linea disegnata come relazione ArchiMate mantiene sempre la linea propria di quella relazione.
- **Relazioni non in vigore** — Una relazione può avere proprie [date di ciclo di vita](card-details.md#when-a-relation-applies). Alla data per cui la vista è disegnata — la data della timeline in questo report, oggi ovunque altrove — una relazione non in vigore nasconde la **scheda** a cui conduce, vista dalla scheda centrata, a meno che un'altra relazione in vigore raggiunga quella scheda: la scheda è trattata come una scheda pianificata o dismessa. La sezione Dipendenze della scheda mostra il panorama di oggi, quindi una scheda così semplicemente non c'è; questo report la mostra attenuata ed etichettata quando il suo interruttore **Anteprima delle schede pianificate** o **Mantieni le schede dismesse** la conserva. La linea verso tale scheda è disegnata attenuata — in viola con tratto-punto se la relazione non è ancora iniziata, in grigio con punti sottili se è terminata — qualunque sia lo stile di linea, e passandoci sopra compare *Pianificata · dal …* o *Terminata il …* prima della sua descrizione. **Crea diagramma** riprende le schede e le linee disegnate.
- **Riorganizzare** — Trascinate una scheda per spostarla all'interno del suo livello, oppure trascinate un intero **riquadro di livello** per spostarlo con tutte le sue schede. **Reimposta vista** (nella barra degli strumenti a sinistra) ripristina la disposizione automatica e cancella ogni esplorazione. Un riquadro di livello si allarga da solo quando trascinate una scheda contro il suo bordo, così una scheda può essere spostata oltre il punto in cui il riquadro finiva all'inizio. Si restringe di nuovo quando riportate indietro la scheda, ma mai al di sotto della sua dimensione originale. I riquadri di **Raggruppa le relazioni** si allargano e si restringono allo stesso modo. **Crea diagramma** riprende ogni riquadro alla sua dimensione attuale, e **Reimposta vista** ripristina le dimensioni automatiche.
- **Sfondo** — Alternate lo sfondo del canvas tra griglia, punti e nessuno.
- **Esportazione e schermo intero** — Esportate il diagramma in **PNG** o **SVG**, oppure apritelo a **schermo intero**.
- **Crea diagramma** — Trasforma la vista corrente in un nuovo diagramma modificabile nel [modulo Diagrammi](diagrams.md). Ricrea le schede, le relazioni e le quattro corsie dei livelli di architettura, e ogni forma rimane collegata alla sua scheda di inventario. Viaggia anche l'instradamento delle connessioni: le linee mantengono le curve e i punti di attacco calcolati dal report, così il diagramma si apre con l'aspetto del report invece di essere reinstradato da zero. Il pulsante offre due notazioni. La **notazione standard** disegna le card e le linee come fa il report. La **notazione ArchiMate** disegna ogni card il cui tipo di card (o sottotipo) è mappato a un elemento ArchiMate® come la forma ArchiMate 4 di quell'elemento, nel colore del suo livello, e ogni linea il cui tipo di relazione è mappato come quella relazione ArchiMate, senza il verbo; una card o un tipo di relazione senza mappatura mantiene l'aspetto standard, e le corsie dei livelli, i riquadri e le connessioni sono gli stessi in entrambe. La scelta è indipendente dalla **Notazione** mostrata sullo schermo: entrambe le viste offrono entrambe le notazioni. Ti viene chiesto un nome e poi vieni portato direttamente al nuovo diagramma, che si apre nella notazione scelta. Disponibile per gli utenti che possono creare diagrammi. Da una vista con **Raggruppa le relazioni** attivo, ogni riquadro diventa nel diagramma un contenitore con le sue schede all'interno — ancora collegate all'inventario — mentre le connessioni fra riquadri sono disegnate come decorazione con i conteggi di oggi: non seguono l'inventario, non possono essere sincronizzate e non vengono segnalate quando le relazioni cambiano. Una finestra lo dice prima che ti venga chiesto il nome.

![Relazioni raggruppate per tipo di scheda](../assets/img/it/13c_dipendenze_aggregate.png)

#### Notazione ArchiMate {: #archimate-notation }

![La Layered Dependency View in notazione ArchiMate](../assets/img/it/13d_dipendenze_archimate.png)

Con **Notazione** impostata su **Notazione ArchiMate** nel menu **Opzioni di visualizzazione**, la Layered Dependency View disegna il panorama come fa un [diagramma ArchiMate®](diagrams.md#archimate-notation), ovunque il metamodello indichi come:

- **Schede come elementi ArchiMate.** Una scheda il cui tipo di scheda — o sottotipo — è mappato a un elemento ArchiMate nel [metamodello](../admin/metamodel.md#archimate-mapping) viene disegnata come quell'elemento ArchiMate 4 nel colore del suo livello: la stessa forma e lo stesso colore che usa un diagramma ArchiMate nel modulo Diagrammi. La scheda mantiene il suo nome e le righe di testo scelte in **Mostra sulla scheda**, mostra il simbolo dell'elemento nell'angolo in alto a destra e l'indicatore del ciclo di vita nell'angolo in alto a sinistra (anche nelle lingue da destra a sinistra, perché la forma non viene specchiata) e non porta né logo né icona del tipo di scheda: è la forma a dire che genere di cosa è la scheda. Le forme mantengono i riempimenti chiari e il testo scuro anche nel tema scuro.
- **Stati della timeline sul contorno.** Sulla timeline, il contorno stesso dell'elemento prende il colore dello stato: continuo per una scheda che entra in esercizio al segno selezionato, a tratto lungo per una pianificata o dismessa; una scheda proposta nell'assistente TurboLens Architect ha un contorno a tratto lungo. I badge (*NUOVO*, *IN ARRIVO*, *DISMESSA*, …) e l'attenuazione restano come nella notazione standard.
- **Relazioni come relazioni ArchiMate.** Una relazione il cui tipo di relazione è mappato a una relazione ArchiMate viene disegnata con le estremità e i tratteggi di quella relazione (Servizio, Realizzazione, Assegnazione, Accesso, Flusso, Innesco, …) e non mostra alcun verbo; passate il mouse sulla linea per leggerla, insieme alla direzione del flusso della relazione quando ne ha una e la relazione non è *Flusso*. I tratteggi propri della relazione prevalgono sempre sullo **Stile della linea** e sui tratteggi di una relazione non in vigore, così una relazione pianificata, terminata o interrotta si riconosce comunque dal colore e dall'attenuazione. Un tipo di relazione mappato a *Flusso* punta nel verso in cui va la direzione del flusso della relazione stessa.
- **Tutto il resto rimane com'è.** Un tipo di scheda o di relazione senza mappatura ArchiMate, le linee padre / figlio, le corsie dei livelli e, con **Raggruppa le relazioni** attivo, i riquadri e le connessioni unite hanno esattamente lo stesso aspetto della notazione standard, verbi compresi.

Un amministratore mappa i tipi di scheda, i sottotipi e i tipi di relazione nella [mappatura ArchiMate®](../admin/metamodel.md#archimate-mapping) del metamodello. **Crea diagramma** offre comunque entrambe le notazioni, qualunque sia quella sullo schermo.

## Report Costi { #cost-report }

![Report Costi](../assets/img/it/34_report_costi.png)

Il **Report Costi** fornisce un'analisi finanziaria del vostro panorama tecnologico:

- **Vista treemap** — Rettangoli annidati dimensionati per costo, con raggruppamento opzionale (es. per organizzazione o capability)
- **Vista grafico a barre** — Confronto dei costi tra componenti
- **Tipo di scheda** — Scegliete il tipo di scheda su cui costruire il report (Applicazione, Componente IT, Fornitore, …).

Sono elencate e conteggiate solo le schede di cui può vedere i costi. Ciò conta quando al suo ruolo è negato **Visualizza** su un tipo di scheda e un ruolo di stakeholder ne apre singole schede: una scheda i cui costi quel ruolo non mostra è esclusa dall'elenco, dai gruppi e dai totali.

### Anno fiscale

I costi sono annuali, quindi il report li mostra per **l'anno fiscale corrente**, indicato da un chip nella barra degli strumenti, ad esempio **Anno fiscale corrente: AF 2026** (oppure *AF 2025–2026* quando il vostro anno fiscale non inizia a gennaio). Il costo annuale di una scheda conta **per intero** quando l'anno fiscale corrente cade tra quello in cui la scheda diventa **Attivo** e quello in cui cade la sua **Fine vita**, entrambi inclusi. Nulla viene calcolato pro rata: un'applicazione dismessa a novembre porta ancora l'intero costo annuale quest'anno. Una scheda la cui Fine vita cadeva in un anno fiscale precedente non viene conteggiata.

Le date del ciclo di vita mancanti vengono interpretate come nei report con il viaggio nel tempo:

- **Nessuna data Attivo, ma una data di Pianificazione o di Introduzione** — la scheda è ancora pianificata e non viene conteggiata.
- **Nessuna data di Fine vita** — la scheda conta a partire dall'anno in cui diventa attiva.
- **Nessuna data del ciclo di vita** — la scheda conta.

La regola vale per tutta la pagina — i totali, la treemap, la tabella, le aggregazioni per **Origine dei costi** (un Componente IT dismesso smette di sommarsi al totale della sua Applicazione) e il drill-down — e l'anno fiscale compare nell'intestazione di stampa. Non è possibile scegliere altri anni: una scheda porta un solo importo annuale e i costi reali cambiano da un anno all'altro, quindi lo stesso importo mostrato per un altro anno sarebbe fuorviante. Un amministratore stabilisce il mese di inizio dell'anno fiscale in [Impostazioni → Generale](../admin/settings.md).

**Iniziative con voci di budget o di costo PPM.** I campi **Budget** e **Costo effettivo** di un'iniziativa contengono il totale delle sue voci [PPM](ppm.md) su tutti gli esercizi, quindi il report non li legge come il costo di un solo anno. Quando un'iniziativa ha voci di budget, il suo budget conta solo le voci dell'esercizio corrente; quando ha voci di costo, il suo costo effettivo conta solo le voci datate nell'esercizio corrente. Una voce di costo senza data non appartiene ad alcun esercizio e viene esclusa. La regola vale ovunque il campo venga letto — l'iniziativa stessa, un accumulo **Origine dei costi** su capacità di business o applicazioni e **Ripartita equamente**, che divide la cifra dell'anno. Quando alcune sue voci ricadono in altri esercizi, la tabella e il tooltip della treemap aggiungono una nota — *Da voci PPM · conta solo l'anno fiscale 2026 · … su tutti gli anni* — con l'anno e il totale di tutte le sue voci su tutti gli anni; con **Ripartita equamente** in un approfondimento, quel totale viene ripartito come la cifra dell'anno. Un'iniziativa senza voci di questo tipo conta così com'è la cifra memorizzata sulla scheda. Quando il modulo PPM è attivo e la cifra è stata digitata sulla scheda, una nota diversa lo segnala: è una cifra su tutti gli anni contata per intero, e aggiungere voci PPM la conterebbe per anno fiscale. Una cifra scritta da un campo calcolato non riceve alcuna nota e viene presa così com'è: potrebbe già essere la cifra dell'anno, ad esempio una formula su `ppm.byYear` (vedi [Calcoli](../admin/calculations.md)). Con il modulo PPM attivo, i due campi si chiamano **Budget (PPM)** e **Costo effettivo (PPM)** nei selettori **Campo di costo** e **Origine dei costi**. Ogni icona di aiuto e ogni nota della pagina si apre con un tocco oltre che al passaggio del mouse, e un tocco su una nota accanto al nome di una scheda non apre la scheda. La scheda stessa continua a mostrare il totale su tutti gli anni. La regola del ciclo di vita sopra continua a decidere se un'iniziativa conta o meno.

### Origine dei costi

Quando il tipo di scheda selezionato ha almeno un tipo di relazione che punta a un tipo dotato di un campo di costo, accanto a **Tipo di scheda** compare un selettore **Origine dei costi**. Permette di scegliere da dove provengono i numeri:

- **Diretto (questo tipo di scheda)** — opzione predefinita; somma il campo di costo sulle schede mostrate. Da usare quando si consultano direttamente *Applicazioni* o *Componenti IT*.
- **Aggregare dalle schede collegate** — selezionate una o più voci `Tipo · Campo` (per esempio `Applicazione · Costo annuo totale`, `Componente IT · Costo annuo totale`). Il valore di ogni scheda primaria diventa allora la somma di quel campo sulle sue schede collegate.

Il selettore è **a selezione multipla**, quindi un unico consolidamento può combinare più tipi correlati. Esempio: visualizzando il **Fornitore** *Microsoft*, selezionare insieme `Applicazione · Costo annuo totale` e `Componente IT · Costo annuo totale` mostra l'intera impronta del fornitore — Teams, M365, Azure e qualunque altro componente fornito da Microsoft — come un unico numero.

#### Attribuzione: Intera o Ripartita equamente

All'interno di un rettangolo nulla viene contato due volte:

- Ogni voce è una coppia unica `(tipo destinazione, campo di costo)`: l'elenco propone ogni coppia esattamente una volta, anche quando più tipi di relazione raggiungono lo stesso tipo destinazione.
- All'interno di una stessa coppia, una scheda collegata tramite più tipi di relazione contribuisce con il suo costo una sola volta.

Tra rettangoli diversi, una scheda collegata può essere legata a più schede visualizzate — un'iniziativa che migliora due capacità, un componente IT che serve tre applicazioni. Il selettore **Attribuzione** accanto al selettore Origine dei costi decide come viene conteggiata una scheda di questo tipo:

- **Intera** (predefinita) — l'intero costo della scheda collegata conta su ogni scheda visualizzata a cui è collegata. È una vista d'impatto: ogni rettangolo mostra quanto denaro dipende da quella scheda. Il valore **Costo totale** conta comunque ogni scheda collegata una sola volta, quindi non è la somma dei rettangoli; lo segnala una didascalia sottostante. Un rettangolo le cui origini sono condivise con altre schede ne indica il numero nel tooltip, e la tabella lo contrassegna con un'icona di collegamento.
- **Ripartita equamente** — il costo della scheda collegata viene diviso per il numero di schede in esercizio del tipo visualizzato a cui è collegata. Un'iniziativa da 50.000 che migliora due capacità aggiunge 25.000 a ciascuna, così la somma dei rettangoli corrisponde al totale.

La quota è una proprietà del panorama, non della vista: restringere il report a poche schede o fare drill-down in un rettangolo non la modifica. Le schede che non siete autorizzati a vedere non contano mai, né come origine di costo né nel numero per cui un costo viene diviso. La scelta viene salvata con il report.

Una piccola **icona di aiuto (?)** accanto al selettore spiega le due opzioni di attribuzione al passaggio del mouse.

L'elenco delle opzioni è generato dal vostro metamodello — i tipi di relazione e i campi di costo vengono individuati a runtime, quindi qualunque tipo di scheda o relazione personalizzata aggiunta diventa automaticamente un'Origine dei costi valida.

### Drill-down in un rettangolo

Quando almeno un'Origine costi è attiva, i rettangoli del treemap diventano **cliccabili**. Cliccando su uno, il grafico viene sostituito dalla scomposizione del costo di quel rettangolo: le card collegate che hanno contribuito al suo totale, dimensionate per il loro costo diretto. Sopra il grafico appare una briciola di pane, ad esempio **Tutte le Applicazioni › NexaCore ERP**; clicca su un segmento qualsiasi per risalire.

- **Singola Origine costi attiva** — il drill-down mostra un treemap delle card collegate (ad esempio, cliccando su *NexaCore ERP* con `Componente IT · Costo annuale totale` selezionato vengono mostrati i componenti IT collegati a NexaCore ERP, dimensionati per il loro costo annuale).
- **Più Origini costi attive** — il drill-down mostra **un treemap per origine affiancati** (1 colonna su schermi stretti, 2 su quelli ampi). Ogni pannello ha la propria intestazione, il proprio totale e la propria `% del totale` nel tooltip — così i diversi tipi di card mantengono la propria scala invece di essere compressi in un unico grafico.

Con **Ripartita equamente**, le schede del drill-down mostrano la loro quota del rettangolo cliccato, così il totale del pannello è pari al costo di quel rettangolo.

La selezione dell'Origine costi e gli altri filtri vengono mantenuti durante il drill-down, e il livello di drill-down fa parte della configurazione del report salvato: salvando un report mentre si è in drill-down lo si riapre direttamente a quel livello. Senza un'Origine costi attiva, un clic su un rettangolo apre invece il pannello laterale della card (non c'è nulla da scomporre).

**Limitare a schede specifiche** — Il chip accanto al selettore del tipo apre un selettore: scegli una o più schede e la treemap, i totali e la tabella si limiteranno a quelle e a tutto ciò che si trova sotto di esse. Il chip è nascosto mentre sei all'interno di un rettangolo, poiché quel dettaglio ti ha già portato a un altro tipo di scheda; esci e l'ambito è ancora lì.

## Report Matrice

![Report Matrice](../assets/img/it/35_report_matrice.png)

Il **Report Matrice** crea una **griglia di riferimento incrociato** tra due tipi di card. Ad esempio:

- **Righe** — Application
- **Colonne** — Business Capability
- **Celle** — Indicano se esiste una relazione (e quante)

Questo è utile per identificare lacune di copertura (capability senza applicazioni di supporto) o ridondanze (capability supportate da troppe applicazioni).

Utilizza l'interruttore **Nascondi le schede senza relazioni** per nascondere righe e colonne delle card prive di relazioni, mantenendo solo le card che partecipano ad almeno una relazione. La vista completa che mostra tutte le card rimane l'impostazione predefinita.

### Che cosa mostra ogni cella

Il controllo **Visualizzazione cella** offre quattro opzioni:

- **Esiste (punto)** — un punto ovunque esista una relazione.
- **Conteggio (heatmap)** — quante relazioni ci sono, sfumate in base alla densità.
- **Valori (codici)** — una lettera colorata per ogni valore della relazione, con una legenda sopra la griglia. Ideale per una matrice grande.
- **Valori (etichette)** — i nomi dei valori per esteso. Le colonne si allargano, quindi si presta a una matrice più piccola.

Lettere e nomi provengono dagli attributi dichiarati dai tuoi tipi di relazione, nella tua lingua. Una relazione CRUD si legge `C R U D`; una relazione di proprietà mostra i propri valori. Aggiungi un valore a un tipo di relazione nel [metamodello](../admin/metamodel.md) e comparirà qui senza altra configurazione. Una cella di gruppo compresso mostra sempre un conteggio, perché può abbracciare molti valori diversi: espandi un livello per vederli.

Una card con figli nella gerarchia può avere anche relazioni proprie. In tal caso riceve una riga (o colonna) tutta sua, etichettata **(esso stesso)**, subito sotto la sua intestazione di gruppo, così quelle relazioni hanno dove comparire invece di perdersi tra il padre e i figli. Comprimendo il livello vengono conteggiate nella cella del gruppo insieme a quelle dei figli.

### Filtrare per relazione

La barra dei filtri sopra la griglia restringe la matrice alle relazioni che ti interessano:

- **Tipo di relazione** — quando i due tipi di card sono collegati in entrambe le direzioni.
- **Direzione** — se la card della riga è l'origine o la destinazione della relazione.
- **Valori** — un filtro per ogni attributo dichiarato dai tipi di relazione, incluso «(vuoto)» per le relazioni in cui il valore non è mai stato impostato.

Il filtro svuota le celle delle card che non corrispondono più, così attivando **Nascondi le schede non corrispondenti** restano solo quelle che corrispondono. Alcuni esempi:

- Application × Data Object, filtrato su *Crea*: quali applicazioni sono il sistema di riferimento per ciascun oggetto dati.
- Application × Interface, filtrato per direzione: chi pubblica un'interfaccia e chi la consuma.
- Organization × Application, filtrato su *Proprietario*: la mappa della proprietà, senza che gli utenti la affollino.

### Individuare le lacune di copertura

Due riquadri contano le card di ciascun asse che non hanno alcuna relazione. **Mostra solo le lacune** riduce la griglia esattamente a quelle: le capability che nessuno supporta, gli oggetti dati che nessuno mantiene.

### Orientarsi in una matrice grande

**Trova riga** e **Trova colonna** filtrano gli assi per nome; un elemento padre resta visibile quando uno dei figli corrisponde. Il pulsante di scambio nella barra del titolo inverte i due assi.

### Esportare

L'esportazione in Excel produce due fogli: la griglia così come appare a schermo e una riga per relazione con i suoi valori distribuiti in colonne, il foglio su cui costruire una tabella pivot. L'esportazione in PowerPoint cattura l'immagine.

**Limitare ciascun asse** — Ogni asse ha il proprio chip accanto al selettore del tipo, così puoi chiedere *queste capacità × queste applicazioni*. Gli indicatori sopra la griglia seguono l'ambito, quindi i numeri descrivono sempre ciò che stai guardando. Cambiare il tipo di un asse cancella il suo ambito; la trasposizione scambia i due ambiti insieme agli assi.

## Report Qualità dei Dati { #data-quality-report }

![Report Qualità dei Dati](../assets/img/it/33_report_qualita_dati.png)

Il **Report Qualità dei Dati** è una **dashboard di completezza** che mostra quanto bene i vostri dati architetturali sono compilati. Basato sui livelli di importanza configurati nella scheda **Qualità dei dati** di ogni tipo di card (ogni campo più i fattori integrati Descrizione, Ciclo di vita, Relazioni obbligatorie, Tag obbligatori e Stakeholder):

- **Punteggio complessivo** — Qualità media dei dati su tutte le card
- **Per tipo** — Dettaglio che mostra quali tipi di card hanno la migliore/peggiore completezza
- **Card individuali** — Elenco delle card con la qualità dei dati più bassa, prioritizzate per il miglioramento

Le card con un **campo obbligatorio** o un attributo integrato obbligatorio vuoto, o con un ruolo stakeholder obbligatorio che nessuno ricopre, ottengono sempre **0%** — il calcolo ponderato riprende solo quando tutti gli elementi obbligatori sono compilati — così l'elenco dei punteggi più bassi evidenzia esattamente le card a cui mancano ancora dati obbligatori.

### Approfondire un numero

Ogni valore del report è un punto di accesso, non solo un dato da leggere:

- **Fai clic su un segmento di barra** in *Completezza per tipo*: si apre un pannello a destra con le card di quel tipo in quella fascia (Completo, Parziale o Minimo).
- **Fai clic su una barra** in *Completezza media per tipo*, o su una riga nella vista tabella, per elencare tutte le card di quel tipo.
- **Fai clic sul riquadro Orfani od Obsoleti** per elencare le card dietro quel conteggio.

Dal pannello, fai clic su una card per aprirne il pannello di dettaglio, oppure premi **Vedi nell'inventario** per proseguire nell'[Inventario](inventory.md), che si apre raggruppato per qualità dei dati con la fascia selezionata espansa e le altre richiuse accanto, così puoi iniziare subito a correggere i record. I pannelli Orfani e Obsoleti rimandano al filtro corrispondente dell'inventario, su tutti i tipi di scheda.

Il report si chiude con il grafico **Copertura di fine vita**: per applicazioni e componenti IT, quanti hanno una fine vita collegata da endoflife.date, inserita a mano o non registrata affatto. Fai clic su un segmento per elencare le schede che lo compongono; dal pannello **Non registrata**, **Vedi nell'inventario** apre esattamente quei componenti nell'[Inventario](inventory.md), dove il filtro **Fine vita** ti permette di lavorarli.

## Report End of Life (EOL)

![Report End of Life](../assets/img/it/32_report_eol.png)

Il **Report EOL** mostra lo stato di supporto dei prodotti tecnologici collegati tramite la funzionalità [Amministrazione EOL](../admin/eol.md):

- **Distribuzione degli stati** — Quanti prodotti sono Supportati, In avvicinamento a EOL o End of Life
- **Timeline** — Quando i prodotti perderanno il supporto
- **Prioritizzazione del rischio** — Concentratevi sui componenti mission-critical in avvicinamento a EOL
- **Fonte** — Ogni elemento proviene da endoflife.date, da uno dei vostri [prodotti EOL personalizzati](../admin/eol.md) (con badge **Prodotto personalizzato**) o da una data di fine vita inserita a mano (con badge **Manuale**). Il filtro **Fonte** limita il report a una di esse.
- **Nessun dato di fine vita** — Schede di un tipo che traccia il fine vita (Applicazioni e componenti IT, salvo [modifica](../admin/eol.md#fine-vita-su-altri-tipi-di-card) da parte di un amministratore) senza collegamento a endoflife.date (o a un prodotto EOL personalizzato) né una data di fine vita propria. Sono elencati con lo stato **Nessun dato di fine vita**; premi il riquadro con lo stesso nome per mostrare solo quelli e premilo di nuovo per riportare gli altri. Una data mantenuta a mano nel ciclo di vita vale come registrata, così un componente già valutato non ricompare qui.

## Report salvati

![Galleria dei report salvati](../assets/img/it/36_report_salvati.png)

Salvate qualsiasi configurazione di report per un accesso rapido successivo. I report salvati includono un'anteprima in miniatura e possono essere condivisi nell'organizzazione.

## Esportare i report

Ogni report supporta **Esporta in Excel (.xlsx)** e **Esporta in PowerPoint (.pptx)** dal menu **⋮** nella barra del titolo (accanto a Stampa e Copia link); il [Report dell'iniziativa](ppm.md#initiative-report) offre solo PowerPoint.

- **Excel** — Produce un foglio per ogni tabella di dati visualizzata al momento, con colonne dimensionate automaticamente e formattazione di valute / numeri preservata. Passate alla **vista tabella** prima di esportare per catturare le righe sottostanti.
- **PowerPoint** — Genera una presentazione la cui prima diapositiva combina titolo del report, timestamp di generazione, riepilogo dei filtri attivi e il grafico live in qualità presentazione. Nei report con grafici lunghi (come i report Portfolio, Mappa delle Capability, Ciclo di vita e Qualità dei Dati) un grafico che non entra in una diapositiva prosegue su altre diapositive, suddiviso tra le righe; le tabelle di dati vanno invece nell'esportazione Excel.

Mentre un'esportazione viene creata, il pulsante **⋮** mostra un indicatore di caricamento; se non riesce, un messaggio lo segnala e potete riprovare.

Filtri e raggruppamenti attivi al momento dell'esportazione sono registrati sulla diapositiva di titolo o nell'intestazione, mantenendo le esportazioni autoesplicative.

## Mappa dei processi

La **Mappa dei processi** visualizza il panorama dei processi aziendali dell'organizzazione come una mappa strutturata, mostrando le categorie di processo (Gestione, Core, Supporto) e le loro relazioni gerarchiche.

**Limitare a processi specifici** — Il chip accanto a *Profondità di visualizzazione* apre un selettore: scegli uno o più processi e la mappa mostrerà solo quelli e tutto ciò che si trova sotto di essi. I sotto-processi sono inclusi automaticamente e la **Profondità di visualizzazione** si conta dalla tua selezione. Lo zoom con un clic funziona ancora, ora all'interno dell'ambito. È un controllo diverso dalla riga **Ambito** sottostante, che filtra per Organizzazione o Contesto di business collegato.
