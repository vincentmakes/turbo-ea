# Metamodello

Il **Metamodello** definisce l'intera struttura dati della piattaforma — quali tipi di card esistono, quali campi hanno, come si relazionano tra loro e come sono strutturate le pagine di dettaglio delle card. Tutto è **guidato dai dati**: configurate il metamodello attraverso l'interfaccia di amministrazione, non modificando il codice.

![Configurazione del metamodello](../assets/img/it/20_admin_metamodello.png)

Navigate su **Admin > Metamodello** per accedere all'editor del metamodello. Ha sette schede: **Tipi di card**, **Tipi di relazione**, **Calcoli**, **Tag**, **Grafo del metamodello**, **Principi EA** e **Regolamenti di conformità**.

## Tipi di card

La scheda Tipi di card elenca tutti i tipi nel sistema. Turbo EA viene fornito con 14 tipi predefiniti distribuiti su quattro livelli architetturali:

| Livello | Tipi |
|---------|------|
| **Strategy & Transformation** | Objective, Platform, Initiative |
| **Business Architecture** | Organization, Business Capability, Business Context, Business Process |
| **Application & Data** | Application, Interface, Data Object |
| **Technical Architecture** | IT Component, Tech Category, Provider, System |

### Categorie (livelli architetturali)

Ogni tipo di card appartiene a una **categoria**: il livello architetturale in cui è raggruppato. L'ordine delle categorie è l'ordine dei livelli ovunque siano disegnati: il filtro dei tipi dell'inventario, il **grafo del metamodello** e le corsie della Layered Dependency View, ciascuno nel colore della propria categoria e nella lingua di chi legge.

- **I quattro livelli predefiniti sono bloccati.** Strategia e trasformazione, Architettura aziendale, Applicazioni e dati e Architettura tecnologica non possono essere rinominati, ricolorati o eliminati, e sono tradotti in tutte le lingue supportate.
- **Create i vostri.** Nel campo **Categoria** dell'editor del tipo o di **+ Nuovo tipo**, digitate un nome che non esiste ancora e scegliete **Crea la categoria «…»**. Scegliete un colore, aggiungete eventualmente le traduzioni e il tipo passa nella nuova categoria.
- **Spostate qualsiasi tipo.** Anche i tipi predefiniti si possono spostare: ad esempio, mettete Interface in un livello personalizzato *Integrazione*.
- **Gestisci categorie.** Il pulsante **Gestisci categorie**, accanto a **+ Nuovo tipo**, elenca tutte le categorie con il loro colore e il numero di tipi di card che le usano. Le frecce cambiano l'ordine dei livelli (un livello personalizzato può stare tra due predefiniti), la matita rinomina, ricolora o traduce una categoria personalizzata e il cestino la elimina. Una categoria ancora usata da un tipo di card non si può eliminare: spostate prima i suoi tipi in un'altra categoria.

![Gestisci categorie](../assets/img/it/100_admin_metamodello_categorie.png)

### Creazione di un tipo personalizzato

Cliccate su **+ Nuovo tipo** per creare un tipo di card personalizzato. Configurate:

