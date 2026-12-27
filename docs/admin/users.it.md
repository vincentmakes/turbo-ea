# Utenti e ruoli

![Gestione utenti e ruoli](../assets/img/it/21_admin_utenti.png)

La pagina **Utenti e ruoli** ha due schede: **Utenti** (gestione account) e **Ruoli** (gestione permessi).

#### Tabella utenti

L'elenco utenti è un **AG Grid** (lo stesso layout Quartz utilizzato nella pagina [Inventario](../guide/inventory.md)) con una barra laterale dei filtri ridimensionabile a sinistra. Le colonne mostrate sono:

| Colonna | Descrizione |
|---------|-------------|
| **Nome** | Nome visualizzato dell'utente |
| **Email** | Indirizzo email (utilizzato per il login) |
| **Ruolo** | Ruolo assegnato (selezionabile in linea tramite menu a tendina) |
| **Autenticazione** | Metodo di autenticazione: "Locale", "SSO", "SSO + Password" o "In attesa di configurazione" |
| **Ultimo accesso** | Data e ora dell'ultimo accesso dell'utente o dell'ultimo utilizzo di una sessione attiva (una sessione lasciata aperta nel browser si rinnova da sola ogni pochi minuti). Mostra "—" se l'utente non ha mai effettuato l'accesso. |
| **Stato** | Attivo o Disabilitato |
| **Azioni** | Modifica, attiva/disattiva o elimina l'utente |

#### Barra laterale dei filtri

Una barra laterale a due schede (**Filtri** e **Colonne**) si trova a sinistra della griglia:

- **Ricerca** — match di sottostringa su nome ed email.
- **Ruolo** — chip multi-select con il colore del ruolo, così puoi restringere ad es. a «tutti i membri + viewer».
- **Stato** — Attivo / Disabilitato.
- **Metodo di autenticazione** — Locale / SSO / SSO + Password / In attesa di configurazione.
- **Solo configurazione password in attesa** — switch rapido per trovare utenti invitati che non hanno ancora completato l'onboarding.
- Scheda **Colonne** — mostra/nascondi singole colonne.

Lo stato dei filtri, le colonne visibili, le larghezze delle colonne, la larghezza della barra laterale e il suo stato compresso sono persistiti **per utente** in `localStorage` sotto la chiave `turboea_usersAdmin` — sopravvivono ai logout e ai ricaricamenti di pagina. **Ripristina** → **Reimposta larghezze** nella scheda **Colonne** riporta ogni colonna alla larghezza predefinita, e una cella il cui testo è troncato lo mostra per intero al passaggio del mouse.

#### Creazione di un utente

1. Cliccate sul pulsante **Crea utente** (in alto a destra). L'invio dell'email di invito è solo un'opzione del dialogo — l'azione principale è la creazione dell'account.
2. Compilate il modulo:
   - **Nome visualizzato** (obbligatorio): Il nome completo dell'utente
   - **Email** (obbligatorio): L'indirizzo email che utilizzeranno per il login
   - **Password** (opzionale): Lasciala vuota per consentire all'utente di scegliere la propria password al primo accesso. Se SSO è abilitato, un utente senza password può accedere tramite il proprio provider SSO
   - **Ruolo**: Selezionate il ruolo da assegnare (Admin, Member, Viewer o qualsiasi ruolo personalizzato). Il ruolo contrassegnato come **Predefinito** nella scheda **Ruoli** è preselezionato.
   - **Invia email di invito**: Spuntate per inviare una notifica email all'utente con le istruzioni per il login
3. Cliccate su **Crea utente** per creare l'account.

**Cosa succede dietro le quinte:**
- Viene creato un account utente nel sistema
- Viene creato anche un record di invito SSO, così se l'utente accede tramite SSO, riceve automaticamente il ruolo pre-assegnato
- Se non viene impostata alcuna password (un account «Configurazione in sospeso»), viene generato un collegamento monouso per impostarla. È valido per **7 giorni**. Quando spuntate **Invia email di invito**, viene recapitato come collegamento per impostare la password; altrimenti l'utente imposta la password al primo accesso tramite l'opzione **Password dimenticata?** della pagina di accesso, che funziona anche se non ha mai avuto una password

