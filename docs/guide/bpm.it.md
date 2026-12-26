# Business Process Management (BPM)

Il modulo **BPM** consente di documentare, modellare e analizzare i **processi aziendali** dell'organizzazione. Combina diagrammi BPMN 2.0 visivi con valutazioni della maturità e reportistica.

!!! note
    Il modulo BPM può essere abilitato o disabilitato da un amministratore nelle [Impostazioni](../admin/settings.md). Quando disabilitato, la navigazione e le funzionalità BPM sono nascoste.

## Navigatore dei processi

![Navigatore dei processi aziendali](../assets/img/it/14_bpm_navigatore.png)

Il **Navigatore dei processi** organizza i processi in tre categorie principali:

- **Processi di gestione** — Pianificazione, governance e controllo
- **Processi aziendali core** — Attività primarie di creazione del valore
- **Processi di supporto** — Attività che supportano le operazioni aziendali core

**Filtri:** Tipo, Maturità (Initial / Defined / Managed / Optimized), Livello di automazione, Rischio (Low / Medium / High / Critical), Profondità (L1 / L2 / L3).

Le schede con un diagramma BPMN pubblicato mostrano un'**icona di flusso**: fai clic su di essa per aprire il diagramma a schermo intero senza lasciare il navigatore (o per passare da lì all'editor di flusso completo).

**Disposizione in colonne:** la barra degli strumenti offre un **selettore di colonne** — una, due o tre — per allargare le schede di processo o far entrare più righe nello schermo. Una riga non viene mai distesa su più colonne di quanti processi contenga e la scelta viene ricordata tra una visita e l'altra. La scelta si propaga anche ai livelli annidati, una colonna in meno per livello, così i processi più profondi non vengono più compressi in strisce sottili.


**Pubblicazione:** il Navigatore di processi può essere pubblicato come [portale web](../admin/web-portals.md) in sola lettura, così chi non ha un account Turbo EA — nuovi assunti, revisori, partner — può esplorare la casa dei processi e aprire ogni flusso BPMN pubblicato.

## Dashboard BPM

![Dashboard BPM con statistiche](../assets/img/it/15_bpm_dashboard.png)

La **Dashboard BPM** fornisce una vista esecutiva dello stato dei processi:

| Indicatore | Descrizione |
|------------|-------------|
| **Processi totali** | Numero totale di processi aziendali documentati |
| **Copertura diagrammi** | Percentuale di processi con un diagramma BPMN associato |
| **Rischio alto** | Numero di processi con livello di rischio alto |
| **Rischio critico** | Numero di processi con livello di rischio critico |

I grafici mostrano la distribuzione per tipo di processo, livello di maturità e livello di automazione. Una tabella dei **processi a maggior rischio** aiuta a prioritizzare gli investimenti.

## Editor del flusso di processo

![Editor del flusso di processo](../assets/img/it/47_bpm_flusso_processo.png)

Ogni card Business Process può avere un **diagramma del flusso di processo BPMN 2.0**. L'editor utilizza [bpmn-js](https://bpmn.io/) e fornisce:

- **Modellazione visiva** — Trascinate elementi BPMN dalla palette: attività, eventi, gateway, corsie, pool e sotto-processi. La voce **…** in fondo alla palette apre un menu **Create element** con ricerca che raggiunge ogni tipo di elemento BPMN — eventi di messaggio, timer, segnale, errore ed escalation, transazioni, sotto-processi di evento, attività di chiamata, attività di invio/ricezione, oggetti e archivi dati (scorciatoia `N`). La voce **+** nel pannello contestuale di una forma selezionata apre il corrispondente menu **Append element** (scorciatoia `A`)
- **Template iniziali** — Scegliete tra 7 template BPMN predefiniti per i pattern di processo comuni, compreso un template **Collaborazione** a due pool con flussi di messaggi (o iniziate da una tela bianca)
- **Estrazione degli elementi** — Quando salvate un diagramma, il sistema estrae automaticamente tutte le attività, gli eventi, i gateway, le corsie, gli oggetti dati e i flussi di messaggi per l'analisi. Gli eventi conservano il proprio tipo — un evento di inizio di tipo *messaggio* è elencato come tale, con il nome del messaggio ricevuto — e le attività di invio/ricezione riportano il messaggio scambiato. Gli elementi estratti sono elencati nell'**ordine del flusso di processo** — seguendo i flussi di sequenza e di messaggio del diagramma, a partire dall'evento di inizio — e non raggruppati per tipo di elemento. I passaggi di un ciclo restano uniti, il contenuto di un sotto-processo è elencato subito sotto di esso, e oggetti e archivi dati vengono per ultimi
- **Colori degli elementi** — Selezionate uno o più elementi e usate il pulsante con il secchiello di vernice nel pannello contestuale per applicare un colore. I colori vengono salvati nel file BPMN stesso, quindi compaiono anche nel visualizzatore di sola lettura, nelle esportazioni e nelle stampe
- **Pannello proprietà** — Il pannello a destra (mostratelo o nascondetelo con il pulsante a cursori della barra degli strumenti) modifica ciò che una forma non può mostrare: nome e documentazione dell'elemento, il **messaggio**, il **segnale**, l'**errore** o l'**escalation** a cui un evento fa riferimento, la condizione di un flusso di sequenza e i marcatori multi-istanza. La documentazione inserita qui compare nel navigatore dei processi e nel visualizzatore di sola lettura

