# Diagrammi

Il modulo **Diagrammi** consente di creare **diagrammi di architettura visivi** utilizzando un editor [DrawIO](https://www.drawio.com/) integrato -- completamente collegato all'inventario delle schede. Trascinate le schede sulla tela, collegatele con relazioni, scendete nelle gerarchie e ricolorate per qualsiasi attributo -- il diagramma resta sincronizzato con i dati EA.

![Galleria diagrammi](../assets/img/it/16_diagrammi.png)

## Galleria diagrammi

La galleria elenca ogni diagramma come una scheda compatta con miniatura, nome, autore e il numero di schede a cui fa riferimento. **Crea**, **Apri**, **Modifica dettagli**, organizza o **Elimina** qualsiasi diagramma. Eliminare un diagramma lo rimuove anche da ogni decisione a cui era allegato (vedi [Collegare i diagrammi alle decisioni](#linking-diagrams-to-decisions)).

### Trovare i diagrammi

- **Barra laterale dei filtri** — il pannello a sinistra restringe la galleria a **Tutti i diagrammi**, **Creati da me** o i tuoi **Preferiti**. Comprimila in una barra sottile con il chevron; su schermi piccoli il pulsante **Filtri** la apre come pannello a scomparsa.
- **Ricerca** — la casella di ricerca corrisponde al nome di un diagramma, al suo autore e ai nomi delle schede disegnate al suo interno, così puoi trovare un diagramma in base al suo contenuto.
- **Ordinamento** — per aggiornati di recente, creati di recente o nome.
- **Preferiti** — fai clic sulla stella di una scheda per aggiungerla ai tuoi preferiti personali; il filtro **Preferiti** li mostra tutti.

### Gruppi

Raggruppa i diagrammi correlati in **gruppi** — etichette condivise a livello di area di lavoro. Un diagramma può appartenere a più gruppi contemporaneamente. Nella vista a schede la galleria mostra ogni gruppo come intestazione comprimibile; gli elementi non assegnati compaiono in **Non raggruppati**.

- Usa **Gestisci gruppi** nella barra laterale per creare, rinominare, ricolorare o eliminare i gruppi.
- Usa **Aggiungi a gruppi…** dal menu di un diagramma per inserirlo in uno o più gruppi (puoi creare un nuovo gruppo al volo).
- La selezione di un gruppo nella barra laterale filtra la galleria solo su quel gruppo.


## L'editor di diagrammi

Aprire un diagramma avvia l'editor DrawIO a schermo intero in un iframe della stessa origine. La barra degli strumenti nativa di DrawIO è disponibile per forme, connettori, testo e layout -- ogni azione propria di Turbo EA è esposta tramite il menu contestuale del clic destro, il pulsante Sync della barra strumenti e il chevron sopra ogni scheda.

![Editor di diagrammi con schede colorate per criticità aziendale](../assets/img/it/99_editor_diagramma.png)

### Inserire schede

Usate la finestra **Inserisci schede** (dalla barra strumenti o dal menu contestuale) per aggiungere schede alla tela:

- I **chip di tipo con contatori in tempo reale** nella colonna sinistra filtrano i risultati.
- Cercate per nome nella colonna destra; ogni riga ha una casella di selezione. Restringete il filtro a un solo tipo gerarchico e la lista diventa un albero rientrato, così trovate una scheda dal suo ramo.
- Le schede selezionate compaiono come chip sopra la lista e restano selezionate mentre cambiate filtro o ricerca — rimuovetene una con la sua ×.
- **Seleziona tutti i visibili** seleziona tutto ciò che il filtro corrente lascia a schermo; **Inserisci selezionate** aggiunge le schede scelte alla tela in una griglia.

La stessa finestra si apre in modalità a selezione singola per **Cambia scheda collegata** e **Collega a scheda esistente**.

Nella notazione standard, ogni scheda sull'area di lavoro mostra la sua **icona del tipo di scheda** come un piccolo glifo bianco nell'angolo in alto a sinistra, accanto al colore del tipo — così il tipo di una scheda è indicato sia dall'icona sia dal colore. Questo corrisponde alle icone usate in tutta l'applicazione e migliora la leggibilità per gli utenti daltonici. L'icona compare sulle schede inserite d'ora in poi. Per aggiungere le icone alle schede già presenti su un diagramma più vecchio, fai clic su **Applica icone del tipo di scheda** nella barra degli strumenti dell'editor. Se una scheda possiede un proprio **logo**, viene mostrato quello, mantenendo l'icona del tipo di scheda come piccolo badge nell'angolo: la forma indica così sia il prodotto sia il tipo di scheda. I logo compaiono all'apertura del diagramma e si aggiornano quando uno viene sostituito; una scheda senza logo, e ogni scheda di un tipo per cui un amministratore ha disattivato i logo, viene disegnata esattamente come prima. Una casella **Logo delle schede** nello stesso menu li disattiva se preferisci un diagramma essenziale; è attiva per impostazione predefinita.

### Azioni del clic destro

- **Schede sincronizzate**: *Apri scheda*, *Cambia scheda collegata*, *Scollega scheda*, *Rimuovi dal diagramma*.
- **Forme semplici / celle non collegate**: *Collega a scheda esistente*, *Converti in scheda* (mantiene la geometria e trasforma la forma in una scheda in sospeso con la sua etichetta), *Converti in contenitore* (trasforma la forma in uno swimlane in cui annidare altre schede).

### Il menu di espansione

Ogni scheda sincronizzata porta un piccolo chevron. Un clic apre un menu con tre sezioni, ciascuna caricata in un unico round-trip:

- **Mostra dipendenze** -- vicini tramite relazioni uscenti o entranti, raggruppati per tipo di relazione con contatori. Ogni riga è una casella; confermate con **Inserisci (N)**.
- **Drill-Down** -- trasforma la scheda corrente in un contenitore swimlane con i suoi figli `parent_id` annidati. Scegliete quali figli includere o *Approfondisci tutti*.
- **Roll-Up** -- racchiude la scheda corrente e i fratelli selezionati (schede che condividono lo stesso `parent_id`) in un nuovo contenitore padre.

Le righe con contatore = 0 sono in grigio, e i vicini / figli già presenti sulla tela sono saltati automaticamente.

Una scheda espansa mostra un'icona `−` per comprimerla di nuovo. La compressione rimuove le schede espanse dalla tela, quindi Turbo EA chiede conferma se ne hai spostata o riformattata qualcuna; espandendo di nuovo tornano esattamente dove le avevi lasciate.

Una scheda o una relazione che rimuovi dalla tela mentre una scheda è espansa resta nascosta quando espandi di nuovo quella scheda, fino a quando non ricarichi la pagina. Una scheda che omette qualcosa in questo modo mostra un `!` arancione nell'angolo in alto a sinistra: fai clic per dimenticare ciò che hai rimosso, e la successiva espansione riporterà tutto.

### La gerarchia sulla tela

I contenitori corrispondono al `parent_id` di una scheda:

- **Trascinare una scheda dentro** un contenitore dello stesso tipo apre «Aggiungere «figlio» come figlio di «genitore»?». **Sì** mette in coda una modifica gerarchica; **No** riporta la scheda alla posizione precedente.
- **Trascinare una scheda fuori** da un contenitore richiede il distacco (impostare `parent_id = null`).
- I **rilasci tra tipi diversi** tornano silenziosamente alla posizione -- la gerarchia è limitata a schede dello stesso tipo.
- Tutti i movimenti confermati finiscono nel bucket **Modifiche gerarchiche** del pannello Sync con azioni *Applica* e *Scarta*.

### Rimuovere schede dal diagramma

Eliminare una scheda dalla tela è trattato come un gesto **puramente visivo** -- «Non voglio vederla qui». La scheda resta nell'inventario; i suoi archi di relazione connessi scompaiono silenziosamente con essa. Le frecce disegnate a mano che non sono relazioni EA registrate non vengono mai rimosse automaticamente. **L'archiviazione è compito della pagina Inventario**, non del diagramma.

### Cancellazione di archi

Rimuovere un arco che porta una relazione reale apre «Eliminare la relazione tra ORIGINE e DESTINAZIONE?»:

- **Sì** mette in coda l'eliminazione nel pannello Sync; **Sincronizza tutto** invia il `DELETE /relations/{id}` al backend.
- **No** ripristina l'arco al suo posto (stile ed estremità preservati).

### Prospettive di visualizzazione

Il menu a tendina **Colora per** nella barra strumenti ricolora le schede sulla tela:

- **Colori delle schede** (predefinito) -- ogni scheda usa il colore del proprio tipo.
- **Stato di approvazione** -- ricolora per `approvata` / `in attesa` / `rotta`.
- **Valori di campo** -- spuntate un campo a selezione singola sotto qualsiasi tipo di scheda presente sulla tela. **Più tipi di scheda possono portare una regola ciascuno nello stesso momento**: le Applicazioni per criticità *e* i Componenti IT per modello di hosting. Un tipo senza regola mantiene il colore che ha già, compreso un riempimento impostato a mano; diventa grigia solo una scheda la cui regola non trova alcun valore. Un secondo campo all'interno di uno stesso tipo sostituisce il primo, perché una scheda ha un solo riempimento.

Una legenda fluttuante in basso a sinistra mostra una scala per ogni regola attiva. Le regole di campo e lo **Stato di approvazione** sono alternative, non livelli: sceglierne una cancella l'altra. Togliendo ogni regola la tela torna ai colori delle schede. La scelta viene salvata col diagramma. La stessa legenda compare anche quando il diagramma è aperto in modalità di visualizzazione e sul suo link pubblicato o incorporato, così chi lo legge sa cosa significano i colori.

![Diagramma in modalità visualizzazione con la legenda dei colori](../assets/img/it/99b_diagramma_vista_legenda.png)

#### Mostra sulla scheda

Un secondo pulsante nella barra strumenti, **Mostra sulla scheda**, decide **cosa dice ogni forma**. Spuntate il **tipo di scheda**, il **sottotipo**, l'**alias** (mostrato come riga *Alias:*, solo sulle schede che ne hanno uno) o qualsiasi attributo dei tipi di scheda presenti sulla tela: ogni forma acquisirà piccole righe di dettaglio sotto il proprio nome. I campi sono elencati sotto il tipo di scheda a cui appartengono; un campo condiviso da più di questi tipi è raggruppato sotto **Comuni**. È un pulsante distinto da **Colora per**, così nessuna delle due liste costringe a scorrere l'altra. **Cancella tutto** toglie tutte le spunte in una volta.

Ogni selezione viene disegnata sulla forma, e la forma **cresce per contenerla**. Due righe entrano già in una scheda, quindi nulla si muove finché non ne spuntate una terza; da lì ogni scheda diventa un po' più alta per selezione e si riduce quando ne togliete una. Una scheda che avete ridimensionato a mano mantiene la vostra altezza: guadagna o restituisce soltanto lo spazio di una riga.

Queste righe vengono salvate col diagramma, così ogni lettore — anche chi apre un link pubblicato — vede le stesse forme. Le schede portate sulla tela da **Espandi** riportano le stesse righe di qualsiasi altra scheda e crescono allo stesso modo. Le schede disposte dentro un contenitore **Drill-Down** o **Roll-Up** mostrano ciò che entra nella loro cella: ingrandirle le farebbe sconfinare sulla riga sottostante. La barra del titolo del contenitore, invece, cresce per contenere le sue righe — e il contenuto scende con lei — così trasformare una scheda in contenitore non costa mai ciò che diceva.

Il pulsante **Crea diagramma** del [rapporto sulle dipendenze](reports.md) trasferisce le proprie impostazioni di visualizzazione, così un diagramma generato da un rapporto mostra esattamente le righe che il rapporto mostrava — tutte, comprese quelle per cui il rapporto stesso non aveva spazio.

### Come vengono disegnati gli archi di relazione

Ogni relazione di Turbo EA appare uguale sulla tela, comunque vi sia arrivata — disegnata a mano con il selettore di relazioni oppure richiamata dall'inventario con **+** / il menu di espansione:

- **Un'unica linea grigio scuro neutra**, non il colore della scheda all'altro capo. Un arco *è* una relazione; colorarlo per tipo di scheda ripete soltanto ciò che il nodo già dice.
- **Una punta di freccia sull'estremità di destinazione**, così la direzione si legge a colpo d'occhio senza leggere il verbo. Se richiami una relazione che punta *verso* la scheda espansa, la punta si sposta sull'altra estremità.
- **Il verbo si legge nel senso della freccia.** Poiché la punta indica la destinazione della relazione, l'etichetta completa sempre la frase *partenza → verbo → arrivo*. Un collegamento si legge quindi allo stesso modo da qualunque scheda tu sia partito: espandi un'Organizzazione e vedi *usa*; espandi una delle sue Applicazioni e le organizzazioni che compaiono mostrano ancora *usa*, con la freccia rivolta dall'altra parte.
- **Una linea tratteggiata** finché la relazione è ancora in sospeso; diventa continua una volta inviata all'inventario.

#### Fornitore e consumatore

Alcune relazioni portano una **direzione di flusso** — in primo luogo il collegamento tra un'Applicazione e un'Interfaccia, dove un'applicazione *fornisce* l'interfaccia e altre la *consumano*. Impostala nella finestra di dialogo della relazione mentre disegni il collegamento (o in seguito dalla sezione Relazioni della scheda), e la punta di freccia seguirà i dati anziché la relazione:

| Direzione di flusso | Punta di freccia |
|---|---|
| **Fornitore** (sorgente → destinazione) | punta all'Interfaccia |
| **Consumatore** (destinazione → sorgente) | punta all'Applicazione |
| **Bidirezionale** | punte a entrambe le estremità |

Corrisponde a ciò che la [Layered Dependency View](reports.md) disegna già, così diagramma e report delle dipendenze concordano. I collegamenti senza direzione di flusso impostata mantengono la freccia di direzione della relazione: l'informazione deve esistere nel modello prima che un diagramma possa mostrarla.

### Nascondere le etichette delle relazioni

Ogni arco di relazione porta il proprio verbo — *fornisce*, *consuma*, *supporta*. In un panorama denso diventa presto più rumore che informazione, perciò il menu **⋮** offre **Nascondi le etichette delle relazioni** (e **Mostra** per riportarle).

In un diagramma in [notazione ArchiMate](#archimate-notation) l'impostazione si applica alle relazioni che non sono disegnate come relazioni ArchiMate; quelle disegnate come tali non mostrano mai un verbo.

Riguarda solo la visualizzazione: la relazione in sé non viene toccata, quindi nascondere è reversibile. L'impostazione viene salvata con il diagramma, così il visualizzatore in sola lettura, qualsiasi diagramma pubblicato e le esportazioni PNG/SVG corrispondono a ciò che hai preparato. Gli archi disegnati in seguito seguono l'impostazione corrente. Gli archi di annotazione che hai etichettato tu restano intatti: sono interessati solo quelli di relazione di Turbo EA.

### Pannello Sync

Il pulsante **Sync** della barra strumenti apre il pannello laterale con tutto ciò che è in coda per la prossima sincronizzazione:

- **Nuove schede** -- forme convertite in schede in sospeso, pronte per essere inviate all'inventario.
- **Nuove relazioni** -- archi disegnati tra schede, pronti per essere creati nell'inventario.
- **Relazioni rimosse** -- archi di relazione cancellati dalla tela, in coda per `DELETE /relations/{id}`. *Mantieni in inventario* reinserisce l'arco.
- **Modifiche gerarchiche** -- spostamenti di trascinamento dentro / fuori dai contenitori confermati, in coda come aggiornamenti di `parent_id`.
- **Inventario modificato** -- modifiche apportate all'inventario dopo il salvataggio del diagramma, pronte per essere riportate sulla tela. Ogni riga offre l'azione corrispondente, e **Accetta tutto** risolve tutte le righe in una volta:
    - una scheda **rinominata** -- *Accetta aggiornamento* riscrive l'etichetta della cella;
    - una scheda **eliminata** o **archiviata** -- *Rimuovi dal diagramma* toglie la cella (e i suoi collegamenti) dalla tela;
    - una **relazione eliminata** -- *Rimuovi il collegamento dal diagramma* toglie il collegamento obsoleto dalla tela;
    - una relazione con **direzione del flusso** cambiata -- *Accetta aggiornamento* allinea la freccia all'inventario.

![Pannello di sincronizzazione dell'editor di diagrammi](../assets/img/it/99a_diagramma_sincronizzazione.png)

Turbo EA **controlla automaticamente le modifiche dell'inventario a ogni apertura di un diagramma** -- un badge blu sul pulsante Sync della barra strumenti conta le modifiche da rivedere. Nulla viene applicato senza la vostra conferma; il badge vi invita solo ad aprire il pannello. Il pulsante **Verifica aggiornamenti** nel pannello riesegue lo stesso controllo su richiesta.

Il pulsante Sync della barra strumenti mostra una pillola pulsante «N non sincronizzate» finché esiste lavoro in sospeso. Lasciare la scheda con modifiche non sincronizzate attiva un avviso del browser, e la tela viene salvata automaticamente nello storage locale ogni cinque secondi per poter essere ripristinata dopo un aggiornamento accidentale.

### Notazione ArchiMate® {: #archimate-notation }

Un diagramma può essere disegnato nella notazione **standard** di Turbo EA — le card colorate con icone e le frecce grigie descritte sopra — oppure in **notazione ArchiMate**, in cui le card sono disegnate come forme ArchiMate 4 e le relazioni come linee di relazione ArchiMate. La notazione appartiene a ciascun diagramma, quindi un team può tenere entrambi i tipi affiancati.

**Sceglierla.** La finestra **Nuovo diagramma** ha un elenco **Notazione** (**Standard** o **ArchiMate®**). Un nuovo diagramma parte in notazione standard a meno che non scegliate **ArchiMate®**, e la scelta viene salvata con il diagramma. Anche la [Layered Dependency View](reports.md#archimate-notation) può essere mostrata sullo schermo in notazione ArchiMate, dal suo menu **Opzioni di visualizzazione**.

**Cosa disegna un diagramma in notazione ArchiMate:**

- **Card come elementi ArchiMate.** Ogni card è disegnata come l'elemento a cui è mappato il suo tipo di card — o il suo sottotipo — nel [metamodello](../admin/metamodel.md#archimate-mapping): un'Applicazione come Componente applicativo, un'Organizzazione come Attore di business, un componente IT Hardware come Dispositivo e così via. Il nome della card, il suo collegamento all'inventario e le sue righe **Mostra sulla scheda** funzionano come su qualsiasi altra card.
- **Colori dei livelli.** Ogni forma è riempita con il colore del suo livello ArchiMate — i colori usati dalla libreria ArchiMate 4 di DrawIO, così una card corrisponde a una forma trascinata da quella libreria — qualunque sia il colore del tipo di card altrove in Turbo EA.
- **Relazioni come relazioni ArchiMate.** Una relazione il cui tipo è mappato viene disegnata come quella relazione, con la propria linea e punta di freccia (Servizio, Realizzazione, Assegnazione, Accesso, Flusso, Innesco, …), orientata nel verso in cui va la relazione ArchiMate. Una relazione il cui tipo è mappato su Flusso — Applicazione verso Interfaccia, per impostazione predefinita — è orientata nel verso indicato dalla sua direzione di flusso (provider o consumer), come nella notazione standard.
- **Nessun verbo sulle linee ArchiMate.** Una linea disegnata come relazione ArchiMate non mostra alcun verbo: è la linea stessa a dire che cos'è la relazione. Una linea che non è disegnata come relazione ArchiMate — di solito perché il suo tipo di relazione non ha una mappatura ArchiMate — mantiene la freccia standard e il suo verbo, e **Nascondi le etichette delle relazioni** continua a nasconderli.
- **Metà opacità per ciò che non è ancora sincronizzato.** Diverse forme e linee ArchiMate sono tratteggiate per definizione; una card o una relazione non ancora inviata all'inventario viene quindi disegnata a metà opacità anziché tratteggiata.
- **La libreria ArchiMate in DrawIO.** Anche il pannello delle forme di DrawIO apre la sua libreria ArchiMate 4, così potete trascinare elementi che non hanno un tipo di card in Turbo EA — una Giunzione, un Requisito — come semplici forme. Questo non modifica le librerie scelte per gli altri diagrammi.

**Convertire un diagramma esistente.** Aprite il menu **⋮** (**Altre azioni**) nell'editor e scegliete **Applica la notazione ArchiMate** — oppure, su un diagramma ArchiMate, **Applica la notazione standard**. Una finestra indica cosa cambierà; non succede nulla finché non fate clic su **Applica**. Turbo EA carica prima dall'inventario le card e le relazioni presenti nell'area di lavoro; se il caricamento fallisce, lo segnala e non modifica nulla. Poi, in un solo passaggio:

- **Verso la notazione ArchiMate**, ogni card il cui tipo di card (o sottotipo) ha un elemento viene ridisegnata come quell'elemento. Un **colore di riempimento scelto a mano su quelle card viene sostituito** dal colore del livello e i **loghi delle card vengono rimossi**. Le linee di relazione il cui tipo ha una relazione vengono ridisegnate come quella relazione e perdono il verbo.
- **Verso la notazione standard**, ogni card disegnata come elemento ArchiMate torna a essere una card standard con il colore e l'icona del suo tipo di card — di nuovo sostituendo un riempimento scelto a mano — e i loghi delle card tornano se il diagramma li mostra. Le linee di relazione tornano frecce standard e i loro verbi riappaiono, a meno che il diagramma non nasconda le etichette delle relazioni.
- **Lasciati invariati:** i contenitori (mantengono il loro aspetto; le card al loro interno vengono convertite), le forme non collegate a una card, le card che avete trasformato in un'altra forma (un'ellisse, una nuvola, …), le posizioni e le dimensioni delle card, la dimensione e lo stile del testo, il percorso e i punti intermedi delle linee, le linee di relazione il cui tipo non ha una relazione ArchiMate (comprese le punte di freccia o i tratteggi che avete impostato; solo il loro verbo segue l'impostazione delle etichette del diagramma), le card il cui tipo è stato nascosto da un amministratore e — quando si applica o si aggiorna la notazione ArchiMate — le linee il cui tipo è nascosto. Restano esattamente come sono, e il messaggio indica quante card e linee sono state lasciate invariate.

Il ridisegno è **un unico passaggio di annullamento**: un solo Ctrl+Z (Cmd+Z su Mac) riporta ogni forma e linea com'era. Per riportare il diagramma all'altra notazione, eseguite l'azione opposta dallo stesso menu. Un messaggio indica quante card e quante linee di relazione sono state ridisegnate. Salvate il diagramma per conservare la modifica.

**Aggiornare un diagramma ArchiMate.** In un diagramma ArchiMate lo stesso menu offre anche **Aggiorna forme e linee ArchiMate**. Ridisegna card e linee di relazione secondo la mappatura attuale, in un unico passaggio di annullamento come la conversione: le card e le linee già conformi restano esattamente come sono, una card il cui tipo ha perso il suo elemento torna a essere una card standard e una linea il cui tipo di relazione ha perso la sua relazione torna a essere una freccia standard con il suo verbo. Come per la conversione, un riempimento scelto a mano su una card ArchiMate viene sostituito; tutto ciò che la notazione non disegna viene conservato.

**Limiti:**

- I loghi delle card e le icone del tipo di card non sono mostrati sulle forme ArchiMate — la forma dice che genere di cosa è — quindi **Applica icone del tipo di scheda** non è disponibile in un diagramma ArchiMate (il menu ne indica il motivo sotto la voce).
- Un tipo di card (o di relazione) senza mappatura ArchiMate mantiene la forma (o la freccia) standard in un diagramma ArchiMate. Un amministratore può mapparlo nel metamodello.
- Cambiare in seguito una mappatura o il colore di un tipo di card non ridipinge i diagrammi già disegnati. Eseguite **Aggiorna forme e linee ArchiMate** per aggiornare un diagramma ArchiMate alla mappatura.
- La [Layered Dependency View](reports.md#dependencies-report) e i report restano nella notazione propria di Turbo EA. Un diagramma creato dalla vista con il suo pulsante **Crea diagramma** può essere creato in entrambe le notazioni.

ArchiMate® è un marchio registrato di The Open Group.

### Cronologia delle versioni {: #version-history }

Ogni salvataggio che modifica la tela viene conservato come versione del diagramma: l'intero file, tutte le pagine, insieme alla vista a colori, ai campi mostrati sulle schede e alla notazione. Vengono conservate le **ultime 20 versioni**; quando un salvataggio ne crea una 21ª, la più vecchia viene eliminata. Modificare solo il nome, la descrizione o le schede collegate non crea una versione. Non la crea neppure modificare solo la vista a colori o i campi mostrati sulle schede, ma quello stato non va perso: il salvataggio o il ripristino successivo lo conserva prima come versione a sé, senza nome accanto. Anche i salvataggi effettuati da un assistente IA tramite il [server MCP](../admin/mcp.md) sono versioni e mostrano un chip **MCP**.

Aprila da **Cronologia delle versioni** nel menu **Altre azioni** (⋮) dell'editor, oppure dal pulsante **Cronologia delle versioni** nella barra degli strumenti della modalità visualizzazione del diagramma. Ogni versione mostra quando e da chi è stata salvata, quante pagine ha, e un indicatore per la versione **Attuale** (nessuno finché il diagramma contiene una modifica che non è ancora una versione, come una nuova vista a colori), per un ripristino (**Ripristinata dalla versione N**) e, per un diagramma disegnato prima che esistesse la cronologia delle versioni, la tela com'era allora (**Prima della cronologia delle versioni**).

![Cronologia delle versioni di un diagramma](../assets/img/en/99c_diagram_version_history.png)

- **Anteprima** apre la versione in sola lettura nello stesso visualizzatore della modalità visualizzazione. Usa i controlli di pagina in basso per spostarti tra le sue pagine.
- **Ripristina** rimette la versione al suo posto, con tutte le pagine, dopo la conferma. La tela che avevi non va persa: resta nell'elenco e il ripristino viene registrato come nuova versione, quindi può essere annullato ripristinando la versione precedente. Nome, descrizione, schede collegate e impostazioni di condivisione del diagramma non cambiano.

Quando ripristini dall'editor, questo si ricarica con il file ripristinato. Le modifiche non salvate nell'editor vengono scartate; la conferma ti avvisa se ce ne sono.

La cronologia delle versioni richiede il permesso di modificare i diagrammi (`diagrams.manage`). Un diagramma eliminato porta con sé le sue versioni, e le versioni non fanno parte di un [trasferimento dell'area di lavoro](../admin/workspace-transfer.md).

### Collegare diagrammi alle schede

I diagrammi possono essere collegati a **qualsiasi scheda** dalla scheda **Risorse** della scheda stessa (vedi [Dettaglio scheda](card-details.it.md#scheda-risorse)). Quando un diagramma è collegato a una scheda **Iniziativa**, appare anche nel modulo [EA Delivery](delivery.md) accanto ai documenti SoAW.

### Collegare i diagrammi alle decisioni {: #linking-diagrams-to-decisions }

Un diagramma può anche essere allegato a una decisione architetturale, dalla sezione **Diagrammi** dell'editor della decisione (vedi [Diagrammi in una decisione](grc.md#decision-diagrams)). La decisione mostra il diagramma com'è adesso, quindi modificare il diagramma cambia ciò che la decisione mostra, anche in una decisione firmata; eliminare il diagramma lo rimuove da ogni decisione a cui era allegato.

## Condividere un diagramma fuori da Turbo EA

Un diagramma può essere pubblicato come **collegamento in sola lettura che si apre senza accedere**, così da poter essere incorporato in una pagina wiki come Confluence.

Apri il menu **⋮** del diagramma nella galleria e scegli **Condividi / incorpora…**. La pubblicazione richiede il permesso *Pubblicare diagrammi*, distinto da quello per modificarli: un amministratore lo concede deliberatamente.

La finestra offre due scelte e due stringhe da copiare:

- **Chiunque abbia il collegamento** — nessun accesso richiesto. Tratta il collegamento come una password: chiunque lo riceva può vedere il diagramma.
- **Solo chi effettua l'accesso** — i visitatori si autenticano con il tuo provider di identità, eventualmente limitato a domini email specifici. Non viene creato alcun account Turbo EA per loro. All'interno di un'incorporazione, l'accesso si apre in una piccola finestra pop-up e Turbo EA deve essere servito tramite HTTPS perché la sessione venga mantenuta nel frame; i visitatori accedono una volta per ogni sito in cui il diagramma è incorporato.

La pagina pubblicata mostra solo l'immagine. È possibile spostarla e ingrandirla, ma non si accede ai dettagli delle schede, e gli identificatori delle schede dietro le forme vengono rimossi prima che il diagramma lasci il server. Annullare la pubblicazione ha effetto immediato, anche per chi lo sta guardando. Ripubblicandolo in seguito si ottiene lo stesso collegamento, quindi gli URL già incollati continuano a funzionare.

!!! warning "L'incorporamento richiede un passaggio dell'amministratore"
    Per sicurezza, nessun altro sito web può inserire Turbo EA in un frame senza l'autorizzazione di un amministratore. Imposta `TURBO_EA_EMBED_ALLOWED_ORIGINS` in `.env` con i siti autorizzati a incorporare i diagrammi e riavvia lo stack:

    ```dotenv
    TURBO_EA_EMBED_ALLOWED_ORIGINS=https://tuaazienda.atlassian.net
    ```

    Fino ad allora i collegamenti pubblicati funzionano comunque se aperti direttamente: semplicemente non possono essere incorporati da un altro sito.

### Incorporare in Confluence

1. Pubblica il diagramma e copia il **codice di incorporamento** dalla finestra di condivisione.
2. Chiedi a un amministratore di aggiungere l'URL di base del tuo Confluence a `TURBO_EA_EMBED_ALLOWED_ORIGINS`.
3. In Confluence inserisci una macro **HTML** (oppure *Iframe* / *HTML include*, a seconda di ciò che la tua istanza consente) e incolla il codice.

Se il tuo Confluence non consente le macro HTML, incolla invece il **collegamento** semplice: apre la stessa vista in una nuova scheda.

!!! note "Accesso all'interno di un'incorporazione"
    Un diagramma pubblicato per *Solo chi effettua l'accesso* mostra un pulsante **Accedi** all'interno dell'incorporazione. Apre il tuo provider di identità in una piccola finestra pop-up e il diagramma compare appena quella finestra si chiude. Tre cose possono ostacolarlo: Turbo EA deve essere servito tramite **HTTPS** (i browser conservano la sessione tra siti di cui un'incorporazione ha bisogno solo su un'origine sicura); la pagina ospitante deve consentire i pop-up dai suoi frame (un frame in sandbox senza `allow-popups` blocca sia il pop-up sia il link di riserva); e in Safari usa il link **Apri il diagramma in una nuova scheda** offerto dalla schermata di accesso. A parte questo, Chrome rifiuta di caricare un'incorporazione da un indirizzo di rete privata (un IP o un nome host interno) in una pagina pubblica come Confluence Cloud: pubblica l'istanza su un nome host HTTPS pubblico, oppure incorporala da un wiki della stessa rete.
