# Inventario

L'**Inventario** è il cuore di Turbo EA. Qui sono elencate tutte le **card** (componenti) dell'enterprise architecture: applicazioni, processi, business capability, organizzazioni, fornitori, interfacce e altro.

![Vista inventario con pannello filtri](../assets/img/it/23_inventario_filtri.png)

## Struttura della schermata dell'inventario

### Pannello filtri a sinistra

Il pannello laterale sinistro consente di **filtrare** le card secondo diversi criteri:

- **Ricerca** — Ricerca libera per testo nel nome delle card, già dalla prima lettera. Le corrispondenze migliori compaiono per prime: nomi esatti, poi quelli che iniziano con quanto digitato, poi quelli in cui inizia una parola, poi il resto. Ogni campo di ricerca in Turbo EA ordina così — la ricerca globale (**Ctrl+K** / **⌘K** — tranne nel testo di una decisione o di un SoAW che state modificando, dove la scorciatoia apre la [finestra di dialogo del link](grc.md#decision-text-links)), ogni selettore di card, il registro dei rischi, le decisioni e i portali pubblicati — a meno che non abbiate scelto un ordinamento vostro, che ha sempre la precedenza. Vengono cercati anche l'**alias** della card e la sua descrizione, così una card si ritrova con il nome realmente usato nella vostra organizzazione — e un alias che corrisponde esattamente conta quanto un nome che corrisponde esattamente
- **Tipi** — Filtra per uno o più tipi di card, raggruppati in base al livello di architettura a cui appartiene ciascun tipo: Strategy & Transformation (Objective, Platform, Initiative), Business Architecture (Organization, Business Capability, Business Context, Business Process), Application & Data (Application, Interface, Data Object) e Technical Architecture (IT Component, Tech Category, Provider). Un tipo che l'amministratore colloca in un livello proprio riceve la sua intestazione dopo quei quattro, e ogni tipo senza livello impostato è elencato per ultimo sotto **Non categorizzato**
- **Sottotipi** — Quando un tipo è selezionato, filtra ulteriormente per sottotipo (es. Application -> Business Application, Microservice, AI Agent, Deployment)
- **Stato di approvazione** — Draft, Approved, Broken o Rejected
- **Origine** — Il canale attraverso cui è stata creata ogni card: **Interfaccia web**, **MCP** (un assistente IA collegato tramite il [server MCP](../admin/mcp.md)), **API** (uno script o un'integrazione), **Estensione** o **Sistema** (un job in background). Scegliete **MCP** per rivedere tutto ciò che ha aggiunto un agente. Le card create prima che Turbo EA registrasse il canale non corrispondono ad alcuna opzione
- **Ciclo di vita** — Filtra per fase del ciclo di vita: Plan, Phase In, Active, Phase Out, End of Life
- **Qualità dei dati** — Filtro per fascia (selezione multipla): Completo (≥80%), Parziale (40-79%), Minimo (sotto il 40%). Sono le fasce del [report Qualità dei dati](reports.md#data-quality-report): un clic su un segmento di barra porta qui.
- **Orfane** — Solo schede senza alcuna relazione, in entrambe le direzioni. Valutato lato server, quindi funziona anche senza un tipo selezionato.
- **Obsolete** — Solo schede non aggiornate negli ultimi 90 giorni. Entrambe rispecchiano i riquadri del [report Qualità dei dati](reports.md#data-quality-report): un clic su un riquadro porta qui.
- **Fine vita** — Per i tipi di card che tracciano il fine vita (Applicazioni e componenti IT per impostazione predefinita, vedere [Fine vita su altri tipi di card](../admin/eol.md#fine-vita-su-altri-tipi-di-card)), filtra in base allo stato di supporto che Turbo EA ricava dal [collegamento EOL](../admin/eol.md) di ogni scheda: Fine vita, In avvicinamento, Supportato o Sconosciuto. **(vuoto)** elenca le schede per cui non è stato registrato nulla. La colonna **Fine vita** corrispondente mostra la data accanto a un pallino di stato e viene ordinata ed esportata come data.
- **Tipo di collegamento** — Quando è selezionato un solo tipo di scheda gerarchico e un amministratore ha definito dei [tipi di collegamento](../admin/metamodel.md) per esso, filtra in base al tipo del collegamento di ogni scheda verso la scheda superiore — per esempio le filiali *commerciali* anziché *vendite*. **(vuoto)** elenca le schede il cui collegamento non porta alcun tipo, e le schede di primo livello, poiché per nessuna delle due è registrato qualcosa. La colonna **Tipo di collegamento** corrispondente mostra il valore come chip colorato ed è modificabile in modalità di modifica della griglia.
- **Tag** — Filtra per tag di qualsiasi gruppo di tag
- **Stakeholder** — Mantiene le schede in cui un ruolo stakeholder è ricoperto da una delle persone scelte: un elenco per ruolo, con le persone che ricoprono quel ruolo sulle schede dei tipi selezionati (tutte le schede caricate se non è selezionato alcun tipo). Le scelte all'interno di un ruolo corrispondono a una qualsiasi di quelle persone; le scelte in più ruoli devono corrispondere tutte. **(vuoto)** elenca le schede in cui nessuno ricopre il ruolo. Con un solo tipo di scheda selezionato si ottengono i ruoli di quel tipo; con più tipi, o nessuno, si ottiene ogni ruolo definito da quei tipi, e una scelta elenca sempre solo schede dei tipi che hanno il ruolo: «nessun Executive Sponsor» non elenca mai i tipi di scheda privi di quel ruolo, né lo fa una persona ancora registrata su un ruolo che il tipo della sua scheda non ha più. Cambiare la selezione dei tipi di scheda azzera questo filtro, perché ogni tipo ha i propri ruoli. Una scelta su un ruolo che i tipi di scheda mostrati non hanno — o qualsiasi scelta quando non è stato possibile caricare i ruoli — resta elencata come **non applicato**, con un pulsante per rimuoverla; anche modificare la selezione dei tipi di scheda la cancella. Il filtro viene salvato con una vista
- **Relazioni** — Filtra per card correlate attraverso i tipi di relazione
- **Attributi personalizzati** — Filtra per valori nei campi personalizzati (ricerca testuale, opzioni di selezione)
- **Mostra solo archiviate** — Attiva/disattiva per visualizzare le card archiviate (eliminate temporaneamente)
- **Cancella tutto** — Reimposta tutti i filtri attivi in una volta. Per reimpostare un solo gruppo, usa il pulsante di cancellazione che compare accanto al conteggio del gruppo non appena vi è selezionato qualcosa — cancellare **Tipi** reimposta anche i filtri che si applicano solo al tipo selezionato (sottotipi, tipi di collegamento, fine vita, attributi, relazioni e stakeholder).

> **Trovare le carte senza valore.** I filtri Sottotipo, Ciclo di vita, Tag, Stakeholder, Relazioni e gli attributi personalizzati a selezione offrono ciascuno un'opzione **(vuoto)**. Selezionala per elencare solo le carte che *non* hanno un valore per quel campo — ad esempio tutte le carte senza ciclo di vita impostato. Può essere combinata con valori normali (corrisponde a uno qualsiasi) e tra più filtri (corrisponde a tutti).

Un **badge con il conteggio dei filtri attivi** mostra quanti filtri sono attualmente applicati.

### Azioni sulla cella

Fai clic con il tasto destro su una cella qualsiasi della griglia (pressione prolungata sui dispositivi touch) per aprire un menu contestuale con azioni rapide su ciò che si trova sotto il cursore, in stile ServiceNow:

- **Anteprima scheda** — apre la scheda indicata dalla cella nel pannello laterale, senza uscire dalla griglia; il pannello lascia la griglia utilizzabile, così potete continuare a scorrere, filtrare e cliccare altre righe mentre è aperto, e chiuderlo con il suo pulsante di chiusura; se una sezione contiene modifiche non salvate, il pannello chiede conferma prima di scartarle quando visualizzate l'anteprima di un'altra scheda, chiudete il pannello o lasciate la pagina
- **Mostra corrispondenze** — mantiene solo le righe il cui valore corrisponde a quello della cella selezionata
- **Escludi** — nasconde le righe il cui valore corrisponde a quello della cella selezionata
- **Copia valore** — copia il testo della cella negli appunti
- **Cancella filtro colonna** — rimuove il filtro di quella colonna (visibile solo mentre ce n'è uno attivo)

Su una cella con più valori (tag, relazioni, stakeholder, attributi a selezione multipla) il menu elenca prima i singoli valori, così puoi filtrare su uno di essi o sull'intera cella. **Anteprima scheda** compare su ogni cella che indica una scheda — la colonna **Nome** (la scheda della riga stessa), la colonna **Genitore** e le colonne delle relazioni — e quando la cella ne indica più di una, il menu le elenca allo stesso modo, così puoi scegliere quale aprire. Questi filtri confluiscono nei filtri di colonna della griglia e usano il testo mostrato dalla cella — il nome della persona in **Creato da**, l'etichetta di un campo di selezione, la fase del ciclo di vita come la leggi: si combinano con i filtri della barra laterale, contano nel pulsante **Cancella filtri** della barra degli strumenti e vengono conservati con la tua vista. Lo stesso menu è disponibile su ogni griglia di Turbo EA — Decisioni, Registro dei rischi, Conformità e le griglie di amministrazione. Sulla griglia Risorse, dove il filtraggio avviene sul server, **Mostra corrispondenze** governa direttamente i filtri della barra laterale, quindi restringe l'intero insieme di risultati e non solo la pagina che stai guardando. Quando la colonna ha un filtro corrispondente nel pannello di sinistra — tipo di scheda, sottotipo, ciclo di vita, stato di approvazione, qualità dei dati, o un attributo a selezione singola o Sì/No —, **Mostra corrispondenze** seleziona quel valore nel pannello invece di aggiungere un filtro di colonna (per la qualità dei dati, la fascia in cui rientra il punteggio) e **Cancella filtro colonna** lo cancella lì. Un filtro del pannello funziona allo stesso modo per chiunque apra la tua vista, qualunque sia la sua lingua. **Escludi** su queste colonne aggiunge comunque un filtro di colonna.

![Menu contestuale di una cella dell'inventario](../assets/img/it/62_inventario_menu_contestuale.png)

### Scheda Colonne

La scheda **Colonne** nel pannello laterale consente di scegliere quali colonne aggiuntive visualizzare nella griglia. Le colonne disponibili cambiano dinamicamente in base ai tipi di schede selezionati:

- **Un solo tipo selezionato** — Tutti i campi attributo definiti per quel tipo sono disponibili, oltre alle colonne di relazioni e metadati
- **Più tipi selezionati** — Sono disponibili solo i campi **comuni a tutti i tipi selezionati**
- **Nessun tipo selezionato** — Sono disponibili le colonne predefinite, di metadati e degli stakeholder; un suggerimento invita a selezionare un solo tipo di scheda per aggiungerne i campi e le relazioni

Le colonne sono raggruppate in cinque categorie:

| Categoria | Descrizione |
|-----------|-------------|
| **Colonne predefinite** | Colonne sempre attive: Tipo, Nome, Percorso, Descrizione, Sottotipo, Ciclo di vita, Stato di approvazione, Qualità dei dati. Toglile dalla selezione per nasconderle dalla griglia — utile per restringere una vista salvata alle sole colonne che usi davvero. |
| **Metadati** | Creato, Modificato, Creato da, Modificato da, Creato tramite, Modificato tramite. **Modificato** indica quando è cambiato l'ultima volta il contenuto della card — per mano di una persona o di un'integrazione, mai per un ricalcolo di sistema — così puoi filtrare su quella data per trovare le card da far rivedere al responsabile. **Creato tramite** e **Modificato tramite** mostrano il canale dietro la creazione e l'ultima modifica: un chip per MCP, API, Estensione e Sistema, e il semplice testo *Interfaccia web* per l'interfaccia web. Una cella resta vuota solo per una modifica effettuata prima che il canale venisse registrato. |
| **Attributi** | Campi personalizzati definiti nel metamodello (testo, numero, costo, data, selezione, ecc.) |
| **Relazioni** | Una colonna per ogni relazione, intitolata con il suo verbo e il tipo di scheda collegato — ad esempio *utilizza Componente IT* o *è supportato da Applicazione*. Quando due tipi di relazione collegano gli stessi tipi di scheda, ciascuno ha la propria colonna, e un tipo di relazione tra schede dello stesso tipo (un'Applicazione che *invia dati a* un'altra) ha una colonna per ciascuna direzione. Cerca nell'elenco per verbo o per tipo di scheda. |
| **Stakeholder** | Una colonna per ogni ruolo stakeholder (ad es. *Stakeholder: Responsible*), che mostra gli utenti assegnati come chip. Con un solo tipo di scheda selezionato sono i ruoli di quel tipo; con più tipi selezionati, o nessuno, c'è una colonna per ogni ruolo definito da uno qualsiasi di quei tipi, e il tooltip della sua intestazione nomina i tipi di scheda che lo hanno. Una scheda il cui tipo non ha quel ruolo mostra una cella vuota non modificabile. In modalità modifica griglia, fai doppio clic su una cella per assegnare o rimuovere utenti per quel ruolo direttamente dalla griglia (richiede il permesso di gestione degli stakeholder). Le colonne per più tipi non sono mai attivate per impostazione predefinita; una colonna stakeholder che spunti viene ricordata da una selezione di tipi all'altra, come ogni altra scelta di colonne. |

La colonna **Padre** mostra solo la scheda immediatamente superiore, mentre **Percorso** mostra l'intera catena. In modalità di modifica della griglia, fate doppio clic su una cella Padre per spostare la scheda, oppure svuotate il campo per portarla al livello principale. La colonna è modificabile solo quando la griglia è filtrata su un unico tipo di scheda che supporta la gerarchia. Se uno spostamento viene rifiutato — perché creerebbe un ciclo, entrerebbe in conflitto con una scheda omonima sotto la destinazione o supererebbe la profondità massima —, il motivo compare in fondo allo schermo e la cella torna allo stato precedente.

La colonna **Percorso** mostra la gerarchia della scheda (per es. «Nord America / Vendite / Vendite interne») senza il nome della scheda stessa, così puoi tenere Nome e Percorso visibili contemporaneamente.

La colonna **Logo** mostra il logo proprio della scheda, oppure la sua icona di tipo quando non ne è stato impostato alcuno, così da poter scorrere un panorama per marchio di prodotto anziché per nome. È offerta solo per i tipi di scheda che consentono i loghi (di serie, Applicazione e Componente IT), è disattivata per impostazione predefinita e rende le righe più alte finché è visibile, affinché i marchi restino leggibili. Se potete modificare la scheda, passate il mouse sulla cella del logo e fate clic per caricare, sostituire, scegliere un'icona di marchio o rimuovere il logo senza lasciare la griglia — lo stesso menu della pagina della scheda. I loghi sono deliberatamente esclusi dal riempimento verso il basso e dalla modifica di massa: un marchio per scheda, impostato con intenzione.

La colonna **Alias** mostra l'altro nome della card — quello interno con cui la vostra organizzazione la chiama. È disattivata per impostazione predefinita, perché la maggior parte dei panorami non ne contiene alcuno: attivatela nella scheda **Colonne**. Si modifica in cella in modalità di modifica della griglia e si riempie verso il basso come ogni altra colonna di testo, e viaggia con l'esportazione e l'importazione Excel, così un elenco di alias può essere caricato in un solo passaggio.

Ogni categoria ha una casella di controllo **Seleziona tutto** per attivare o disattivare rapidamente tutte le colonne di quel gruppo. Un campo di ricerca in alto consente di trovare colonne specifiche per nome. Il badge su ogni intestazione di sezione mostra quante colonne di quel gruppo sono attualmente visibili.

Quando un tipo di scheda viene selezionato per la prima volta, **tutte le colonne di attributi, relazioni e stakeholder sono abilitate per impostazione predefinita**. È possibile deselezionare le colonne non necessarie. Un pulsante **Ripristina** in fondo alla scheda «Colonne» ripristina la selezione predefinita delle colonne.

Un **punto indicatore di modifica** appare sull'intestazione della scheda «Colonne» quando la selezione delle colonne differisce dai valori predefiniti. Lo stesso indicatore appare sulla scheda **Filtri** quando sono attivi dei filtri, rendendo facile vedere a colpo d'occhio quali impostazioni sono state modificate.

La selezione delle colonne, il **layout delle colonne** (ordine da sinistra a destra, larghezze e colonne bloccate), i filtri attivi e l'ordine di ordinamento vengono **salvati automaticamente** nel browser. Quando si torna alla pagina dell'inventario, la configurazione precedente viene ripristinata. Le viste salvate (segnalibri) conservano anche questo layout completo, in modo che il passaggio tra le viste ripristini esattamente le colonne configurate, nella stessa disposizione, aspetto importante quando si condivide una vista organizzata con gli stakeholder.

Le **larghezze delle colonne** vengono ricordate per colonna. Trascina il bordo destro di un'intestazione per allargare o restringere una colonna, oppure fai doppio clic su quel bordo per adattarla al contenuto; la larghezza resta invariata quando cambi tipo di scheda, mostri o nascondi colonne, attivi la modalità di modifica della griglia, riordini o blocchi colonne, e quando torni in seguito. Una vista salvata memorizza solo le larghezze che il suo autore ha modificato rispetto a quella predefinita di una colonna: aprendola vengono applicate quelle e ogni altra colonna mantiene la tua larghezza. Una vista salvata con una versione precedente elenca la larghezza di ogni colonna; aprendola vengono applicate solo quelle che differiscono dalla larghezza predefinita di una colonna. **Ripristina** → **Reimposta larghezze** nella scheda **Colonne** (disponibile non appena hai ridimensionato una colonna) riporta ogni colonna alla larghezza predefinita.

### Tabella principale

L'inventario utilizza una tabella dati **AG Grid** con funzionalità avanzate:

| Colonna | Descrizione |
|---------|-------------|
| **Tipo** | Tipo di card con icona colorata |
| **Nome** | Nome del componente (cliccate per aprire il dettaglio della card) |
| **Logo** | Il logo proprio della scheda, o la sua icona di tipo quando non ne ha. Disattivata per impostazione predefinita — attivatela nella scheda Colonne; fate clic su una cella per cambiarlo |
| **Alias** | L'altro nome della scheda. Disattivata per impostazione predefinita — attivatela nella scheda Colonne; considerata da ogni casella di ricerca |
| **Descrizione** | Breve descrizione — un indirizzo web al suo interno è un link cliccabile |
| **Ciclo di vita** | Stato attuale del ciclo di vita |
| **Stato di approvazione** | Badge dello stato di revisione |
| **Qualità dei dati** | Percentuale di completezza con anello visivo |
| **Relazioni** | Una colonna per ogni relazione, intitolata con il suo verbo e il tipo di scheda collegato (ad es. *utilizza Componente IT*): i nomi delle carte collegate tramite quella relazione, in ordine alfabetico, con un popover cliccabile per aggiungere o rimuovere relazioni di quel tipo; le carte già collegate sono nascoste dal suo selettore, tranne per un tipo gerarchico, dove il selettore mostra l'intera gerarchia come albero indentato e lascia quelle carte in grigio al loro posto. La cella, i filtri di relazione e i loro conteggi mostrano solo le relazioni in vigore oggi secondo le proprie [date di ciclo di vita](card-details.md#when-a-relation-applies); il popover elenca ogni relazione della cella, con un chip come *Pianificata · dal …* o *Terminata il …* su quella non in vigore, così una relazione semplicemente terminata non viene aggiunta di nuovo. Quando il tipo di relazione traccia il ciclo di vita, ogni relazione nel popover porta anche l'orologio che imposta o modifica le sue [date](card-details.md#when-a-relation-applies). Le viste salvate e i layout delle colonne precedenti alla suddivisione delle colonne di relazione per relazione si aprono con le nuove colonne al posto della vecchia |

**Funzionalità della tabella:**

- **Ordinamento** — Cliccate sull'intestazione di qualsiasi colonna per ordinare in modo crescente/decrescente. Una colonna si ordina in base al testo che mostra; **Ciclo di vita** si ordina nell'ordine delle fasi (Pianificazione, Introduzione, Attivo, Dismissione, Fine vita)
- **Filtri di colonna** — Ogni intestazione di colonna ha un filtro, che corrisponde al testo mostrato nella cella — nomi ed etichette, mai codici interni — in ogni colonna, così digitando il nome di una persona in **Creato da** si trovano le schede da lei create. **Qualità dei dati** e le colonne percentuali filtrano come numeri, sulla cifra mostrata. Un filtro di colonna corrisponde al testo nella lingua di visualizzazione, quindi uno salvato in una vista condivisa si applica così come è stato digitato: un collega che usa un'altra lingua potrebbe doverlo riscrivere, mentre i filtri del pannello di sinistra funzionano in ogni lingua
- **Modifica in linea** — In modalità modifica griglia, modificate i valori dei campi direttamente nella tabella
- **Riempire una colonna** — In modalità modifica griglia, cliccate una cella e trascinate il quadratino nel suo angolo verso l'alto o verso il basso per copiare quel valore in tutte le righe attraversate. Prima di salvare qualsiasi cosa, una conferma indica la colonna, il valore e quante righe; se il server rifiuta una riga, questa viene elencata con il motivo e un collegamento, mentre le righe riuscite restano salvate. Il gesto funziona con il dito come con il mouse, e anche da tastiera: mettete a fuoco il quadratino, estendete con le frecce, confermate con Invio. Vengono riempite solo le righe attualmente visibili dopo filtri e ordinamento (una riga la cui cella non è modificabile, come una colonna stakeholder su una card il cui tipo non ha quel ruolo, viene saltata e non conteggiata), e la colonna Nome è deliberatamente esclusa perché due card non possano condividere lo stesso nome.
- **Selezione multipla** — Selezionate più righe per operazioni in blocco
- **Visualizzazione gerarchica** — Le relazioni genitore/figlio sono mostrate come percorsi breadcrumb
- **Configurazione colonne** — Mostrate, nascondete e riordinate le colonne
- **Vedere il testo completo** — Quando una colonna è troppo stretta per un nome, un percorso, un alias, una descrizione o un altro valore testuale, passa il mouse sulla cella per vederlo per intero in un tooltip. Allarga la colonna se ti serve a schermo: la sua larghezza viene ricordata (vedi sopra)
- **Blocca una colonna** — Passate il mouse sull'intestazione di una colonna e cliccate sull'icona a puntina per bloccare quella colonna sul bordo sinistro (quello destro in arabo), così resta visibile mentre scorrete lateralmente. Cliccate di nuovo sulla puntina per sbloccarla. Ogni colonna porta la stessa puntina anche nella scheda **Colonne** del pannello dei filtri, così potete bloccare una colonna senza cercarne l'intestazione. Le colonne bloccate vengono ricordate per ogni tabella e lo stesso comando è disponibile in tutte le tabelle dati di Turbo EA (Registro dei rischi, Decisioni, Rilievi di conformità, Utenti, Risorse, Log di audit, Gestione dei rischi PPM). Anche le larghezze delle colonne ricordate, **Ripristina** → **Reimposta larghezze** e il testo completo al passaggio del mouse funzionano allo stesso modo su ogni tabella di dati.
- **Riordinare le colonne** — Trascinate l'intestazione di una colonna per spostarla, oppure aprite la sezione **Ordine delle colonne** in cima alla scheda **Colonne** e trascinate una riga dalla sua maniglia. Quell'elenco *è* l'ordine della tabella, quindi i due coincidono sempre, e le colonne bloccate sono raggruppate in testa perché vengono sempre mostrate all'inizio: sbloccate lì la puntina di una colonna se volete spostarla fuori da quel gruppo. La maniglia funziona anche da tastiera (barra spaziatrice per prendere una colonna, frecce per spostarla, barra spaziatrice per rilasciarla) e al tocco, quindi l'ordine si può cambiare anche da telefono. L'ordine delle colonne viene ricordato per ogni tabella, in tutte le tabelle dati di Turbo EA.

### Barra degli strumenti

- **Modifica griglia** — Attiva/disattiva la modalità di modifica in linea per modificare più card nella tabella
- **Esporta** — Scaricate i dati come file Excel (.xlsx)
- **Importa** — Caricamento massivo di dati da file Excel
- **+ Crea** — Crea una nuova card

![Finestra di creazione card](../assets/img/it/22_crea_scheda.png)

## Come creare una nuova card

1. Cliccate sul pulsante **+ Crea** (blu, angolo in alto a destra)
2. Nella finestra di dialogo che appare:
   - Selezionate il **Tipo** di card (Application, Process, Objective, ecc.)
   - Inserite il **Nome** del componente
   - Opzionalmente, aggiungete una **Descrizione**
3. Opzionalmente, cliccate su **Suggerisci con AI** per generare automaticamente una descrizione (vedi [Suggerimenti di descrizione AI](#ai-description-suggestions) di seguito)
4. Cliccate su **CREA**

## Modifica di massa { #mass-edit }

Selezionate due o più righe con le caselle nella prima colonna, quindi fate clic su **Modifica di massa** nella barra di selezione. La finestra applica una singola modifica a ogni scheda selezionata.

Il menu a discesa **Campo** raggruppa ciò che è possibile modificare:

- **Generale** — stato di approvazione, sottotipo, tag e padre
- **Attributi** — qualsiasi campo modificabile definito per il tipo di scheda selezionato
- **Relazioni** — una voce per ogni tipo di relazione e direzione (ad esempio *è eseguito su → Componente IT*)

![Finestra Modifica massiva](../assets/img/it/98_inventario_modifica_massiva.png)

Tag, relazioni e padre offrono ciascuno un interruttore **aggiungi / rimuovi**, così da estendere o ridurre i valori esistenti invece di sostituirli.

Quando scegliete **Aggiungi collegamento** per un tipo di relazione che ha dei dettagli — la direzione del flusso tra due applicazioni, il modo in cui un'organizzazione usa un'applicazione, gli indicatori crea / leggi / aggiorna / elimina su un oggetto dati —, la finestra mostra anche questi campi. Ciò che impostate viene salvato su ogni collegamento aggiunto. Anche le schede già collegate a una destinazione scelta ricevono i dettagli, quindi ripetere **Aggiungi collegamento** è il modo per aggiornare i dettagli dei collegamenti esistenti; un dettaglio lasciato vuoto non viene modificato.

Il controllo del valore si adatta al tipo di campo: un campo a selezione multipla mostra le sue opzioni con caselle di spunta, un campo sì/no un elenco Sì / No, un campo data un selettore di data. Lasciando il valore vuoto — **Nessuno** su un campo sì/no — il campo viene svuotato su tutte le schede selezionate. I campi calcolati da una formula e i campi di costo che non sei autorizzato a vedere non vengono proposti.

Impostare lo stato di approvazione su **Approvato** applica gli stessi controlli dell'approvazione di una singola card (vedi [Cosa può bloccare l'approvazione](card-details.md#what-can-block-approval)). Le card che li soddisfano vengono approvate. Per ogni card che non li soddisfa, la finestra resta aperta ed elenca cosa l'ha bloccata: relazioni mancanti, gruppi di tag mancanti, campi obbligatori o attributi integrati obbligatori vuoti, ruoli stakeholder obbligatori che nessuno ricopre, o un punteggio di qualità dei dati inferiore al minimo del tipo di card.

### Ristrutturare la gerarchia { #mass-edit-parent }

Il campo **Padre** compare quando la griglia è filtrata su un unico tipo di scheda che supporta la gerarchia. Una scheda ha esattamente un padre, quindi questo singolo campo copre entrambe le direzioni di una ristrutturazione:

- **Imposta padre** — scegliete una scheda dello stesso tipo; tutte le schede selezionate vengono spostate sotto di essa. È così che si rendono molte schede figlie di un unico padre.
- **Rimuovi padre** — tutte le schede selezionate tornano al livello principale.

Le schede vengono spostate una alla volta, quindi uno spostamento non consentito blocca solo quella scheda. La finestra resta aperta ed elenca quali schede sono state bloccate e perché. I motivi più comuni sono:

- Sotto il padre di destinazione esiste già una scheda con lo stesso nome.
- Il padre scelto è un discendente di una delle schede spostate, il che creerebbe un ciclo.
- Lo spostamento porterebbe una capacità di business oltre il massimo di cinque livelli.

Una scheda porta con sé le proprie schede figlie e le schede approvate tornano a **Non valido**, in modo che la modifica venga riesaminata.

## Raggruppare l'inventario { #group-by }

Fai clic su **Raggruppa per** nella barra degli strumenti (accanto al conteggio degli elementi) per organizzare la griglia in gruppi comprimibili. La fase del ciclo di vita e lo stato di approvazione sono sempre disponibili; filtrando la griglia su un solo tipo di scheda si aggiungono il suo sottotipo e tutti gli attributi a selezione singola.

![Inventario raggruppato per modello TIME](../assets/img/it/98a_inventario_raggruppamento.png)

- Le schede senza valore nel campo scelto finiscono nel gruppo **Non impostato**, in cima all'elenco: il punto di partenza naturale per classificare le schede in sospeso.
- Fai clic sull'intestazione di un gruppo per comprimerlo o espanderlo. L'intestazione mostra il numero di schede del gruppo.
- Scorrendo un gruppo lungo, la sua intestazione resta fissata appena sotto le intestazioni di colonna, così sai sempre quale gruppo stai leggendo; l'intestazione del gruppo successivo la spinge via quando arriva. È l'intestazione completa, casella di controllo inclusa, così puoi selezionare un gruppo lungo senza tornare al suo inizio.
- La casella di controllo nell'intestazione seleziona tutte le schede del gruppo: per riclassificare un lotto, espandi **Non impostato**, spunta l'intestazione e imposta il valore con la [Modifica di massa](#mass-edit). Non c'è volutamente alcun drag and drop: selezionare e impostare funziona allo stesso modo su desktop, tablet e telefono.
- L'ordinamento si applica all'interno di ogni gruppo; il raggruppamento viene ricordato dopo un ricaricamento, salvato nelle viste salvate e condivisibile tramite il parametro URL `group_by`.

### Rientrare i figli sotto i genitori { #group-by-parents }

Spunta **Genitore** in cima al menu **Raggruppa per** per mostrare le schede come un albero: prima ogni genitore, con i suoi figli rientrati sotto di esso. Funziona da sola (l'intera griglia diventa un unico albero) o sopra qualsiasi raggruppamento (ogni gruppo diventa un albero a sé). Il menu resta aperto quando la spunti, così puoi scegliere un raggruppamento subito dopo.

![Inventario con i figli rientrati sotto i genitori](../assets/img/it/98c_inventario_raggruppamento_genitori.png)

- Una scheda non lascia mai il proprio gruppo. Un figlio il cui genitore si trova in un altro gruppo, è nascosto da un filtro di colonna o non è caricato inizia un proprio ramo, con gli antenati mancanti mostrati in grigio prima del suo nome (ad esempio *SAP S/4HANA / SAP FI /* prima del nome del modulo). I conteggi dei gruppi, la casella dell'intestazione e la modifica di massa corrispondono quindi sempre al contenuto del gruppo.
- Fai clic sul chevron prima del nome di un genitore per nascondere o mostrare il suo ramo. Un genitore compresso continua a contare le schede nascoste nel numero di elementi e nell'intestazione del gruppo. I rami che comprimi con il chevron non vengono ricordati, e modificare un filtro di colonna li riapre tutti; cancellando l'ultimo filtro di colonna si torna al livello scelto con il selettore.
- Mentre il livello dei genitori è attivo, una coppia **−** / **+** accanto al pulsante Raggruppa per chiude o apre l'intero albero un livello alla volta. Il livello scelto viene ricordato tra i ricaricamenti, salvato nelle viste salvate e condivisibile con `group_tree_level=<n>`; il livello mostrato segue anche ciò che apri e chiudi a mano.
- L'ordinamento si applica tra fratelli: i genitori sono ordinati e, sotto ciascuno, i suoi figli.
- L'opzione è offerta solo quando un tipo di scheda in vista ha una gerarchia. Viene ricordata tra i ricaricamenti, salvata nelle viste salvate e condivisibile con il parametro URL `group_tree=1`.
- L'**esportazione** segue l'ordine dell'albero e omette le schede nei rami compressi, come fa per i gruppi compressi.

## Suggerimenti di descrizione AI { #ai-description-suggestions }

Turbo EA può utilizzare l'**AI per generare una descrizione** per qualsiasi card. Questo funziona sia nella finestra di creazione card che nelle pagine di dettaglio delle card esistenti.

**Come funziona:**

1. Inserite il nome della card e selezionate un tipo
2. Cliccate sull'**icona scintilla** nell'intestazione della card, o sul pulsante **Suggerisci con AI** nella finestra di creazione card
3. Il sistema effettua una **ricerca web** per il nome dell'elemento (utilizzando un contesto specifico per tipo — es. "SAP S/4HANA software application"), poi invia i risultati a un **LLM** per generare una descrizione concisa e fattuale
4. Appare un pannello di suggerimento con:
   - **Descrizione modificabile** — rivedete e modificate il testo prima di applicarlo
   - **Punteggio di affidabilità** — indica quanto l'AI è sicura (Alto / Medio / Basso)
   - **Link alle fonti cliccabili** — le pagine web da cui la descrizione è stata derivata
   - **Nome del modello** — quale LLM ha generato il suggerimento
5. Cliccate su **Applica descrizione** per salvare, o **Ignora** per scartare

**Caratteristiche principali:**

- **Contestualizzato per tipo**: L'AI comprende il contesto del tipo di card. Una ricerca per "Application" aggiunge "software application", una ricerca per "Provider" aggiunge "technology vendor", ecc.
- **Privacy al primo posto**: Quando si utilizza Ollama, il LLM funziona localmente — i vostri dati non lasciano mai la vostra infrastruttura. Sono supportati anche provider commerciali (OpenAI, Google Gemini, Anthropic Claude, ecc.)
- **Controllato dall'amministratore**: I suggerimenti AI devono essere abilitati da un amministratore in [Impostazioni > Suggerimenti AI](../admin/ai.md). Gli amministratori scelgono quali tipi di card mostrano il pulsante di suggerimento, configurano il provider LLM e selezionano il provider di ricerca web
- **Basato sui permessi**: Solo gli utenti con il permesso `ai.suggest` possono utilizzare questa funzionalità (abilitata per impostazione predefinita per i ruoli Admin, BPM Admin e Member)

## Viste salvate (Segnalibri)

Potete salvare la configurazione attuale di filtri, colonne e ordinamento come una **vista con nome** per un riutilizzo rapido.

### Creare una vista salvata

1. Configurate l'inventario con i filtri, le colonne e l'ordinamento desiderati
2. Cliccate sull'icona **segnalibro** nel pannello filtri
3. Inserite un **nome** per la vista
4. Scegliete la **visibilità**:
   - **Privata** — Solo voi potete vederla
   - **Condivisa** — Visibile a utenti specifici (con permessi di modifica opzionali)
   - **Pubblica** — Visibile a tutti gli utenti

### Utilizzare le viste salvate

Le viste salvate appaiono nel pannello laterale dei filtri. Cliccate su qualsiasi vista per applicare istantaneamente la sua configurazione. Le viste sono organizzate in:

- **Le mie viste** — Viste da voi create
- **Condivise con me** — Viste condivise da altri con voi
- **Viste pubbliche** — Viste disponibili per tutti

### Viste di query { #query-views }
<a id="mcp-views"></a>

Una **vista di query** è una vista salvata i cui filtri sono una **query a più salti** — una catena di relazioni con condizioni a ogni passaggio, come *Organizzazioni che usano un'Applicazione attiva interessata da un'Iniziativa con stato On Track*. Più query di questo tipo possono essere impilate in una vista e combinate con **E** e **O** (vedi sotto). La vista memorizza la query, non i suoi risultati: viene rieseguita ogni volta che la vista viene aperta, così l'elenco riflette sempre il panorama attuale.

![Una vista di query nell'inventario](../assets/img/it/98d_inventario_vista_mcp.png)

**Creare una vista di query.** Nella scheda **Viste** della barra laterale dei filtri, fai clic su **Nuova vista di query** accanto a *Salva corrente* (mostrato a chiunque possa gestire le viste). Se è attivo un filtro, compreso il tipo di card selezionato, una conferma chiede prima di cancellarli; **Annulla** sulla bozza li ripristina. La striscia sopra la griglia si apre come generatore di query:

1. Fai clic sul chip iniziale (*Scegli un tipo*) e scegli il tipo di card da cui parte la query, cioè quello che elenca.
2. Fai clic su **+ relazione** dopo l'ultima card per aggiungere un salto. Il menu elenca ogni verbo di relazione con il tipo di card a cui porta; una relazione tra card dello stesso tipo viene offerta in entrambe le direzioni. Ogni riga di query è una singola catena di al massimo tre salti.
3. Fai clic su **+ condizione** sotto una card per restringerla: **Ciclo di vita**, **Sottotipi**, **Stato di approvazione**, **Qualità dei dati** (*Completo*, *Parziale* o *Minimo*, le stesse fasce del filtro della barra laterale), **Fine vita** (vedi sotto), **Tag**, **Card specifiche**, oppure un campo di selezione o sì/no di quel tipo di card. Per i tag, una card corrisponde se ha uno qualsiasi dei tag scelti di un gruppo e deve corrispondere a ogni gruppo aggiunto; vengono offerti solo i gruppi di tag che si applicano a quel tipo di card. **Card specifiche** apre il selettore di card di quel tipo, e il passo corrisponde allora solo alle card scelte; per un tipo di card gerarchico, un interruttore **Includi le sotto-card** fa corrispondere anche le card sottostanti a ogni scelta. Una card scelta che non puoi vedere appare come *(card nascosta)*.
4. Fai clic su **Salva**. Si apre la consueta finestra di salvataggio della vista per nome, visibilità, condivisione e impostazione OData. **Annulla** scarta la query.

![Creazione di una vista di query](../assets/img/it/98e_inventario_editor_query.png)

Mentre costruisci, la griglia si filtra in tempo reale e il contatore della barra degli strumenti mostra quante card corrispondono, così vedi l'effetto di ogni salto e condizione prima di salvare.

**Filtrare per fine vita.** La condizione **Fine vita** è offerta per un tipo di card che tiene traccia della fine vita — per impostazione predefinita Applicazione e Componente IT; segue la sezione Fine vita del tipo nel metamodello. I suoi valori sono **Fine vita**, **Fine vita imminente**, **Supportato**, **Sconosciuto** e *(vuoto)* per le card senza dati di fine vita. Lo stato è quello mostrato dalla colonna **Fine vita** dell'inventario: proviene dal prodotto endoflife.date collegato o da un prodotto EOL personalizzato, oppure da una data di fine vita inserita a mano, ed è indipendente dalla fase del ciclo di vita della card. La condizione funziona sulla card di partenza e in qualsiasi passaggio di relazione, sia nelle righe E sia in quelle O — per esempio *Applicazioni che usano un Componente IT a fine vita*. Finché una query filtra per essa sulla card di partenza, la griglia mostra la colonna Fine vita così da vedere perché ogni card corrisponde; le colonne scelte non cambiano. Se endoflife.date non è raggiungibile e nulla è in cache, le card collegate risultano *Sconosciuto*, come nella colonna Fine vita.

La condizione richiede il permesso di visualizzare i dati di fine vita (**Visualizza dati EOL**, `eol.view`). Senza di esso la condizione non viene offerta e l'apertura, l'anteprima o il salvataggio di una vista che la usa vengono rifiutati con *Questa vista filtra per stato di fine vita, che il tuo ruolo non può vedere.*

**Filtrare su un costo.** Una condizione su un campo di costo vale solo per le persone il cui ruolo può vedere i costi di quel tipo di card. Per gli altri non restringe nulla, e il resto della query si applica comunque.

**Modificare salti e condizioni.** Fai clic sul chip del verbo di un salto per aprirne il menu: **non ha** trasforma il salto nel requisito che la card **non** abbia alcuna relazione di quel tipo, e **Rimuovi questo passaggio** lo rimuove insieme a tutti i salti successivi. Fai clic su un chip di condizione per modificarne i valori, o sulla sua **×** per rimuoverlo.

**Combinare query con E e O.** Una vista può contenere più righe di query impilate. Ogni riga è una query completa — card iniziale, relazioni e condizioni — costruita esattamente come la query singola descritta sopra. Le righe sono raggruppate:

- **E** aggiunge una riga allo stesso gruppo: una card viene elencata solo se corrisponde a **ogni** riga del gruppo. Una riga E parte dallo stesso tipo di card del suo gruppo, mostrato come chip fisso, e la prima riga del gruppo non può cambiare il proprio tipo di card finché ha righe E.
- **O** avvia un nuovo gruppo sotto un divisore **O**: i suoi risultati vengono **aggiunti** all'elenco. Un nuovo gruppo può partire da un altro tipo di card, quindi una vista può elencare, per esempio, Applicazioni e Organizzazioni insieme. Quando una vista elenca più tipi di card, la griglia mostra le colonne che questi tipi hanno in comune.

In modalità di modifica un **più** cerchiato sotto ogni gruppo chiede **E** oppure **O**: E aggiunge una riga a quel gruppo, O apre un nuovo gruppo dopo di esso. La **×** alla fine di una riga la rimuove; è mostrata quando la vista ha più di una riga.

Per esempio, la vista demo *Active apps on aging tech, and the organizations using apps* ha un gruppo Applicazione di due righe — un'Applicazione attiva che usa un Componente IT in fase di dismissione o a fine vita, **E** un'Applicazione interessata da un'Iniziativa — **O** un'Organizzazione che usa un'Applicazione. L'elenco mostra le Applicazioni che soddisfano entrambe le righe, insieme a ogni Organizzazione che usa un'Applicazione.

![Combinare query con E e O](../assets/img/it/98f_inventario_query_combinate.png)

Una vista contiene al massimo **sei** righe di query, **dodici** relazioni su tutte le sue righe e **tre** relazioni in profondità su ogni riga. Le righe di un gruppo E si incontrano solo sulla card iniziale: il Componente IT di una riga e l'Iniziativa dell'altra possono essere card diverse. Due requisiti sulla **stessa** card a metà di una riga — per esempio, che lo stesso Componente IT sia offerto da un Fornitore **e** appartenga a una Categoria tecnologica — non si possono costruire nel generatore di query; un assistente IA può scrivere una query simile tramite il [server MCP](../admin/mcp.md#multi-hop-card-queries), e la striscia la mostra poi.

**Modificare una vista di query salvata.** Quando una vista di query è aperta, la striscia ne mostra il percorso: i tipi di card come chip, uniti dal verbo di relazione che collega ogni passaggio (ad esempio *Organizzazione → usa Applicazione → è interessata da Iniziativa*), con le condizioni di ciascuna card sotto. Una vista con più righe mostra la stessa pila, con i suoi indicatori E e i divisori O, senza i controlli di modifica. Se sei il proprietario della vista o hai diritti di modifica su di essa, una **matita** nella striscia la porta nello stesso generatore; **Salva** aggiorna la vista. Il pulsante **×** (*Esci da questa vista*) riporta all'inventario normale. **Salva vista corrente** mentre è aperta una vista di query salva una nuova vista di query con la stessa query.

**Comprimere la striscia.** La freccia all'inizio della striscia comprime le righe della query nella sua riga del titolo, che mostra allora solo il nome della vista e quante righe ha, lasciando più spazio alla griglia; fai di nuovo clic per espanderle. L'inventario ricorda la tua scelta per la prossima vista che apri. Una vista con molte righe le mantiene, nella striscia o nel builder, in un'area di altezza limitata che scorre da sola, così la griglia sottostante conserva sempre il suo spazio e la matita, **×**, **Salva** e **Annulla** restano a portata di mano.

#### Vedere le card dietro una corrispondenza { #query-view-matches }

Una vista di query elenca solo la prima card della sua query. Per vedere quali card più avanti nella catena hanno fatto corrispondere una riga, fai clic sul loro tipo di card nel percorso della query. In *Organizzazioni che usano un'Applicazione che usa un Componente IT a fine vita o prossimo alla fine*, fai clic su **Applicazione** e una colonna elenca, per ogni Organizzazione, le Applicazioni attraverso cui corrisponde; fai clic su **Componente IT** e un'altra colonna elenca i Componenti IT che soddisfano la condizione. Fai di nuovo clic sul tipo di card per rimuoverne la colonna.

![Una vista di query con le sue colonne di corrispondenze](../assets/img/it/98g_inventario_corrispondenze_query.png)

- **Com'è fatto un interruttore.** Un tipo di card cliccabile mostra un puntatore e il suggerimento *Mostrale in una colonna*. Una volta attivata la sua colonna, il chip è riempito con il colore del tipo di card e porta una piccola icona di colonna; il suo suggerimento dice *Nascondi la colonna*.
- **Quali tipi di card sono interruttori.** Ogni tipo di card dopo il primo della sua riga di query. Il primo tipo di card di una riga di query non lo è, perché le sue card sono le righe della tabella, né lo è un tipo di card dietro **non ha**, che rappresenta una relazione mancante. In una vista con più righe di query, i tipi di card di ogni riga sono interruttori; con **O**, una riga della tabella mostra card solo per le righe di query che soddisfa. Gli interruttori non sono disponibili mentre modifichi la query, e le colonne restano nascoste finché non salvi o annulli.
- **Dove compare la colonna.** Subito dopo **Nome**, intitolata con il tipo di card e *corrispondenti* — per esempio *Applicazione · corrispondenti* — perché non venga confusa con una colonna di relazione come *utilizza Applicazione*, che elenca tutte le Applicazioni collegate in quel modo. Quando due passaggi hanno lo stesso tipo di card, i titoli vengono numerati. Passa il mouse sul titolo per vedere il percorso seguito dalla colonna.
- **Cosa mostra una cella.** I nomi delle card corrispondenti, separati da punto e virgola; passa il mouse sulla cella per vedere l'elenco completo. Una cella elenca al massimo **100** nomi; un elenco più lungo termina con *…* e il suo suggerimento indica che sono mostrate le prime 100. Puoi ordinare e filtrare la colonna come una colonna di testo, ed **Esporta vista corrente** la include.
- **Ogni card lungo la catena, non chi porta a chi.** Una riga elenca ogni card corrispondente in quel passaggio: tutte le Applicazioni dell'Organizzazione che soddisfano la condizione e tutti i Componenti IT di quelle Applicazioni che la soddisfano. Non mostra quale Componente IT appartiene a quale Applicazione. Per elencare i Componenti IT stessi, uno per riga, scrivi invece la query partendo da Componente IT.
- **Salvate con la vista.** Le colonne che attivi vengono salvate con la vista (la **matita** nell'elenco delle viste, poi **Aggiorna**), così ritornano quando la riapri. Modificare la query mantiene una colonna finché il suo passaggio esiste ancora, e la rimuove quando elimini quel passaggio o ne cambi il tipo di card.

Vedi solo le card che hai il permesso di vedere: una card nascosta per te non viene mai nominata in una cella, e una riga che corrisponde solo tramite card nascoste non viene elencata.

La vista demo *Organizations on applications with components at or near end of life* si apre con entrambe le colonne attive.

**Viste create da un assistente IA.** Un assistente connesso tramite il [server MCP](../admin/mcp.md) può creare anch'esso viste di query. Una tale vista mostra nella sua striscia un chip **MCP** e la nota *Creata tramite MCP*, e un badge robot nell'elenco delle viste; si modifica come qualsiasi altra vista di query. Nell'elenco delle viste ogni vista di query porta un piccolo badge di vista di query (un cubo; il badge robot quando l'ha creata un assistente) e il suo percorso compatto (*Organizzazione › usa Applicazione › è interessata da Iniziativa*) come seconda riga; una vista impilata si legge *… E … O …*. Quando la vista ha condizioni, il loro numero segue il percorso (*… › è interessata da Iniziativa · 2 condizioni*).

**Aprire una vista tramite link.** Quando un assistente salva una vista, restituisce un link della forma `/inventory?view=<view id>`; aprendolo si applica direttamente la vista salvata. Lo stesso link funziona per qualsiasi vista salvata che puoi vedere.

**OData.** Il feed OData di una vista di query restituisce le stesse card dell'inventario: la query viene applicata anche al feed. Il feed è ordinato secondo l'ordinamento della vista quando questo usa una colonna predefinita (come nome, tipo o ultima modifica), altrimenti per nome.

Per la grammatica delle query, i suoi limiti e gli strumenti MCP (`query_cards`, `list_inventory_views`, `save_inventory_view`, `list_tag_groups`), vedi [Query di card a più salti](../admin/mcp.md#multi-hop-card-queries).

## Importazione / Esportazione Excel { #excel-import }

Le importazioni ed esportazioni dell'inventario usano una **cartella di lavoro Excel a più fogli** che ricostruisce un intero sotto-paesaggio — schede di qualsiasi numero di tipi e le relazioni tra di esse — senza dover mai copiare un UUID.

### Struttura della cartella di lavoro

- **Un foglio per ogni tipo di scheda** (Application, Business Capability, IT Component, …) con le colonne principali, le colonne `attr_<campo>`, le colonne di ciclo di vita le colonne di relazione `rel:<tipo_di_relazione>` e le colonne stakeholder `stakeholder:<chiave_ruolo>`.
- **Un foglio `Relations`** con i **valori** che le relazioni portano — una riga per relazione il cui tipo ha valori da impostare.

La divisione è semplice e senza eccezioni: **il foglio delle schede dice quali schede sono collegate; il foglio `Relations` dice cosa contengono quei collegamenti.** Ogni tipo di relazione ha una colonna `rel:` sul foglio del tipo da cui parte, che porti valori o meno.
- **Un foglio `_Meta`** con la versione del formato della cartella di lavoro.

### Identificazione senza GUID

Le schede sono identificate per **nome** quando è univoco nel suo tipo, altrimenti per **`parent_path`** completo. Una cella di relazione può contenere `NexaCore ERP` direttamente se solo una Application ha quel nome; in caso di ambiguità usare `Sales / Customer Mgmt / CRM`.

L’importazione confronta il file con l’intero inventario, non con ciò che mostra la griglia, quindi il filtro, la ricerca o la vista della griglia non cambiano quali schede vengono rilevate come esistenti. Una scheda archiviata viene associata tramite il suo `id` come qualsiasi altra e rimane archiviata; l’anteprima avvisa quando il file ne modifica una.

#### Univocità tra fratelli

Poiché le schede sono identificate per nome + percorso, **due schede dello stesso tipo non possono condividere contemporaneamente lo stesso genitore e lo stesso nome**. Le nuove schede che provocherebbero una collisione vengono rifiutate alla creazione (nella finestra di dialogo Crea, nel rinominamento in linea e durante l'importazione Excel). Eventuali duplicati già presenti nel database — ereditati da seed o import precedenti — restano intatti: potete modificarne qualsiasi campo, ma creare un terzo duplicato o rinominare una scheda riportandola in collisione viene bloccato. Il controllo è case- e whitespace-insensitive, come il risolutore dell'importatore. Quando la finestra di dialogo Crea rifiuta un duplicato, l'avviso indica la scheda esistente e include un collegamento **Vedi la scheda esistente** che vi porta direttamente ad essa.

### Celle di relazione in linea

Ogni colonna `rel:<tipo_di_relazione>` esprime le relazioni in uscita come elenco **separato da punti e virgola** (per esempio `NexaCore ERP; BillingApp`). Punto e virgola invece di virgola perché i nomi delle schede contengono spesso virgole (`Acme, Inc.`). All'interno di un nome, `/` e `\` vengono fatti precedere dall'escape `\/` e `\\`, e un `;` diventa `\;` — l'esportatore lo gestisce automaticamente (es. `SAP S/4HANA` → `SAP S\/4HANA`). Un riferimento con escape è sempre esatto. In una cella scritta a mano la `/` può restare senza escape: `SAP S/4HANA` viene letto prima come percorso (una scheda *4HANA* sotto *SAP S*) e, se in quel percorso non c'è alcuna scheda, come un unico nome, che viene risolto quando esattamente una scheda del tipo lo porta. Le celle sono **dichiarative**: il loro contenuto sostituisce l'insieme delle relazioni in uscita di quel tipo dalla sorgente. Rimuovere un target elimina la relazione corrispondente; svuotare la cella le elimina tutte. In una cartella di lavoro esportata da Turbo EA (contiene un foglio `_Meta`) la virgola non è mai un separatore, quindi una cella con un solo target come `This is X, it does Y` resta un solo target. Un foglio senza `_Meta` (creato a mano o esportato prima della 1.23) può ancora separare i target con virgole: se la cella non contiene alcun `;`, viene letta come un solo target quando l'intera cella nomina una scheda, altrimenti come elenco separato da virgole. C'è una colonna per ogni tipo di relazione che parte dal tipo di scheda del foglio — **tutti**, compresi quelli che portano valori. Le destinazioni sono in ordine alfabetico, così riesportare un panorama invariato produce un file identico.

La colonna `tags` segue la stessa regola: voci `Gruppo: Tag` separate da `; ` (es. `Vendor: Acme, Inc.; Region: EU`), con un `;` nel nome di un tag scritto come `\;`. Le cartelle di lavoro esportate prima della 2.156.1 separavano i tag con virgole e si importano ancora come prima.

#### Trovare la chiave di un tipo di relazione

Il nome dopo `rel:` è la **chiave** del tipo di relazione, non il suo verbo. La trovi in **Admin > Metamodello > Relazioni**: apri la finestra di modifica del tipo di relazione, che mostra la chiave sotto i suoi due tipi di scheda. Anche le intestazioni delle colonne `rel:` di qualsiasi esportazione elencano le chiavi. Un tipo di relazione personalizzato funziona esattamente come uno predefinito.

I collegamenti si creano e si rimuovono solo nella colonna `rel:` del foglio del tipo di scheda da cui la relazione **parte**. Una colonna `rel:` posta nel foglio del tipo di scheda a cui punta viene ignorata, e l’anteprima dell’importazione indica il foglio a cui appartiene. Un tipo di relazione senza valori non ha righe nel foglio `Relations`, poiché lì non c’è nulla da compilare. Dove il foglio `Relations` richiede un `relation_type`, inserisci la chiave; se digiti invece un verbo, l’anteprima ti indica la chiave da usare.

### Celle stakeholder

Su ogni foglio di schede, le colonne `stakeholder:<chiave_ruolo>` contengono gli utenti assegnati a ciascun ruolo stakeholder, come **indirizzi email separati da punto e virgola** (la stessa convenzione delle colonne `subscriptions:<RoleType>` di LeanIX), ad es. `ada@corp.com; bob@corp.com`. L'**indirizzo email è l'unico riferimento utente accettato** — i nomi visualizzati possono coincidere e non vengono mai usati per la risoluzione; una voce `Nome <email>` è tollerata (viene usata l'email tra parentesi angolari), un nome da solo produce un avviso e viene ignorato. Come le celle di relazione, le celle stakeholder sono **dichiarative per ruolo**: gli utenti elencati diventano l'insieme completo delle assegnazioni di quel ruolo dopo l'importazione. Rimuovere un utente lo disassegna; svuotare la cella svuota il ruolo; omettere la colonna lascia intatte le assegnazioni. Le voci senza utente corrispondente producono un avviso e vengono ignorate — non bloccano mai l'importazione.

!!! note "Fogli esportati prima del passaggio a chiavi camelCase"
    Le chiavi dei ruoli stakeholder seguono la stessa convenzione camelCase di ogni altra chiave del metamodello. Un foglio esportato prima di quel cambiamento contiene intestazioni come `stakeholder:technical_application_owner`; vengono comunque importate — l'intestazione viene associata al ruolo camelCase quando nessun ruolo corrisponde letteralmente. I fogli esportati ora usano la forma camelCase.


**Celle di data del ciclo di vita** — le colonne `lifecycle_<phase>` (`lifecycle_plan`, `lifecycle_phaseIn`, `lifecycle_active`, `lifecycle_phaseOut`, `lifecycle_endOfLife`) seguono la stessa regola, una data per colonna: **svuotare una cella rimuove quella data** dalla scheda, e omettere del tutto la colonna lascia la data invariata. Le celle di valore semplice funzionano al contrario: una cella vuota di descrizione, sottotipo, alias, ID esterno, etichetta del genitore o attributo (`attr_<field>`) lascia invariato il valore memorizzato; cancellali invece sulla scheda o nella griglia dell'Inventario.

### Foglio `Relations`

Una relazione può portare valori propri — un *tipo di utilizzo* su un collegamento `Organization` → `Application`, un costo annuo, o una descrizione libera. Una cella `rel:` è un elenco di nomi senza spazio per questi valori, che vivono quindi sul foglio `Relations`, una riga per relazione, con le colonne `relation_type`, `source_type`, `source_ref`, `target_type`, `target_ref`, `attr_<campo>` e `description`.

Il foglio contiene le relazioni il cui tipo ha effettivamente valori — le altre non hanno nulla da compilare e vivono interamente sui fogli delle schede. Sono incluse anche le relazioni che puntano *verso* una scheda esportata; `source_ref` e `target_ref` indicano il verso. Le colonne `attr_<campo>` sono quelle dei tipi di relazione presenti in questa cartella di lavoro. L'ordinamento è per scheda di origine, poi tipo di relazione, poi destinazione.

**Questo foglio imposta solo valori. Non crea né rimuove mai una relazione** — è compito del foglio delle schede: **eliminare una riga non elimina nulla**; modificarne i valori sostituisce ciò che la relazione contiene; e una riga che nomina due schede non collegate viene segnalata nell'anteprima e saltata — collegatele nella colonna `rel:`, anche nello stesso import.

Le cartelle di lavoro più vecchie hanno una colonna `action`. Viene ignorata; una riga con `action = delete` viene segnalata e saltata. Se il foglio delle schede e il foglio `Relations` si contraddicono, **prevale la rimozione**.

Il foglio elenca **tutte le relazioni delle schede esportate**, che il loro tipo porti o meno valori al momento — quindi un tipo di relazione a cui avete appena dato un valore ha già la sua riga. Sono incluse anche le relazioni che puntano *verso* una scheda esportata; `source_ref` e `target_ref` indicano il verso. Le colonne `attr_<campo>` sono quelle dei tipi di relazione presenti in questa cartella di lavoro, non di tutti quelli definiti nell'istanza.

Un tipo di relazione che porta valori **non ha una colonna `rel:`** — un elenco di nomi non può contenerli; si modifica su questo foglio. Se il foglio delle schede e il foglio `Relations` si contraddicono, **prevale la rimozione**, e l'anteprima lo segnala.

### Importare

Cliccate su **Importa** nella barra degli strumenti, rilasciate la cartella di lavoro e verificate l'anteprima prima di applicare. Vedrete sia le schede da creare / aggiornare sia le relazioni da aggiungere / rimuovere. Gli errori (per esempio, un target ambiguo con i suoi percorsi candidati) bloccano l'applicazione.

![Finestra Importa schede](../assets/img/it/98b_inventario_importazione.png)

Alcune precisazioni sull'importazione:

- **Per creare una scheda servono solo `name` e `type`.** I campi contrassegnati come *obbligatori* nel metamodello (compreso Provider o qualsiasi altro tipo) non bloccano l'importazione: la scheda viene comunque creata e le lacune si riflettono nel suo punteggio di qualità dei dati anziché causare un salto silenzioso.
- **Una `/` nella colonna `name` di una scheda non va preceduta da escape.** L'escape (`\/` per una barra, `\\` per una barra rovesciata) serve solo quando *fate riferimento* a quella scheda da una cella `parent_path`, `rel:<chiave>`, `source_ref` o `target_ref`, dove `/` è il separatore di percorso; anche lì una `/` senza escape viene letta come parte del nome quando nel percorso che compone non c'è alcuna scheda.

### Esportare

Cliccate su **Esporta**. Il filtro corrente determina il contenuto: con un filtro per tipo singolo, un foglio per quel tipo; senza filtro, un foglio per ogni tipo presente. In ogni caso la cartella di lavoro include `Relations` e `_Meta` e può essere reimportata senza perdere gli attributi specifici del tipo.

Potete anche scegliere **Esporta vista corrente** dal menu Esporta: un'istantanea piatta su un unico foglio che rispecchia ciò che è a schermo (solo le colonne visibili, nel loro ordine corrente, per le righe filtrate). È pensata per la condivisione e **non è adatta al reimport**. Se le colonne delle relazioni sono ancora in caricamento, l'esportazione le attende, quindi non possono mai risultare vuote.

Una cella Excel contiene al massimo 32.767 caratteri. Quando un valore è più lungo — una descrizione molto lunga, o una scheda con circa mille relazioni di uno stesso tipo — l'esportazione si interrompe e indica la scheda e la colonna invece di scrivere un file danneggiato.