![Menu «Create element»](../assets/img/it/89_bpm_menu_crea_elemento.png)

![Pannello proprietà](../assets/img/it/90_bpm_pannello_proprieta.png)

### Pool e flussi di messaggi

Un processo che coinvolge più parti — un cliente e l'azienda, due reparti, un sistema partner — si modella come **collaborazione**: un pool per parte, collegati da **flussi di messaggi**. Aggiungete un secondo pool dalla palette (o partite dal template **Collaborazione**), quindi tracciate un flusso di messaggio tra i due pool con lo strumento di connessione globale, oppure da un'attività di invio, un evento di fine messaggio o un evento di invio messaggio in un pool verso un'attività di ricezione o un evento di messaggio nell'altro. Date un nome al messaggio nel pannello proprietà, così si legge allo stesso modo ovunque.

![Template Collaborazione](../assets/img/it/91_bpm_template_collaborazione.png)

### Flussi di messaggi

I flussi di messaggi del diagramma pubblicato sono elencati sotto la tabella degli elementi; ciascuno mostra cosa collega — un'attività, un evento o un intero pool a ciascuna estremità. Collegate un flusso di messaggio alla card **Interfaccia** che lo trasporta. Come i collegamenti alle organizzazioni sui passaggi, è solo informativo: non viene creata alcuna relazione tra card.

### Collegamento degli elementi

Gli elementi BPMN possono essere **collegati alle card EA**. Ad esempio, collegate un'attività nel vostro diagramma di processo all'Application che la supporta. Questo crea una connessione tracciabile tra il vostro modello di processo e il panorama architetturale:

