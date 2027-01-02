# Dettaglio card

Cliccando su qualsiasi card nell'inventario si apre la **vista dettagliata** dove è possibile visualizzare e modificare tutte le informazioni sul componente.

![Vista dettaglio card](../assets/img/it/04_dettaglio_scheda.png)

## Intestazione della card { #card-header }

La parte superiore della card mostra:

- **Icona e etichetta del tipo** — Indicatore del tipo di card con codice colore
- **Nome della card** — Modificabile in linea
- **Alias** — L'altro nome della card, mostrato sotto il titolo quando è impostato. La matita di modifica del titolo consente di cambiare nome e alias insieme. Gli alias sono considerati da ogni casella di ricerca, così una card si ritrova con il nome realmente usato nella vostra organizzazione.
- **Sottotipo** — Classificazione secondaria (se applicabile)
- **Chip di origine** — Mostrato quando la card non è stata creata nell'interfaccia web: **MCP** per una card creata da un assistente IA tramite il [server MCP](../admin/mcp.md), **API** per uno script o un'integrazione, **Estensione** per un'estensione installata, **Sistema** per un job in background. Passateci sopra il mouse per vedere chi ha creato la card e quando: la persona resta il creatore; il chip indica quale canale ha usato. Le card create nell'interfaccia web, e quelle create prima che Turbo EA registrasse il canale, non mostrano alcun chip.
- **Badge dello stato di approvazione** — Draft, Approved, Broken o Rejected
- **Pulsante suggerimento AI** — Cliccate per generare una descrizione con AI (visibile quando l'AI è abilitata per questo tipo di card e l'utente ha il permesso di modifica)
- **Anello della qualità dei dati** — Indicatore visivo della completezza delle informazioni (0-100%). Passate il cursore sopra per vedere le tre cose che aumenterebbero di più il punteggio, ciascuna con i punti che aggiungerebbe (ad esempio *Compila Criticità aziendale +12,5%*). Cliccate (oppure date il focus e premete Invio) per aprire il dettaglio completo in un pannello a destra della pagina che resta aperto mentre modificate: ogni elemento ancora da compilare, ordinato per quanto contribuisce, e un elenco **Già conteggiato** di ciò che è già presente. Ogni elemento ancora da compilare è un link: cliccandolo si apre la sezione in cui si compila **in modalità di modifica**, con quel campo a fuoco (oppure la finestra **Aggiungi relazione** per il tipo di relazione, l'editor dei tag o il modulo di aggiunta della scheda **Stakeholder**), mentre il pannello resta aperto. Senza il diritto di modificare quella parte della scheda, il link apre soltanto la sezione e la pagina scorre fino ad essa. Finché un campo obbligatorio è vuoto, il punteggio resta a 0%; il dettaglio indica quei campi e mostra quale sarebbe il punteggio senza di essi. Lo stesso vale per un attributo integrato — Descrizione, Ciclo di vita o Sottotipo — che l'amministratore ha reso obbligatorio per il tipo di card (vedi [Attributi integrati obbligatori](../admin/metamodel.md#required-built-in-attributes)), e per un ruolo stakeholder richiesto dal tipo di card finché nessuno lo ricopre sulla card, indicato ad esempio come *Stakeholder: Business Application Owner* (vedi [Ruoli stakeholder obbligatori](../admin/metamodel.md#required-stakeholder-roles)). Chiudete il pannello con il pulsante **Chiudi** nella sua intestazione; il browser ricorda se è aperto, quindi lo ritrovate sulla scheda successiva. In una finestra più stretta di 900 px si apre invece come cassetto, che si chiude quando seguite uno dei suoi link.

![Pannello con il dettaglio della qualità dei dati](../assets/img/it/63_scheda_qualita_dati_dettaglio.png)

Quando un amministratore attiva la [modalità TurboRPG](../admin/settings.md#turborpg-gamified-data-quality) (qualità dei dati gamificata), ogni salvataggio che aumenta il punteggio viene celebrato come un guadagno di salute in un gioco: un **+X%** luminoso lascia la sezione appena salvata, vola fino al punteggio e lo colpisce — l'anello lampeggia e si illumina, il suo riempimento cresce fino al nuovo punteggio e il numero conta in crescendo. Una volta scorsa l'intestazione, una sottile barra del punteggio fissata sotto la barra superiore mantiene il punteggio in vista e il guadagno atterra su di essa. Fate clic sul punteggio della barra — il chip con il chevron — per aprire lo stesso dettaglio dell'anello. Il raggiungimento della fascia verde (80%) e del 100% sono traguardi con una breve pioggia di coriandoli. Cancellare o rimuovere dati riproduce l'inverso attenuato: un **−X%** rosso vola via dal punteggio tornando alla sezione, e la barra si svuota e conta alla rovescia, senza lampi né coriandoli. Con la riduzione del movimento attiva nel sistema operativo nulla vola; vedete invece un **+X%** o **−X%** statico.
- **Menu azioni** — Archiviazione, eliminazione e azioni di approvazione. Include anche un'azione con un clic **Osserva questa scheda** (quando il tipo di scheda definisce un ruolo Osservatore) che consente a qualsiasi utente con permessi di lettura di seguire la scheda senza passare dalla scheda Stakeholder.

### Logo personalizzato

Le schede di un tipo che lo consente possono avere un proprio **logo** al posto
dell'icona generica del tipo: un'Applicazione per SAP, Kafka o Jira mostra
quindi il marchio del prodotto. I loghi riconoscibili rendono un inventario
molto più rapido da scorrere, soprattutto per chi lo consulta senza
mantenerlo.

Passa il puntatore sull'icona in alto a sinistra della scheda e fai clic per
**caricare**, **sostituire** o **rimuovere** l'immagine. L'icona del tipo non
scompare: si sposta come piccolo distintivo nell'angolo del logo, così resta
sempre chiaro a colpo d'occhio di che tipo di scheda si tratta.

- **Formati accettati** — PNG, JPEG, WebP o GIF, fino a 1 MB. Il formato SVG
  non è accettato perché può contenere script.
- **Dove compare** — nell'intestazione della scheda, nella colonna **Logo**
  facoltativa dell'[Inventario](inventory.md) e in qualsiasi portale web
  pubblicato basato su quel tipo di scheda.
- **Se non c'è un logo** — la scheda torna alla sua icona di tipo, come prima.

I loghi sono disponibili per i tipi di scheda che un amministratore ha
attivato; di serie sono Applicazione e Componente IT. Vedi
[Metamodello](../admin/metamodel.md).

Fai clic sul logo e scegli **Scegli un'icona di marca…** per attingere a un
insieme integrato di diverse migliaia di marchi: cerca il prodotto per nome e
selezionalo, non serve alcun file immagine. **Carica** consente invece di usare
un tuo file. Un assistente IA collegato via [MCP](../admin/mcp.md) può impostare
i logo allo stesso modo in blocco e, se un prodotto non è nell'insieme, recupera
il marchio da sé.

Lo stesso menu è disponibile dalla colonna **Logo** dell'[Inventario](inventory.md)
— passate il mouse su una cella del logo e fate clic —, così da poter applicare
i marchi a un panorama appena importato senza aprire ogni scheda. È una scheda
alla volta di proposito: il logo non viene offerto né al riempimento verso il
basso né alla modifica di massa.

### Workflow di approvazione { #approval-workflow }

Le card possono attraversare un ciclo di approvazione:

| Stato | Significato |
|-------|-------------|
| **Draft** | Stato predefinito, non ancora revisionato |
| **Approved** | Revisionato e accettato da un responsabile |
| **Broken** | Era approvato, ma è stato modificato da allora — necessita una nuova revisione |
| **Rejected** | Revisionato e rifiutato, necessita correzioni |

Quando una card approvata viene modificata, il suo stato cambia automaticamente in **Broken** per indicare che necessita una nuova revisione. L'archiviazione della card padre ha lo stesso effetto sulle card figlie approvate che vengono spostate nella gerarchia. Tutte le persone con un ruolo di stakeholder sulla card vengono avvisate — tranne chi ha effettuato la modifica — e il cambiamento viene registrato nella scheda **Cronologia** della card. Un'azione che interrompe più card, come una modifica di massa, invia a ciascuno un unico riepilogo anziché una notifica per card.

#### Cosa può bloccare l'approvazione { #what-can-block-approval }

Una card può essere approvata solo quando è sufficientemente completa per il suo tipo di card:

- Le **relazioni obbligatorie** e i **gruppi di tag obbligatori** devono essere sempre presenti. Una relazione pianificata soddisfa una relazione obbligatoria; una terminata solo su una scheda che ha essa stessa raggiunto il suo End of Life (vedi [Quando si applica una relazione](#when-a-relation-applies)).
- Se l'amministratore le ha attivate per il tipo di card (vedi [Requisiti di approvazione](../admin/metamodel.md#approval-requirements)), ogni **campo obbligatorio** deve essere compilato e il **punteggio di qualità dei dati** deve raggiungere una percentuale minima. Un attributo integrato che il tipo di card rende obbligatorio — Descrizione, Ciclo di vita o Sottotipo (vedi [Attributi integrati obbligatori](../admin/metamodel.md#required-built-in-attributes)) — conta come campo obbligatorio, e ogni ruolo stakeholder richiesto dal tipo di card deve essere ricoperto da qualcuno (vedi [Ruoli stakeholder obbligatori](../admin/metamodel.md#required-stakeholder-roles)).

Quando manca qualcosa, l'azione **Approva** nel menu dello stato di approvazione è disattivata e il menu elenca ciò che manca: una relazione, un gruppo di tag, un campo obbligatorio o un attributo integrato, un ruolo stakeholder obbligatorio, oppure di quanto il punteggio è sotto il minimo. Ogni voce vi porta dove si compila — il campo in modalità di modifica, la sezione Descrizione o Ciclo di vita, la scheda **Stakeholder**, la finestra **Aggiungi relazione**, l'editor dei tag o il dettaglio della qualità dei dati. Un sottotipo mancante si sceglie dal chip del sottotipo nell'intestazione della card. Quando tutto è a posto, **Approva** torna disponibile. **Rifiuta** e **Ripristina a bozza** non sono mai bloccati.

Quando il tipo di card ha un punteggio minimo e la card è al di sotto, il [dettaglio della qualità dei dati](#card-header) mostra una riga in più che indica cosa richiede l'approvazione e quanti punti mancano ancora (ad esempio *L'approvazione richiede 70% (mancano 12 punti)*).

Questi requisiti vengono verificati solo al momento dell'approvazione. Una card approvata resta approvata se il suo punteggio in seguito scende o se l'amministratore rende i requisiti più severi. Modificare una card approvata la porta comunque a **Interrotto**, come descritto sopra, e la card deve allora soddisfare i requisiti per essere approvata di nuovo.

## Scheda Dettaglio (Principale)

La scheda dettaglio è organizzata in **sezioni** che possono essere riordinate e configurate da un amministratore per ogni tipo di card (vedi [Editor layout card](../admin/metamodel.md#card-layout-editor)).

Una card aperta si mantiene aggiornata da sola: quando un altro utente, un'integrazione o un'automazione la modifica, la pagina mostra i nuovi valori in un attimo, senza aggiornare. Ciò riguarda i campi propri della card (comprese le date derivate dalle sue relazioni) e le sezioni **Relazioni**, **Gerarchia** e **Lignaggio**. Una sezione che state modificando resta intatta finché non salvate o annullate, poi si allinea. Le schede — Cronologia, Stakeholder, Commenti e le altre — mostrano ciò che c'era quando le avete aperte; tornate sulla scheda o aggiornate la pagina per vedere le modifiche successive. Quando una modifica di questo tipo cambia ciò che state guardando, un breve messaggio in fondo alla pagina indica che cosa è cambiato e, quando è possibile saperlo, chi l'ha modificato — ad esempio *Jane Doe ha aggiornato Ciclo di vita e Costi e proprietà*, *Ciclo di vita è stato aggiornato* o *Le relazioni di questa scheda sono state aggiornate* — e il suo pulsante **Mostra** apre la sezione modificata e vi scorre. Quando la pagina ha recuperato più modifiche in una volta (dopo che avete finito di modificare una sezione, siete tornati sulla scheda del browser o vi siete riconnessi), non nomina nessuno. Le vostre modifiche non la fanno mai comparire.

### Sezione Descrizione

- **Descrizione** — Descrizione in testo ricco del componente. Supporta la funzionalità di suggerimento AI per la generazione automatica
- **Campi descrizione aggiuntivi** — Un amministratore può assegnare qualsiasi campo proprio di un tipo di card alla sezione descrizione, che può quindi contenere campi ulteriori oltre alla descrizione stessa
- **Link** — Un indirizzo web (`http://` o `https://`) inserito nella descrizione, in qualsiasi campo di testo, in un commento o in un'attività diventa un link che si apre in una nuova scheda

### Sezione Ciclo di vita {: #lifecycle-section }

Il modello del ciclo di vita traccia un componente attraverso cinque fasi:

| Fase | Descrizione |
|------|-------------|
| **Plan** | In fase di valutazione, non ancora avviato |
| **Phase In** | In fase di implementazione o distribuzione |
| **Active** | Attualmente operativo |
| **Phase Out** | In fase di dismissione |
| **End of Life** | Non più in uso o supportato |

Ogni fase ha un **selettore di data** per registrare quando il componente è entrato o entrerà in quella fase. Una barra temporale visiva mostra la posizione del componente nel suo ciclo di vita.

Se una fase ha una data successiva a quella di una fase che dovrebbe seguirla — ad esempio **Phase Out** dopo **End of Life** — accanto a quella data compare un'icona di avviso, e lo stesso avviso è mostrato sotto il campo durante la modifica. È solo un'indicazione: le date possono comunque essere salvate così come sono state inserite.

Un'icona informativa accanto a ogni fase nella timeline spiega che cosa significa la fase: passaci sopra il cursore per leggere la definizione. Mostra una spiegazione predefinita, a meno che l'amministratore non l'abbia modificata per descrivere come la tua organizzazione usa la fase, o non l'abbia rimossa. La timeline, con le sue icone, resta visibile durante la modifica delle date. I testi si impostano in **Amministrazione → Metamodello → Fasi del ciclo di vita** (vedi [Fasi del ciclo di vita](../admin/metamodel.md#lifecycle-phases)).

**Date impostate automaticamente** — Un'estensione installata può mantenere aggiornate da sola alcune date del ciclo di vita di una scheda, ad esempio a partire dalle date delle relazioni della scheda. Una fase di questo tipo riporta un chip **Automatico** sulla linea temporale; passaci sopra il puntatore per vedere quale estensione la imposta. Durante la modifica della sezione, il campo data di quella fase è disattivato e si possono cambiare solo le altre fasi. I loro selettori di data sono tenuti in ordine con le date automatiche (lo dice un suggerimento sotto il campo) e, al salvataggio, Turbo EA può spostare una data che hai digitato perché resti in ordine con una automatica. Quando tutte le fasi sono impostate automaticamente, la sezione non ha il pulsante di modifica. Le stesse date non si possono modificare nemmeno da un'importazione da foglio di calcolo, dall'API REST o da un assistente IA: un'importazione le lascia invariate e indica quante ne ha saltate, gli altri vengono rifiutati con un messaggio che indica l'estensione. Il blocco dura solo finché l'estensione è abilitata e con licenza — vedi [Date del ciclo di vita impostate da un'estensione](../admin/extensions.md#lifecycle-dates-set-by-an-extension).

**Cicli di vita delle relazioni** — Quando alcune relazioni della card hanno date proprie (vedi [Quando si applica una relazione](#when-a-relation-applies)), la sezione Ciclo di vita termina con un blocco **Cicli di vita delle relazioni**. Le mette su un unico asse temporale insieme alla card stessa: la riga in alto, **Questa scheda**, disegna le fasi proprie della card, e sotto ogni relazione è una sottile barra di fasi a sé, raggruppata sotto il suo verbo come si legge da questa card (per esempio *è usata da*). Una linea tratteggiata **Oggi** attraversa ogni riga, così si vede a colpo d'occhio quali relazioni sono pianificate, quali in vigore e quali terminate — e se le relazioni della card sono allineate alle sue fasi. L'intestazione conta le relazioni in vigore, pianificate e terminate. Ogni riga nomina l'altra card (cliccando si apre) con lo stesso chip della sezione Relazioni, e un'icona di avviso quando la relazione è ancora in vigore dopo la **Fine vita** di questa card. Dove potete gestire le relazioni e il tipo di relazione traccia il ciclo di vita, l'orologio accanto a una riga ne modifica le date; una modifica fatta qui o nella sezione Relazioni compare subito in entrambe. Le relazioni terminate sono nascoste dietro **Mostra terminate**, e un elenco lungo mostra le prime otto righe con **Mostra tutte**. Una card senza relazioni con date non mostra questo blocco. Il blocco compare anche nel pannello laterale della card.

![Cicli di vita delle relazioni nella sezione Ciclo di vita di una card](../assets/img/it/106_scheda_cicli_vita_relazioni.png)

### Sezioni attributi personalizzati

A seconda del tipo di card, vedrete sezioni aggiuntive con **campi personalizzati** configurati nel metamodello. I tipi di campo includono:

- **Testo** — Input di testo libero
- **Testo multilinea** — Input di testo libero che preserva le interruzioni di riga, visualizzato come un'area di testo a crescita automatica
- **Numero** — Valore numerico
- **Costo** — Valore numerico visualizzato con la valuta configurata della piattaforma. I campi di costo sono mostrati agli utenti il cui ruolo possiede il permesso `costs.view` (elencato sotto **Costs** nell'editor dei ruoli) e agli stakeholder di una scheda quando il loro [ruolo di stakeholder](../admin/metamodel.md) lo consente. Tutti gli altri vedono *Limitato* al loro posto e non possono modificare il valore. Osservare una scheda non ne mostra i costi
- **Booleano** — Scelta da un elenco Sì / No, con **Nessuno** per svuotarlo; mostrato come etichetta verde *Sì* o blu *No*, — se non impostato
- **Data** — Selettore di data
- **URL** — Link cliccabile (validato per http/https/mailto)
- **Selezione singola** — Menu a tendina con opzioni predefinite
- **Selezione multipla** — Selezione multipla con visualizzazione a chip

Dove l'amministratore ha scritto un **testo di aiuto** per un campo, accanto alla sua etichetta compare un'icona informativa: passaci sopra il cursore (o raggiungila con la tastiera tramite il tasto Tab) per leggere che cosa significa il campo. Durante la modifica della sezione, la stessa icona è accanto al campo. Nell'Inventario, anche passare il cursore sull'intestazione di colonna del campo lo mostra.

I campi contrassegnati come **calcolati** mostrano un badge e non possono essere modificati manualmente — i loro valori sono calcolati da [formule definite dall'amministratore](../admin/calculations.md).

### Sezione Gerarchia

Per i tipi di card che supportano la gerarchia (es. Organization, Business Capability, Application):

- **Genitore** — Il genitore della card nella gerarchia (cliccate per navigare)
- **Figli** — Elenco delle card figlie (cliccate su qualsiasi per navigare)
- **Apri in una nuova scheda** — Genitore, figli e breadcrumb sono link: cliccate con il tasto centrale oppure con Ctrl/Cmd (o clic destro → *Apri in una nuova scheda*) per aprire quella card in una nuova scheda del browser lasciando questa dov'è
- **Raggruppa per sottotipo** — Quando una card ha molti figli di sottotipi diversi (ad esempio business unit, regioni e team sotto un'unica società), vengono raggruppati automaticamente in sezioni comprimibili per sottotipo, ciascuna con il proprio conteggio, con una sezione finale **Nessun sottotipo** per i figli non classificati. Il pulsante raggruppa/elenco accanto al conteggio dei **figli** passa dalla vista raggruppata all'elenco semplice.
- **Breadcrumb gerarchico** — Mostra il percorso completo dalla radice alla card corrente
- **Tipo di collegamento** — Quando un amministratore ha configurato i tipi di collegamento per questo tipo di card, ogni collegamento padre-figlio può essere etichettato — ad esempio una controllata *commerciale* e un'altra di *vendita*. L'etichetta appartiene alla card figlia: la card padre la mostra accanto a ogni figlia, e la card figlia accanto al proprio padre. Rimuovere una card o spostarla al livello superiore ne cancella l'etichetta, e la modifica viene registrata nella scheda **Cronologia**.

### Sezione Relazioni

Mostra tutte le connessioni con altre card, raggruppate per tipo di relazione. Per ogni relazione:

- **Nome della card correlata** — Cliccate per navigare alla card correlata. Cliccate con il tasto centrale o con Ctrl/Cmd (o clic destro → *Apri in una nuova scheda*) per aprirla invece in una nuova scheda del browser — lo stesso vale per l'elenco **+N nei sottoelementi**, per gli elenchi di Lineage e per la hover card di uno stakeholder
- **Tipo di relazione** — La natura della connessione (es. "utilizza", "funziona su", "dipende da")
- **Aggiungi relazione** — Cliccate su **+** per aprire la finestra di quella relazione. Elenca le carte corrispondenti mentre digitate (le corrispondenze migliori per prime, altre si caricano scorrendo) e nasconde quelle già collegate, con una didascalia che ne indica il numero. Cliccando una carta la collegate subito e compare come chip in alto: cliccate la **×** di un chip per annullare quell'aggiunta. La finestra resta aperta per aggiungerne quante volete e su smartphone si apre a schermo intero. Le relazioni senza una sezione propria si raggiungono dal pulsante **Aggiungi relazione** in fondo alla sezione. Quando il tipo collegato è gerarchico (capacità di business, organizzazione e simili), la finestra lo mostra come un albero indentato anziché come elenco alfabetico, così potete scegliere una sotto-capacità dal suo ramo. La ricerca mantiene visibili i genitori di ogni corrispondenza come contesto e le carte non selezionabili (già collegate, appena aggiunte o la carta stessa) restano al loro posto in grigio, così i livelli intorno restano leggibili. Quando il tipo di relazione traccia il ciclo di vita, un blocco ripiegato **Date della relazione** nella finestra permette di datare le relazioni che aggiungete: le date valgono per ogni card aggiunta da quel momento, e modificarle aggiorna le relazioni già aggiunte in quell'apertura (date vuote significano sempre in vigore).
- **Ordinamento** — Le carte collegate sono elencate in ordine alfabetico per nome
- **Rimuovi relazione** — Cliccate sull'icona di eliminazione per rimuovere una relazione
- **Raggruppa per sottotipo** — Quando una sezione di relazioni contiene molte card correlate, vengono raggruppate automaticamente in gruppi di sottotipo comprimibili (ciascuno con un conteggio), con un gruppo finale **Nessun sottotipo** per le card non classificate. Usate il pulsante di attivazione nell'intestazione della sezione per passare dalla vista raggruppata all'elenco semplice.
- **Card collegate ai sottoelementi** — Quando una card ha sottoelementi, ogni gruppo di relazioni mostra un chip **+N nei sottoelementi** che conta le card collegate più in basso nella gerarchia — per esempio le applicazioni associate alle sottocapacità di una capacità. Un clic apre un elenco di sola lettura in cui ogni riga indica il sottoelemento che detiene il collegamento (una card raggiunta tramite più sottoelementi compare una sola volta, con tutti elencati). Il conteggio include solo le card non già presenti nel gruppo soprastante. Per modificare un collegamento, aprite il sottoelemento che lo detiene. L'elenco è organizzato in sezioni di sottotipo comprimibili, così il sottotipo compare una volta per sezione anziché su ogni riga. All'interno di una sezione vengono prima le card la cui fase del ciclo di vita richiede attenzione (fine vita, poi dismissione) e la fase di ciascuna card è indicata da un pallino colorato accanto al nome: passateci sopra il mouse per leggerne il nome.

![Gruppi di relazioni con il chip dei sottoelementi](../assets/img/it/59_scheda_sottoelementi_chip.png)

![Card collegate tramite i sottoelementi, raggruppate per sottotipo](../assets/img/it/60_scheda_sottoelementi_relazioni.png)

#### Quando si applica una relazione {: #when-a-relation-applies }

Una relazione può avere un proprio **ciclo di vita**: le stesse cinque fasi di una scheda (Plan, Phase In, Active, Phase Out, End of Life). Serve per fatti validi solo per un periodo: un'applicazione globale usata da più organizzazioni, ciascuna da una data diversa, o un'organizzazione che smette di usare un'applicazione l'anno prossimo mentre altre continuano. Una relazione senza date è semplicemente in vigore, come lo era ogni relazione finora.

- **Impostare le date** — quando un amministratore ha attivato **Traccia il ciclo di vita** per il tipo di relazione (vedi [Tipi di relazione](../admin/metamodel.md#relation-types)), ogni riga di relazione riporta un'icona a **orologio** accanto al pulsante di rimozione, per chi può gestire le relazioni. L'icona è in grigio con contorno tratteggiato finché la relazione non ha date. Cliccate per aprire un campo data per fase; salvate per applicare, oppure usate **Cancella date** per rendere di nuovo la relazione sempre in vigore. Potete anche datare le relazioni mentre le aggiungete (il blocco **Date della relazione** della finestra di aggiunta) e dal popover della cella di relazione dell'inventario, che porta lo stesso orologio su ogni relazione. I campi avvisano — senza bloccare il salvataggio — quando una fase è datata dopo una che dovrebbe seguirla, esattamente come per il ciclo di vita della scheda.
- **Pianificata** — una relazione la cui data **Active** è ancora futura (o che ha una data Plan o Phase In ma non ancora Active) non è iniziata. La sua riga resta nell'elenco con un chip come *Pianificata · dal 1 mar 2027*.
- **Fino al** — una relazione in vigore la cui data **End of Life** è ancora futura mostra *Fino al …* con quella data.
- **Terminata** — quando arriva la data **End of Life**, la relazione è terminata. Le relazioni terminate restano registrate ma sono messe da parte: ogni gruppo offre **Mostra terminate (N)** per elencarle, con un chip *Terminata il …*.

Report, flag di orfana, dashboard, campi calcolati e il conteggio accanto al titolo della sezione contano solo le relazioni **in vigore oggi**. Fa eccezione la relazione obbligatoria: è soddisfatta da una relazione in vigore **o pianificata**, quindi una relazione pianificata non blocca l'approvazione e conta nel punteggio di qualità dei dati per quella relazione obbligatoria. Su una scheda che ha essa stessa raggiunto il suo End of Life, anche una relazione terminata soddisfa la relazione obbligatoria: la sua storia è il registro completo. Su una scheda ancora in uso, una relazione obbligatoria le cui relazioni sono tutte terminate viene segnalata come mancante — il gruppo lo indica. Nulla viene ricalcolato a mano: quando arriva la data di inizio o di fine di una relazione, le schede ai due estremi vengono aggiornate durante la notte, così come una scheda la cui data di End of Life arriva.

Le date di una relazione sono mostrate da qualunque fonte provengano — importazione LeanIX, trasferimento di workspace, API, assistente IA o estensione — anche se il tipo di relazione non offre l'orologio. Una coppia di schede ha una relazione per tipo di relazione, quindi una relazione ha un solo periodo: un'organizzazione che smette di usare un'applicazione e la adotta di nuovo più tardi non può essere rappresentata come due periodi sulla stessa relazione. Le modifiche alle date di una relazione compaiono nella scheda **Cronologia** di entrambe le schede, sotto la relazione a cui appartengono. Per vedere le relazioni con date di una card su un asse temporale, aprite la sua sezione **Ciclo di vita** (vedi [Sezione Ciclo di vita](#lifecycle-section)) oppure il [Report Ciclo di vita](reports.md#lifecycle-report), che elenca sotto ogni card le sue relazioni con date.

### Sezione Dipendenze

Una [Layered Dependency View](reports.md) della scheda e di tutto ciò che si trova a un passo di distanza, raggruppato nei quattro livelli architetturali. Maiusc-clic su una scheda per ricentrare la vista e percorrere il panorama senza lasciare la pagina.

L'icona **apri in una nuova scheda** nella barra degli strumenti apre il [report Dipendenze](reports.md) completo in una nuova scheda del browser, centrato sulla scheda su cui la vista è centrata in quel momento — quindi quella verso cui avete navigato, non necessariamente quella di partenza. Utile quando serve ciò che il report aggiunge attorno alla stessa immagine: il viaggio nel tempo, i segni di transizione, la vista tabellare e il salvataggio della vista come report.

### Sezione Tag

Applicate tag dai [gruppi di tag](../admin/tags.md) configurati. A seconda della modalità del gruppo, potete selezionare un tag (selezione singola) o più tag (selezione multipla).

### Scheda Risorse {: #resources-tab }

La scheda **Risorse** consolida tutti i materiali di supporto per una card:

- **Allegati file** — Caricate e gestite file (documenti, fogli di calcolo, presentazioni, file OpenDocument e Office legacy, immagini, archivi, messaggi Outlook ed e-mail, CSV, Markdown, JSON e XML — fino a 20 MB). Durante il caricamento, selezionate una **categoria documento** tra: Architettura, Sicurezza, Conformità, Operazioni, Note di riunione, Design o Altro. I file sono raggruppati per categoria. Usate l'icona di sostituzione accanto a un file per caricare una nuova versione al suo posto — la voce viene quindi datata e attribuita come un nuovo caricamento, e la versione precedente resta solo nella scheda Cronologia della card — e l'icona a matita per rinominarlo o cambiarne la categoria; l'estensione deve restare la stessa.
- **Link ai documenti** — Riferimenti a documenti basati su URL. Quando aggiungete un link, selezionate un **tipo di link** tra: Documentazione, Sicurezza, Conformità, Architettura, Operazioni, Supporto o Altro. I link sono raggruppati per tipo di link e l'icona cambia in base al tipo selezionato. Usate l'icona a matita accanto a un link per modificarne nome, URL o tipo di link; l'URL deve iniziare con `http://`, `https://` o `mailto:` e ogni modifica viene registrata nella scheda Cronologia della card.
- **Diagrammi** — Collegate [diagrammi](diagrams.it.md) esistenti a questa card. I diagrammi collegati vengono visualizzati come anteprime in miniatura che potete cliccare per aprire nell'editor di diagrammi. Usate il pulsante **Collega diagramma** per cercare e allegare un diagramma esistente, oppure cliccate sull'icona di scollegamento per rimuovere l'associazione.

#### Raggruppamento e ordinamento {: #resource-order }

Gli allegati file e i link ai documenti sono elencati sotto un'intestazione per ogni categoria o tipo di link, con accanto il numero di voci. I gruppi seguono l'ordine impostato da un amministratore nella [configurazione del metamodello](../admin/metamodel.md); le voci senza categoria o tipo vengono per ultime. Quando nessuna voce di una sezione ne ha, la sezione è un semplice elenco senza intestazioni.

Con due o più voci in una sezione, il menu **Ordina** sopra l'elenco ordina le voci all'interno di ogni gruppo per **Nome**, **Prima i più recenti** o **Prima i più vecchi**. Ogni sezione ha la propria impostazione, che il vostro browser ricorda per tutte le card. I link sono inizialmente ordinati per nome, i file con i più recenti per primi.

Sotto il nome, ogni link mostra il sito a cui punta, la data in cui è stato aggiunto e chi lo ha aggiunto. Ogni file mostra la dimensione, la data di caricamento e chi lo ha caricato.

#### Anteprima dei file {: #file-preview }

Cliccate sul nome di un file, o sull'icona a forma di occhio accanto, per vederlo senza scaricarlo. L'anteprima si apre in una finestra di dialogo con un pulsante **Scarica**:

- **Immagini** — PNG, JPEG, GIF, WebP e SVG.
- **PDF** — tutte le pagine in un'unica vista scorrevole, con ingrandimento, riduzione e **Adatta alla larghezza**. I PDF protetti da password non possono essere visualizzati in anteprima.
- **Testo** — TXT, Markdown, JSON e XML, mostrati così come sono scritti (il Markdown non viene interpretato; il JSON viene re-indentato). Di un file lungo viene mostrato solo il primo megabyte.
- **Fogli di calcolo** — CSV, XLSX, XLS e ODS come griglia di sola lettura, una scheda per foglio, limitata alle prime 1.000 righe e 100 colonne di ciascun foglio.

Ogni altro formato — Word, PowerPoint, testo OpenDocument, archivi, messaggi e-mail — non ha l'icona a forma di occhio, e cliccando sul suo nome viene scaricato. Un'anteprima richiede lo stesso permesso di un download, e il file non lascia mai Turbo EA: viene disegnato nel vostro browser.

### Sezione EOL

Mostrata per impostazione predefinita su Application e IT Component, e su qualsiasi altro tipo di card per cui l'amministratore l'ha [attivata](../admin/eol.md#fine-vita-su-altri-tipi-di-card). Se la card è collegata a un prodotto [endoflife.date](https://endoflife.date/) (tramite [Amministrazione EOL](../admin/eol.md)):

- **Nome del prodotto e versione** — un prodotto personalizzato è denominato con il suo titolo e contrassegnato come **Personalizzato**
- **Stato del supporto** — Con codice colore, con la stessa regola del report EOL: Supportato, In avvicinamento a EOL (entro sei mesi dalla data EOL o una volta terminato il supporto attivo), End of Life
- **Date chiave** — Data di rilascio, fine supporto attivo, data EOL, l'ultima versione e la sua data di rilascio
- **Note di rilascio** — un link alla pagina del prodotto su endoflife.date, oppure la **Pagina del fornitore** di un prodotto personalizzato

**Collega**, **Cambia** e **Scollega** compaiono solo se potete modificare la scheda. Gli utenti con il permesso **Gestire EOL** possono definire un [prodotto EOL personalizzato](../admin/eol.md) direttamente da questa sezione, tramite il link **Lo definisca come prodotto personalizzato…** sotto la ricerca del prodotto: il modulo si apre con il nome della scheda (o quanto avete digitato) come nome del prodotto, e al salvataggio la scheda viene collegata al nuovo prodotto. Dispongono inoltre di una scorciatoia a **Gestisci i prodotti personalizzati** nelle impostazioni e possono aggiungere un ciclo di rilascio mancante dall'elenco dei cicli. Gli altri utenti vedono un suggerimento a rivolgersi a un responsabile EOL quando endoflife.date non ha corrispondenze. I prodotti personalizzati altrove si comportano come i prodotti di endoflife.date.

## Scheda Commenti

![Sezione commenti della card](../assets/img/it/05_scheda_commenti.png)

- **Aggiungi commenti** — Lasciate note, domande o decisioni sul componente
- **Timestamp** — Visualizzate quando ogni commento è stato pubblicato e da chi. Un commento pubblicato da un assistente IA tramite il server MCP riporta un chip **MCP** accanto all'autore
- **Link** — Un indirizzo web in un commento è cliccabile e si apre in una nuova scheda
- **Elimina commenti** — Un commento può essere eliminato dal suo autore e da chiunque abbia il permesso di gestire i commenti, tramite il proprio ruolo o tramite un ruolo di stakeholder che lo concede sulla card. Il pulsante **Elimina** si trova a destra del commento e chiede conferma prima di rimuovere qualsiasi cosa. Eliminare un commento elimina anche le risposte sottostanti, chiunque le abbia scritte, e la conferma indica quante sono. L'eliminazione è definitiva: il commento, le sue risposte e le notifiche in-app che li citavano scompaiono (le email già inviate non possono essere richiamate), e la **Cronologia** della card registra solo che un commento è stato eliminato, non cosa diceva

## Scheda Todo

![Todo associati a una card](../assets/img/it/06_scheda_attivita.png)

- **Crea todo** — Aggiungete attività collegate a questa card specifica
- **Assegna** — Impostate un responsabile per ogni attività
- **Data di scadenza** — Impostate scadenze
- **Stato** — Alternate tra Aperto e Completato
- **Ricorrente** — Attivate **Ripeti** per far ripetere un todo secondo un calendario (ogni N giorni, settimane, mesi o anni); completandolo viene creata automaticamente la prossima occorrenza

## Scheda Stakeholder

![Stakeholder della card](../assets/img/it/07_scheda_stakeholder.png)

Gli stakeholder sono persone con un **ruolo** specifico su questa card. I ruoli disponibili dipendono dal tipo di card (configurati nel [metamodello](../admin/metamodel.md)). I ruoli comuni includono:

- **Application Owner** — Responsabile delle decisioni aziendali
- **Technical Owner** — Responsabile delle decisioni tecniche
- **Ruoli personalizzati** — Ruoli aggiuntivi definiti dal vostro amministratore

Le assegnazioni degli stakeholder influenzano i **permessi**: i permessi effettivi di un utente su una card sono la combinazione del suo ruolo a livello di applicazione e di qualsiasi ruolo di stakeholder che detiene su quella card.

Quando un ruolo ha un **colore** impostato nel metamodello, il suo gruppo ne viene contrassegnato, così da distinguere a colpo d'occhio un proprietario da un osservatore.

I ruoli compaiono nell'ordine impostato dal vostro amministratore per il tipo di scheda. I ruoli che non rendono nessuno responsabile della scheda, come **Osservatore**, vengono per ultimi sotto **Seguono questa scheda**: le persone elencate seguono la scheda e restano informate, ma non contano come responsabili né per la sua qualità dei dati.

Un ruolo richiesto dal tipo di card è contrassegnato da un asterisco rosso, come un campo obbligatorio. Finché nessuno lo ricopre, un chip **Obbligatorio** compare accanto a *Nessun … assegnato*: il banner di avviso della card nomina il ruolo, il suo punteggio di qualità dei dati resta allo 0% e potrebbe non essere approvabile finché qualcuno non viene assegnato (vedi [Ruoli stakeholder obbligatori](../admin/metamodel.md#required-stakeholder-roles)).

Dove un ruolo ha una **descrizione**, accanto al suo nome compare un'icona informativa: passaci sopra il cursore per leggere che cosa significa il ruolo. La descrizione compare anche sotto il nome del ruolo nel selettore dei ruoli quando aggiungi uno stakeholder.

### Ricerca e invito

Scegli uno stakeholder tramite l'**autocomplete ricercabile** — inizia a digitare e il menu a tendina filtra sia per nome che per e-mail (l'e-mail appare come riga secondaria, così due utenti con lo stesso nome possono essere distinti a colpo d'occhio).

Se l'e-mail che digiti non corrisponde a un utente esistente, alla fine del menu a tendina appare un'opzione **«Invita «email» come nuovo utente»**. Selezionandola si espande un mini-modulo inline proprio dentro il selettore — modifica facoltativamente il nome visualizzato e invia. Il nuovo utente riceve il **ruolo predefinito** impostato in [Utenti e ruoli](../admin/users.md#roles). Il nuovo utente viene invitato tramite l'e-mail di invito standard **e** assegnato al ruolo di stakeholder scelto sulla card in un'unica azione, così non devi mai lasciare la card per onboardare un collaboratore.

Il percorso di invito richiede il permesso **`users.invite`**, una forma delegata di `admin.users` che gli admin possono concedere a membri di fiducia. Una salvaguardia anti-escalation di privilegi impedisce ai non-admin di invitare utenti in qualsiasi altro ruolo: senza `admin.users`, un utente invitato può ricevere solo il ruolo predefinito, Member o Viewer.

## Scheda Cronologia

![Cronologia modifiche della card](../assets/img/it/08_scheda_cronologia.png)

Una modifica che non proviene dall'interfaccia web riporta un chip accanto al nome della persona: **MCP** quando un assistente IA l'ha effettuata tramite il [server MCP](../admin/mcp.md) per conto di quella persona, altrimenti **API**, **Estensione** o **Sistema**.

Una modifica effettuata da un'estensione quando qualcuno la usava — ad esempio premendo un pulsante in una pagina dell'estensione — può essere registrata a nome di quella persona, con il chip **Estensione** accanto. Le modifiche che un'estensione effettua da sola, come una sincronizzazione pianificata, mostrano **Sistema** come autore.

Mostra il **registro di audit completo** delle modifiche apportate alla card: **chi** ha effettuato la modifica, **quando** è stata fatta e **cosa** è stato modificato (valore precedente vs. nuovo valore). Questo consente la completa tracciabilità di tutte le modifiche nel tempo.

Tutto ciò che sposta la data **Modificato** della card compare qui: una modifica manuale, un'importazione da foglio di calcolo, una migrazione di piattaforma o una sincronizzazione ServiceNow, un cambio di tag, una modifica di massa, o uno spostamento gerarchico che ha trascinato questa card. La manutenzione di sistema non cambia né l'una né l'altra: il ricalcolo dei punteggi di qualità dei dati, la riesecuzione dei campi calcolati e il popolamento dei livelli gerarchici o degli identificativi delle card lasciano intatti la cronologia e la data **Modificato**.

## Scheda ADR

Ogni card dispone di una scheda **ADR** che elenca le [decisioni architetturali](delivery.md) collegate — la revisione corrente di ogni decisione, più l'eventuale revisione in fase di redazione — mostrando riferimento, titolo, vigenza (o lo stato, finché non è ancora firmata), tutte le card collegate e la data dell'ultima modifica. Fare clic su una riga per aprire la decisione; le revisioni precedenti sono raggiungibili da lì.

Se si è autorizzati a gestire i collegamenti ADR, la scheda offre anche **Collega ADR** per allegare una decisione esistente e **Crea ADR** per crearne una già collegata a questa card, oltre a un'azione di scollegamento su ogni riga. Sulle card prive di decisioni collegate la scheda resta nascosta a meno che non si disponga di tale autorizzazione, così gli utenti in sola lettura non vedono mai una scheda vuota.

Sotto l'elenco, **Menzionata in** elenca le decisioni e gli Statement of Architecture Work il cui testo menziona questa card, e quelli la cui discussione la menziona (contrassegnati *nella discussione*), con il riferimento o la revisione di ciascun documento e la sua vigenza o il suo stato. Una menzione non collega la card alla decisione; compare soltanto qui. L'elenco mostra solo i documenti che si possono aprire e viene omesso quando non ce ne sono. Vedere [Menzioni](grc.md#decision-mentions).

## Scheda Rischi (GRC abilitato, quando presente)

Quando il [modulo GRC](grc.md) è abilitato **e** la card ha almeno un rischio collegato, appare una scheda **Rischi** che elenca ogni rischio collegato alla card con un percorso a un clic verso il [Registro dei rischi](risks.md). La scheda viene nascosta automaticamente quando non ci sono rischi collegati, così le card senza attività GRC non si portano dietro una scheda vuota.

## Scheda Conformità (GRC abilitato, quando presente)

Quando il [modulo GRC](grc.md) è abilitato **e** la card ha almeno una rilevazione di conformità collegata, appare una scheda **Conformità** che elenca ogni rilevazione attualmente collegata alla card. Le stesse azioni Riconosci / Accetta / **Crea rischio** / **Apri rischio** della [griglia Conformità GRC](compliance.md) sono disponibili, così il proprietario della card può triagiare le proprie rilevazioni senza lasciare la card. Auto-nascosta quando non ci sono rilevazioni collegate.

## Scheda Flusso di processo (solo card Business Process)

Per le card **Business Process**, appare una scheda aggiuntiva **Flusso di processo** con un visualizzatore/editor di diagrammi BPMN integrato. Vedi [BPM](bpm.md) per i dettagli sulla gestione dei flussi di processo.

## Scheda PPM (solo card Iniziativa)

Quando il [modulo PPM](ppm.md) è attivato, le card **Iniziativa** mostrano una scheda **PPM** aggiuntiva come ultima scheda. Cliccando su questa scheda si accede alla vista dettagliata PPM dell'iniziativa, dove è possibile gestire report di stato, budget, rischi, attività e diagrammi di Gantt.

## Archiviazione

Le card possono essere **archiviate** (eliminate temporaneamente) tramite il menu azioni. Le card archiviate:

- Sono nascoste dalla vista predefinita dell'inventario (visibili solo con il filtro "Mostra archiviate")
- Vengono automaticamente **eliminate definitivamente dopo 30 giorni**
- Possono essere ripristinate prima della scadenza dei 30 giorni
