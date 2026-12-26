# Dashboard

La Dashboard è la prima schermata visualizzata dopo il login. Fornisce una **panoramica rapida** dell'intero stato dell'enterprise architecture.

![Dashboard - Vista superiore](../assets/img/it/01_dashboard.png)

## Barra di navigazione superiore

Nella parte superiore dello schermo si trova la **barra di navigazione principale** con i seguenti elementi:

- **Turbo EA** (logo): Cliccate per tornare alla Dashboard da qualsiasi sezione
- **Dashboard**: Panoramica dello stato dell'architettura
- **Inventario**: Elenco completo di tutte le card
- **Report**: Report visivi e analitici
- **BPM**: Business Process Management (se abilitato)
- **Diagrammi**: Editor visivo di diagrammi architetturali
- **EA Delivery**: Gestione delle iniziative architetturali
- **Todo**: Attività in sospeso e sondaggi assegnati
- **Cerca card**: Barra di ricerca rapida con autocompletamento
- **+ Crea**: Pulsante per creare rapidamente nuove card
- **Campanella delle notifiche**: Avvisi di sistema e [notifiche](notifications.md)
- **Icona profilo**: Selezione della lingua, cambio tema, preferenze di notifica e accesso all'amministrazione
- **Sostieni**: Un pulsante viola-rosa accanto al numero di versione nel menu del profilo apre una finestra che spiega perché le sponsorizzazioni sono importanti, con un collegamento al blog e opzioni una tantum o mensili tramite GitHub Sponsors

## Dashboard e widget

La home page è composta da **dashboard**, mostrate come schede in cima alla pagina. Turbo EA ne include tre:

