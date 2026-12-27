# Estensioni

Lo **Store delle estensioni** (Admin → Estensioni) installa estensioni che aggiungono funzionalità a Turbo EA — contenuti aggiuntivi del metamodello, integrazioni, job in background e persino nuove pagine — senza modificare il core di Turbo EA (principio «clean core»).

Le estensioni si possono installare in due modi: **con un clic dallo Store integrato** (quando la tua istanza ha accesso a internet) oppure **caricando direttamente il file**. Un'estensione è un pacchetto `.teax` firmato. Il flusso basato su file non richiede né un account dello store né una connessione in uscita, quindi l'intero processo funziona in modo identico sulle istanze **isolate (air-gapped)**.

La pagina ha due schede: **Store** sfoglia il catalogo di estensioni del fornitore con installazione in un clic, seguito dalla sezione **Community**, e **Installate** gestisce ciò che è installato, installa da file e contiene una licenza se ne hai una. Nella scheda Installate, un'estensione che non proviene dallo Store porta un chip che indica la sua origine: **Autoprodotta**, **Terze parti · *publisher*** o **Community · *publisher***.

Le estensioni dello Store sono **create e firmate da Turbo EA, e gratuite**: si installano e funzionano senza licenza. Una licenza, un file di testo firmato, serve solo per un'estensione venduta. Per quel caso la gestione delle licenze resta nel prodotto, e la pagina mostra richieste di licenza solo quando qualcosa sulla tua istanza ne ha bisogno.