**Per quanto tempo funziona un collegamento di invito:** sette giorni. Smette di funzionare prima se l'indirizzo email dell'account viene cambiato, o se l'account passa a SSO, viene disattivato o supera la data di fine accesso. Inviare di nuovo l'invito dalla riga dell'utente, o usare **Password dimenticata?** nella pagina di accesso, crea un nuovo collegamento e annulla il precedente. **Password dimenticata?** non invia nulla a un account SSO, che non ha una password da reimpostare.

#### Modifica di un utente

Cliccate sull'**icona di modifica** su qualsiasi riga utente per aprire la finestra Modifica utente. Potete modificare:

- **Nome visualizzato** e **Email**
- **Metodo di autenticazione** (visibile solo quando SSO è abilitato): Alternate tra "Locale" e "SSO". Questo consente agli amministratori di convertire un account locale esistente in SSO, o viceversa. Quando si passa a SSO, l'account verrà automaticamente collegato quando l'utente accede la prossima volta tramite il proprio provider SSO
- **Password** (solo per utenti locali): Impostate una nuova password. Lasciate vuoto per mantenere la password corrente. Una nuova password disconnette l'utente ovunque, così come un cambio del metodo di autenticazione (vedi [Quanto dura una sessione](operations.md#how-long-a-session-lasts))
- **Ruolo**: Cambiate il ruolo a livello di applicazione dell'utente