| Dashboard | Che cosa mostra |
|-----------|-----------------|
| **Panoramica** | Lo stato dell'intero panorama: tile KPI, grafici, i tipi di card da esplorare e le ultime attività |
| **Il mio spazio** | Tutto ciò che ti è assegnato: preferiti, ruoli, attività, sondaggi, le tue modifiche recenti (vedi [Scheda «Spazio di lavoro»](#workspace-tab)) |
| **Amministrazione** | Attività degli utenti, copertura degli stakeholder, approvazioni in attesa e directory degli stakeholder (vedi [Scheda «Amministrazione»](#admin-tab-stakeholder-directory)) |

Ogni dashboard è una griglia di **widget**. Vedi solo i widget consentiti dal tuo ruolo — i widget della Panoramica richiedono il permesso `reports.ea_dashboard`, quelli di Amministrazione `admin.users` — e una scheda scompare quando nessuno dei suoi widget è visibile per te. Gli amministratori possono modificare le dashboard integrate e aggiungerne di proprie (vedi [Personalizzare le dashboard](#customizing-dashboards)).

Fai clic sull'icona della **puntina** di una scheda per renderla la dashboard che si apre all'avvio di Turbo EA.

## Tile KPI

La riga di tile in cima alla dashboard Panoramica mostra i dati principali del panorama:

- **Card totali**: numero di tutti i componenti registrati nella piattaforma
- **Qualità media dei dati**: la completezza media di tutte le card — fai clic per aprire il [report Qualità dei dati](reports.md)
- **Approvate** e **Broken**: quante card hanno ciascuno stato di approvazione

Ogni tile mostra una **freccia di tendenza** che confronta il valore di oggi con quello all'inizio della finestra di confronto — 30 giorni, o meno finché lo storico è in raccolta. La didascalia sotto i tile indica la finestra effettivamente usata. Gli snapshot vengono eseguiti ogni giorno alle 02:00 UTC. Le tendenze descrivono l'intero panorama, perciò sono mostrate solo agli utenti che possono leggere ogni card; un utente il cui ruolo nasconde alcune card vede il valore senza la freccia.

![Dashboard - Vista inferiore con grafici](../assets/img/it/02_dashboard_inferiore.png)

## Grafici ed elenchi

Sotto i tile, la dashboard Panoramica mostra:

- **Card per tipo**: la proporzione di ogni tipo di card nel tuo panorama
- **Stato di approvazione**: quante card sono approvate, in sospeso, broken o rifiutate
- **Distribuzione della completezza**: quante card rientrano in ciascuna fascia di qualità dei dati
- **Panoramica del ciclo di vita**: quante card si trovano in ciascuna fase del ciclo di vita
- **Esplora per tipo**: ogni tipo di card con il suo conteggio — fai clic su uno per aprire l'[Inventario](inventory.md) pre-filtrato su quel tipo
- **Attività recente**: un feed delle ultime modifiche — chi ha modificato cosa e quando
- **Classifica della qualità dei dati**: le persone che mantengono complete le proprie card (vedi sotto)
- **Qualità dei dati per tipo di scheda**: un radar della qualità media dei dati di ciascun tipo di scheda, per far emergere i tipi più deboli
- **Applicazioni per modello TIME**: una ciambella delle applicazioni per classificazione TIME (Tolerate, Invest, Migrate, Eliminate) — clicca su una fetta per aprire quelle applicazioni nell'Inventario

Gli ultimi due sono arrivati con la versione 2.232.0. Un'installazione esistente mantiene la panoramica che ha: aggiungili da **Aggiungi widget** oppure usa **Ripristina valori predefiniti** (vedi [Gestire le dashboard](#managing-dashboards)). Applicazioni per modello TIME viene omesso se il tipo di scheda Applicazione o il suo campo Modello TIME non esiste più.

**Attività recente** elenca anche ciò che accade a decisioni e Statement of Architecture Work — una decisione creata o collegata a una card, firme richieste, firmate, ritirate o rifiutate, un commento pubblicato — ai lettori che possono aprirli: gli eventi delle decisioni richiedono `adr.view` e quelli dei SoAW `soaw.view`. Gli eventi di revisione sono conservati a partire dalla versione 2.200.0; quelli precedenti non sono mai stati memorizzati.

Sono elencate anche le modifiche ai [diagrammi](diagrams.md) a disegno libero — creati, aggiornati o eliminati — e un clic apre il diagramma (un diagramma eliminato viene nominato senza collegamento). Sono mostrate solo ai lettori che possono visualizzare i diagrammi (`diagrams.view`).

Facendo clic su una barra o su una fetta di un grafico si apre ciò che c'è dietro: l'[Inventario](inventory.md) filtrato su quelle card per un tipo di card o uno stato di approvazione, il report Ciclo di vita per una fase del ciclo di vita, il report Qualità dei dati per una fascia di completezza.

### Classifica della qualità dei dati

La **Classifica della qualità dei dati** ordina le persone che hanno un ruolo di stakeholder sulle card. Per impostazione predefinita le ordina per **qualità dei dati media** delle loro card; passa a **numero di card** per vedere chi ne gestisce di più. Ogni riga mostra la posizione della persona, il suo nome, una barra del colore della fascia di qualità dei dati della sua media, la media e quante card gestisce. Le persone con lo stesso valore condividono la posizione.

Una persona compare quando gestisce un **numero minimo di card** (tre per impostazione predefinita), così una sola card perfetta non porta in cima alla classifica. Una card conta una volta per persona, a prescindere da quanti ruoli abbia su di essa, e contano solo le card attive. Per impostazione predefinita contano solo i ruoli rilevanti per la qualità dei dati: un ruolo passivo come *Observer* non vale mai un posto; le impostazioni del widget permettono di limitarla ad alcuni tipi di card o ruoli, oppure di contare tutti i ruoli. Gli utenti disattivati non compaiono mai. La classifica è calcolata per te: una card che non hai il permesso di vedere non aggiunge nulla al conteggio di nessuno né ne modifica la media, quindi due lettori con permessi diversi possono vedere cifre diverse. Vengono mostrati solo i nomi, mai gli indirizzi e-mail.

La classifica richiede il permesso `reports.ea_dashboard`, come il resto della dashboard Panoramica, e una dashboard può contenerne più di una, per esempio una per tipo di card.

![Dashboard - Classifica della qualità dei dati](../assets/img/it/04_dashboard_classifica_qualita.png)

## Scheda «Spazio di lavoro» { #workspace-tab }

La dashboard **Il mio spazio** riunisce tutto ciò che ti è assegnato: preferiti, report salvati, attività, sondaggi in sospeso, le card che hai creato, l'attività recente sulle tue card e la sezione **Card in cui ho un ruolo**. Ognuno di questi elementi è un widget, quindi un amministratore può riorganizzarli o collocarli in un'altra dashboard.

Quest'ultima sezione raggruppa le card in base al ruolo di stakeholder che ricopri (Application Owner, Business Owner, ecc.) ed elenca le card sotto ciascun ruolo. Se il tuo ruolo concede il permesso `stakeholders.view` (ruoli admin, member e viewer per impostazione predefinita), una piccola icona di **ricerca persona** accanto al titolo della sezione ti permette di puntarla su **qualcun altro**: scegli un utente dall'autocompletamento e la sezione si ricarica con i ruoli e le card di quell'utente. Il titolo diventa «Ruoli ricoperti da {name}». Fai clic sulla piccola icona di chiusura per tornare ai tuoi ruoli. Utile per rispondere a «di cosa è responsabile questa persona?» con un clic.

### Viste dell'inventario

Il widget **Viste dell'inventario** elenca in una dashboard le tue [viste dell'inventario](inventory.md) salvate. Non è presente in nessuna dashboard integrata: aggiungilo dal pannello **Aggiungi widget** (vedi [Aggiungere e ripristinare i widget](#aggiungere-e-ripristinare-i-widget)), dove si trova insieme ai widget di **Il mio spazio**.

Mostra fino a sei viste, le più recenti per prime. Ogni riga riporta l'icona del tipo di card della vista, il suo nome e, su una seconda riga, il suo tipo di card — oppure, per una [vista di query](inventory.md#query-views), il suo percorso seguito dal numero delle sue condizioni. Un cubo contrassegna una vista di query, o un robot quando l'ha creata un assistente IA, e un'icona a globo o a gruppo contrassegna una vista pubblica o condivisa. Fai clic su una riga per aprire la vista nell'inventario; **Vedi tutto** apre l'inventario.

![Widget Viste dell'inventario](../assets/img/it/04b_dashboard_viste_inventario.png)

Il suo pulsante a forma di ingranaggio imposta **Viste da elencare** — **Tutte le viste che posso aprire**, **Le mie viste** o **Viste condivise con me** — e un interruttore **Solo viste di query**, con un'anteprima in tempo reale del risultato. Una dashboard può contenere il widget più di una volta, per esempio **Le mie viste** accanto a **Viste condivise con me**. Un ruolo che non può aprire le viste salvate vede un breve messaggio al posto dell'elenco.

## Scheda «Amministrazione» — Directory degli stakeholder { #admin-tab-stakeholder-directory }

La dashboard **Amministrazione** è mostrata ai ruoli con `admin.users`. Oltre ai suoi tile KPI (utenti attivi, card senza stakeholder, attività scadute, approvazioni bloccate, qualità complessiva) e alle sue liste (principali collaboratori, copertura degli stakeholder, utenti inattivi, pipeline di approvazione, attività di sistema, attività non assegnate), si chiude con un widget **Directory degli stakeholder**. Elenca ogni tipo di card che ha almeno uno stakeholder, con il numero di titolari distinti. Espandi un tipo di card per vederne i ruoli e, all'interno di ciascun ruolo, gli utenti che lo ricoprono insieme al numero di card che coprono. Fai clic sul chip di un utente per espandere in linea il suo elenco di card — ogni nome di card è a sua volta un link alla pagina di dettaglio della card. L'intero albero (tipo di card → ruolo → utente → card) arriva in un'unica richiesta, quindi la navigazione è istantanea. Gli **Utenti attivi** e gli **Utenti inattivi** si basano sullo stesso momento di **Ultimo accesso** in Utenti e ruoli: l'ultimo accesso di un utente o l'ultimo utilizzo di una sessione attiva.

Un **filtro per nome** in cima al widget restringe l'albero agli utenti il cui nome o e-mail corrisponde a quanto digitato; i tipi di card corrispondenti si espandono automaticamente così le corrispondenze sono visibili senza un clic in più. Usalo per rispondere a «dove compare Alice nell'organizzazione?» in un secondo.

Oltre alla directory, un piccolo **popover al passaggio del mouse** si apre quando il cursore si ferma sul nome di uno stakeholder altrove nell'app — nella scheda Stakeholder di una card, sul responsabile di un rischio nel Registro dei rischi o nella pagina di dettaglio del rischio — e mostra il portafoglio completo di quell'utente raggruppato per ruolo. Fai clic su una card nel popover per aprirla. Il popover recupera i dati una sola volta per utente e per sessione.

## Personalizzare le dashboard { #customizing-dashboards }

Gli utenti il cui ruolo concede `admin.dashboards` (**Gestisci le dashboard della home page** — il ruolo Admin per impostazione predefinita) possono modificare ogni dashboard e crearne di nuove. Tutti gli altri vedono le dashboard come configurate.

![Dashboard - Modalità di personalizzazione](../assets/img/it/03_dashboard_personalizza.png)

### Modalità di personalizzazione

Fai clic su **Personalizza** accanto alle schede delle dashboard per modificare la dashboard corrente. Il layout è largo 12 colonne; in una finestra più stretta i widget si riorganizzano su sei colonne, e su un telefono su una, nell'ordine in cui sono disposti. In modalità di personalizzazione:

- **Sposta** un widget trascinandolo per la sua maniglia; la griglia è larga 12 colonne e gli altri widget gli fanno spazio.
- **Ridimensiona** un widget dal suo bordo destro, dal bordo inferiore o dall'angolo, con il mouse o con il tocco (su uno smartphone o un tablet tenuto in verticale il layout è di sola lettura). Il widget accanto si adatta mentre trascini: si restringe quando il vicino cresce e si allarga di nuovo quando questo si riduce; se non può restringersi ulteriormente, passa alla riga successiva. Le righe sottostanti scendono e risalgono da sole. Il widget si aggancia alla griglia durante il trascinamento e, in modalità di personalizzazione, la pagina lascia quattro righe vuote sotto l'ultimo widget, così l'ultima riga può essere allungata; scorri prima finché la maniglia è ben all'interno della finestra.
- **Rimuovi** un widget con il suo pulsante di chiusura.
- **Configura** un tile KPI, un grafico, il feed delle attività o una classifica della qualità dei dati o un widget [Viste dell'inventario](#viste-dellinventario) con il suo pulsante a forma di ingranaggio.
- **Annulla** e **ripeti** le modifiche: **Annulla** e **Ripeti** scorrono passo dopo passo le modifiche fatte da quando è stato aperto Personalizza (uno spostamento, ridimensionamento, aggiunta, rimozione o configurazione alla volta) — con i due pulsanti della barra degli strumenti o con Ctrl+Z / Ctrl+Maiusc+Z (⌘ su Mac). **Scarta** continua ad annullarle tutte in una volta.

Fai clic su **Salva** per mantenere le modifiche per tutti, oppure su **Annulla modifiche** per tornare alla dashboard com'era.

### Aggiungere e ripristinare i widget

**Aggiungi widget** apre un pannello che elenca tutti i widget, raggruppati in **KPI**, **Grafici**, **Panoramica**, **Il mio spazio** e **Amministrazione**. Fai clic su uno per aggiungerlo alla dashboard; un tile KPI o un grafico apre prima la sua configurazione. Alcuni widget sono presenti solo nel catalogo e in nessuna dashboard integrata — l'elenco [Viste dell'inventario](#viste-dellinventario), per esempio. Ogni widget integrato resta nel catalogo, quindi un widget rimosso per errore — **Attività recente**, per esempio — si ripristina aggiungendolo di nuovo. I widget che possono comparire una sola volta in una dashboard sono in grigio e contrassegnati come già aggiunti quando sono presenti.

Un widget mantiene il proprio permesso ovunque sia collocato: un widget di Amministrazione aggiunto alla dashboard Panoramica è comunque mostrato solo agli utenti con `admin.users`.

### Configurare un tile KPI

Un tile KPI mostra una delle metriche integrate (card totali, qualità dei dati, attività aperte, ecc.) oppure un valore che definisci tu:

- **Tipo di card** (facoltativo): conta solo le card di un tipo, eventualmente ristrette a un sottotipo, uno stato di approvazione, una fase del ciclo di vita o i [filtri](#filters) descritti più sotto.
- **Misura**: **Numero** di card, **Somma** o **Media** di un campo numerico, di costo o percentuale di quel tipo o di un [indicatore](#measures), oppure una **Quota** — il conteggio ristretto come percentuale delle stesse card senza i filtri (per esempio la quota di applicazioni approvate).
- **Un aumento è**: **Positivo** o **Negativo** — stabilisce se una tendenza al rialzo è mostrata in verde o in rosso.
- **Sparkline**: disegna sotto il numero gli ultimi 30 valori giornalieri del tile.
- **Valore secondario**: per un conteggio ristretto, mostra accanto al numero **di N** (il conteggio non filtrato) o la **quota sul totale**.

Un nuovo tile KPI registra il suo primo valore nel momento in cui la dashboard viene salvata, perciò la sua tendenza parte il giorno dopo. Una somma o una media di un campo di costo è mostrata solo agli utenti che possono vedere i costi, conta solo le card attive nell'anno fiscale corrente (la regola usata dal report dei costi) e indica quell'anno sotto il valore. Il budget o il costo effettivo di un'iniziativa conta solo le sue voci PPM di quell'anno quando ne ha, come nel [report Costi](reports.md). L'andamento di un tale riquadro è stato riavviato una volta con questa modifica (versione 2.203.2): la cronologia registrata nel modo precedente è stata rimossa, quindi il riquadro non mostra alcun andamento finché non viene acquisito un nuovo punto di confronto.

I tile alimentati da un report di modulo (rischi aperti, rischi scaduti, punteggio di conformità, iniziative a rischio, processi senza diagramma) compaiono nel catalogo quando il modulo è abilitato e hai il relativo permesso; non mostrano una tendenza, perché i report dei moduli non conservano uno storico.

### Configurare un grafico

Un grafico raggruppa le card per una **dimensione** e misura ogni gruppo con una **misura**:

| Dimensione | Raggruppa le card per |
|------------|-----------------------|
| **Tipo di card** | Tipo di card |
| **Sottotipo** | Sottotipo del tipo di card scelto |
| **Stato di approvazione** | Approvata, in sospeso, broken, rifiutata |
| **Fase del ciclo di vita** | La fase attuale del ciclo di vita |
| **Qualità dei dati** | Fascia di qualità dei dati (0–25 %, 25–50 %, …) |
| **Mese di creazione** | Mese in cui la card è stata creata |
| **Un campo** | Qualsiasi campo a selezione singola o sì/no del tipo di card scelto |
| **Ogni card** | Un gruppo per ogni card del tipo scelto — una treemap del costo per applicazione, le applicazioni con più componenti IT. I gruppi più grandi vengono mantenuti (**Categorie mostrate (al massimo)**, venti per impostazione predefinita, fino a duecento) e il resto viene raggruppato in *Altro*, oppure escluso da una media o da una quota, che non si possono sommare. In tal caso il widget lo segnala sotto il grafico: «Vengono mostrate le 20 card più grandi; altre 37 sono in «Altro»». Facendo clic su una card, questa si apre |
| **Card correlata** | La card all'altro capo di un tipo di relazione — applicazioni per organizzazione, componenti IT per fornitore, costo per capacità di business. Una card collegata a più card correlate viene contata sotto ciascuna; le card senza collegamenti finiscono sotto *Nessuna*; i venti gruppi più grandi sono mantenuti e il resto è raggruppato in *Altro* |
| **Copertura EOL** | Se un'applicazione o un componente IT ha un collegamento a endoflife.date, una data di fine vita manuale o nessuno dei due |
| **Mese di go-live** / **Mese di fine vita** | Il mese in cui cade la data di attivazione o di fine vita della card, su 18 mesi: sei indietro e undici avanti — i go-live per mese, oppure un calendario di fine vita |

Il menu delle dimensioni è raggruppato: **Scheda**, **Date**, **Campi**, **Schede correlate** e **Salute**.

#### Indicatori { #measures }

La misura è il **Numero di card**, la **Somma** o la **Media** di un campo numerico, di costo o percentuale, oppure di uno di questi indicatori: le **relazioni di un tipo** su ciascuna card (quanti componenti IT usa un'applicazione) o il suo punteggio di **qualità dei dati**. **Quota** mostra, per ogni gruppo, il conteggio ristretto come percentuale di quello non filtrato. Sono offerti solo i tipi di card che puoi leggere, e i campi di costo solo agli utenti che possono vedere i costi; un costo conta solo le card attive nell'anno fiscale corrente e il grafico indica quell'anno. Il budget o il costo effettivo di un'iniziativa conta solo le sue voci PPM di quell'anno quando ne ha.

#### Filtri { #filters }

Oltre a uno stato di approvazione e a una fase del ciclo di vita, un grafico o un KPI può essere ristretto alle card **orfane** (nessuna relazione), **obsolete** (non aggiornate da 90 giorni), **senza stakeholder**, con una fine vita **mancante**, oppure che **hanno** o **non hanno** una relazione di un dato tipo — con le stesse definizioni usate dai filtri dell'Inventario e dal report sulla qualità dei dati.

| Grafico | Ideale per |
|---------|------------|
| **Barre** / **Colonne** | Confrontare gruppi, in orizzontale o in verticale |
| **Colonne impilate** | Due dimensioni come barre impilate con legenda — tipo di card per fase del ciclo di vita, livello di capacità per stato di approvazione |
| **Barre impilate** | La forma orizzontale delle colonne impilate, per due dimensioni di cui la prima ha nomi lunghi — applicazioni per organizzazione per fase del ciclo di vita |
| **Linee** | Una tendenza nel tempo, come le card create al mese |
| **Area** | Una linea con l'area sottostante riempita — una tendenza nel tempo, compreso lo storico di un KPI |
| **Torta** / **Ciambella** | Quote di un tutto |
| **Radar** | Più categorie confrontate su un'unica forma — la qualità media dei dati di ciascun tipo di scheda; con una seconda dimensione, una forma per valore (vedi sotto) |
| **Bolle** | Le schede di un tipo posizionate su due misure, con una terza facoltativa per la dimensione di ogni bolla (vedi sotto) |
| **Mappa di calore calendario** | Quante schede sono state modificate in ciascun giorno degli ultimi tre mesi (vedi sotto) |
| **Mappa** | Dove si trovano le schede: un punto per città o paese, letto da un campo località — organizzazioni dimensionate per numero di dipendenti, una divisione alla volta (vedi sotto) |
| **Indicatore** | Un tasso rispetto a un obiettivo: una quota (le applicazioni approvate), la qualità media dei dati, un campo percentuale o un punteggio di conformità su un quadrante 0–100, oppure un conteggio o una somma rispetto a un **Obiettivo**. Due soglie (**Avviso sopra**, **Buono sopra**) dividono il quadrante in fasce rossa, ambra e verde, invertite quando un aumento è negativo; due indicatori pronti all'uso, **Qualità dei dati** e **Applicazioni approvate**, sono nel catalogo |
| **Mappa di calore** | Due dimensioni insieme — per esempio fase del ciclo di vita contro stato di approvazione; **Mostra i valori nel grafico** stampa il valore in ogni cella |
| **Treemap** | Quote quando i gruppi sono molti; **Mostra i valori nel grafico** stampa il valore su ogni riquadro |
| **Sankey** | Il flusso di un tipo di relazione tra le card che collega, con una dimensione a scelta a ciascuna estremità |

Un diagramma Sankey prende un tipo di relazione e raggruppa **ciascuna estremità** separatamente: per tipo di card, sottotipo, stato di approvazione, fase del ciclo di vita, qualità dei dati, un campo del tipo di quell'estremità o le **card stesse** — Organizzazione → Applicazione mostra quali organizzazioni usano quali applicazioni, mantenendo le venti card più grandi a ciascuna estremità e raggruppando il resto in *Altro*; in tal caso il widget lo segnala sotto il grafico, e **Categorie mostrate (al massimo)** alza il limite. Facendo clic su un nodo card si apre la card.

Un **radar** disegna una forma sui valori della sua dimensione, su una scala condivisa (0–100 per una percentuale). **Poi per** è facoltativo: con una seconda dimensione disegna una forma per ogni suo valore, al massimo le sei più grandi, ciascuna del proprio colore con una legenda. Con meno di tre categorie viene invece disegnato come barre: un radar su due dimensioni come barre impilate. Cliccare su un radar non apre nulla.

Un grafico a **bolle** mostra ogni scheda del **Tipo di scheda** scelto come una bolla, quindi il tipo di scheda è obbligatorio:

- **Asse orizzontale (X)** e **Asse verticale (Y)**: le due misure che posizionano la bolla — un campo numerico, di costo o percentuale, il numero di relazioni di un tipo o il punteggio di qualità dei dati. Una scheda senza valore per una delle due viene esclusa.
- **Dimensione delle bolle** (facoltativa): una terza misura; valori più grandi disegnano bolle più grandi. Senza misura, tutte le bolle hanno la stessa dimensione.
- **Colora per** (facoltativo): un valore che ogni scheda ha una sola volta — sottotipo, stato di approvazione, fase del ciclo di vita, qualità dei dati, copertura EOL o un campo a selezione singola — con una legenda.
- **Bolle mostrate (al massimo)**: vengono mantenute le schede con i valori più alti, 100 per impostazione predefinita e fino a 500 — per dimensione se c'è una misura di dimensione, altrimenti per la misura orizzontale; il widget indica quante altre non sono mostrate.

Linee tratteggiate segnano il centro di ciascun asse (50 per una percentuale) e dividono il grafico in quattro quadranti — adeguatezza tecnica contro funzionale, costo contro qualità dei dati. Passando sopra una bolla compaiono la scheda e i suoi valori; con il clic attivo, cliccandola si apre la scheda. I filtri del grafico restringono le schede come per qualsiasi grafico. Una misura di costo viene offerta solo agli utenti che possono vedere i costi e conta solo le schede attive nell'anno fiscale corrente, come ogni grafico dei costi.

Una **mappa di calore calendario** ha una cella per ciascuno degli ultimi 92 giorni, sfumata in base a quante schede distinte sono state modificate quel giorno; la didascalia sotto indica il numero di schede modificate nell'intero periodo. Viene calcolata dalla cronologia delle modifiche, quindi una scheda modificata in tre giorni diversi conta in ciascuno. Una modifica è la creazione, la modifica, l'archiviazione o il ripristino della scheda stessa, il suo stato di approvazione, le sue relazioni, i tag, gli stakeholder o i documenti; un commento, un'attività o un sondaggio inviato sulla scheda non conta. La sua unica impostazione è un **Tipo di scheda** facoltativo; mostra solo le schede che puoi vedere e cliccare su un giorno non apre nulla.

Una **mappa** colloca le schede di un **Tipo di scheda** su una mappa del mondo, un punto per luogo, letto da un campo di testo della scheda:

- **Campo località**: il campo di testo che contiene la località di ogni scheda, scritta come **Città, Paese** — `Munich, Germany`, `Chicago, USA`. Un paese da solo (`Germany`), o un paese scritto per esteso dopo un luogo che l’elenco non conosce (`Flaach, Switzerland`), colloca la scheda su quel paese, disegnato più tenue; una località che nomina più città (`Munich & Berlin, Germany`) usa la prima. Uno stato USA, una provincia canadese, uno stato australiano o una nazione del Regno Unito può sostituire il paese (`Austin, TX`, `London, Ontario`, `Perth, Scotland`); quando l'ultima parte può indicare due paesi (`CA` è il Canada e la California), decide la città, e se non si trova in nessuno dei due la scheda non viene posizionata. Un codice di due o tre lettere che la città non conferma viene scartato anziché letto come paese, perché un cantone, un Land o una provincia spesso condivide le proprie lettere con uno: `Genève, GE` è Ginevra, non la Georgia, e `Milano, MI` è Milano. Per lo stesso motivo, un codice dopo un luogo che l’elenco non conosce non colloca nulla (`Satigny, GE`, `Smalltown, US`): la scheda viene contata come non collocata finché il paese non è scritto per esteso. `St.` viene letto come *Saint* o *Sankt* (`St. Gallen`), e le virgole cinese, giapponese e araba separano le parti come quella latina. Un segnaposto come `NA` o `APAC`, o un testo più lungo di 200 caratteri, non viene posizionato. I luoghi vengono cercati offline in un elenco incluso delle città del mondo con almeno 15.000 abitanti e di tutti i paesi, in inglese e nelle grafie locali più comuni (`München`, `Köln`), quindi una mappa funziona senza connessione a Internet e nulla viene inviato all'esterno. Le posizioni delle città provengono da [GeoNames](https://www.geonames.org/), con licenza CC BY 4.0. Solo i tipi di scheda con un campo di testo possono essere mappati.
- **Dimensione del punto** (facoltativo): un campo numerico, di costo o percentuale. Le schede nello stesso luogo condividono un punto, e la sua dimensione somma il campo sulle schede **senza altre schede posizionate sotto** di esse nella gerarchia — così il numero di dipendenti di una divisione non viene contato di nuovo oltre a quello dei suoi team. Un team senza un valore proprio (o, per un costo, senza alcun valore nell'anno fiscale corrente) non nasconde quello della sua divisione. Un team senza un valore proprio (o, per un costo, senza alcun valore nell'anno fiscale corrente) non nasconde quello della sua divisione. Con **Numero di card**, la dimensione del punto dipende da quante schede ci sono.
- **Solo sotto** (facoltativo): scegli una scheda per mostrarla insieme a tutto ciò che si trova sotto di essa nella gerarchia. Il selettore elenca le schede come un albero con rientri, così un team si trova sotto la sua divisione. Due mappe affiancate, ciascuna sotto la propria divisione, mostrano dove si trova ogni divisione. La scheda viene salvata con il suo percorso di nomi (`NexaTech Industries / Sales`) così come te la mostra la sua gerarchia, non con un id interno, quindi il widget continua a funzionare dopo un trasferimento di workspace; se la scheda viene rinominata o spostata, o non hai il permesso di vederla, il widget lo segnala: sceglila di nuovo. Poiché il nome viene salvato con il widget, chiunque possa aprire la dashboard può leggerlo, comprese le persone che potrebbero non poter vedere la scheda stessa: non restringere una dashboard molto condivisa a una scheda il cui nome è riservato.

La mappa si adatta ai suoi punti; trascina per spostarla. La rotellina del mouse continua a scorrere la dashboard e non ingrandisce la mappa. Passando sopra un punto si vedono il luogo, la sua dimensione e le schede presenti; con il clic attivo, fare clic su un punto che contiene una sola scheda la apre. Sotto la mappa, il widget conta le schede che non è riuscito a posizionare — passa sul numero per vedere le località non riconosciute — e le schede senza alcuna località. I filtri del grafico restringono le schede come per qualsiasi grafico, e una dimensione per costo conta solo le schede attive nell'esercizio fiscale corrente.

I grafici possono anche rappresentare un report di modulo: rischi per livello o stato, punteggi di conformità per normativa, stato della pianificazione PPM e maturità BPM sono nel catalogo quando il modulo è abilitato e hai il relativo permesso. Un report di modulo può essere disegnato come qualsiasi grafico a una sola dimensione, compresi radar e area, ma non come mappa di calore, grafico impilato, Sankey, bolle, mappa di calore calendario o mappa. I tag non possono ancora essere usati come dimensione o filtro.

I grafici pronti all'uso si trovano nella famiglia **Grafici** del catalogo, ciascuno offerto quando il tuo metamodello ha gli elementi necessari:

- **Applicazioni per organizzazione**, **Calendario di fine vita**, **Schede obsolete per tipo** e il diagramma Sankey **Organizzazione → Applicazione**
- **Applicazioni per modello TIME**: una ciambella delle applicazioni per modello TIME — offerto quando il tipo Applicazione ha il suo campo Modello TIME
- **Adeguatezza funzionale vs tecnica**: una mappa di calore dell'adeguatezza tecnica delle applicazioni contro quella funzionale, con il conteggio in ogni cella — offerta quando il tipo Applicazione ha entrambi i campi
- **Qualità dei dati per tipo di scheda**: il radar della dashboard Panoramica
- **Schede aggiornate per giorno**: una mappa di calore calendario di tutti i tipi di scheda
- **Organizzazioni su una mappa**: ogni organizzazione posizionata in base alla sua località, dimensionata per numero di dipendenti — offerto quando il tipo Organizzazione ha un campo di testo **location** (e un campo numerico **headCount** per la dimensione)

Attiva il clic per consentire ai lettori di aprire l'[Inventario](inventory.md) o il report dietro una barra o una fetta (grafici a barre, colonne, colonne impilate, barre impilate, linee, area, torta, ciambella e treemap, i nodi scheda di un Sankey e le bolle di un grafico a bolle e i punti a scheda singola di una mappa). **Mostra i valori nel grafico** stampa il valore su ogni barra, colonna, riquadro o cella (grafici a barre, colonne, colonne impilate, barre impilate, treemap e mappa di calore). Un'anteprima nella finestra di dialogo mostra il grafico come apparirà.

### Gestire le dashboard { #managing-dashboards }

Il menu **⋮** accanto alle schede agisce sulla dashboard corrente:

| Azione | Che cosa fa |
|--------|-------------|
| **Nuova dashboard** | Crea una dashboard vuota, pronta per essere riempita di widget |
| **Duplica** | Copia la dashboard con tutti i suoi widget — un buon punto di partenza per una variante di una dashboard integrata |
| **Impostazioni** | Nome, descrizione, icona e **Accesso**: i ruoli autorizzati a vedere la dashboard. Lascia l'accesso vuoto per mostrarla a tutti; la dashboard Admin integrata viene fornita con l'accesso impostato sui ruoli che possono gestire gli utenti (il ruolo Admin in un'installazione nuova). Sotto il campo sono elencati i permessi di cui hanno bisogno i widget della dashboard: un ruolo che non li ha non vede nulla, qualunque sia l'accesso. Gli utenti con `admin.dashboards` vedono sempre ogni dashboard |
| **Nascondi** / **Mostra** | Rimuove la dashboard dalle schede di tutti gli altri senza eliminarla |
| **Sposta a sinistra** / **Sposta a destra** | Cambia l'ordine delle schede |
| **Ripristina valori predefiniti** | Solo dashboard integrate: ripristina i widget e il layout forniti con Turbo EA — e, per la dashboard Admin, i ruoli elencati nel suo accesso |
| **Elimina** | Solo dashboard personalizzate: elimina la dashboard per tutti |

L'aggiornamento di Turbo EA non sovrascrive mai una dashboard che hai modificato. Quando una release migliora una dashboard integrata, **Ripristina valori predefiniti** porta la nuova versione. Un widget predefinito basato su un tipo di scheda o un campo che il tuo metamodello non ha più — Applicazioni per modello TIME senza il campo Modello TIME del tipo Applicazione — viene omesso dal ripristino.

Ogni modifica a una dashboard — creata, modificata, duplicata, ripristinata o eliminata, compresi i widget aggiunti o rimossi — viene registrata nel [Registro di audit](../admin/audit-log.md#administrative-actions). Le dashboard viaggiano con un [trasferimento dell'area di lavoro](../admin/workspace-transfer.md).