- Ogni attività, evento e gateway con nome del flusso pubblicato è una riga della tabella **Passi ed elementi del processo** sotto il diagramma (una bozza ha la stessa tabella sotto **Pre-collega elementi**, applicata all'approvazione della bozza)
- Clicca sulla cella **Applicazione**, **Oggetto dati** o **Componente IT** di un passo e scegli la card — il selettore sfoglia l'inventario, non si digita nulla a mano
- Il collegamento è memorizzato sul passo e crea una relazione tra il processo e la card, visibile sia nel flusso di processo sia nella scheda Relazioni della card
- La colonna **Processo aziendale** collega un passo al processo a cui passa il testimone — vedi sotto
- Gli stessi cinque collegamenti sono disponibili **nell'editor** finché una bozza è aperta: un gruppo **Card collegate** nel pannello delle proprietà e una voce **Collega card** nel menu contestuale che ne apre l'elenco
- Pool e corsie possono essere collegati a card Organizzazione, che i passaggi al loro interno ereditano — vedere [Pool e corsie](#pools-and-lanes) più sotto
- Nel diagramma stesso, un passo collegato porta **un piccolo punto per ogni tipo di scheda collegata** sotto il suo nome, nel colore di quel tipo di scheda, sia nell'editor sia nel visualizzatore in sola lettura, compresi **Visualizza a dimensione intera** e la pagina **Stampa / PDF**, dove una legenda sotto il diagramma indica il tipo di scheda corrispondente a ciascun colore. I nomi non compaiono sulla tela: fate clic sul passo per vederli, oppure passate il mouse su un punto

### Collegare un passo a un processo

Un passo spesso passa il testimone a un processo che esiste di per sé — con il proprio diagramma, il proprio responsabile e il proprio ciclo di vita, di norma riutilizzato da più punti. Ogni passo può dirlo: un'attività, un sottoprocesso, un evento o un gateway punta a una card **Processo aziendale**, e non si inserisce mai un identificativo di processo a mano:

- **Il pannello delle proprietà** mostra un gruppo **Card collegate** su ogni passo, una riga per collegamento — Processo aziendale, Applicazione, Oggetto dati, Componente IT, Organizzazioni — ciascuna con **Scegli**, **Apri** (che scende nella card collegata) e **Rimuovi**
- **Il menu contestuale** di un passo selezionato porta una voce **Collega card** con gli stessi cinque, per quando il pannello è chiuso. Un oggetto o archivio dati offre solo il collegamento Oggetto dati, come nella tabella
- **La tabella dei passi** del flusso pubblicato (e la tabella di pre-collegamento di una bozza) ha lo stesso collegamento nella colonna **Processo aziendale**, e il chip che vi si trova scende nella scheda Flusso di processo del processo collegato. Gli oggetti e gli archivi dati non sono passi, quindi le loro righe mostrano un trattino

![Schede collegate](../assets/img/it/92_bpm_processo_richiamato.png)

BPMN ha un costrutto che *è* un altro processo: l'**attività di chiamata** (call activity), un'attività con bordo spesso che richiama un processo definito in modo autonomo. Un **sottoprocesso** incorporato raggruppa anch'esso dei passi, ma appartiene al diagramma in cui è disegnato; la regola di Method & Style è semplice: se il processo esiste in modo indipendente, usate un'attività di chiamata. Turbo EA la tratta come il caso nativo: **posizionare un'attività di chiamata chiede quale processo richiama**, e il collegamento viene memorizzato nell'*elemento richiamato* proprio di BPMN, che gli altri strumenti sanno leggere. Ogni altro passo memorizza invece il collegamento come attributo Turbo EA nel diagramma.

Pubblicare un flusso che contiene un passo collegato crea una relazione **richiama** tra i due processi — la scheda Relazioni del processo collegato riporta *è richiamato da*, e la vista delle dipendenze disegna il grafo delle chiamate. Un diagramma importato da un altro strumento conserva il riferimento di processo proprio di quello strumento; la tabella dei passi lo mostra come suggerimento (*riferimento a Process_X*) finché non scegliete il processo corrispondente in Turbo EA.

### Un solo insieme di collegamenti

L'editor e le tabelle mostrano gli stessi collegamenti, quindi un passo si legge allo stesso modo ovunque:

- Dentro una **bozza** vale ciò che imposti lì — nell'editor o nella tabella **Pre-collega elementi**, sono lo stesso archivio — e il riferimento di processo del diagramma è il ripiego per un passo su cui non hai detto nulla. Rimuovere un collegamento lo rimuove, anche alla pubblicazione.
- Un flusso **pubblicato** resta approvato mentre i suoi collegamenti vengono modificati nella sua tabella degli elementi: sono metadati sopra un diagramma già approvato, non un motivo per approvarlo di nuovo.
- Una bozza **creata dalla versione pubblicata** parte dai collegamenti che il processo ha in quel momento. Una bozza già aperta mantiene i propri, così la modifica di un altro non cambia il diagramma su cui stai lavorando.

### Collegare le organizzazioni

La colonna *Organizzazione* della tabella dei passaggi collega i passaggi alle card Organization, accanto ad Application / Data Object / IT Component. A differenza di quei collegamenti a valore singolo, un passaggio può essere collegato a **più** organizzazioni — sceglietele una alla volta e rimuovetele singolarmente. I collegamenti dei passaggi sono puramente informativi — documentano quali organizzazioni sono coinvolte in un passaggio senza creare alcuna relazione tra le card; le relazioni Business Process ↔ Organization si gestiscono separatamente nella scheda Relazioni della card. La **Matrice Processo × Organizzazione** nei Report BPM aggrega questi collegamenti su tutti i processi.

#### Pool e corsie { #pools-and-lanes }

Un **pool** o una **corsia** rappresenta di solito una parte, un reparto o un team, quindi può essere collegato anch'esso a card Organizzazione — e ogni passaggio disegnato al suo interno conta allora come svolto da esse, senza collegare ogni passaggio uno per uno:

- **Nell'editor**, mentre una bozza è aperta: selezionate il pool o la corsia, poi usate il gruppo **Card collegate** nel pannello delle proprietà o la voce **Collega card** nel menu contestuale. Un pool o una corsia offre solo il collegamento alle Organizzazioni.
- **Nella tabella Pool e corsie**, mostrata sopra la tabella dei passaggi — nel flusso pubblicato come nella vista **Pre-collega elementi** di una bozza. Ogni pool e ogni corsia è una riga con il suo nome, il suo tipo e una cella *Organizzazione* che funziona come quella dei passaggi.

Ogni passaggio **eredita** le organizzazioni del contenitore collegato più vicino — prima la propria corsia, poi la corsia che la circonda, poi il pool — oltre alle organizzazioni collegate al passaggio stesso. Le organizzazioni ereditate compaiono nella cella *Organizzazione* del passaggio, nei dettagli del passaggio del visualizzatore e nel navigatore dei processi come **chip tratteggiati**; passate il mouse su uno per vedere da quale pool o corsia proviene. Lì sono di sola lettura: modificatele sul pool o sulla corsia. Un'organizzazione collegata al passaggio stesso viene mostrata una sola volta, come propria del passaggio — mai una seconda volta come ereditata.

L'ereditarietà segue il diagramma. Spostate un passaggio in un'altra corsia e, una volta salvata la bozza, eredita invece le organizzazioni di quella corsia; il flusso pubblicato segue quando la bozza viene approvata. Un passaggio dentro un sottoprocesso eredita dalla corsia in cui si trova il sottoprocesso, e lo stesso vale per una corsia disegnata dentro il sottoprocesso quando non ha organizzazioni proprie.

Da sapere:

- Il collegamento appartiene al pool o alla corsia stessa, non al suo nome: rinominare una corsia ne mantiene le organizzazioni, ma eliminare una corsia e disegnarne una nuova riparte senza nessuna. Il nome mostrato è sempre quello del diagramma.
- Come i collegamenti dei passaggi, il collegamento di un pool o di una corsia è puramente informativo — non viene creata alcuna relazione tra le card.
- Sul diagramma, un pool o una corsia collegato mostra il suo punto di collegamento nell'angolo della fascia di intestazione, la striscia che ne riporta il nome.
- La **Matrice Processo × Organizzazione** conta un passaggio con nome sotto le proprie organizzazioni e sotto quelle ereditate; le voci ereditate sono contrassegnate nel drill-down dei passaggi per processo.
- Il collegamento è conservato in Turbo EA, non nel file BPMN: un diagramma `.bpmn` esportato non lo contiene.
- La colonna *Corsia* mostra sempre il nome della corsia in cui è disegnato un passaggio. Una corsia salvata senza id da un altro strumento dà comunque un nome ai suoi passaggi lì, ma non può essere collegata: i suoi passaggi ereditano dalla corsia o dal pool che la circonda.

### Workflow di approvazione

I diagrammi di flusso di processo seguono un workflow di approvazione con versionamento:

| Stato | Descrizione |
|-------|-------------|
| **Bozza** | In modifica, non ancora inviata per la revisione |
| **In attesa** | Inviata per l'approvazione, in attesa di revisione |
| **Pubblicata** | Approvata e visibile come versione corrente |
| **Archiviata** | Versione pubblicata in precedenza, sostituita da un'approvazione più recente |
| **Ritirata** | Versione pubblicata in precedenza, ritirata intenzionalmente |

L'invio di una bozza crea uno snapshot di versione. Gli approvatori possono approvare (pubblicare) o rifiutare l'invio. La notifica e l'attività inviate a ogni passaggio aprono la scheda **Flusso di processo** della card sulla sotto-scheda giusta.

#### Diagrammi importati da un assistente IA

Un diagramma BPMN che un assistente IA importa tramite l'[integrazione MCP](../admin/mcp.md) arriva come **bozza**, mai come flusso pubblicato. Quando il processo ha già un flusso pubblicato, la bozza si basa su di esso, così i collegamenti alle card già creati sui suoi passi vengono mantenuti; il flusso pubblicato resta invariato. Rivedete la bozza nell'editor (l'assistente vi fornisce un link) e chiedete modifiche all'assistente: aggiorna la stessa bozza invece di crearne un'altra. Invio e approvazione sono passaggi separati che l'assistente compie solo su vostra richiesta, con gli stessi permessi dell'interfaccia web — oppure inviate e approvate voi stessi la bozza dalla sotto-scheda **Bozze**. L'assistente può anche collegare i passi della bozza alle card — l'Applicazione, l'Oggetto dati, il Componente IT, le Organizzazioni e il Processo aziendale richiamato di ogni passo, e le Organizzazioni di ogni pool e corsia — con la stessa autorizzazione dell'editor della bozza; lavora con gli id delle card, quindi prima cerca le card. I collegamenti compaiono nell'editor della bozza come quelli impostati da voi, e quando l'assistente rivede il diagramma, ogni passo che mantiene il proprio id dell'elemento mantiene i suoi collegamenti.

#### Chi può approvare

Approvare o rifiutare una revisione inviata richiede il permesso **Approva o rifiuta le versioni di flusso BPMN inviate**, oppure il ruolo di stakeholder **Responsabile del processo** sul processo stesso. Poter modificare le bozze non basta.

!!! warning "Modificato nella versione 2.43.0"
    Le versioni precedenti accettavano qui il permesso generale di modifica BPM, per cui qualsiasi membro poteva approvare qualsiasi flusso di processo, inclusa una revisione appena inviata da lui stesso. Se nella vostra istanza approvano oggi persone con i soli diritti di modifica BPM, concedete loro il permesso **Approva o rifiuta le versioni di flusso BPMN inviate** in Amministrazione → Ruoli, oppure assegnatele come **Responsabile del processo** sui processi che convalidano.

#### Ritirare una versione pubblicata

Un'approvazione data per errore può essere annullata senza eliminare il processo. Il ritiro richiede il permesso **Ritira (annulla la pubblicazione di) una versione di flusso BPMN pubblicata**, che **nessun ruolo possiede per impostazione predefinita**: un amministratore lo assegna in Amministrazione → Ruoli, oppure al ruolo di stakeholder **Responsabile del processo** in Amministrazione → Metamodello.

Una volta concesso il permesso, la versione pubblicata mostra un pulsante **Ritira**. Il ritiro richiede una motivazione scritta e quindi:

- porta la revisione a **Ritirata**: non viene mai eliminata né riportata a bozza;
- mantiene a registro l'approvazione originale: la scheda *Archiviate* mostra la revisione, chi l'ha approvata e quando, accanto a chi l'ha ritirata e perché;
- registra il ritiro, con la sua motivazione, nella scheda **Cronologia** della card;
- **apre una copia come nuova bozza** al numero di revisione successivo, così potete correggere il diagramma e rifarlo passare da invio → approvazione;
- lascia il processo senza flusso *approvato* finché quella bozza non viene approvata;
- lascia intatti i passi di processo estratti e i loro collegamenti alle card.

Conservare la revisione ritirata e modificarne una copia è voluto: il diagramma esatto che un approvatore ha firmato resta recuperabile, come si aspetta un sistema qualità, e voi ottenete comunque subito una copia di lavoro.

Qualsiasi versione archiviata o ritirata può essere ripresa in qualsiasi momento con **Crea una nuova bozza da questa** nella scheda *Archiviate*, che la clona in una bozza alla revisione successiva.

## Valutazioni dei processi

Le card Business Process supportano **valutazioni** che assegnano un punteggio al processo su:

- **Efficienza** — Quanto bene il processo utilizza le risorse
- **Efficacia** — Quanto bene il processo raggiunge i suoi obiettivi
- **Conformità** — Quanto bene il processo soddisfa i requisiti normativi

I dati delle valutazioni alimentano i Report BPM.

## Report BPM

Tre report specializzati sono disponibili dalla Dashboard BPM:

- **Report Maturità** — Distribuzione dei processi per livello di maturità, tendenze nel tempo
- **Report Rischio** — Panoramica della valutazione del rischio, evidenziando i processi che necessitano attenzione
- **Report Automazione** — Analisi dei livelli di automazione nel panorama dei processi
- **Matrice Processo × Organizzazione** — Quali organizzazioni eseguono passaggi in quali processi, con filtro per organizzazione e drill-down dei passaggi per processo (in base ai collegamenti informativi delle organizzazioni su passaggi, pool e corsie da cui i passaggi ereditano; le relazioni tra card non sono incluse)

I costi delle applicazioni e dei processi compaiono nella mappa dei processi e nelle matrici solo per chi può vederli (vedi [I costi nei report](reports.md#costs-in-reports)).