| Campo | Descrizione |
|-------|-------------|
| **Key** | Identificatore univoco (una lettera seguita da lettere e cifre, senza spazi né altri caratteri, ad esempio `myCustomType`) — non può essere modificato dopo la creazione |
| **Etichetta** | Nome visualizzato nell'interfaccia |
| **Icona** | Nome dell'icona Google Material Symbol |
| **Colore** | Colore del brand per il tipo (utilizzato nell'inventario, nei report e nei diagrammi) |
| **Categoria** | Il livello architetturale in cui è raggruppato il tipo: scegliete una categoria esistente o digitate un nuovo nome per crearne una (vedi [Categorie](#categorie-livelli-architetturali)) |
| **Elemento ArchiMate** | Facoltativo: l'elemento ArchiMate con cui le card di questo tipo sono disegnate nei diagrammi ArchiMate (vedi [Mappatura ArchiMate®](#archimate-mapping)) |
| **Ha gerarchia** | Se le card di questo tipo possono avere relazioni genitore/figlio |
| **Consenti loghi personalizzati** | Se gli editor possono caricare un logo per ogni scheda, mostrato al posto dell'icona del tipo (attivo di serie per Applicazione e Componente IT) |

### Modifica di un tipo

Cliccate su qualsiasi tipo per aprire il **Cassetto dettaglio tipo**. Qui potete configurare:

#### Colore del tipo

Ogni tipo di card — compresi quelli integrati — ha un colore personalizzabile usato nell'inventario, nei report, nelle viste delle dipendenze e nei diagrammi. Questo consente di allineare Turbo EA alle convenzioni visive della vostra organizzazione. Per colorare in un solo passaggio tutti i tipi di card associati in base al loro livello ArchiMate®, usate **Applica i colori ArchiMate** (vedere [Colori ArchiMate](#archimate-colours)).

- Scegliere un colore con il campione di colore nel pannello. Un avviso appare quando il colore scelto ha un contrasto molto basso su sfondi chiari o scuri.
- I tipi predefiniti mostrano un pulsante di **ripristino** accanto al campione di colore quando il colore differisce dal valore predefinito di Turbo EA, così è sempre possibile tornare alla palette standard.
- Il testo mostrato sopra i colori del tipo (chip, forme dei diagrammi) passa automaticamente dal nero al bianco per la leggibilità, sia in modalità chiara sia in modalità scura.
- Il selettore mostra un'**anteprima dal vivo** accanto alla palette: nome del tipo, chip, icona della scheda, sottotipo, pillola dell'ID scheda e un nodo della vista delle dipendenze, resi una volta in modalità chiara e una in modalità scura, aggiornati durante la selezione.

#### Campi { #fields }

I campi definiscono gli attributi personalizzati disponibili sulle card di questo tipo. Ogni campo ha:

| Impostazione | Descrizione |
|--------------|-------------|
| **Key** | Identificatore univoco del campo |
| **Etichetta** | Nome visualizzato |
| **Tipo** | text, multiline_text, number, cost, percentage, boolean, date, url, single_select o multiple_select. Una percentuale è un numero da 0 a 100, mostrato come barra di avanzamento e modificato con un cursore o digitato con precisione. Un booleano si sceglie da un elenco Sì / No, con **Nessuno** per svuotarlo, ed è mostrato come etichetta verde *Sì* o blu *No*, oppure come — se non impostato, ciò che il filtro **(vuoto)** dell'inventario trova |
| **Opzioni** | Per i campi di selezione: le scelte disponibili con etichette e colori opzionali. Riordinatele con le frecce su e giù accanto a ogni opzione: menu e filtri elencano le opzioni in quell'ordine, e i chip di un valore a scelta multipla lo seguono su ogni card. |
| **Testo di aiuto** | Indicazioni facoltative per il campo. Durante la lettura di una card compare come icona informativa accanto all'etichetta del campo (passaci sopra il cursore o dagli il focus per leggere il testo) e come tooltip sull'intestazione di colonna del campo nell'Inventario; durante la modifica di una card la stessa icona è accanto al campo. Viene scritto per lingua e può essere impostato da qualsiasi amministratore del metamodello; su un campo fornito da un'estensione è di sola lettura |
| **Obbligatorio** | Se il campo è obbligatorio — vedi le regole di applicazione qui sotto |
| **Qualità dei dati** | Il contributo di ciascun campo al punteggio è gestito nel pannello **Qualità dei dati** (vedi sotto) |
| **Sola lettura** | Impedisce la modifica manuale (utile per i campi calcolati) |

**Come vengono applicati i campi obbligatori.** La creazione di una scheda non richiede mai questi campi: le schede possono essere create rapidamente e completate in seguito. Finché un campo obbligatorio resta vuoto, il punteggio di qualità dei dati della scheda rimane a **0** e la pagina di dettaglio mostra un banner di avviso con i campi da compilare. Quando si modifica una sezione della scheda, un campo obbligatorio ancora vuoto è contrassegnato da una nota ma non impedisce il salvataggio della sezione, così una scheda può essere completata un campo alla volta; svuotare un campo obbligatorio già valorizzato viene rifiutato, sia nell'editor sia dall'API. I campi booleani e in sola lettura (calcolati) sono esenti.

Gli attributi integrati Descrizione, Ciclo di vita e Sottotipo non sono campi, ma ciascuno ha una propria riga nell'editor del tipo di card, con un pulsante di modifica, dove può essere reso obbligatorio (vedi [Attributi integrati obbligatori](#required-built-in-attributes)).

Cliccate su **+ Aggiungi campo** per creare un nuovo campo, o cliccate su un campo esistente per modificarlo nella **Finestra editor campo**.

#### Sezioni

I campi sono organizzati in **sezioni** nella pagina di dettaglio della card. Potete:

- Creare sezioni con nome per raggruppare campi correlati
- Impostare le sezioni su layout a **1 colonna** o **2 colonne**
- Organizzare i campi in **gruppi** all'interno di una sezione (visualizzati come sotto-intestazioni comprimibili)
- Riordinare i campi all'interno di una sezione trascinandoli e spostare un campo in un'altra sezione tramite la sua azione **sposta**
- Togliere un campo dal suo gruppo rilasciandolo nella zona **Rilasci qui per togliere un campo dal suo gruppo**, in fondo a ogni colonna che contiene un gruppo: il campo finisce alla fine di quella colonna, fuori da qualsiasi gruppo

Il nome speciale di sezione `__description` aggiunge campi alla sezione Descrizione della pagina di dettaglio della card.

#### ID scheda

Attiva la **generazione ID scheda** per assegnare alle schede di questo tipo un ID stabile e leggibile (ad esempio `APP-00001`). L'ID appare come pillola copiabile accanto al tipo della scheda, come colonna opzionale (ordinabile e filtrabile) nell'inventario, nelle esportazioni Excel e nelle formule dei campi calcolati (tramite `data.reference`).

Il **numero è sempre generato automaticamente**; puoi controllare solo il **prefisso**. All'attivazione viene mostrato come testo un prefisso suggerito (derivato dal nome del tipo, es. `APP-`) — clicca la matita per modificarlo. Due impostazioni regolano il numero:

- **Inizia da** — il primo numero della serie (predefinito `1`).
- **Cifre min.** — larghezza del riempimento con zeri (predefinito `5`), così `1` diventa `00001`. È un minimo; i numeri si allungano una volta superato. Un **Esempio** mostra in tempo reale il primo ID.

Gli ID sono **univoci a livello globale, di sola lettura e non vengono mai riutilizzati o modificati**. La sequenza numerica è tracciata **per prefisso in tutto il workspace**, quindi due tipi che condividono un prefisso formano un'unica serie continua e senza collisioni. Una volta che una scheda di questo tipo ha un ID, l'intero formato — prefisso, inizio e cifre min. — è bloccato (i campi diventano di sola lettura); puoi comunque disattivare la generazione. Il salvataggio non assegna mai ID alle schede esistenti; usa il pulsante dedicato **Genera ID** per colmare l'arretrato su richiesta (con barra di avanzamento e conferma).

#### Punteggio di qualità dei dati { #data-quality-scoring }

Il punteggio di **qualità dei dati** di una card misura in modo ponderato quanto è completa. Ogni fattore che contribuisce — ogni campo e cinque fattori integrati — è gestito in un unico posto: la scheda **Qualità dei dati** dell'editor del tipo di card. (L'editor è organizzato in schede – Generale, Relazioni, Ruoli degli stakeholder e Qualità dei dati – le traduzioni sono disponibili dall'icona nell'intestazione.)

**I campi obbligatori prevalgono sul punteggio.** Finché un campo obbligatorio di una card resta vuoto, il suo punteggio rimane a **0** indipendentemente dai pesi — il calcolo ponderato si applica solo quando tutti i campi obbligatori sono compilati (i campi booleani e in sola lettura sono esenti; vedi l'impostazione **Obbligatorio** sopra). Lo stesso vale per un [attributo integrato obbligatorio](#required-built-in-attributes) ancora vuoto, e per un [ruolo stakeholder obbligatorio](#required-stakeholder-roles) che nessuno ricopre sulla card.

Un campo conta come compilato non appena contiene un valore. Per un campo Sì / No contano sia **Sì** sia **No** — solo **Nessuno** è vuoto — e un campo numerico conta quando contiene 0.

L'importanza di ciascun fattore si imposta con un semplice cursore a quattro livelli, che mostra anche il numero sottostante:

- **Ignora (0)** — escluso completamente dal punteggio.
- **Normale (1)** — conta una volta (predefinito).
- **Importante (2)** — conta il doppio.
- **Critico (3)** — conta il triplo.

Il pannello elenca i cinque **fattori integrati** — **Descrizione**, **Ciclo di vita** (se è impostata almeno una data del ciclo di vita), **Relazioni obbligatorie**, **Tag obbligatori** e **Ruoli degli stakeholder** (un solo slot, soddisfatto non appena qualcuno viene assegnato alla scheda in un ruolo che conta per la qualità dei dati) — seguiti da ogni campo raggruppato per sezione, ciascuno con lo stesso cursore. Ad esempio, imposta il **Ciclo di vita** su *Ignora* per un tipo le cui card legittimamente non riportano mai date, così da non penalizzarle. Un'importanza *Ignora* toglie un fattore solo dal punteggio ponderato: se Descrizione o Ciclo di vita è anche un [attributo integrato obbligatorio](#required-built-in-attributes), uno vuoto porta comunque il punteggio a 0, e così anche un [ruolo stakeholder obbligatorio](#required-stakeholder-roles) che nessuno ricopre, qualunque sia l'importanza di **Ruoli degli stakeholder**.

Una barra di **composizione del punteggio**, sotto i [requisiti di approvazione](#approval-requirements), mostra la quota di ciascun fattore sul punteggio massimo possibile, per vedere a colpo d'occhio quali fattori dominano. Nel layout della card della scheda **Generale**, ogni campo — e le sezioni integrate Descrizione, Ciclo di vita e Relazioni — mostra un piccolo badge con il livello attuale, per vedere la ponderazione senza lasciare quella scheda.

Gli utenti vedono il risultato fattore per fattore sulla card stessa: passando il cursore sull'anello della qualità dei dati compaiono gli elementi che aumenterebbero di più il punteggio, e un clic apre il dettaglio completo (vedere [Dettaglio card](../guide/card-details.md#card-header)).

La modifica di qualsiasi importanza ricalcola immediatamente il punteggio di ogni card esistente di quel tipo. I nuovi campi sono *Normale* per impostazione predefinita e quindi contano per il punteggio non appena li aggiungi.

#### Requisiti di approvazione { #approval-requirements }

Una card può sempre essere approvata solo quando le sue **relazioni obbligatorie** e i suoi **gruppi di tag obbligatori** sono presenti. Altre due regole possono essere attivate per tipo di card, nel blocco **Requisiti di approvazione** in cima alla scheda **Qualità dei dati** dell'editor del tipo di card. Entrambe sono **disattivate per impostazione predefinita**. Ogni modifica viene salvata non appena viene fatta — un interruttore quando lo si attiva o disattiva, il punteggio minimo quando si esce dal campo o si preme Invio — quindi non c'è alcun pulsante **Salva** da premere.

- **I campi obbligatori devono essere compilati** — una card non può essere approvata finché uno dei suoi campi obbligatori è vuoto. Obbligatorio indica l'impostazione **Obbligatorio** del campo (vedi [Campi](#fields)); i campi nascosti per il sottotipo della card, i campi sì/no e i campi di sola lettura non contano mai. Contano anche gli [attributi integrati obbligatori](#required-built-in-attributes) e i [ruoli stakeholder obbligatori](#required-stakeholder-roles). Un campo obbligatorio o un attributo integrato vuoto, o un ruolo obbligatorio che nessuno ricopre, porta già a **0** il punteggio di qualità dei dati della card, che quindi non raggiunge nemmeno alcun punteggio minimo descritto sotto.
- **Qualità dei dati minima** — una card non può essere approvata finché il suo punteggio è inferiore alla percentuale impostata in **Punteggio minimo** (1–100), il campo che compare quando l'interruttore è attivo. Il confronto usa il punteggio come gli utenti lo vedono sulla card, arrotondato alla percentuale intera: con un minimo di 70, una card che mostra 70% passa e una che mostra 69% no.

Le regole si applicano **solo nel momento in cui una card viene approvata**:

- Le card già approvate restano approvate. Attivare una regola, alzare il minimo o un punteggio che in seguito scende non revoca alcuna approvazione. Modificare una card approvata la porta comunque a **Interrotto**, come prima, e la card deve allora rispettare le regole per essere approvata di nuovo.
- **Rifiuta** e **Ripristina a bozza** non sono mai bloccati.
- Lo stesso controllo vale ovunque una card possa essere approvata: l'azione **Approva** sulla card, l'approvazione di più card con la [Modifica massiva](../guide/inventory.md#mass-edit), la creazione di card in blocco tramite l'API e il [server MCP](mcp.md). Quando manca qualcosa, gli utenti vedono l'azione **Approva** disattivata con un elenco di ciò che manca, e ogni voce li porta dove si compila (vedi [Workflow di approvazione](../guide/card-details.md#approval-workflow)).

**Scegliere tra le due regole.** Usate i **campi obbligatori**, gli [attributi integrati obbligatori](#required-built-in-attributes) e i [ruoli stakeholder obbligatori](#required-stakeholder-roles) per le poche informazioni che devono essere note prima che qualcuno approvi — un responsabile, una descrizione, una criticità di business, un tipo di hosting. Usate un **punteggio minimo** quando ciò che conta è che la card sia completa nel complesso, senza insistere su un singolo campo. Le due regole si possono combinare. Un minimo ha senso solo se ogni card del tipo può raggiungerlo: un elemento che non si applica ad alcune card non dovrebbe contare contro di esse. Assegnategli l'importanza *Ignora* (vedi [Punteggio di qualità dei dati](#data-quality-scoring)), nascondete il campo per i sottotipi a cui non si addice, oppure contrassegnate una relazione obbligatoria come non richiesta per un sottotipo (vedi [Sottotipi](#subtypes-sub-templates)).

!!! warning "Non rendete obbligatorio un campo che nessuno può compilare a mano"
    Un campo che non è di sola lettura ma viene impostato solo da un'estensione installata o dal modulo PPM non può essere compilato dalla card. Se un campo del genere è contrassegnato come **Obbligatorio** mentre **I campi obbligatori devono essere compilati** è attivo, le card in cui quel campo è ancora vuoto non possono essere approvate finché l'estensione o il PPM non lo compila. Lasciate facoltativi questi campi.

#### Attributi integrati obbligatori { #required-built-in-attributes }

Descrizione, Ciclo di vita e Sottotipo sono integrati in ogni card anziché definiti come campi, ma l'editor del tipo di card mostra ciascuno di essi come una riga di campo, nello stesso riquadro di un campo personalizzato, dove quell'attributo si configura:

| Attributo | Dove si trova la sua riga |
|-----------|------------------|
| **Descrizione** | Scheda **Generale**, layout della card, nella sezione **Descrizione**, sotto **Nome** |
| **Ciclo di vita** | Scheda **Generale**, layout della card, nella sezione **Ciclo di vita** |
| **Sottotipo** | Scheda **Generale**, sotto l'intestazione **Sottotipi**, sopra l'elenco dei sottotipi |

La riga di un attributo obbligatorio porta lo stesso punto di un campo obbligatorio. Passate il puntatore sulla riga, o portatevi il focus della tastiera, e fate clic sul suo pulsante **Modifica** per aprire **Modifica attributo integrato**. Come la [finestra dell'editor dei campi](#fields), mostra **Chiave**, **Etichetta** e **Tipo** dell'attributo, ma sono in sola lettura: si può cambiare solo **Obbligatorio**. Fate clic su **Salva** per applicare la modifica, o su **Annulla** per lasciare l'attributo com'era. Tutti e tre sono disattivati per impostazione predefinita.

Un attributo integrato obbligatorio si comporta come un campo obbligatorio:

- Finché è vuoto, il punteggio di qualità dei dati della card resta a **0** e il banner di avviso della pagina di dettaglio della card lo nomina, così come il dettaglio della qualità dei dati.
- Con **I campi obbligatori devono essere compilati** attivo (vedi [Requisiti di approvazione](#approval-requirements)), una card non può essere approvata finché è vuoto, e compare tra ciò che manca. Anche un punteggio minimo di qualità dei dati non viene raggiunto, poiché il punteggio è 0.

Cosa conta come compilato:

| Attributo | Compilato quando |
|-----------|-------------|
| **Descrizione** | La descrizione non è vuota |
| **Ciclo di vita** | È impostata almeno una data del ciclo di vita |
| **Sottotipo** | È stato scelto un sottotipo |

Gli stakeholder non sono un attributo integrato: si rendono obbligatori un ruolo alla volta, con l'interruttore **Obbligatorio** di ciascun ruolo stakeholder (vedi [Ruoli stakeholder obbligatori](#required-stakeholder-roles)).

Un requisito che nessuna card potrebbe soddisfare non si applica. **Obbligatorio** non si può attivare per **Descrizione** o **Ciclo di vita** finché quella sezione è nascosta nel dettaglio della card, né per **Sottotipo** su un tipo di card senza sottotipi; la finestra ne spiega il motivo. Un requisito già attivo si può sempre disattivare e salvare, così non dovete mostrare di nuovo la sezione o aggiungere un sottotipo solo per toglierlo. Per questo motivo, mentre una sezione è nascosta, la sua riga resta nel layout della card. Impostare l'importanza del fattore corrispondente su *Ignora* non elimina un requisito.

A differenza di un campo obbligatorio, un attributo integrato obbligatorio già compilato può ancora essere svuotato: una descrizione cancellata, le date di un ciclo di vita rimosse. Modificare una card approvata la porta comunque a **Interrotto**, e deve quindi soddisfare di nuovo le regole per essere approvata.

Salvare una modifica ricalcola subito il punteggio delle card esistenti del tipo. Le card già approvate restano approvate.

#### Sottotipi (Sotto-modelli) { #subtypes-sub-templates }

I sottotipi agiscono come **sotto-modelli** all'interno di un tipo di card. Ogni sottotipo può controllare quali campi sono visibili per le card di quel sottotipo, mentre tutti i campi restano definiti a livello del tipo di card.

Ad esempio, il tipo Application ha i sottotipi: Business Application, Microservice, AI Agent e Deployment. Un amministratore potrebbe nascondere i campi relativi ai server per il sottotipo SaaS, poiché non sono pertinenti.

**Configurare la visibilità dei campi per sottotipo:**

1. Aprite un tipo di card nell'amministrazione del metamodello.
2. Cliccate su qualsiasi chip di sottotipo per aprire il dialogo **Modello di sottotipo**.
3. Attivate o disattivate la visibilità dei campi utilizzando gli interruttori — i campi disattivati saranno nascosti per le card di quel sottotipo.
4. I campi nascosti sono esclusi dal punteggio di qualità dei dati, in modo che gli utenti non vengano penalizzati per campi che non possono vedere.

Quando nessun sottotipo è selezionato su una card (o il tipo non ha sottotipi), tutti i campi sono visibili. I campi nascosti conservano i propri dati — se il sottotipo di una card cambia, i valori precedentemente nascosti vengono mantenuti.

**Rinominare un sottotipo:** fate clic sulla matita accanto al suo chip, digitate la nuova etichetta e premete Invio (o fate clic altrove); Esc annulla. Cambia solo l'etichetta: la chiave, che le card memorizzano, resta la stessa, e le traduzioni del sottotipo (modificate dall'icona delle traduzioni nell'intestazione) restano invariate.

**Relazioni non obbligatorie per un sottotipo:**

Una relazione contrassegnata come obbligatoria sul tipo di card vale per ogni scheda di quel tipo. Quando non si adatta a un sottotipo — ad esempio un'applicazione SaaS senza componente IT che la ospita —, aprite il dialogo **Modello di sottotipo** e selezionatela in **Relazioni non obbligatorie per questo sottotipo**. L'elenco mostra solo le relazioni obbligatorie del tipo, ciascuna indicata con il suo verbo come si legge da questo tipo di card. Per le schede di quel sottotipo la relazione non blocca più l'approvazione, non pesa più sul punteggio di qualità dei dati e il dettaglio della scheda non la segna più come **Obbligatorio**; resta visibile se il tipo di relazione è impostato come visibile. Le schede degli altri sottotipi, e quelle senza sottotipo, ne hanno ancora bisogno. Il salvataggio ricalcola subito il punteggio delle schede esistenti del tipo.

#### Ruoli stakeholder

Definite ruoli personalizzati per questo tipo (es. "Application Owner", "Technical Owner"). Ogni ruolo porta **permessi a livello di card** che vengono combinati con il ruolo a livello di applicazione dell'utente quando accede a una card. Vedi [Utenti e ruoli](users.md) per maggiori informazioni sul modello dei permessi.

Un tipo che create inizia con due ruoli, **Responsabile** e **Osservatore**, con gli stessi permessi che hanno sui tipi integrati. Modificateli, archiviateli o eliminateli come qualsiasi altro ruolo. Aggiungere ruoli propri li mantiene.

Usate le frecce **su** e **giù** di un ruolo per cambiarne la posizione nell'elenco. La scheda **Stakeholder** di una scheda e il selettore dei ruoli mostrano i ruoli in questo ordine. I ruoli che non contano per la qualità dei dati (vedere **Conta per la qualità dei dati** più sotto) vengono sempre per ultimi su una scheda, sotto **Seguono questa scheda**, così chi si limita a seguire una scheda non viene mai scambiato per un suo responsabile.

Ogni ruolo ha una **chiave** (l'identificatore memorizzato sulle schede, usato dalle colonne di importazione/esportazione `stakeholder:<chiave_ruolo>`) e un'**etichetta** (ciò che vedono gli utenti). La chiave segue la stessa convenzione di ogni altra chiave del metamodello: solo lettere e cifre, con iniziale alfabetica, da 3 a 50 caratteri, per convenzione in camelCase come `businessArchitect`. Viene compilata automaticamente dall'etichetta, quindi raramente dovrai digitarla.

Assegna a un ruolo una **descrizione** per spiegare che cosa significa nella tua organizzazione: che cosa firma un *Responsabile del contratto*, di che cosa risponde un *Responsabile tecnico*. Gli utenti la vedono come icona informativa accanto al ruolo nella scheda **Stakeholder** di una card, sotto il nome del ruolo nel selettore dei ruoli, come tooltip sull'intestazione di colonna del ruolo nell'Inventario, in **I miei ruoli** nella dashboard e nella directory degli stakeholder. La descrizione viene tradotta per lingua come l'etichetta: ogni lingua abilitata ha un proprio campo descrizione in **Traduzioni** nell'editor dei ruoli, e anche la **finestra di traduzione** del tipo la elenca. Una lingua lasciata vuota usa la descrizione in inglese. I ruoli integrati (**Responsabile**, **Osservatore**, i due responsabili dell'applicazione, **Responsabile di progetto IT** e **Responsabile del processo**) sono forniti con una descrizione in ogni lingua che puoi modificare o cancellare come qualsiasi altra, e il pulsante **Salva** nell'intestazione del pannello salva anche un ruolo che stai modificando in questa scheda.

Ogni ruolo porta inoltre un interruttore **Conta per la qualità dei dati**. Il punteggio di qualità ha un solo slot per gli stakeholder, soddisfatto non appena qualcuno viene assegnato alla scheda in un ruolo con questo interruttore attivo. Disattivalo per i ruoli puramente passivi: l'**Osservatore** integrato viene fornito disattivato, così osservare una scheda non vale mai come responsabilità. Un tipo in cui tutti i ruoli sono disattivati non contribuisce con alcuno slot. Cambiare l'interruttore ricalcola subito il punteggio di tutte le schede del tipo.

I permessi di un ruolo decidono anche se i suoi titolari vedono i **campi di costo** di una scheda. Gli utenti il cui ruolo applicativo possiede `costs.view` vedono i costi su ogni scheda. Per tutti gli altri, seleziona **card.view_costs** su un ruolo di stakeholder: i suoi titolari vedranno allora i costi delle schede su cui ricoprono quel ruolo e potranno modificarli se il ruolo può anche modificare. I ruoli integrati vengono forniti con il permesso attivo, tranne **Osservatore**: chiunque possa vedere una scheda può diventarne l'Osservatore con **Osserva questa scheda**, quindi tutto ciò che il ruolo Osservatore consente è aperto a tutti, e l'editor dei ruoli lo segnala su quel ruolo. Un ruolo che crei parte con il permesso disattivato. Tieni presente chi può assegnare un ruolo: un utente che può gestire gli stakeholder (il permesso `stakeholders.manage`, oppure un ruolo stakeholder con **card.manage_stakeholders**) può assegnare a chiunque, se stesso incluso, un ruolo che mostra i costi. Dove i costi devono restare riservati a tali utenti, togli loro quel permesso oppure deseleziona **card.view_costs** sui ruoli che possono assegnare. La stessa regola decide quali costi compaiono nei [report](../guide/reports.md#costs-in-reports), nel [PPM](../guide/ppm.md#permissions) e nei dati di TurboLens.

I ruoli possono essere rimossi in due modi:

- **Archivia** — il ruolo rimane sulle schede che già lo usano ma non può più essere assegnato e smette di concedere i permessi a livello di scheda. I ruoli archiviati compaiono dietro l'interruttore **Mostra archiviati** e possono essere ripristinati in qualsiasi momento. È la scelta giusta per un ruolo realmente utilizzato.
- **Elimina** — permanente e offerto solo finché il ruolo non è utilizzato. Turbo EA rifiuta di eliminare un ruolo ricoperto da qualcuno su una scheda di questo tipo, utilizzato da un sondaggio, o che è l'ultimo ruolo attivo del tipo; la finestra di conferma indica il motivo e propone invece l'archiviazione. È così che si ripulisce un ruolo creato per errore.

La chiave di un ruolo può essere corretta finché **nessuno ricopre il ruolo**: i sondaggi che lo utilizzano seguono automaticamente la rinomina, e rinominare l'unico ruolo di un tipo non è un problema perché il ruolo sopravvive. Appena qualcuno lo ricopre, la chiave viene bloccata e il campo ne spiega il motivo. I ruoli creati prima di questa convenzione mantengono la chiave che già avevano e continuano a funzionare; viene verificata solo una chiave nuova o modificata.

##### Ruoli stakeholder obbligatori { #required-stakeholder-roles }

Ogni ruolo ha anche un interruttore **Obbligatorio**, nel modulo di modifica del ruolo e nel modulo **Nuovo ruolo stakeholder**, sotto **Conta per la qualità dei dati**. È disattivato per impostazione predefinita. Attivatelo quando ogni card del tipo deve avere qualcuno in quel ruolo — ad esempio un *Business Application Owner* per ogni applicazione. Nell'elenco dei ruoli, un ruolo obbligatorio mostra un chip **Obbligatorio**.

A una card manca un ruolo obbligatorio finché nessuno ricopre quel ruolo su di essa. In quel caso, come per un campo obbligatorio vuoto:

- il banner di avviso della pagina di dettaglio della card lo nomina (ad esempio *Stakeholder: Business Application Owner*), così come il dettaglio della qualità dei dati;
- il punteggio di qualità dei dati della card resta a **0**;
- con **I campi obbligatori devono essere compilati** attivo (vedi [Requisiti di approvazione](#approval-requirements)), la card non può essere approvata, e il menu di approvazione elenca il ruolo; facendo clic su di esso si apre la scheda **Stakeholder** della card.

Nella scheda **Stakeholder** della card un ruolo obbligatorio è contrassegnato dallo stesso asterisco rosso di un campo obbligatorio e, finché nessuno lo ricopre, un chip **Obbligatorio** compare accanto a *Nessun … assegnato*.

**Obbligatorio** è indipendente da **Conta per la qualità dei dati**: un ruolo può essere obbligatorio senza riempire lo slot stakeholder della qualità dei dati, e viceversa. Solo i titolari del ruolo stesso ne soddisfano il requisito; qualcuno in un altro ruolo no. Finché un ruolo è archiviato il suo requisito non si applica, e la sua riga mostra **Archiviato** invece di **Obbligatorio**; ripristinare il ruolo lo riapplica. Rimuovere l'ultimo titolare di un ruolo obbligatorio è consentito; alla card torna a mancare. Una card già approvata resta approvata. Attivare o disattivare **Obbligatorio**, archiviare, ripristinare o eliminare un ruolo obbligatorio ricalcola subito il punteggio di ogni card del tipo.

#### Autorizzazioni { #permissions }

I tipi di scheda possono limitare ciò che ogni ruolo applicativo può fare con le loro schede. Apri la scheda **Autorizzazioni** nel pannello del tipo per una matrice di ruoli e delle cinque azioni — **Visualizza**, **Crea**, **Modifica**, **Archivia** ed **Elimina**.

![Autorizzazioni per tipo di scheda](../assets/img/it/85_admin_autorizzazioni_tipo_scheda.png)

Ogni cella ha tre stati:

- **Eredita** (predefinito) — decide l'autorizzazione globale del ruolo. L'icona mostra qual è attualmente.
- **Consenti** — il ruolo può eseguire questa azione sulle schede di questo tipo, anche se non dispone dell'autorizzazione a livello globale.
- **Nega** — il ruolo non può eseguire questa azione sulle schede di questo tipo, anche se dispone dell'autorizzazione a livello globale.

Questo consente di dire «chiunque può creare Applicazioni, ma solo il team centrale crea Organizzazioni e Iniziative» senza inventare un ruolo per ogni tipo di scheda. Negare **Crea** su un tipo lo rimuove anche dalla finestra di creazione, dall'editor dei diagrammi e dall'importatore di fogli di calcolo.

Alcune regole da conoscere:

- **Gli amministratori non sono mai limitati.** La riga dell'amministratore è bloccata.
- **I ruoli stakeholder continuano ad applicarsi.** Negare **Modifica** a un ruolo su un tipo rimuove la sua autorizzazione a livello di intero panorama, non l'autorità che detiene come proprietario assegnato di una singola scheda. Vedi [Utenti e ruoli](users.md).
- **La modifica di massa segue un divieto, non un permesso.** Un tipo che nega **Modifica** blocca anche le modifiche di massa; un permesso non concede di per sé la distinta autorizzazione di modifica di massa.
- Le modifiche hanno effetto per gli altri utenti al successivo ricaricamento dell'applicazione.

##### Nascondere un tipo di scheda a un ruolo { #hiding-a-card-type-from-a-role }

Negare **Visualizza** nasconde completamente il tipo al ruolo. Per i suoi utenti le schede di quel tipo non esistono: sono escluse dall'inventario, dalla ricerca, dai conteggi e dalle esportazioni, dalle relazioni e dalla gerarchia delle altre schede, e da ogni report, grafico, grafo delle dipendenze e dashboard, così come dagli elenchi di BPM, PPM, GRC, decisioni, diagrammi e TurboLens. Aprire una di queste schede da un link mostra **non trovata** anziché **accesso negato**, così la pagina non rivela nemmeno che la scheda esiste.

- **Consentire Visualizza funziona al contrario.** A un ruolo che non può consultare affatto l'inventario si può consentire **Visualizza** su un solo tipo; i suoi utenti vedono allora le schede di quel tipo, e solo di quel tipo.
- **Per Visualizza, Eredita si legge in due modi.** Nell'inventario, nelle pagine delle schede, nella ricerca e nelle esportazioni, *eredita* segue l'autorizzazione **Visualizza** del ruolo a livello di intero panorama. Nei moduli che hanno una propria autorizzazione — report, BPM, PPM, rischi, decisioni, diagrammi, TurboLens — solo un **Nega** esplicito nasconde qualcosa, quindi un ruolo che può leggere i report ma non consultare l'inventario conserva i propri report.
- **Un divieto su Visualizza blocca le altre azioni.** Un ruolo che non può vedere un tipo non può nemmeno creare, modificare, archiviare o eliminare le sue schede. Le altre celle della riga mostrano un'icona a forma di lucchetto e conservano i valori memorizzati, che tornano ad applicarsi non appena **Visualizza** non è più negato.
- **Gli stakeholder conservano le proprie schede.** Chi è assegnato a una scheda tramite un ruolo stakeholder che concede la visualizzazione continua a vedere quella scheda — e solo quella — anche quando il suo ruolo applicativo non può visualizzarne il tipo.
- **Un divieto su Visualizza per Iniziativa vale anche per PPM.** L'autorizzazione PPM non fa ricomparire le iniziative nascoste; il ruolo vede solo quelle su cui è stakeholder.
- **I collegamenti che non puoi vedere vengono mantenuti.** Quando qualcuno modifica le schede collegate a una decisione, a un diagramma o a un passo di processo, i collegamenti a schede che non può vedere restano al loro posto.
- **L'IA Architettura ha bisogno dell'intero panorama.** L'IA Architettura di TurboLens ragiona su tutte le schede, quindi non è disponibile per un ruolo a cui è nascosto anche un solo tipo di scheda.

Alcuni elementi non vengono filtrati di proposito, perché si tratta di pubblicazioni o di amministrazione e non di consultazione:

- i portali web pubblicati e i diagrammi pubblicati;
- il disegno di un diagramma e il testo scritto in una decisione o in uno Statement of Architecture Work (le schede collegate vengono invece filtrate);
- i valori prodotti dai campi calcolati, che vengono determinati sull'intero panorama;
- il registro degli eventi e il flusso di eventi in tempo reale per gli amministratori, e l'esportazione dell'area di lavoro;
- i sondaggi che un amministratore ha inviato all'utente;
- le estensioni, che agiscono per conto del sistema e non di un utente.

#### Traduzioni

Cliccate sul pulsante **Traduci** nella barra degli strumenti del drawer del tipo per aprire il **Dialogo delle traduzioni**. Qui potete fornire traduzioni per tutte le etichette del metamodello in ogni lingua supportata:

- **Etichetta del tipo** — Il nome visualizzato del tipo di card
- **Sottotipi** — Etichette per ogni sottotipo
- **Tipi di collegamento gerarchico** — Etichette per ogni tipo di collegamento gerarchico
- **Sezioni** — Intestazioni delle sezioni nella pagina di dettaglio della card
- **Campi** — Etichette dei campi e delle opzioni di selezione
- **Testo di aiuto** — Il testo di aiuto di un campo, elencato sotto il campo una volta inserito nell'editor dei campi. Modificarlo in inglese aggiorna anche il testo di aiuto predefinito del campo
- **Ruoli degli stakeholder** — Nomi e descrizioni dei ruoli. La descrizione di un ruolo è elencata sotto il suo nome non appena il ruolo ha una descrizione in una qualsiasi lingua; modificarla in inglese aggiorna anche la descrizione predefinita del ruolo

Le traduzioni sono memorizzate insieme a ciascun tipo di card e vengono risolte al momento del rendering in base alla lingua selezionata dall'utente. Le etichette non tradotte utilizzano il valore predefinito in inglese.

### Eliminazione di un tipo

- I **tipi predefiniti** vengono eliminati temporaneamente (nascosti) e possono essere ripristinati. Il pulsante di eliminazione nell'editor del tipo è bloccato per loro — usa invece **Nascondi tipo**.
- I **tipi personalizzati** — quelli creati da te — possono essere **eliminati definitivamente**. Apri il tipo, fai clic su **Elimina tipo** nell'intestazione e Turbo EA mostra tutto ciò che l'eliminazione porterà via: le card del tipo (con relazioni, stakeholder, commenti e allegati), i tipi di relazione che lo collegano ad altri tipi, i calcoli destinati a esso e i suoi ruoli di stakeholder. Digita la chiave del tipo per sbloccare **Elimina definitivamente**. L'eliminazione non può essere annullata; vengono eliminate anche le card archiviate del tipo, e ogni card eliminata è registrata nel log di sicurezza e amministrazione e nella cronologia degli eventi.

## Tipi di relazione {: #relation-types }

I tipi di relazione definiscono le connessioni consentite tra i tipi di card. Ogni tipo di relazione specifica:

| Campo | Descrizione |
|-------|-------------|
| **Key** | Identificatore univoco — proposto dal verbo, modificabile durante la creazione e poi fisso. La finestra di modifica del tipo di relazione la mostra, perché è il nome usato da Excel: la colonna `rel:<key>` e il valore `relation_type` nel foglio `Relations` (vedi [Importazione / esportazione Excel](../guide/inventory.md#excel-import)) |
| **Etichetta** | Etichetta della direzione in avanti (es. "utilizza") |
| **Etichetta inversa** | Etichetta della direzione inversa (es. "è utilizzato da") |
| **Tipo sorgente** | Il tipo di card sul lato "da" |
| **Tipo destinazione** | Il tipo di card sul lato "a" |
| **Cardinalità** | n:m (molti-a-molti) o 1:n (uno-a-molti) |

Cliccate su **+ Nuovo tipo di relazione** per creare una relazione, o cliccate su una esistente per modificare le etichette e gli attributi.

Ogni riga di relazione porta inoltre gli interruttori **Visibile** e **Obbligatorio** per *ciascuna* delle due estremità, con il nome del tipo di card a cui si applicano: Visibile decide se la relazione compare nella pagina di dettaglio di quel tipo, Obbligatorio se deve essere compilata. Un tipo di relazione le cui due estremità sono la stessa card riceve una coppia di interruttori per direzione, così il lato entrante si configura separatamente da quello uscente.

Attivate **Traccia il ciclo di vita** nella riga del tipo di relazione nell'elenco, o nella sua finestra di creazione o modifica — compresi i tipi integrati — per dare alle relazioni di quel tipo un proprio ciclo di vita — le cinque fasi del ciclo di vita di una scheda — così che una relazione possa essere pianificata, attiva o terminata indipendentemente dalle due schede che collega. Nel dettaglio della scheda, un orologio su ogni relazione di quel tipo ne imposta o cancella le date. È così che si modella, ad esempio, la stessa applicazione usata da più organizzazioni a partire da date diverse: una relazione per organizzazione, ciascuna con il proprio periodo. Una relazione pianificata o terminata non conta più nei report, negli indicatori e nei campi calcolati, ma resta elencata sulla scheda; una relazione pianificata soddisfa comunque una relazione obbligatoria (e quindi conta nel punteggio di qualità dei dati), una terminata solo quando la scheda stessa ha raggiunto il suo Fine vita (vedi [Quando si applica una relazione](../guide/card-details.md#when-a-relation-applies)). L'interruttore si trova su ogni riga dell'elenco delle relazioni — la scheda **Relazioni** e la scheda Relazioni propria di un tipo di card — dopo gli interruttori Visibile e Obbligatorio, così si vede quali tipi lo tracciano e lo si può cambiare senza aprire la finestra. È un'unica impostazione per l'intero tipo di relazione: le due righe di un tipo i cui due estremi sono lo stesso tipo di card mostrano e cambiano lo stesso valore. L'interruttore decide solo se il ciclo di vita può essere modificato sulla scheda: le date che una relazione già possiede — da un'importazione, dall'API o da un'estensione — sono mostrate e conteggiate in ogni caso, e disattivarlo non cancella alcuna data. Una coppia di schede ha una relazione per tipo di relazione, quindi ogni relazione ha un solo periodo. La modifica dell'interruttore viene registrata nel log di sicurezza e amministrazione.

![Elenco delle relazioni con l'interruttore Traccia il ciclo di vita su un tipo di relazione](../assets/img/it/104_admin_relazione_traccia_ciclo_vita.png)

I campi **Etichetta** ed **Etichetta inversa** vengono scritti nella lingua che state usando in quel momento — la didascalia del campo indica quale (ad esempio *Etichetta (Italiano)*). Rinominare una relazione aggiorna quella lingua ovunque compaia il verbo: la sezione **Relazioni** di una card, le colonne di relazione dell'inventario, i report, i portali e i diagrammi. Le altre lingue mantengono la propria formulazione finché non le traducete.

Usate **Gestisci traduzioni** in cima alla scheda Relazioni, sopra le sue sotto-schede, per tradurre i verbi di tutte le relazioni in ogni lingua abilitata in un'unica passata. Scegliete una scheda lingua, inserite la formulazione accanto all'originale inglese e salvate: il contatore su ogni scheda mostra quanti verbi mancano ancora in quella lingua. L'inglese non compare qui perché è la formulazione sulla relazione stessa; un verbo non tradotto vi ricade. La stessa finestra contiene una sezione separata **Tipi di collegamento gerarchico** con il vocabolario di ogni tipo di scheda gerarchico, così i verbi e i tipi di collegamento si traducono in un'unica passata.

### Tipi di collegamento gerarchico

Per un tipo di card con la gerarchia attiva potete definire i **tipi di collegamento**: un breve vocabolario che etichetta ogni collegamento padre-figlio. In un albero di organizzazioni, per esempio, consente di segnare una controllata come *commerciale* e un'altra come di *vendita*, senza inventare un secondo tipo di relazione.

1. Nella scheda **Relazioni**, aprite la sotto-scheda **Tipi di collegamento gerarchico**: vi compare ogni tipo di card con la gerarchia attiva. (La prima sotto-scheda, **Tipi di relazione**, è il consueto elenco delle relazioni.) La scheda **Relazioni** di un tipo di card mostra la stessa cosa su una sola riga in alto, limitata a quel tipo.
2. Cliccate su **Modifica tipi di collegamento** e aggiungete una voce per etichetta, con chiave, nome e colore.
3. Traducete i nomi con il pulsante **Traduci**, come qualsiasi altra etichetta del metamodello.

Gli editor scelgono poi un tipo di collegamento nella sezione **Gerarchia** della card, o nella colonna **Tipo di collegamento** dell'inventario. L'etichetta appartiene alla card figlia, quindi viene cancellata automaticamente quando quella card viene spostata al livello superiore.

Rimuovere un tipo di collegamento **non** riscrive le card che già lo usano: mantengono il valore memorizzato e lo mostrano come tipo di collegamento sconosciuto finché qualcuno non lo cambia, così una rimozione accidentale non perde nulla. La finestra indica quante card sono interessate prima della conferma.

### Attributi della relazione

Alcune relazioni includono attributi aggiuntivi che si impostano su ogni singolo collegamento anziché sul tipo di relazione. Ad esempio, la relazione integrata **Organizzazione → Applicazione** («utilizza») ha un attributo **Tipo di utilizzo**: impostatelo su **Proprietario**, **Utente** o **Stakeholder** per ogni collegamento. In questo modo potete modellare un'applicazione *di proprietà di* un'organizzazione e *utilizzata da* altre tramite un unico tipo di relazione. Il valore scelto appare come un chip colorato nella sezione **Relazioni** della card; impostatelo quando aggiungete la relazione, oppure in seguito tramite l'icona di modifica sulla riga della relazione.

Potete anche creare **più tipi di relazione tra la stessa coppia di tipi di card** — ad esempio un'organizzazione che *possiede* un'applicazione accanto a una che la *utilizza*. Preferite un attributo quando descrivete varianti di una singola relazione (mantiene una sola colonna nell'inventario e una sola linea sul diagramma); create un secondo tipo di relazione quando le relazioni sono davvero diverse e meritano verbi, attributi o filtri propri. Quando una coppia porta più tipi di relazione, l'inventario mostra una colonna per ciascun tipo di relazione, intitolata con il suo verbo e il tipo di card collegato (*possiede Applicazione*, *utilizza Applicazione*). Su una scheda ogni tipo di relazione mantiene la propria sezione: le sezioni che puntano allo stesso tipo di scheda sono mostrate insieme, e una scheda collegata tramite più di una di esse è contrassegnata con *Anche …* in ciascuna delle sue sezioni. Un tipo di relazione le cui due estremità sono lo stesso tipo di scheda — un'organizzazione che *ha come sede* un'altra organizzazione — mostra *entrambi* i verbi su una scheda, come due sezioni, e nell'inventario come due colonne e due righe di filtro; assegna a un tipo del genere un'etichetta inversa, altrimenti le due sezioni si leggeranno allo stesso modo.

Quando una coppia porta più tipi di relazione, report, portali e sondaggi possono puntare a uno specifico: il report Portfolio offre un asse di raggruppamento e un filtro per relazione, la Mappa delle capacità aggiunge un filtro per relazione, i filtri e le sezioni di relazione del portale riportano il proprio verbo e il filtro **collegato a** di un sondaggio ottiene un selettore **Tramite relazione**. Non scegliere nulla continua a significare «collegato tramite una qualsiasi di esse».

### Gestire i valori di relazione

Cliccate sull'icona **Gestisci valori di relazione** (etichetta) su una riga di relazione per modificare i valori dei suoi attributi di «tipo». Potete:

- **Aggiungere i vostri valori** a un selettore esistente — ad esempio un nuovo Tipo di utilizzo oltre a Proprietario / Utente / Stakeholder.
- **Aggiungere un selettore di tipo completamente nuovo** a una relazione che non ne ha, tramite **Aggiungi tipo** — anche sulle relazioni integrate.

I valori integrati (Proprietario, Utente, Stakeholder, i valori della direzione del flusso…) sono **bloccati**: non possono essere rinominati, ricolorati o eliminati. Potete però **nascondere** un valore integrato in modo che non compaia più nel selettore sulle card — un valore già impostato resta visibile. I vostri valori sono completamente modificabili ed eliminabili.

## Calcoli

I campi calcolati utilizzano formule definite dall'amministratore per calcolare automaticamente i valori quando le card vengono salvate. Vedi [Calcoli](calculations.md) per la guida completa.

## Mappatura ArchiMate® {: #archimate-mapping }

Turbo EA può disegnare i diagrammi in [notazione ArchiMate](../guide/diagrams.md#archimate-notation), e la vista delle dipendenze può essere mostrata sullo schermo in [notazione ArchiMate](../guide/reports.md#archimate-notation). Ciò che decide come una card o una relazione vi viene disegnata è la **mappatura** che mantenete nel metamodello: ogni tipo di card (e, se volete, ogni sottotipo) indica l'elemento ArchiMate 4 con cui viene disegnato, e ogni tipo di relazione indica la relazione ArchiMate con cui viene disegnato. I tipi integrati sono già mappati; ogni valore può essere modificato o cancellato, e i tipi personalizzati si mappano allo stesso modo. Un tipo lasciato senza mappatura mantiene la forma o la freccia standard di Turbo EA in un diagramma ArchiMate.

### Tipi di card e sottotipi

L'elemento di un tipo di card si imposta all'interno del tipo di card, in tre punti, tutti con lo stesso selettore **Elemento ArchiMate**. L'elenco è raggruppato per livello ArchiMate (Motivazione, Strategia, Business, Applicazione, Tecnologia, Implementazione e migrazione, Comune) ed è ricercabile per nome; accanto a ogni elemento un piccolo disegno mostra il suo aspetto in un diagramma ArchiMate, nel colore del suo livello. Cancellate il campo per lasciare il tipo senza mappatura.

**Alla creazione del tipo.** La finestra **Crea tipo di scheda** aperta da **+ Nuovo tipo** ha un campo **Elemento ArchiMate** subito sotto il colore. È facoltativo: lasciatelo vuoto e impostatelo più tardi.
**Nel pannello dei dettagli del tipo.** Aprite un tipo di card: il campo **Elemento ArchiMate** si trova sotto **Proprietà del tipo**, subito sotto **Colore** e sopra **Supporta gerarchia (Genitore / Figlio)**, e viene salvato insieme al resto del tipo.
**Per sottotipo.** Un sottotipo può essere disegnato come un elemento diverso da quello del suo tipo di card: un componente IT *Hardware* come Dispositivo, uno *SaaS* come Servizio tecnologico. Quando aggiungete un sottotipo con **Aggiungi sottotipo** nel pannello, un campo **Elemento ArchiMate** sotto la chiave e l'etichetta permette di sceglierlo subito. Per un sottotipo esistente, fate clic sul suo chip per aprire la finestra **Modello del sottotipo** e sceglietelo nel campo **Elemento ArchiMate** in alto. Se resta vuoto (il campo indica *Come il tipo di card*), il sottotipo viene disegnato come l'elemento del tipo di card.

Se un valore è arrivato con uno spazio di lavoro importato e questa versione di Turbo EA non lo conosce, il campo lo mostra sotto **Non presente in questa versione di ArchiMate**; viene trattato come non mappato finché non scegliete un altro elemento.

### Tipi di relazione

Le finestre di creazione e modifica di un tipo di relazione hanno un menu **Relazione ArchiMate** (scegliete **Non associato** per cancellarla) e un interruttore **Va dalla destinazione all'origine**.

Una relazione ArchiMate ha una propria direzione, che non sempre coincide con quella in cui si legge il verbo della vostra relazione. L'interruttore indica come le due si combinano: disattivato, la relazione ArchiMate va dal tipo di card di origine della relazione alla sua destinazione; attivato, va dalla destinazione all'origine. La frase sotto l'interruttore descrive il risultato a parole, così potete verificarlo prima di salvare.

Ad esempio, la relazione integrata **Organizzazione *usa* Applicazione** è mappata su **Servizio** con l'interruttore attivato: in ArchiMate è l'applicazione a servire l'organizzazione, quindi la linea è disegnata come *Applicazione serve Organizzazione* — la punta della freccia del servizio è rivolta verso l'Organizzazione. **Applicazione *supporta* Capacità di business**, mappata su **Realizzazione** con l'interruttore disattivato, è disegnata come *Applicazione realizza Capacità di business*.

L'interruttore ha significato solo quando è scelta una relazione; cancellando la relazione viene azzerato anche lui.

### La mappatura predefinita

I tipi di card integrati sono mappati come segue. Un sottotipo non elencato viene disegnato come l'elemento del suo tipo di card.

| Tipo di card | Elemento ArchiMate | Sottotipi con elemento proprio |
|--------------|--------------------|--------------------------------|
| Obiettivo | Obiettivo | – |
| Piattaforma | Raggruppamento | – |
| Iniziativa | Pacchetto di lavoro | – |
| Organizzazione | Attore di business | Regione → Posizione |
| Capacità di business | Capacità | – |
| Contesto di business | Funzione di business | Processo → Processo di business; Flusso di valore e Customer Journey → Flusso di valore; Prodotto di business → Prodotto; Capacità ESG → Capacità |
| Processo di business | Processo di business | – |
| Applicazione | Componente applicativo | – |
| Interfaccia | Interfaccia applicativa | – |
| Oggetto dati | Oggetto dati | – |
| Componente IT | Nodo | Software → Software di sistema; Hardware → Dispositivo; SaaS, PaaS e Servizio → Servizio tecnologico; Modello IA → Artefatto |
| Categoria tecnica | Raggruppamento | – |
| Fornitore | Attore di business | – |

Sono mappati anche i tipi di relazione integrati — su Realizzazione, Servizio, Accesso, Assegnazione, Aggregazione, Flusso, Innesco, Influenza o Associazione, ciascuno con la direzione impostata — e così i tipi di relazione di lineage (predecessore / successore), disegnati come Innesco dal predecessore al successore. Aprite un tipo di relazione qualsiasi per vederne o modificarne la mappatura. Le modifiche alla mappatura vengono registrate nel registro Sicurezza e amministrazione.

### Colori ArchiMate {: #archimate-colours }

Due azioni nel menu **Altre azioni** (il pulsante **⋮** alla fine della barra della scheda **Tipi di scheda**, dopo **+ Nuovo tipo**) cambiano in un solo passaggio i colori dei tipi di card:

- **Applica i colori ArchiMate** assegna a ogni tipo di card mappato su un elemento ArchiMate il colore del livello di quell'elemento — un colore per i tipi di business, un altro per quelli applicativi e così via. I tipi di card senza elemento mantengono il proprio colore. Selezionate **Sfuma i tipi che condividono un livello** per dare a ciascun tipo di un livello una propria sfumatura, più chiara o più scura, del colore del livello, così che, ad esempio, Organizzazione e Processo di business restino distinguibili.
- **Ripristina i colori predefiniti** riporta ogni tipo di card integrato al colore con cui è stato fornito. I tipi di card personalizzati mantengono il proprio colore; se serve, ripristinatene uno a mano nel suo pannello.

Ogni azione apre prima una finestra che elenca ogni tipo di card che cambierebbe, con colore attuale e nuovo affiancati, e non fa nulla finché non fate clic su **Applica a N tipi** (o **Ripristina N tipi**). Se ogni tipo ha già il colore, la finestra indica che non c'è nulla da modificare. I tipi di card nascosti sono inclusi.

Queste azioni modificano i **colori stessi dei tipi di card**, quindi i nuovi colori compaiono ovunque venga usato il colore di un tipo — inventario, report, Layered Dependency View e diagrammi in notazione standard — per tutti gli utenti. I colori dei livelli sono tonalità distinte e più scure delle stesse tinte dei riempimenti chiari usati dai diagrammi ArchiMate, in modo che icone e testo restino leggibili su una pagina bianca; i diagrammi disegnati in notazione ArchiMate usano sempre i riempimenti dei livelli propri della libreria ArchiMate 4 (i colori che la libreria ArchiMate 4 di DrawIO assegna a ciascun livello), qualunque siano i colori dei tipi di card. Ogni modifica di colore viene registrata nel registro Sicurezza e amministrazione, e un singolo tipo integrato può comunque essere ripristinato con il pulsante di ripristino accanto al suo campione di colore.

ArchiMate® è un marchio registrato di The Open Group.

## Tag

I gruppi di tag e i tag possono essere gestiti da questa scheda. Vedi [Tag](tags.md) per la guida completa.

## Principi EA

La scheda **Principi EA** consente di definire i principi architetturali che governano il panorama IT della vostra organizzazione. Questi principi fungono da guardrail strategici — ad esempio, «Riutilizzare prima di acquistare prima di costruire» o «Se acquistiamo, acquistiamo SaaS».

Ogni principio ha quattro campi:

| Campo | Descrizione |
|-------|-------------|
| **Titolo** | Un nome conciso per il principio |
| **Enunciato** | Cosa stabilisce il principio |
| **Motivazione** | Perché questo principio è importante |
| **Implicazioni** | Conseguenze pratiche del rispetto del principio |

I principi possono essere **attivati** o **disattivati** individualmente tramite l'interruttore su ciascuna scheda.

Ogni principio ha un **numero di riferimento** (`P-001`, `P-002`, …), assegnato alla creazione e mostrato accanto al titolo. I riferimenti sono numerati per istanza: un principio portato tramite il [trasferimento dell'area di lavoro](workspace-transfer.md) riceve il primo numero libero sulla destinazione.

### Esportare e importare i principi {: #principles-import }

**Esporta** (accanto a **Nuovo principio**) scarica tutti i principi come file `.xlsx` con le colonne `reference_number`, `title`, `description`, `rationale`, `implications`, `is_active` e `sort_order`. L'esportazione è un file di importazione valido, quindi puoi modificare i principi in Excel e ricaricarli.

**Importa** carica i principi in blocco da un file `.xlsx`. Fai clic su **Scarica il modello** per ottenere una cartella di lavoro di partenza, compila un principio per riga e caricala. Ogni riga viene associata a un principio esistente prima tramite `reference_number`, poi tramite il titolo (senza distinguere maiuscole e minuscole):

- Un principio associato viene **aggiornato** con i valori che differiscono; se nulla differisce, la riga viene **saltata**. L'anteprima elenca ogni riga aggiornata con i campi che modifica.
- Ogni altra riga **crea** un nuovo principio con il primo riferimento libero. Un riferimento che non esiste su questa istanza non viene riutilizzato; l'anteprima lo segnala.
- Una riga senza riferimento il cui titolo corrisponde a due principi viene rifiutata perché ambigua: aggiungi il riferimento per indicare quale intendi.
- Una colonna assente dal foglio lascia il campo invariato. Una cella vuota in `description`, `rationale` o `implications` cancella quel testo; una cella vuota in `is_active` o `sort_order` lascia il valore com'è. `title` è l'unica colonna obbligatoria.
- `is_active` accetta `true` / `false` (anche `yes` / `no`, `1` / `0`); `sort_order` deve essere un numero intero. I nuovi principi senza `sort_order` vengono aggiunti in fondo all'elenco.
- Un titolo o un riferimento che compare due volte nel file, o una rinomina sul titolo di un altro principio, fa fallire quella riga.

Prima che venga scritto qualcosa, ottieni un'anteprima di quante righe verranno create, aggiornate, saltate e quante falliranno, con ogni errore e avviso elencato per riga; nulla cambia finché non confermi. L'importazione richiede il permesso `admin.metamodel` ed è registrata nel [registro di sicurezza e amministrazione](audit-log.md).

### Importare dal Catalogo dei principi

Turbo EA include un **catalogo di riferimento curato con 10 principi EA standard del settore** in modo da non dover partire da una pagina vuota. Apri il menu dell'avatar in alto a destra e seleziona **Cataloghi di riferimento → Catalogo dei principi**. Da qui puoi:

- Cercare e sfogliare i principi inclusi (titolo, descrizione, motivazione, implicazioni).
- Selezionare più voci e fare clic su **Importa** — i principi selezionati appaiono nella scheda «Principi EA» come voci standard completamente modificabili.
- Reimportare in sicurezza: i principi già esistenti (riconosciuti tramite il loro ID catalogo stabile) vengono saltati, anche se li hai rinominati localmente. Il catalogo mostra un badge verde «Già importato» per queste voci.

Usa il catalogo come punto di partenza e poi adatta titolo, enunciato, motivazione e implicazioni di ciascun principio alla tua organizzazione.

### Come i principi influenzano gli insight IA

Quando generate **Insight IA del portafoglio** nel [Report del portafoglio](../guide/reports.md#ai-portfolio-insights), tutti i principi attivi vengono inclusi nell'analisi. L'IA valuta i dati del vostro portafoglio rispetto a ciascun principio e riporta:

- Se il portafoglio è **conforme** o **viola** il principio
- Punti dati specifici come prove
- Azioni correttive raccomandate

Ad esempio, un principio «Acquistare SaaS» farebbe sì che l'IA segnali le applicazioni ospitate on-premise o in IaaS e suggerisca priorità di migrazione cloud.

## Grafo del metamodello

![Grafo del metamodello](../assets/img/it/38_grafo_metamodello.png)

La scheda **Grafo del metamodello** mostra un diagramma SVG visivo di tutti i tipi di card e i loro tipi di relazione. Questa è una visualizzazione di sola lettura che aiuta a comprendere le connessioni nel vostro metamodello a colpo d'occhio.

## Regolamenti di conformità { #compliance-regulations }

La scheda **Regolamenti di conformità** gestisce i framework normativi su cui esegue lo [scanner Conformità di GRC](../guide/grc.md#compliance). Sei framework sono abilitati per default:

| Regolamento | Ambito |
|-------------|--------|
| **AI Act dell'UE** | Requisiti per sistemi di IA / ML immessi sul mercato dell'UE |
| **GDPR** | Regolamento Generale sulla Protezione dei Dati dell'UE |
| **NIS2** | Direttiva 2 dell'UE sulla sicurezza delle reti e dei sistemi informativi |
| **DORA** | Regolamento europeo sulla resilienza operativa digitale per le entità finanziarie |
| **SOC 2** | Criteri AICPA Service Organization Controls Trust Services |
| **ISO/IEC 27001** | Standard per i sistemi di gestione della sicurezza delle informazioni |

Per ciascuna riga potete:

- **Abilitare / disabilitare** il regolamento tramite l'interruttore — i framework disabilitati vengono saltati in ogni scansione successiva e i loro riscontri esclusi dalle dashboard. I riscontri esistenti vengono conservati (non eliminati) nel caso lo riabilitiate in seguito.
- **Modificare** il titolo, la descrizione dell'ambito e il contesto di prompt fornito al LLM.
- **Aggiungere un regolamento personalizzato** con **+ Nuovo regolamento** — ad esempio HIPAA, policy interne o framework di settore. I regolamenti personalizzati sono a pieno titolo: compaiono nella scheda dedicata, contribuiscono al punteggio globale di conformità e supportano le stesse azioni sui riscontri (riconoscere, accettare, promuovere a Rischio).
- **Eliminare** un regolamento personalizzato — i regolamenti integrati non possono essere eliminati, solo disabilitati.

Lo scanner di conformità e il flusso di promozione a Rischio funzionano **anche senza un provider AI configurato** — l'inserimento manuale dei riscontri, le transizioni di stato e il percorso di promozione a Rischio restano disponibili. L'AI è richiesta solo quando avviate effettivamente una nuova scansione.

## Fasi del ciclo di vita {: #lifecycle-phases }

La sezione **Ciclo di vita** di ogni card attraversa cinque fasi fisse: Pianificazione, Introduzione, Attivo, Dismissione e Fine vita. Il significato di ciascuna fase varia da un'organizzazione all'altra: per esempio, se la *Dismissione* ammette ancora nuovi utenti, o quando un componente è considerato in *Fine vita*. La scheda **Fasi del ciclo di vita** ti permette di metterlo per iscritto una volta per l'intero spazio di lavoro.

La scheda mostra un campo di testo per fase e una riga di schede lingua (prima l'inglese, poi ogni lingua abilitata). In un nuovo spazio di lavoro i campi sono precompilati con una spiegazione predefinita di ogni fase in tutte le lingue, così la guida è disponibile fin dall'inizio; modifica qualsiasi testo in base al funzionamento della tua organizzazione. Una lingua lasciata vuota mostra il testo inglese. Lascia vuota una fase per non mostrare alcuna guida per essa: svuotando tutte e cinque le fasi e salvando, la guida viene rimossa del tutto. Fai clic su **Salva** per applicare i testi.

Gli utenti vedono la guida di una fase come icona informativa accanto alla fase nella timeline del ciclo di vita di ogni card, che resta visibile durante la modifica del ciclo di vita. I testi valgono per tutti i tipi di card. Il salvataggio viene registrato nel **Registro di sicurezza e amministrazione**.

## Editor layout card { #card-layout-editor }

Per ogni tipo di card, la sezione **Layout** nel cassetto del tipo controlla come è strutturata la pagina di dettaglio della card:

- **Ordine delle sezioni** — Trascinate le sezioni (Descrizione, EOL, Ciclo di vita, Gerarchia, Tag, Relazioni e sezioni personalizzate) per riordinarle
- **Visibilità** — Nascondete le sezioni che non sono rilevanti per un tipo. La sezione **Fine vita** fa eccezione a «mostrata se non nascosta»: per impostazione predefinita è mostrata solo su Application e IT Component e nascosta su ogni altro tipo, anche personalizzato, finché non la attivate. Il suo interruttore decide anche se il tipo partecipa ai report sul fine vita — vedere [Fine vita su altri tipi di card](eol.md#fine-vita-su-altri-tipi-di-card)
- **Espansione predefinita** — Scegliete se ogni sezione inizia espansa o compressa
- **Nascosto dai filtri** — In una sezione personalizzata, e nella sezione Descrizione quando contiene campi propri, questo interruttore tiene i campi della sezione fuori dai blocchi di filtri dei report, della bacheca PPM e della finestra di filtri dei portali web. Non sono mostrati per impostazione predefinita, ma chiunque può comunque aggiungerli con **Aggiungi filtro** (vedi [Filtrare le card di un report](../guide/reports.md#add-filter)). Usatelo per le sezioni con molti campi su cui si filtra raramente, come quelle fornite da un'estensione. Cambia solo quali righe di filtro sono mostrate: i campi possono comunque colorare e raggruppare un report
- **Layout colonne** — Impostate 1 o 2 colonne per sezione personalizzata
- **Spostare campi tra le sezioni** — Usare l'azione **sposta** di un campo (accanto ai pulsanti di modifica ed elimina) per ricollocarlo in un'altra sezione, mantenendone la configurazione

## Risorse

La scheda **Risorse** gestisce i due elenchi proposti nella scheda **Risorse** di ogni carta:

- **Tipi di link** — la categoria di un link a un documento (es. *Documentazione*, *Contratto*, *Sicurezza*). Ogni tipo di link porta anche un'**icona** mostrata accanto al link.
- **Categorie di file** — la categoria assegnata a un allegato caricato.

Per ogni elenco puoi:

- **Aggiungere una voce** — con una chiave (un identificatore minuscolo memorizzato sulle carte, fisso dopo la creazione), un'etichetta visualizzata e — per i tipi di link — un'icona.
- **Modificare** etichetta, icona, ordinamento e traduzioni per lingua di qualsiasi voce, incluse quelle integrate. L'ordinamento è anche l'ordine in cui i gruppi compaiono nella scheda **Risorse** di una carta.
- **Attivare / disattivare** una voce con l'interruttore — le voci disattivate scompaiono dal selettore, ma i valori esistenti sulle carte vengono mantenuti.
- **Eliminare** una voce personalizzata — le voci integrate non possono essere eliminate, solo disattivate.

Un tipo di link **Contratto** integrato è attivo per impostazione predefinita. Entrambi gli elenchi sono inclusi nel **Trasferimento dell'area di lavoro** e si clonano così tra le istanze.