Puoi anche **creare la tua estensione** per la tua istanza, firmata con la tua chiave, a tuo rischio. Vedi [Estensioni autoprodotte](#self-built-extensions).

Altri utenti di Turbo EA condividono le estensioni che hanno creato nella **libreria della community**, elencata in una sezione **Community** della scheda Store. Turbo EA non le crea né le verifica, e le installi a tuo rischio. Vedi [Libreria della community](#community-library).

## Guide per ogni estensione

Ogni estensione pubblicata nello store ha la propria guida: che cosa fa, come configurarla e come usarla ogni giorno. Si veda [Estensioni](../extensions/index.md).

## Come funziona la fiducia

Due verifiche indipendenti proteggono l'istanza:

1. **Provenienza (firma).** Ogni pacchetto porta una firma Ed25519. Turbo EA la verifica al caricamento *e di nuovo a ogni avvio del backend*. Ogni estensione proviene da una di quattro origini, e ogni origine ha il proprio firmatario e la propria forma di chiave dell'estensione:

    | Origine | Firmata da | Chiave dell'estensione |
    |---|---|---|
    | **Store** | le chiavi del fornitore integrate in Turbo EA | nessuna delle forme seguenti |
    | **Autoprodotta** | una chiave dell'operatore elencata nell'impostazione del backend `EXTENSION_LOCAL_PUBLIC_KEYS` (vuota finché non la compili) | inizia con `local-` e non contiene `--` |
    | **Terze parti** (un'estensione completa dalla [libreria della community](#community-library)) | la chiave del suo autore, dopo che hai [considerato attendibile quel publisher](#trusting-a-publisher) in questa pagina o sul server | `local-<publisher>--<name>` |
    | **Community** (un pacchetto di soli dati dalla libreria della community) | la chiave della libreria della community, integrata nelle versioni di Turbo EA che offrono pacchetti di soli dati | `community-<publisher>--<name>` |

    La chiave dell'estensione deve corrispondere al firmatario, in entrambe le direzioni: una chiave di una forma viene rifiutata da qualsiasi altro firmatario. La chiave di un publisher firma solo le estensioni di quel publisher, le tue chiavi dell'operatore non ne firmano mai nessuna, e la chiave della libreria della community firma solo pacchetti di soli dati. I pacchetti non firmati o manomessi, i pacchetti firmati da qualsiasi altra chiave e i pacchetti che violano questa regola vengono rifiutati. Un'estensione che si installa è esattamente ciò che il suo firmatario ha creato.
2. **Attivazione (licenza), per un'estensione a pagamento.** Un'estensione gratuita, il che include ogni estensione autoprodotta, di terze parti e della community, viene eseguita non appena è installata. Un'estensione venduta viene eseguita solo finché un file di licenza firmato elenca per essa un diritto utilizzabile. Ogni diritto ha la propria scadenza. Le licenze sono **vincolate all'ID della tua istanza**: una licenza emessa per un'altra istanza viene rifiutata. Solo le chiavi del fornitore possono firmare una licenza: le chiavi dell'operatore, le chiavi dei publisher e la chiave della libreria della community non possono mai farlo.

   Il file di licenza incollato viene memorizzato cifrato con il `SECRET_KEY` della tua istanza. Se ruoti `SECRET_KEY`, o ripristini un backup del database su un host configurato con una chiave diversa, ogni estensione a pagamento mostra *Impossibile decifrare la licenza memorizzata* e viene messa in pausa finché non incolli di nuovo il suo file di licenza; nessun dato delle estensioni viene toccato.

Dove questa pagina dice che un'estensione deve essere *licenziata*, intende che ha un diritto utilizzabile. Un'estensione gratuita, autoprodotta, di terze parti o della community ne ha sempre uno; una a pagamento ne ha uno finché la sua licenza è valida o nel periodo di tolleranza.

## Estensioni gratuite

Un'estensione **gratuita** non richiede alcuna licenza. Si installa e funziona subito: non c'è un passaggio di acquisto né un file di licenza da incollare. Le azioni **Acquista** e **Rinnova** sono nascoste. Un'etichetta **Gratuito** le contrassegna nelle schede Store e Installate solo finché qualcosa nella tua istanza o nello Store richiede una licenza; quando tutte le estensioni sono gratuite, un'etichetta su ciascuna non direbbe nulla, quindi non ne viene mostrata nessuna. La verifica della firma si applica esattamente come per le estensioni a pagamento, quindi la provenienza è garantita in ogni caso. Non richiedendo alcun diritto, le estensioni gratuite non scadono mai e non entrano mai nel periodo di tolleranza.

Le estensioni dello Store sono gratuite a partire da una determinata versione di ciascuna. Una versione precedente che hai installato con una licenza continua a richiedere quella licenza finché non la aggiorni a una versione gratuita; la pagina di ogni estensione sotto [Estensioni](../extensions/index.md) indica la versione. Un'[estensione autoprodotta](#self-built-extensions) è sempre gratuita.

## Estensioni autoprodotte {: #self-built-extensions }

La tua organizzazione può creare un'estensione per la propria istanza di Turbo EA e firmarla con la propria chiave. Turbo EA non è coinvolto: la crei, la firmi e la installi tu stesso. L'ingegnere che la crea segue la [guida alla creazione di estensioni](extension-authoring.md); un piccolo esempio funzionante si trova in [`examples/extensions/local-hello`](https://github.com/vincentmakes/turbo-ea/tree/main/examples/extensions/local-hello) nel repository.

### Che cosa può fare e il rischio che ti assumi {: #what-it-can-do-and-the-risk-you-take }

Un'estensione autoprodotta può fare tutto ciò che fa un'estensione dello Store: aggiungere campi e sottotipi ai tipi di scheda, fornire contenuti, aggiungere pagine, pannelli di scheda e altra interfaccia, eseguire route di backend e job pianificati e dichiarare qualsiasi grant di accesso ai dati.

È anche il rischio. Leggi questo prima di abilitarla:

- **Il codice backend viene eseguito dentro il backend di Turbo EA.** Viene importato nel processo del backend e ha la stessa portata del codice di Turbo EA: il database, i segreti dell'istanza e la rete.
- **Il codice dell'interfaccia viene eseguito nella sessione del browser di ogni utente connesso**, con l'accesso di quell'utente.
- **Limitare un'estensione all'SDK è una convenzione, non una sandbox.** `teax lint` segnala un import backend di parti interne di Turbo EA diverse dall'SDK, ma nulla a runtime impedisce al codice di farlo.
- **Turbo EA non verifica, non supporta e non garantisce le estensioni autoprodotte.** Un aggiornamento di Turbo EA può rompere un'estensione che esce dall'SDK.

Installa solo codice che saresti disposto a eseguire come parte di Turbo EA stesso.

### Abilitarle {: #enabling-it }

Registrare una chiave è un'impostazione dell'operatore, volutamente non qualcosa che un amministratore possa attivare nell'app: chi controlla la chiave può eseguire codice sul server.

1. Genera una coppia di chiavi con `python scripts/extension-tools/teax.py keygen`. Mantieni segreta la `TEAX_PRIVATE_KEY` stampata; firma i tuoi pacchetti.
2. Imposta la variabile d'ambiente del backend `EXTENSION_LOCAL_PUBLIC_KEYS` con la `TEAX_PUBLIC_KEY` stampata. Separa più chiavi con virgole o spazi. Con Docker Compose, aggiungila al tuo `.env` (il file compose la passa al backend); con Helm, impostala in `backend.extraEnv`.
3. Riavvia il backend.

Una voce che non è una chiave pubblica valida, o che è una delle chiavi del fornitore, viene ignorata e registrata una volta.

### Le regole

- **La chiave dell'estensione deve iniziare con `local-`** (ad esempio `local-risk-sync`). Turbo EA richiede quel prefisso su ogni pacchetto firmato con una chiave di `EXTENSION_LOCAL_PUBLIC_KEYS` e lo rifiuta su uno firmato dal fornitore. Lo verifica all'installazione e di nuovo a ogni avvio del backend. Un'estensione autoprodotta non può quindi mai sostituire, aggiornare né spacciarsi per un'estensione dello Store. Una chiave che contiene `--`, come `local-alice--sync`, è riservata al publisher che nomina: le tue chiavi non la firmano mai, anche se non hai dato fiducia a quel publisher.
- **Non serve alcuna licenza.** Un'estensione `local-` funziona non appena è installata.
- **Si installa da file.** Carica il `.teax` con **Installa da file…** nella scheda Installate. Non compare mai nello Store, e lo Store non può installare una chiave `local-`.
- **Le tue chiavi firmano solo estensioni.** Non vengono mai usate per verificare una licenza.

Nella scheda Installate un'estensione autoprodotta porta un chip **Autoprodotta**. Il suo tooltip recita *Creata e firmata dalla tua organizzazione. Non creata né verificata da Turbo EA.*

### Rimuovere una chiave {: #removing-a-key }

Se rimuovi una chiave da `EXTENSION_LOCAL_PUBLIC_KEYS`, le estensioni da essa firmate non superano la verifica della firma al successivo avvio del backend. Vengono contrassegnate come non riuscite e non vengono caricate; l'errore compare nella scheda Installate. I loro dati, le tabelle e i valori delle schede vengono conservati. Rimetti la chiave e riavvia il backend, e verranno caricate di nuovo.

## Libreria della community {: #community-library }

La **libreria della community** è il luogo in cui gli utenti di Turbo EA condividono le estensioni che creano. È un repository GitHub pubblico, [turbo-ea-community-extensions](https://github.com/vincentmakes/turbo-ea-community-extensions), e le sue estensioni sono elencate nella sezione **Community** in fondo alla scheda **Store**, sotto l'avviso *Queste estensioni sono condivise da altri utenti di Turbo EA. Non sono create né verificate da Turbo EA: installale a tuo rischio.*

Che cos'è la libreria e che cosa non è:

- **È un luogo in cui gli autori pubblicano il proprio lavoro.** A ogni invio vengono eseguiti controlli automatici. Nessuno in Turbo EA verifica, testa, supporta o garantisce ciò che vi viene pubblicato.
- **Non è lo Store.** Le estensioni dello Store sono create e firmate da Turbo EA. Lo Store non elenca mai un'estensione della community, e la sezione Community non elenca mai un'estensione dello Store.
- **Ogni estensione al suo interno appartiene all'account GitHub che l'ha pubblicata per primo.** Solo quell'account può pubblicarne una nuova versione.

Per condividere un'estensione tua, vedi [Pubblicare nella libreria della community](extension-authoring.md#publishing-to-the-community-library) nella guida alla creazione.

### I due tipi di estensione della community

Ogni voce porta uno di due chip.

**Aggiunge solo dati.** Un pacchetto di dati aggiunge contenuti al tuo metamodello e al tuo inventario: tipi di scheda, tipi di relazione, ruoli degli stakeholder, principi, normative di conformità, tipi di risorsa, gruppi di tag, tag, schede, relazioni, e campi e sottotipi aggiuntivi sui tipi di scheda esistenti. La libreria controlla e pubblica questi pacchetti automaticamente e li firma con la propria chiave. Turbo EA non si affida a questi controlli: applica da sé i limiti seguenti quando il pacchetto viene installato e ricontrolla i file del pacchetto a ogni avvio del backend.

- **Non può eseguire codice.** Un pacchetto che contiene codice backend o di interfaccia, o qualsiasi file oltre ai suoi dati e a un file readme, changelog o di licenza, viene rifiutato.
- **Aggiunge soltanto.** Se la sua installazione modificasse qualcosa che esiste già sulla tua istanza, come un tipo di scheda, una scheda o un tag, l'installazione viene rifiutata e non viene scritto nulla. Una riga identica a una che hai già viene accettata, quindi installare due volte lo stesso pacchetto non cambia nulla.
- **Non può collegare nulla ai tuoi dati.** Le sue relazioni e i suoi tag possono collegare solo schede e gruppi di tag che il pacchetto stesso porta, e una scheda che aggiunge può stare solo sotto una scheda padre che il pacchetto stesso porta.
- **Non include calcoli né sondaggi.** Un calcolo riscrive valori su schede esistenti, e un sondaggio si rivolge alle persone.
- **I campi che aggiunge ai tipi di scheda esistenti usano solo i tipi di campo integrati.**

Una versione di Turbo EA che non contiene la chiave della libreria della community non offre pacchetti di dati: la sezione Community elenca allora solo estensioni complete, e un pacchetto di dati viene rifiutato se lo carichi come file.

**Estensione completa.** Un'estensione completa può fare tutto ciò che può fare un'estensione di Turbo EA: eseguire codice backend, aggiungere pagine e altra interfaccia, usare ogni [grant di accesso ai dati](#data-access-grants) e modificare dati tramite esso. Ha esattamente la portata di un'[estensione autoprodotta](#self-built-extensions) e gli stessi rischi. Il suo autore la firma con la propria chiave; la libreria non ne firma mai una. La tua istanza installa un'estensione completa solo dopo che il suo publisher è stato [considerato attendibile](#trusting-a-publisher). Fino ad allora, il suo riquadro offre **Fidati del publisher…** invece di **Installa**.

### Installare un'estensione della community

Chiunque abbia un ruolo che concede `admin.manage_extensions` può installare dalla sezione Community.

1. Apri **Admin → Estensioni**, resta nella scheda **Store** e scorri fino a **Community**. Fai clic su un riquadro per vedere la descrizione dell'estensione, il suo **Publisher**, la **Versione**, che cosa **Contiene**, la sua **Dimensione**, quando è stata **Pubblicata** e quale versione di Turbo EA **Richiede**, con un link **Sorgente** ai suoi file nella libreria e un link **Segnala** per segnalare un problema.
2. Premi **Installa**. Una conferma indica chi ha condiviso l'estensione e che cosa può fare. Seleziona *Capisco che questa estensione non è creata né verificata da Turbo EA e la installo a mio rischio.* e premi **Continua con l'anteprima**.
3. Turbo EA scarica l'estensione, verifica che il file sia esattamente quello elencato dalla libreria, ne verifica la firma e apre la finestra di installazione con un'anteprima di tutto ciò che aggiungerebbe. Non viene ancora scritto nulla.
4. Esamina l'anteprima e premi **Installa estensione**. Un'installazione dallo Store può essere applicata in un clic; un'installazione dalla community si ferma sempre sull'anteprima.

Un riquadro mostra **Richiede un Turbo EA più recente** quando l'estensione richiede una versione più recente della tua, e **Chiave non corrispondente** nel caso descritto in [L'impronta della chiave](#the-key-fingerprint).

Puoi anche installare un'estensione della community con **Installa da file…**, per esempio su un'istanza senza accesso a Internet. Valgono la stessa verifica della firma e gli stessi limiti, e il publisher di un'estensione completa deve prima essere [considerato attendibile](#trusting-a-publisher). Farlo dalla pagina richiede l'accesso alla libreria, quindi un'istanza senza accesso a Internet usa la [variabile del server](#trusting-a-publisher-on-the-server).

### Considerare attendibile un publisher {: #trusting-a-publisher }

Un'estensione completa esegue codice sul tuo server, quindi considerare attendibile il suo publisher è una decisione a sé, con un permesso proprio: **Considerare attendibili i publisher di estensioni** (`admin.trust_extension_publishers`). Il ruolo Admin lo ha. Un ruolo personalizzato che può gestire le estensioni non lo ha, a meno che tu non lo conceda; chi ha un ruolo di questo tipo vede la finestra senza il pulsante e deve rivolgersi a un amministratore.

1. Nel riquadro dell'estensione completa o nei suoi dettagli, premi **Fidati del publisher…**. La finestra mostra il publisher, l'**Impronta della chiave** e un avviso su che cosa significa fidarsi.
2. Controlla l'impronta (vedi [sotto](#the-key-fingerprint)).
3. Premi **Fidati e installa**. Turbo EA rilegge la libreria e considera attendibile il publisher solo se la chiave elencata lì ha ancora l'impronta che ti è stata mostrata.
4. Si apre la consueta anteprima di installazione. Esaminala e premi **Installa estensione**. Prima di allora non viene installato nulla.

Considerare attendibile un publisher non richiede alcun riavvio. Un'estensione che contiene codice backend richiede comunque un riavvio del backend dopo l'installazione, come ogni estensione con codice backend. Quando l'estensione richiede una versione di Turbo EA più recente della tua, il pulsante riporta **Fidati del publisher** e non viene installato nulla.

Ti fidi di una chiave, non di una sola estensione. **Ogni estensione che quel publisher firma, e ogni sua versione successiva, può poi essere installata sulla tua istanza**, con l'accesso mostrato nella sua anteprima di installazione. Vedi comunque l'anteprima di ogni versione prima che venga applicata, ma nessuno in Turbo EA l'ha verificata. La chiave è limitata a quel publisher: firma solo estensioni chiamate `local-<publisher>--<name>`, e mai un'estensione dello Store, una autoprodotta, l'estensione di un altro publisher o una licenza.

Nella pagina si possono considerare attendibili solo i publisher elencati nella libreria della community, con la chiave che la libreria elenca per loro. Nessuno può digitarvi o incollarvi una chiave. Le chiavi delle tue [estensioni autoprodotte](#enabling-it) si impostano ancora sul server. Un publisher o un'estensione che la libreria ha [ritirato](#withdrawn-extensions) non può essere considerato attendibile ex novo dalla pagina.

Ogni volta che un publisher viene considerato attendibile o rimosso nella pagina, il [Registro di sicurezza e amministrazione](audit-log.md) lo registra insieme a chi lo ha fatto. Viene registrato anche un tentativo rifiutato perché la chiave era cambiata o non può essere considerata attendibile.

### Considerare attendibile un publisher sul server {: #trusting-a-publisher-on-the-server }

Chi gestisce la tua distribuzione può anche considerare attendibile un publisher nella variabile d'ambiente del backend `EXTENSION_LOCAL_PUBLIC_KEYS`, con una voce nella forma `<publisher>=<key>`. Usa questo metodo quando l'istanza non può raggiungere la libreria della community, o quando [la fiducia dalla pagina è disattivata](#switching-in-app-trust-off): la finestra **Fidati del publisher…** mostra allora la voce esatta, con un pulsante **Copia**.

1. Aggiungi la voce alla variabile. Separa più voci con virgole; le chiavi già elencate per le tue estensioni autoprodotte restano come sono. Con Docker Compose modifica il tuo `.env`; con Helm impostala in `backend.extraEnv`.
2. Riavvia il backend. Il riquadro ora offre **Installa**.

Una voce che non è una chiave valida, che ripete una chiave già elencata o che nomina un publisher una seconda volta viene ignorata, e il log del backend lo segnala una sola volta. I due metodi funzionano fianco a fianco.

Per un publisher considerato attendibile in entrambi i posti, conta la voce sul server: il successivo avvio del backend elimina la fiducia concessa nella pagina e lo registra nel [Registro di sicurezza e amministrazione](audit-log.md). Rimuovere in seguito la voce dal server pone quindi davvero fine alla fiducia in quel publisher. Finché una voce nomina lì un publisher, anche se non è una chiave valida, quel publisher non può essere considerato attendibile dalla pagina.

### Rimuovere un publisher attendibile {: #removing-a-trusted-publisher }

La scheda **Installate** elenca ogni publisher attendibile in **Publisher attendibili**, con l'impronta della chiave e le estensioni installate da quel publisher. Per un publisher considerato attendibile dalla pagina mostra anche chi lo ha fatto e quando. Uno considerato attendibile nella variabile del server riporta **Impostato sul server**.

Per smettere di fidarti di un publisher considerato attendibile dalla pagina, premi **Rimuovi**. Serve lo stesso permesso necessario per considerarne attendibile uno. Un publisher impostato sul server può essere rimosso solo lì: togli la voce da `EXTENSION_LOCAL_PUBLIC_KEYS` e riavvia il backend.

Da quel momento, nulla di nuovo di quel publisher può essere installato o aggiornato. **Le estensioni già installate continuano a funzionare fino al successivo riavvio del backend.** Poi falliscono la verifica della firma: vengono contrassegnate come non riuscite e non caricate, e i loro dati vengono conservati, come quando [rimuovi una chiave](#removing-a-key) tua. Per fermare subito un'estensione, disinstallala.

La scheda Installate segnala ogni estensione installata il cui publisher non è più considerato attendibile. Se cambi idea, premi **Fidati del publisher…** nel riquadro dell'estensione nella sezione Community: se torna attendibile prima del successivo riavvio, l'estensione continua a essere caricata. Dopo un riavvio che non l'ha caricata, considera di nuovo attendibile il publisher e riavvia il backend ancora una volta.

### L'impronta della chiave {: #the-key-fingerprint }

L'impronta è un breve riepilogo della chiave del publisher (il suo hash SHA-256, mostrato in gruppi di quattro caratteri). Ti permette di verificare che la chiave di cui stai per fidarti sia quella che il publisher usa davvero, senza confrontare la chiave lunga. Se conosci il publisher, chiedigli la sua impronta attraverso un canale diverso dalla libreria e confronta le due.

Un riquadro mostra **Chiave non corrispondente** quando la libreria elenca per un publisher una chiave diversa da quella considerata attendibile sulla tua istanza: il publisher ha cambiato chiave, oppure la chiave elencata non è la sua. Nulla di quel publisher può essere installato o aggiornato dalla libreria finché la questione non è risolta. Turbo EA non sostituisce mai da sé la chiave attendibile. Verifica prima con il publisher, poi:

- **Se il publisher è stato considerato attendibile dalla pagina**, premi **Rimuovi** in **Publisher attendibili** nella scheda Installate, poi considera attendibile la nuova chiave dal riquadro dell'estensione.
- **Se il publisher è impostato sul server**, l'operatore sostituisce la voce in `EXTENSION_LOCAL_PUBLIC_KEYS` e riavvia il backend.

Le estensioni installate firmate dalla vecchia chiave falliscono il controllo al riavvio successivo, finché non installi le loro versioni firmate con la nuova chiave.

### Disattivare la fiducia nell'app {: #switching-in-app-trust-off }

La variabile d'ambiente del backend `EXTENSION_IN_APP_PUBLISHER_TRUST` stabilisce se i publisher possono essere considerati attendibili dalla pagina. Il valore predefinito è `true`. Disattivala nelle distribuzioni ospitate o blindate, dove gli amministratori non devono poter decidere di chi è il codice eseguito sul server.

Per disattivarla, impostala su `false` (nel tuo `.env` con Docker Compose, in `backend.extraEnv` con Helm) e riavvia il backend:

- Il pulsante **Fidati e installa** scompare e la finestra mostra al suo posto la [voce da aggiungere sul server](#trusting-a-publisher-on-the-server).
- I publisher considerati attendibili dalla pagina non lo sono più. Le loro estensioni falliscono la verifica della firma a quell'avvio e non vengono caricate; i loro dati vengono conservati.
- I publisher impostati in `EXTENSION_LOCAL_PUBLIC_KEYS` non sono interessati.

Riportala su `true` e riavvia il backend, e i publisher considerati attendibili dalla pagina lo saranno di nuovo.

### Dove viene conservato l'elenco dei publisher attendibili {: #where-the-list-of-trusted-publishers-is-kept }

I publisher considerati attendibili dalla pagina sono conservati in un file sul volume dati del backend, `data/extension_trust/publishers.json`, cifrato con una chiave derivata dal `SECRET_KEY` della tua istanza. Non si trovano nel database. Questo significa che:

- **Un'importazione del workspace o un ripristino del database non rende mai attendibile un publisher.** Su un nuovo host, considera di nuovo attendibile ciascun publisher.
- **L'elenco viene salvato nel backup insieme al volume dati**, come le estensioni installate.
- **Cambiare `SECRET_KEY` svuota l'elenco.** Considera di nuovo attendibili i publisher; fino ad allora, le loro estensioni falliscono la verifica della firma all'avvio del backend.

### Aggiornamenti

Quando la libreria pubblica una versione più recente di un'estensione che hai installato, il suo riquadro mostra **Installata *versione* · aggiornamento disponibile** e il suo pulsante riporta **Aggiorna a *versione***. Un aggiornamento passa per la stessa conferma e la stessa anteprima di una prima installazione. Anche l'aggiornamento di un pacchetto di dati può solo aggiungere, quindi non cambia mai ciò che una versione precedente ha messo sulla tua istanza.

Solo l'account GitHub che ha pubblicato per primo un'estensione può pubblicarne una nuova versione. La libreria rende disponibile una nuova estensione o una nuova versione 48 ore dopo la sua accettazione. Turbo EA non invia una notifica quando un'estensione della community ha una versione più recente: apri la sezione Community per vederla.

### Estensioni ritirate {: #withdrawn-extensions }

La libreria può ritirare un'estensione, alcune sue versioni o tutto ciò che un publisher ha pubblicato, e fornisce un motivo. Un'estensione ritirata scompare dalla sezione Community e non può più essere installata né aggiornata da essa. Una volta che la tua istanza ha letto l'elenco della libreria, anche un pacchetto di dati ritirato viene rifiutato da un file; un'estensione completa caricata come file no, perché sei tu a decidere di quali publisher ti fidi.

Dove è installata un'estensione ritirata, la sua riga nella scheda Installate mostra *Ritirata dalla libreria della community. Continua a funzionare qui; valuta di disattivarla o disinstallarla.* seguito dal motivo. **Turbo EA non la disattiva mai al posto tuo**: decidi tu se tenerla, disattivarla o disinstallarla.

Una volta al giorno, finché è installata un'estensione della community o di terze parti, l'istanza legge l'elenco dei ritiri della libreria. Quando un'estensione che esegui è stata ritirata, chiunque abbia un ruolo che concede `admin.manage_extensions` riceve una notifica nella campanella per quella versione, con il tipo **Aggiornamento estensione disponibile**. Questo controllo viene eseguito insieme al controllo giornaliero dello Store e si disattiva con esso, in [Admin → Impostazioni → Notifiche di aggiornamento](settings.md#update-notifications).

### Estensioni della community nella scheda Installate

Un pacchetto di dati porta un chip **Community · *publisher***, e un'estensione completa un chip **Terze parti · *publisher***. Passa il mouse sul chip per leggere da dove proviene l'estensione e che non è stata creata né verificata da Turbo EA. Nessuno dei due tipi richiede una licenza.

Disattivare o disinstallare un pacchetto di dati rimuove i campi che ha aggiunto ai tipi di scheda esistenti (i loro valori restano sulle schede, come con qualsiasi estensione). A differenza di altre estensioni, **non** nasconde i tipi di scheda portati dal suo contenuto: quei tipi di scheda, e le schede, i tag e le relazioni che ha aggiunto, restano come sono. Eliminali tu se non li vuoi più.

### Disattivare la sezione

La variabile d'ambiente del backend `EXTENSION_COMMUNITY_URL` indica da dove viene letto l'indice della libreria. Per impostazione predefinita punta alla libreria pubblica.

- **Per disattivare la sezione**, impostala su un valore vuoto (`EXTENSION_COMMUNITY_URL=` nel tuo `.env` con Docker Compose, un valore vuoto in `backend.extraEnv` con Helm) e riavvia il backend. La sezione Community scompare, il controllo giornaliero delle estensioni ritirate si ferma e l'istanza non contatta più la libreria. Le estensioni che hai installato continuano a funzionare.
- **Per usare una copia della libreria**, impostala sull'indirizzo dell'`index.json` di quella copia. I link **Sorgente** e **Segnala** non vengono allora mostrati.

Un'istanza senza accesso a Internet che mantiene il valore predefinito mostra *La libreria della community non è raggiungibile al momento.* nella sezione; disattiva la sezione per nasconderlo.

### Che cosa resta a tuo rischio

- **I controlli automatici non dimostrano che un'estensione sia sicura.** I controlli della libreria e i limiti propri di Turbo EA individuano i problemi noti. Non possono dirti che cosa farà il codice di un'estensione completa, né se i dati che un pacchetto aggiunge siano corretti.
- **Fidarsi di un publisher significa fidarsi anche delle sue versioni future**, finché resta in **Publisher attendibili**.
- **Un'estensione completa comporta tutti i rischi di un'[estensione autoprodotta](#what-it-can-do-and-the-risk-you-take)**, scritta da qualcuno esterno alla tua organizzazione.
- **Un pacchetto di dati non può eseguire codice né modificare i tuoi dati esistenti, ma può aggiungere cose che non vuoi.** Leggi l'anteprima prima di premere **Installa estensione**.
- **Disinstallare un pacchetto di dati non rimuove ciò che ha aggiunto.**

## L'ID della tua istanza

Ogni installazione genera una sola volta un **ID istanza** univoco (`TEA-XXXX-XXXX-XXXX`), mostrato in cima ad Admin → Estensioni con un pulsante di copia. Ti serve solo per un'estensione a pagamento o per una licenza emessa a te. È la tua identità di licenza: indicalo all'acquisto (lo Store integrato lo invia automaticamente; il checkout dello store online lo richiede) così ogni estensione acquistata per questa istanza — da qualsiasi amministratore, con qualsiasi e-mail — confluisce in un'unica licenza combinata. Identifica soltanto la tua istanza; non è mai una credenziale, quindi puoi condividerlo con il fornitore senza rischi.

![Estensioni — scheda Installate con l'ID istanza](../assets/img/it/93a_admin_estensioni_installate.png)

L'ID viaggia con un trasferimento del workspace, quindi il passaggio a un nuovo host mantiene valida la licenza. Le estensioni installate invece non viaggiano: un bundle del workspace contiene i campi, i valori e i calcoli aggiunti da un'estensione, ma non l'estensione stessa, quindi sul nuovo host le sue schede sembrano complete mentre lo Store propone **Installa**. Reinstalla lì ogni estensione (e incolla di nuovo la licenza per una a pagamento; carica di nuovo un'estensione autoprodotta e registra la sua chiave in `EXTENSION_LOCAL_PUBLIC_KEYS` sul nuovo host; per una di terze parti, [considera di nuovo attendibile il suo publisher](#trusting-a-publisher)) — l'importazione del workspace elenca le estensioni trovate che il nuovo host non ha installato. Dopo una **reinstallazione completa** l'istanza riceve un nuovo ID — chiedi al fornitore di riemettere la licenza per quello (un rapido «re-key» da parte sua).

## La scheda Store

La scheda **Store** funziona senza alcuna configurazione ed elenca le estensioni pubblicate dal fornitore come una griglia di riquadri compatti: logo, nome, stato (versione installata, stato della licenza o **Gratuito** quando l'etichetta si applica) e prezzo. Il prezzo di un'offerta gratuita segue l'etichetta **Gratuito**: viene mostrato solo finché qualcosa nella tua istanza o nello Store richiede una licenza. Fai clic su un riquadro per aprire un'ampia finestra di dettaglio: da un lato una galleria di schermate — scorrila con le frecce o le miniature e fai clic su una schermata per vederla a dimensione intera — e, accanto, la descrizione completa, i tag di categoria, i crediti di origine e licenza e le azioni. Quando lo store pubblica le note di rilascio dell'estensione, le due versioni più recenti compaiono sotto **Novità**, con un collegamento **Registro delle modifiche completo** alla pagina dell'estensione nello store. Le estensioni senza immagine mostrano un riquadro generato con le loro iniziali.

![Estensioni — scheda Store](../assets/img/it/93_admin_estensioni_store.png)

Un'offerta gratuita propone solo **Installa**. Le azioni Acquista, piano e prova descritte sotto compaiono solo su un'offerta venduta.

- **Acquista** apre la pagina di pagamento in una nuova scheda del browser. Non appena il pagamento è confermato, la licenza viene applicata automaticamente (una copia arriva anche via e-mail).
- **Acquista** è disponibile ogni volta che nessun abbonamento rinnova l'estensione per te: quando non hai una licenza per essa, durante e dopo una prova, e anche quando hai una licenza con data di fine emessa direttamente a te (una licenza di valutazione o offline) — prima di tale data, durante il suo periodo di tolleranza e dopo. Così puoi abbonarti prima della data di fine senza mai avere un'interruzione. Non è disponibile mentre un abbonamento rinnova l'estensione, né per una licenza senza data di fine.
- Alcune offerte sono vendute con **due piani**: mensile e annuale, di norma l'annuale scontato. La finestra dei dettagli propone allora **Acquisto mensile** e **Acquisto annuale** invece di un solo pulsante; entrambi portano allo stesso pagamento.
- **Installa** (o **Aggiorna** quando è pubblicata una versione più recente) scarica il pacchetto. Per un'estensione a pagamento verifica prima la licenza — se l'estensione non è ancora licenziata, una finestra propone di acquistarla o incollare una licenza, poi continua automaticamente. Il download passa per esattamente la stessa verifica della firma e la stessa anteprima di simulazione di un caricamento manuale. Le estensioni con demo mostrano un link **Guardalo in azione**. Il pulsante riporta **Aggiorna** solo per un'estensione già installata; altrimenti è un semplice **Installa** che scarica la versione pubblicata.

Il catalogo è organizzato in cinque sezioni — **Strategia, pianificazione e trasformazione**, **Governance e automazione**, **Integrazioni**, **Normative** e **Servizi** — ciascuna con la propria intestazione, così da vedere a colpo d'occhio di che tipo di offerta si tratta; ciò che il catalogo non ha classificato compare sotto **Altre** in fondo. All'interno delle sezioni, le pillole dei tag (commerciale, temi come integrazione e gratuita finché qualcosa nello Store o nella tua istanza richiede una licenza) fungono da filtro: sopra l'elenco compare una barra dei filtri, cliccando le pillole si restringe (più pillole si combinano), le sezioni senza corrispondenze scompaiono e **Tutte** ripristina la vista.

Un'**offerta di servizio** — qualcosa che non si installa, come un abbonamento di supporto — si vende e si licenzia come un'estensione, ma senza bundle. La sua scheda e la finestra dei dettagli offrono solo **Acquista**, non mostrano alcuna versione e lo dicono chiaramente; confermato l'acquisto, sulla scheda compare lo stesso chip di licenza (*Si rinnova il …*) e l'e-mail di conferma spiega come usare ciò che avete acquistato.

Lo Store non elenca né installa mai un'estensione autoprodotta o della community: lo Store rifiuta una chiave di estensione che inizia con `local-` o `community-`, così come un pacchetto scaricato la cui chiave di estensione differisce dall'offerta che hai installato. Le estensioni autoprodotte si caricano nella scheda Installate, e le estensioni della community si installano dalla sezione Community sotto le offerte proprie dello Store.

La scheda Store è in sola lettura e anonima: nessun account, nessun token, e nulla della tua istanza viene inviato — viene letto solo il catalogo pubblico del fornitore. Le istanze isolate non richiedono alcuna configurazione — la scheda mostra allora semplicemente un avviso cordiale — e usano il flusso basato su file qui sotto; il sito dello store del fornitore offre gli stessi acquisti e download da qualsiasi browser connesso a Internet. Se qualcosa tra la tua istanza e lo store blocca la richiesta — un proxy, un firewall o una protezione anti-bot davanti allo store —, la scheda lo segnala e indica lo stato HTTP ricevuto, così un'istanza bloccata non viene mai scambiata per una isolata.

L'istanza **controlla inoltre il catalogo una volta al giorno** e segnala i cambiamenti, così una nuova estensione — o una correzione di sicurezza per una già in uso — non deve attendere che qualcuno apra per caso questa pagina. Gli amministratori (chiunque abbia un ruolo che concede `admin.manage_extensions`) ricevono una notifica nella campanella quando una nuova estensione viene pubblicata nello store e un'altra quando un'estensione installata ha una versione più recente. Ogni cambiamento viene annunciato una sola volta e una giornata di rilasci intensa arriva come una notifica per tipo anziché una per estensione. Non viene scaricato né installato nulla: la notifica ti porta semplicemente qui. Il controllo giornaliero può essere disattivato del tutto in [Admin → Impostazioni → Notifiche di aggiornamento](settings.md#update-notifications).

La scheda mostra anche quando lo store è stato letto l'ultima volta e un pulsante **Verifica ora** che esegue subito il controllo e riporta ciò che ha trovato: puoi così confermare che il controllo quotidiano funziona senza aspettare un giorno. Se un controllo non è riuscito, il motivo viene mostrato qui anziché restare silenzioso.

## Prove

Le prove si applicano solo a un'estensione venduta. Una tale estensione può offrire una **prova gratuita di 30 giorni** — cerca il pulsante **Avvia la prova di 30 giorni** nella scheda Store (o l'opzione di prova sul sito web dello store). Avviare una prova funziona come un acquisto senza pagamento: non serve alcuna carta di credito, la licenza si aggiorna automaticamente (una copia arriva anche via e-mail per le installazioni isolate) e l'estensione funziona con tutte le funzionalità per 30 giorni.

- Ogni istanza Turbo EA può provare una determinata estensione **una sola volta**.
- Una prova termina esattamente alla data di fine — non c'è periodo di tolleranza. L'estensione smette quindi di funzionare finché non ti abboni; **i tuoi dati non vengono mai eliminati** e tutto torna nel momento in cui viene applicata una licenza in abbonamento.
- La scheda «Installate» mostra i diritti di prova come **Prova fino al …**.
- Le prove terminano da sole — non c'è nulla da annullare e non viene mai addebitato nulla.

## Installare un'estensione

1. Per un'estensione a pagamento, applica prima la licenza se non lo hai già fatto (vedi sotto). Un'estensione gratuita o autoprodotta non ne richiede alcuna.
2. Apri **Admin → Estensioni**, premi **Installa da file…** sopra il catalogo nella scheda Store o sopra l'elenco nella scheda Installate (e dentro l'avviso mostrato quando lo store non è raggiungibile) e carica il file `.teax` ricevuto o creato.
3. Turbo EA verifica la firma e apre una **finestra di installazione** con un'**anteprima**: per le estensioni con contenuti è una simulazione di ogni tipo di scheda, gruppo di tag, scheda e relazione che l'estensione creerebbe o aggiornerebbe — non viene ancora scritto nulla.
4. Controlla l'anteprima — scorre all'interno della finestra — e premi **Installa estensione** in fondo alla finestra, dove il pulsante resta comunque, per quanto lunga sia l'anteprima.
5. Se l'estensione contiene codice backend, un avviso chiede di riavviare il container backend (`docker compose restart backend`). Le estensioni di contenuto e di interfaccia sono attive subito — gli utenti vedono la nuova interfaccia al prossimo caricamento della pagina.

Caricare due volte lo stesso pacchetto è sicuro — l'anteprima mostra tutto come «saltato» e l'applicazione non cambia nulla.

## Aggiornare un'estensione

Quando lo store pubblica una versione più recente di un'estensione installata, la scheda Installate mostra un chip **Aggiorna a X** accanto alla versione (e il pulsante della scheda Store diventa **Aggiorna**). Nella scheda Store il riquadro dell'estensione riporta entrambe le informazioni in un unico chip — la versione che hai e il fatto che c'è un aggiornamento disponibile, per esempio **Installata 1.0.0 · aggiornamento disponibile** — così un'estensione installata non sembra mai una ancora da installare. Un clic su **Aggiorna a X** o **Aggiorna** verifica la firma e scarica il bundle, quindi mostra **che cosa contiene la versione** — le note di rilascio dell'estensione, con un collegamento **Registro delle modifiche completo** al resto — con **Installa** e **Annulla**. Nulla viene scritto finché non si preme **Installa**; **Annulla** elimina il download. Una prima installazione non ha una versione precedente con cui confrontarsi e continua ad applicarsi con un solo clic. Durante un'installazione o un aggiornamento il pulsante (o il chip) mostra un indicatore di avanzamento e resta disabilitato fino al termine, e la finestra di installazione mostra l'operazione da qualunque punto tu l'abbia avviata. Valgono due protezioni:

- Aggiornare un'estensione che hai deliberatamente **disattivato** la lascia disattivata: la nuova versione arriva su disco, ma i suoi contenuti restano nascosti e nulla viene eseguito finché non la riattivi.
- Installare un pacchetto **più vecchio** della versione installata richiede prima una conferma esplicita: un downgrade potrebbe non comprendere i dati scritti dalla versione più recente. In nessun caso viene eliminato qualcosa.

Quando ci sono aggiornamenti dello store in attesa, accanto a **Installa da file…** compare, in entrambe le schede, un pulsante **Aggiorna tutte (N)**. Apre un unico riepilogo di tutti gli aggiornamenti: ogni estensione con la versione installata e quella nuova, e le sue note di rilascio quando ne apri la riga. Premi **Aggiorna N estensioni** e Turbo EA le aggiorna una dopo l'altra senza chiedere altro. Se una fallisce, le altre vengono comunque aggiornate. **Interrompi** termina l'operazione non appena l'estensione in corso è completata. Tieni aperta la pagina finché non compare il resoconto finale: anche lasciarla termina l'operazione. L'operazione termina anche quando un aggiornamento non si conclude né fallisce, in modo che due aggiornamenti non vengano mai eseguiti contemporaneamente; quelli successivi non sono stati toccati e puoi premere di nuovo **Aggiorna tutte** una volta che quell'aggiornamento si è risolto. Il resoconto finale elenca che cosa è stato aggiornato, che cosa è fallito e perché, che cosa è stato saltato e se il backend deve essere riavviato. Un aggiornamento che richiede prima una licenza è elencato ma non incluso: aggiorna quell'estensione singolarmente. Le estensioni della [libreria della community](#community-library) non fanno mai parte di **Aggiorna tutte**, perché ciascuno dei loro aggiornamenti si ferma sulla propria anteprima.

Quando l'aggiornamento viene applicato, tutte le persone che possono usare l'estensione ricevono una notifica **Estensione aggiornata** nella campanella e possono aprire da lì le stesse note di rilascio. Un pacchetto di dati della community fa eccezione: il suo aggiornamento non invia alcuna notifica e solo gli amministratori possono leggerne le note di rilascio. È attiva per impostazione predefinita e non viene mai inviata per e-mail; ognuno può silenziarla nelle proprie preferenze di notifica.

## Licenze e rinnovo

Questa sezione si applica a un'estensione a pagamento o a una licenza emessa direttamente a te. Le estensioni gratuite e autoprodotte non ne hanno bisogno.

Quando nulla sulla tua istanza richiede una licenza (non ce n'è nessuna installata, ogni estensione installata è gratuita e lo Store non vende nulla), la scheda Installate non mostra alcun avviso di licenza, solo un semplice pulsante **Inserisci licenza…**. Quando qualcosa ne richiede una e non ce n'è ancora nessuna installata, la scheda mostra l'avviso *Nessuna licenza installata* con lo stesso pulsante. I suggerimenti di acquisto nella scheda Store e sull'ID istanza seguono la stessa regola.

Applica una licenza tramite **Inserisci licenza…** nella scheda Installate (incolla il testo o carica il file); il pulsante compare anche su ogni riga di estensione che ne ha bisogno. La pagina mostra quindi l'intestatario e un badge per ogni diritto con la sua scadenza.

La tua istanza mantiene **una sola licenza alla volta** — applicarne una nuova sostituisce la precedente. Le licenze emesse dallo Store contengono sempre tutti gli acquisti effettuati per la tua istanza, quindi la sostituzione è sicura. Se possiedi anche licenze emesse manualmente, chiedi al tuo fornitore una licenza combinata invece di applicare file per singola estensione; se una licenza applicata rimuovesse diritti ancora coperti da quella attuale, Turbo EA li elenca e chiede prima conferma (in nessun caso vengono eliminati dati).

Quando un diritto supera la scadenza entra in un **periodo di tolleranza** (30 giorni per impostazione predefinita): tutto continua a funzionare e gli amministratori vedono un avviso. Dopo la tolleranza l'estensione viene **disattivata dolcemente** — le sue pagine spariscono, la sua API rifiuta le richieste, i suoi processi in background si fermano. **Nessun dato viene mai cancellato.** Applicare una licenza rinnovata ripristina tutto all'istante, senza riavvio.

Le licenze acquistate tramite lo Store si rinnovano da sole sulle istanze connesse: dopo ogni pagamento andato a buon fine, l'istanza recupera automaticamente la licenza estesa — niente da incollare. Su un'istanza isolata il rinnovo è: incollare il file di licenza aggiornato ricevuto via e-mail (o richiederlo al fornitore) — nient'altro.

### Passare da una licenza emessa direttamente a un abbonamento

Una licenza emessa direttamente a te — ad esempio per una valutazione — ha una data di fine e non si rinnova. Per mantenere in funzione l'estensione, abbonati dalla scheda **Store** (**Acquista** sul riquadro dell'estensione o nella sua finestra dei dettagli) in qualsiasi momento prima o dopo tale data. **Rinnova** nella scheda Installate porta allo stesso punto: quando lo store non ha una licenza più recente per te, la finestra di dialogo che si apre offre **Acquista** per quell'estensione accanto al campo per incollare una licenza.

La licenza fornita con il tuo acquisto sostituisce quella che possiedi. Se quella che possiedi copre anche altre estensioni che la licenza acquistata non include, Turbo EA si ferma prima di applicarla, elenca tali estensioni e chiede conferma — la stessa conferma di una licenza incollata. Se annulli, non cambia nulla e il tuo acquisto non va perso: la sua licenza è nell'e-mail di conferma, da incollare quando vuoi. Per tenere tutto sotto un'unica licenza, chiedi prima al tuo fornitore di aggiungere gli altri diritti alla tua licenza dello store.

### Stato del rinnovo automatico e disdetta

Ogni chip di entitlement dice cosa accade alla sua data: **Si rinnova il {data}** per un abbonamento attivo, oppure **Scade il {data} — non sarà rinnovato** dopo una disdetta. L'informazione proviene dalla licenza firmata stessa, quindi è corretta anche sulle istanze isolate — il file di licenza inviato via e-mail dopo ogni modifica dell'abbonamento porta lo stato aggiornato; incollalo e il chip è attuale.

Per vedere la data di rinnovo, disdire o ripristinare il rinnovo automatico, cambiare il metodo di pagamento o scaricare le fatture, usa **Gestisci abbonamento** accanto al nome del licenziatario (visibile per le licenze acquistate nello Store). Apre il tuo portale di fatturazione in una nuova scheda — nessun account necessario. Su un'istanza isolata il pulsante non può raggiungere lo store; usa invece il link **Gestisci abbonamento** presente in ogni e-mail di licenza (serve Internet solo al tuo browser, non alla tua istanza Turbo EA).

La disdetta non spegne mai nulla immediatamente: l'estensione continua a funzionare fino alla fine del periodo pagato, poi si applica il normale flusso di tolleranza + disattivazione morbida. **I tuoi dati non vengono mai eliminati**, e riabbonarsi ripristina tutto.

## Abilitare, disabilitare e disinstallare

- L'interruttore **Abilitata** disattiva subito l'estensione (senza riavvio) e può essere riattivato in qualsiasi momento. Per i pacchetti di contenuto questo nasconde i loro tipi di scheda dal metamodello — le schede restano dove sono.
- **Disinstalla** rimuove i file dell'estensione e nasconde i suoi tipi di scheda dal metamodello. Le schede e le tabelle proprie dell'estensione vengono deliberatamente conservate, e tutto — tipi inclusi — ricompare in caso di reinstallazione.

## Permessi

L'intera pagina e tutte le sue rotte API sono protette dal permesso dedicato `admin.manage_extensions` (assegnato al ruolo Admin integrato). Considerare attendibile un publisher della community, o rimuoverne uno, richiede un secondo permesso, `admin.trust_extension_publishers`, che per impostazione predefinita ha solo il ruolo Admin (vedi [Considerare attendibile un publisher](#trusting-a-publisher)). Le estensioni possono definire chiavi di permesso proprie (`ext.<nome>.…`), che compaiono in **Admin → Utenti e ruoli** una volta caricata l'estensione.

## Funzionalità di campo avanzate

Alcune estensioni sbloccano **tipi di campo personalizzati** — nuovi tipi oltre a quelli integrati (ad esempio una valutazione configurabile da 1 a 5 o da 0 a 10). Compaiono nell'editor dei campi del metamodello **solo finché l'estensione che li fornisce è installata e provvista di licenza**. Se tale estensione viene in seguito disattivata o la sua licenza scade, i valori già inseriti continuano a essere mostrati come testo di sola lettura — nulla viene svuotato o eliminato — e i tipi personalizzati scompaiono semplicemente dall'editor dei campi finché l'estensione non è di nuovo attiva.

### Campi che un'estensione aggiunge ai tuoi tipi di card

Un'estensione può aggiungere una sezione di campi a un tipo di card esistente (per esempio un blocco di attributi normativi sulle Applicazioni). Questi campi possono essere **modificati solo finché l'estensione è abilitata e con licenza** (un abbonamento attivo, il suo periodo di tolleranza o un'estensione gratuita). Quando l'estensione è disabilitata o la sua licenza scade:

- i valori restano su ogni card e rimangono visibili — nulla viene svuotato o eliminato;
- i campi diventano **di sola lettura** ovunque: sulla card (contrassegnati da un lucchetto e da un chip **sola lettura**), nella modifica in griglia e nella modifica di massa dell'inventario, nelle importazioni da foglio di calcolo, tramite l'API REST, il server MCP e altre estensioni. Una modifica a uno di essi viene rifiutata con l'errore `extension_fields_locked`; salvare una card senza toccarli ne mantiene i valori;
- le importazioni da ServiceNow o da un'altra piattaforma, e il rollback di un batch nel registro di audit, lasciano tale campo al valore attuale e segnalano che è stato saltato, mentre il resto del record viene applicato.

Applicare una licenza rinnovata o riabilitare l'estensione rende subito di nuovo modificabili i campi, senza riavvio. Nell'editor del metamodello questi campi restano attribuiti alla loro estensione: rimuovere o aggiungere tale attribuzione non è possibile. Finché l'estensione è installata e abilitata, salvare il tipo di card nell'editor del metamodello o importare un bundle di workspace non rimuove mai la sezione, i campi o i sottotipi che ha aggiunto: l'editor non offre l'eliminazione per essi (una sezione tua che contiene uno dei suoi campi può essere eliminata dopo aver spostato quel campo altrove), e l'unico modo per rimuoverli è disabilitare o disinstallare l'estensione. Puoi comunque rinominare la sezione, spostare i suoi campi in sezioni tue e cambiare l'etichetta di un campo: il salvataggio del tipo di card e un riavvio mantengono queste modifiche. I campi spostati restano dove li hai messi, ma l'aggiornamento dell'estensione o la sua riattivazione ripristina il nome della sezione e le etichette dei campi definiti dall'estensione. Se un campo di questo tipo è andato perso in altro modo, viene ripristinato automaticamente al successivo avvio. Ciò che un'estensione disabilitata o disinstallata ha lasciato (per esempio una sezione mantenuta perché contiene un campo tuo) può essere eliminato come qualsiasi altra sezione.

### Date del ciclo di vita impostate da un'estensione {: #lifecycle-dates-set-by-an-extension }

Un'estensione può mantenere aggiornate da sola determinate fasi del ciclo di vita di alcune schede — ad esempio una regola che ricava le date **Active** e **End of Life** di un'applicazione dalle date delle sue relazioni. Finché lo fa, quelle date sono impostate **automaticamente**: la sezione Ciclo di vita della scheda le contrassegna con un chip **Automatico** che indica l'estensione, e nessuno può modificarle a mano — né nella scheda, né con un'importazione da foglio di calcolo (che le salta e segnala quante), né con l'API REST o il server MCP (che rifiutano entrambi con l'errore `lifecycle_maintained`). Le altre fasi della scheda restano modificabili, tenute in ordine cronologico con quelle automatiche. Per farlo, un'estensione ha bisogno del grant `core.cards.maintain_lifecycle` (vedi sotto).

Il blocco vale **solo finché l'estensione è abilitata e con licenza**. Disabilitarla o disinstallarla, o lasciar scadere la licenza, rende subito di nuovo modificabili tutte le date — senza riavvio — e **non elimina mai un valore**: le date impostate dall'estensione restano sulla scheda finché qualcuno non le modifica. Per tutto il resto le date automatiche sono normali date del ciclo di vita: compaiono nella **Cronologia** della scheda sotto l'estensione, possono invalidare l'approvazione di una scheda approvata come qualsiasi altra modifica, e i report che leggono il ciclo di vita — il [report Costi](../guide/reports.md#cost-report), il [report Ciclo di vita](../guide/reports.md#lifecycle-report) e i report con [viaggio nel tempo](../guide/reports.md#time-travel) — le seguono.

Il **testo di aiuto del campo** — una guida comprimibile mostrata sotto un campo durante l'inserimento dei dati — non richiede alcuna estensione: dalla versione 2.174.0 qualsiasi amministratore del metamodello lo scrive nell'editor dei campi (vedi [Metamodello](metamodel.md)). Un'estensione può comunque fornire un testo di aiuto con i campi che aggiunge; quel testo compare in sola lettura nell'editor dei campi.

## Grant di accesso ai dati {: #data-access-grants }

La maggior parte delle estensioni lavora solo con i propri dati. Un'estensione che si integra con i dati del core — ad esempio un connettore che sincronizza i todo con un task tracker esterno come Jira o MS Planner ([#921](https://github.com/vincentmakes/turbo-ea/discussions/921)) — deve dichiarare dei **grant** nel proprio manifest firmato:

- `core.todos.read` / `core.todos.write` — leggere o modificare i todo tramite l'SDK delle estensioni. La scrittura include la lettura. Sui todo di sistema (come le richieste di firma) un'estensione di sincronizzazione può solo impostare il riferimento esterno mostrato come chip — non può mai completarli, modificarli, riassegnarli o eliminarli, e i todo di un'altra estensione restano intoccabili.
- `core.events.todo` — ricevere gli eventi di modifica dei todo, così un connettore reagisce subito invece di attendere il prossimo ciclo di polling.
- `core.users.read` — consultare gli utenti (solo nome, e-mail e stato attivo) così che un connettore possa abbinare gli assegnatari agli account dello strumento esterno. Nessun dato su ruoli, accessi o preferenze viene esposto, e le estensioni non possono mai modificare gli utenti.
- `core.cards.read` — leggere schede, relazioni e il metamodello, ad esempio perché un connettore possa abbinare le vostre applicazioni ai record di un sistema esterno. Le schede archiviate restano fuori dalla vista.
- `core.cards.write` — creare, aggiornare o archiviare schede e aggiungere relazioni, con esattamente la stessa validazione applicata dall'editor dell'app. Gli aggiornamenti uniscono i valori dei campi invece di sostituirli, così un'estensione non può mai cancellare dati che non gestisce, e **non esiste l'eliminazione definitiva** — l'archiviazione, con la sua finestra di ripristino, è l'unica rimozione possibile per un'estensione.
- `core.events.card` — ricevere gli eventi di modifica di schede e relazioni, così che un connettore reagisca subito ai cambiamenti dell'inventario invece di attendere il prossimo ciclo di polling.
- `core.notifications.channel` — recapitare le notifiche che avete attivato su un canale proprio dell'estensione, ad esempio un messaggio di chat. L'estensione riceve titolo, messaggio e collegamento di una notifica oltre al vostro identificativo utente; non riceve il vostro indirizzo e-mail a meno che dichiari anche `core.users.read`, e non riceve mai un tipo che non avete attivato per essa. Le notifiche che restano solo nella campanella non vengono mai inviate a un canale di estensione. Ogni canale di estensione parte **disattivato** per tutti i tipi di notifica, compresi gli avvisi amministrativi (nuova estensione, aggiornamento di un'estensione, aggiornamento di Turbo EA): aprite le preferenze di notifica dalla campanella e attivate la colonna del canale per i tipi che volete ricevere lì. Un avviso già mostrato nella campanella prima dell'attivazione del canale non viene inviato di nuovo.
- `core.adr.read` — leggere le decisioni di architettura (riferimento, titolo, stato, card collegate e i dati propri dell'estensione su di esse).
- `core.adr.write` — registrare una decisione di architettura come **bozza** e collegarla a card attive, per esempio un'estensione che annota l'esito di un'analisi come decisione da esaminare. La scrittura include la lettura. Un'estensione non può mai firmare una decisione, inviarla in revisione né cambiarne lo stato — restano ai vostri utenti — e può salvare dati sul record solo sotto le proprie chiavi `ext.<key>.*`. Ogni registrazione è annotata in Admin → Registro di audit come batch `ext:<key>`.
- `core.risks.read` — leggere il registro dei rischi (riferimento, titolo, categoria, livello, stato, responsabile, card collegate).
- `core.risks.write` — segnalare un rischio e collegarlo a card, per esempio una regola che registra un rischio quando un'applicazione senza responsabile supera una soglia di costo. La scrittura include la lettura. Un rischio segnalato così mostra **Estensione** come origine nel registro, riceve il riferimento dalla stessa sequenza degli altri e il suo responsabile riceve il todo e la notifica consueti. Un'estensione può in seguito modificare titolo, descrizione, responsabile e data obiettivo dei rischi che **essa** ha segnalato — mai quelli di altri, e mai lo stato di un rischio: farlo avanzare, accettarlo e chiuderlo restano ai vostri utenti.
- `core.notifications.send` — inviare una notifica a persone indicate, per esempio «una regola che hai impostato è appena scattata». Arriva come tipo **Avviso estensione**, oppure come un tipo che l'estensione dichiara per sé e che ottiene così una riga propria nelle preferenze di notifica di ciascuno (in-app attivo, email disattivata per impostazione predefinita) — in entrambi i casi ogni persona decide se raggiunge la campanella, la casella di posta o un canale dell'estensione, e può disattivarla. Alcune di queste notifiche aprono i dettagli nell'app al clic, offrendo la card correlata e la pagina propria dell'estensione solo a chi può aprirle. Il link di una notifica del genere può puntare solo all'interno di Turbo EA.
- `core.cards.maintain_lifecycle` — impostare automaticamente determinate fasi del ciclo di vita delle schede e bloccarle contro le modifiche manuali finché l'estensione è attiva (vedi [Date del ciclo di vita impostate da un'estensione](#lifecycle-dates-set-by-an-extension)). Disabilitare l'estensione o una licenza scaduta rimuove il blocco e conserva i valori.
- `core.stakeholders.write` — assegnare o rimuovere ruoli di stakeholder sulle card, usando esattamente i ruoli definiti dal tipo di card. È un grant separato da `core.cards.write` perché un ruolo di stakeholder conferisce alla persona permessi sulla card.
- `core.surveys.read` — leggere nome, stato e tasso di risposta di un sondaggio.
- `core.surveys.write` — inviare un sondaggio di manutenzione dei dati agli stakeholder di un insieme di card, per esempio una regola pianificata che chiede ai responsabili di ogni applicazione critica sotto l'obiettivo di qualità dei dati di completare le loro card — una richiesta per persona invece di un todo per card. La scrittura include la lettura. Il sondaggio compare in **Admin → Sondaggi** senza autore, i suoi campi sono esattamente quelli definiti dal tipo di card e ogni persona riceve la consueta notifica del sondaggio. Un'estensione non può mai chiudere un sondaggio né applicarne le risposte — restano a voi — e annullare l'esecuzione che lo ha inviato (Admin → Registro di audit) chiude il sondaggio e ritira le richieste a cui nessuno aveva ancora risposto.
- `core.agent.tools` — offrire alcune delle operazioni proprie dell'estensione agli assistenti IA tramite il [server MCP](mcp.md#extension-operations), come elencare o creare i record dell'estensione. Un assistente le vede solo finché l'estensione è installata, abilitata e con licenza, e solo quelle che i permessi del suo utente consentono; le chiama con l'accesso personale di quell'utente, quindi i controlli dei permessi dell'estensione si applicano come nell'app web. La configurazione dell'estensione — impostazioni, credenziali, test di connessione, dati demo — non viene mai offerta, così come i download di file.

I grant fanno parte del bundle firmato: sono fissati al momento del confezionamento e visibili prima dell'installazione. Valgono solo finché l'estensione è installata, abilitata e con licenza — disabilitarla o lasciar scadere la licenza revoca l'accesso immediatamente, senza riavvio. Ogni modifica fatta da un'estensione è registrata in **Admin → Log di audit** con origine **Estensione**, e un todo replicato da un tracker esterno mostra un chip che rimanda all'elemento esterno.

Ogni modifica fatta da un'estensione compare in **Admin → Registro di audit** come batch `ext:<chiave>` con le differenze campo per campo, e da lì può essere annullata come qualsiasi altro batch. Gli operatori hanno l'ultima parola: la variabile d'ambiente `EXTENSION_WRITES_ENABLED=false` sospende tutte le scritture delle estensioni (le letture continuano) una volta che il backend è stato riavviato — con Docker Compose, impostatela in `.env` ed eseguite `docker compose up -d` — e `EXTENSION_MAX_WRITES_PER_BATCH` / `EXTENSION_MAX_BATCHES_PER_MINUTE` limitano quanto una singola estensione può cambiare per batch e al minuto.

## Dove compaiono le pagine delle estensioni

Le pagine delle estensioni compaiono nella navigazione una volta che l'estensione è installata e provvista di licenza — di solito come una propria voce di menu di primo livello, anche se alcune vengono collocate dentro un menu del core accanto alle voci integrate: i report sotto il menu **Report**, e le pagine di governance, rischio o conformità sotto **GRC**. Una pagina raggruppata torna a essere una voce di primo livello quando il suo menu non è disponibile — il modulo è disattivato, oppure non hai il permesso relativo — così non scompare mai dalla navigazione.