!!! note "Non puoi declassarti né disattivarti da solo"
    Nella tua riga l'elenco **Ruolo** e il pulsante **Disattiva** sono disabilitati, e anche l'API rifiuta entrambe le modifiche. Un amministratore che abbandona il proprio ruolo perde le schermate di amministrazione con lo stesso clic, e solo un altro amministratore può restituirgliele. Per passare la mano, chiedi a un secondo amministratore di cambiarti il ruolo. Se nessuno riesce più ad accedere come amministratore, segui [Ripristinare l'accesso di amministratore](operations.md#recovering-administrator-access).

#### Collegamento di un account locale esistente a SSO

Se un utente ha già un account locale e la vostra organizzazione abilita SSO, l'utente vedrà l'errore "Un account locale con questa email esiste già" quando tenta di accedere tramite SSO. Per risolvere:

1. Andate su **Admin > Utenti**
2. Cliccate sull'**icona di modifica** accanto all'utente
3. Cambiate il **Metodo di autenticazione** da "Locale" a "SSO"
4. Cliccate su **Salva modifiche**
5. L'utente può ora accedere tramite SSO. Il suo account verrà automaticamente collegato al primo login SSO

Viene rifiutato anche un account già collegato a un'altra identità presso il provider. Vedi [Gli account sono collegati a una sola identità](sso.md#sso-account-link) per come reimpostare il collegamento.

#### Operazioni in blocco

Usa le caselle di selezione delle righe nella tabella utenti per selezionare più utenti contemporaneamente. Sopra la tabella appare una barra di azioni con le seguenti opzioni:

- **Cambia ruolo** — assegna un singolo ruolo a tutti gli utenti selezionati
- **Attiva** / **Disattiva** — inverti `is_active` per la selezione
- **Elimina** — elimina definitivamente gli utenti selezionati (vengono rimossi solo gli utenti disattivati; gli utenti attivi nella selezione vengono saltati con una spiegazione)

Si applica la protezione «ultimo amministratore»: le modifiche di ruolo in blocco che lascerebbero zero amministratori attivi vengono rifiutate. Lo stesso vale per la disattivazione o l'eliminazione dell'ultimo amministratore. Per lo stesso motivo il tuo account viene ignorato dalle modifiche di ruolo e dalle disattivazioni in blocco.

Eliminare un utente, singolarmente o in blocco, lo rimuove anche da ogni card su cui ricopre un ruolo stakeholder. Ogni rimozione viene registrata nella scheda **Cronologia** di quella card, e il punteggio di qualità dei dati della card viene ricalcolato subito — a una card il cui unico titolare di un [ruolo stakeholder obbligatorio](metamodel.md#required-stakeholder-roles) è stato eliminato manca quindi quel ruolo.

#### Importazione utenti da un foglio di calcolo

1. Fai clic sul pulsante **Importa** (in alto a destra). La procedura guidata si apre con un'area di trascinamento per file `.xlsx`.
2. Trascina o scegli un file Excel. Le colonne previste sono:

   | Colonna | Obbligatoria | Descrizione |
   |---------|--------------|-------------|
   | `email` | Sì | Usata come identità dell'utente (non distingue maiuscole/minuscole). |
   | `display_name` | Sì | Nome completo visualizzato nell'applicazione. |
   | `role` | No | Chiave del ruolo (es. `admin`, `member`, `viewer`). Predefinito `viewer` se vuoto. |
   | `password` | No | Solo per account locali. Lascia vuoto per consentire agli invitati di impostare la propria password tramite il link di invito. |
   | `locale` | No | Lingua dell'interfaccia (es. `en`, `de`, `fr`). |
   | `is_active` | No | `TRUE` / `FALSE` — sovrascrive l'indicatore attivo sugli utenti esistenti. |

3. La procedura guidata convalida il file e mostra un report: righe da creare, righe da aggiornare (con un confronto campo per campo), errori che bloccano l'importazione e avvisi che non la bloccano.
4. Se ci sono righe nuove, attiva **Invia e-mail di invito ai nuovi utenti**. Quando è attivo, ogni nuovo utente riceve un'e-mail di invito con un link di accesso o di impostazione della password.
5. Fai clic su **Importa** per applicare. Una barra di avanzamento mostra lo stato per riga; la schermata finale elenca creazioni, aggiornamenti ed errori.

Il modo più veloce per iniziare è fare clic prima su **Esporta**, modificare il `.xlsx` ottenuto e reimportare lo stesso file — la procedura guidata rileverà le e-mail esistenti come aggiornamenti anziché come creazioni.

#### Esportare l'elenco utenti

Fai clic sul pulsante **Esporta** (in alto a destra) per scaricare l'elenco utenti attualmente filtrato come file Excel (`users_export_YYYY-MM-DD_HHMM.xlsx`). L'esportazione rispetta i filtri e i termini di ricerca impostati nella barra laterale, quindi puoi limitare l'export a un sottoinsieme (ad es. solo gli utenti invitati o un solo ruolo).

#### Inviti in attesa

Sotto la tabella utenti, una sezione **Inviti in attesa** mostra tutti gli inviti che non sono ancora stati accettati. Ogni invito mostra l'email, il ruolo pre-assegnato e la data dell'invito. Potete revocare un invito cliccando sull'icona di eliminazione.

#### Ruoli { #roles }

![Gestione dei ruoli](../assets/img/it/39_admin_ruoli.png)

La scheda **Ruoli** consente di gestire i ruoli a livello di applicazione. Ogni ruolo definisce un insieme di permessi che controllano cosa possono fare gli utenti con quel ruolo. Ruoli predefiniti:

| Ruolo | Descrizione |
|-------|-------------|
| **Admin** | Accesso completo a tutte le funzionalità e all'amministrazione |
| **BPM Admin** | Permessi BPM completi più accesso all'inventario, nessuna impostazione admin |
| **Member** | Crea, modifica e gestisce card, relazioni e commenti. Nessun accesso admin |
| **Viewer** | Accesso di sola lettura in tutte le aree |

I ruoli personalizzati possono essere creati con controllo granulare dei permessi su inventario, relazioni, stakeholder, commenti, documenti, diagrammi, BPM, report e altro.

Un ruolo può essere contrassegnato come ruolo **predefinito**. Ogni nuovo account parte da esso: gli utenti che si registrano o accedono per la prima volta tramite SSO, gli utenti invitati dalla scheda **Stakeholder** di una card e il ruolo preselezionato nella finestra **Crea utente**. Un ruolo con accesso amministrativo completo non può essere quello predefinito.

**Commentare le decisioni architetturali** (`adr.comment`) e **Commentare i documenti SoAW** (`soaw.comment`) consentono a un ruolo di avviare, rispondere, risolvere e riaprire thread nella discussione di una decisione o di uno Statement of Architecture Work. Entrambi sono attivi per i ruoli Admin, BPM Admin e Member e disattivati per Viewer; in un'installazione aggiornata, ogni ruolo esistente che poteva già modificare o firmare questi documenti li ha ricevuti. I firmatari di un documento possono sempre commentarlo, qualunque sia il loro ruolo. Vedere [Discussione](../guide/grc.md#decision-discussion).

Alcune autorizzazioni funzionano insieme, perché la modifica che consentono decide chi può accedere, cosa può fare un ruolo o cosa dice una scheda:

- **Impostazioni** (`admin.settings`): l'invio della posta (tutto tranne l'indirizzo del mittente), il provider di identità e l'auto-registrazione richiedono anche **Gestire gli utenti** (`admin.users`).
- **Importazione dell'area di lavoro** (`admin.import_workspace`): i ruoli vengono importati solo con `admin.roles`, le autorizzazioni sui tipi di scheda e i ruoli degli stakeholder solo con `admin.metamodel`, e i nuovi utenti solo con `admin.users`; anche le assegnazioni degli stakeholder e i portali web richiedono le proprie autorizzazioni. Vedi [Trasferimento dell'area di lavoro](workspace-transfer.md#permissions).
- **Sondaggi** (`surveys.manage`): applicare una risposta richiede anche il diritto di apportare quella modifica sulla scheda.
- **PPM** (`ppm.view`, `ppm.manage`): il budget e i costi di un progetto richiedono anche il diritto di vedere i costi della sua scheda (`costs.view`, o un ruolo di stakeholder che li mostra).
- **Attività degli altri utenti** (`admin.todos`): necessaria per elencare le attività di tutti, nell'applicazione e tramite l'API.

**Visualizza come ruolo…** nel menu utente (`admin.impersonate`) mostra l'applicazione come la vede un altro ruolo. Un utente con accesso amministrativo completo può scegliere qualsiasi ruolo tranne Admin; chiunque altro solo un ruolo che non possiede autorizzazioni mancanti al proprio ruolo. La visualizzazione termina non appena il ruolo dell'utente cambia o perde l'autorizzazione.

Il permesso **Gestisci le dashboard della home page** (`admin.dashboards`, concesso per impostazione predefinita al ruolo Admin) consente a un ruolo di personalizzare la home page: modificare i widget e il layout di ogni dashboard, creare, duplicare, nascondere, riordinare, ripristinare ed eliminare dashboard e scegliere quali ruoli vedono ciascuna. Vedere una dashboard non richiede alcun permesso speciale: ogni widget al suo interno richiede comunque il proprio (per esempio `reports.ea_dashboard` per i grafici della Panoramica). Vedi [Personalizzare le dashboard](../guide/dashboard.md#customizing-dashboards).

Le autorizzazioni valgono per la barra degli indirizzi come per il menu. Una pagina che un ruolo non può aprire mostra l'avviso **Accesso negato** con un collegamento alla dashboard, sia che vi si arrivi dalla navigazione, da un segnalibro o da un link condiviso: nascondere una voce di menu e bloccare la pagina sono sempre la stessa decisione.
Le autorizzazioni di un ruolo si applicano per impostazione predefinita a ogni tipo di scheda. Un amministratore può restringerle per tipo di scheda — consentendo o negando **Visualizza**, **Crea**, **Modifica**, **Archivia** ed **Elimina** — nella scheda **Autorizzazioni** del tipo di scheda nel [Metamodello](metamodel.md#permissions). Negare **Visualizza** va oltre: le schede di quel tipo scompaiono ovunque per il ruolo, tranne quelle su cui i suoi utenti ricoprono un ruolo di stakeholder (vedi [Nascondere un tipo di scheda a un ruolo](metamodel.md#hiding-a-card-type-from-a-role)).

#### Disattivazione di un utente

Cliccate sull'**icona toggle** nella colonna Azioni per attivare o disattivare un utente. Gli utenti disattivati:

- Non possono effettuare il login e vengono disconnessi immediatamente, strumenti di IA compresi
- Mantengono i propri dati (card, commenti, cronologia) per scopi di audit
- Possono essere riattivati in qualsiasi momento

#### Blocco dell'account

Cinque accessi con password falliti di seguito bloccano un account locale per **15 minuti**; fino ad allora viene rifiutata anche la password corretta. Il blocco si rimuove da solo allo scadere dei 15 minuti, e un accesso riuscito azzera il conteggio.

Finché un account è bloccato, la sua riga nella tabella utenti mostra un chip **Bloccato** — passaci sopra con il mouse per vedere quando termina il blocco — e la colonna Azioni offre **Sblocca**. Sblocca rimuove il blocco e azzera subito il conteggio degli errori, così l'utente può accedere immediatamente. Ogni blocco viene registrato nel [registro di audit](audit-log.md) come `auth.login.locked`, e ogni sblocco come `admin.user.unlocked`.
