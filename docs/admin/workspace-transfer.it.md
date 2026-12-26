# Trasferimento del workspace

Il Trasferimento del workspace (**Amministrazione → Impostazioni → Migrazione → Trasferimento del workspace**) sposta un intero workspace di Turbo EA da un'istanza a un'altra come un unico bundle autocontenuto. Il caso d'uso principale: costruite un workspace su un'istanza **locale** e dovete promuovere tutto in **Produzione**.

![Trasferimento del workspace](../assets/img/it/58_trasferimento_workspace.png)

## Cosa è incluso

L'esportazione cattura il workspace completo come bundle `.zip` contenente una cartella di lavoro Excel (tutti i dati strutturati, un foglio per dominio) e, dove rilevante, una cartella `assets/` per i file non strutturati:

- **Metamodello** — tipi di carta e tipi di relazione, inclusi tutti i campi personalizzati, sottotipi, sezioni e traduzioni.
- **Configurazione** — ruoli, ruoli stakeholder per tipo, gruppi di tag e tag, campi calcolati, principi EA e regolamenti di compliance.
- **Impostazioni** — valuta, formato data, feature flag, branding di login, locale abilitate, periodi di conservazione, quali tipi di scheda offrono suggerimenti di IA e le altre preferenze dello spazio di lavoro. Non le impostazioni che collegano un'istanza all'esterno: vedere [Cosa non è mai incluso](#cosa-non-e-mai-incluso).
- **Utenti** — email, nome visualizzato, ruolo e flag di attività (usati per ricollegare proprietà e assegnazioni sul target). Nessuna password né identità SSO.
- **Inventario** — ogni carta (con la sua gerarchia, ciclo di vita e attributi), tag delle carte e relazioni.
- **Contesto delle carte** — stakeholder, collegamenti a documenti, commenti, todo e allegati di file.
- **Dati dei moduli** — BPM (diagrammi di processo, elementi, versioni di flusso, valutazioni), PPM (report di stato, costi, budget, rischi, attività, WBS, dipendenze), il registro dei rischi GRC (rischi, attività di mitigazione e relative occorrenze, collegamenti alle carte), le rilevazioni di conformità GRC (con le esecuzioni di analisi a cui fanno riferimento), decisioni architetturali (con i loro collegamenti ai diagrammi a mano libera) e Statement of Architecture Work (con le immagini nel loro testo), diagrammi a mano libera, report salvati, segnalibri (viste salvate dell'inventario, incluse le loro condivisioni), portali web e sondaggi.
- **Asset** — gli allegati binari, le immagini nel testo di decisioni e SoAW, l'XML dei diagrammi e BPMN e il logo/favicon viaggiano come file separati all'interno della cartella `assets/` del bundle.

## Cosa non è mai incluso

**Il modo in cui un'istanza autentica gli utenti, raggiunge il proprio provider di IA e invia la posta appartiene a quell'istanza.** Nulla di tutto ciò viene scritto in un bundle, e un'importazione non lo modifica mai sul target:

- **Single sign-on** — l'intera configurazione: provider, ID client, tenant o dominio, gli endpoint OIDC, se l'SSO è attivo e la mappatura dei ruoli della directory.
- **Provider di IA** — se l'IA è attiva, il provider, il suo URL, il modello e la versione dell'API. (Quali tipi di scheda offrono suggerimenti e l'interruttore degli insight di portafoglio sono preferenze dello spazio di lavoro e vengono trasferiti.)
- **E-mail** — l'intera configurazione: metodo di invio, host SMTP, porta, utente e mittente, tenant e client OAuth, e l'**URL di base pubblico** usato nei link inviati da Turbo EA.
- **Interruttori di accesso** — l'autoregistrazione e l'interruttore dell'integrazione MCP.
- **Ogni password e chiave** — la password SMTP, il client secret SSO, la chiave API del provider di IA, i segreti OAuth della posta e i segreti delle estensioni.
- **ServiceNow** — connessioni, credenziali e mappature.

Così un'istanza di produzione continua ad autenticarsi con il proprio identity provider e a inviare la posta tramite il proprio server dopo l'importazione di un bundle da un'istanza di test, e un bundle non dice nulla su dove la sorgente effettui l'accesso. Un nuovo target si configura a mano in **Admin → Impostazioni**; password e chiavi non potrebbero comunque essere trasferite, perché i valori cifrati sono legati alla `SECRET_KEY` dell'istanza di origine.

!!! note "Bundle della versione 2.239.0 o precedente"
    Un bundle esportato prima della 2.239.1 contiene ancora le impostazioni SSO, IA e e-mail della sorgente (senza password e chiavi). Importarlo sulla 2.239.1 o successiva le ignora. Per escluderle anche dal file stesso, esportate di nuovo da una sorgente aggiornata.

Alcune altre cose restano indietro per progettazione:

- **Stato degli avvisi** — ciò che l'istanza ha controllato e annunciato per ultimo riguardo agli aggiornamenti e alle nuove estensioni.
- **I risultati delle analisi TurboLens** (analisi dei vendor, cluster di duplicati, valutazioni di modernizzazione, valutazioni di architettura salvate) e lo storico dei KPI della dashboard sono locali all'istanza — rieseguite le analisi sul target. Le rilevazioni di conformità sono l'eccezione e vengono trasferite.
- **La cronologia delle versioni dei diagrammi.** Ogni diagramma viene trasferito com'è ora; le sue versioni precedenti restano sull'origine, perché renderebbero il bundle fino a venti volte più grande per ogni diagramma. Sulla destinazione la cronologia inizia con il successivo salvataggio del diagramma.
- **Le estensioni installate e la licenza delle estensioni.** Ciò che un'estensione ha aggiunto al tuo workspace viaggia — i suoi campi e le sue sezioni sui tipi di scheda, i valori sulle schede e i suoi calcoli —, ma l'estensione installata in sé no. Installala di nuovo sulla destinazione da **Admin → Estensioni** e, per un'estensione a pagamento, incolla di nuovo la licenza; l'ID istanza viaggia con il bundle, quindi la licenza resta valida. L'anteprima dell'importazione e il suo risultato elencano ogni estensione usata dal workspace che non è installata sulla destinazione, con un collegamento a **Admin → Estensioni**.
- **Lo stato locale del browser** non viene mai trasferito: l'ordinamento ad hoc delle colonne della griglia dell'inventario vive nel local storage del vostro browser, non nel database. Il layout delle colonne salvato **all'interno di una vista salvata** viene invece trasferito con la vista.

## Esportazione

1. Aprite **Amministrazione → Impostazioni → Migrazione → Trasferimento del workspace**.
2. (Opzionale) spuntate **Includi carte archiviate** per aggiungere l'inventario archiviato al bundle.
3. Cliccate **Esporta bundle**. Il browser scarica `workspace_export_<timestamp>.zip`.

## Importazione

1. Sull'istanza **target**, aprite **Amministrazione → Impostazioni → Migrazione → Trasferimento del workspace**.
2. Sotto **Importa workspace**, cliccate **Scegli bundle…** e selezionate il `.zip` che avete esportato.
3. Turbo EA analizza il bundle e mostra un'**anteprima dry-run** — una tabella per sezione di quante entità verrebbero create, aggiornate, saltate o sono in conflitto. Nulla viene ancora scritto.
4. Revisionate l'anteprima, poi cliccate **Applica importazione**.

L'importazione è **idempotente**: il metamodello e la configurazione sono abbinati per chiave, le carte per id esterno o per tipo + percorso gerarchico, e gli utenti per email. Reimportare lo stesso bundle è sicuro — le entità già presenti vengono saltate invece che duplicate. I tipi di metamodello built-in esistenti mantengono la loro identità; solo il loro schema modificabile viene unito. Vale anche per le carte archiviate incluse nel bundle: vengono riconosciute invece di essere create di nuovo.

### Come leggere l'anteprima

- **«Saltato» significa «già presente — nessuna azione necessaria».** Su un'installazione nuova vedrete tipicamente elementi saltati per i contenuti forniti con Turbo EA (ruoli stakeholder, tipi di risorsa, impostazioni predefinite), perché la copia nel bundle è identica a ciò che il target ha già. Espandete una riga di sezione (la freccia a sinistra) per vedere il dettaglio per motivo ed eventuali messaggi di conflitto o di errore.
- **Escluso per mancanza di un'autorizzazione.** Ruoli, autorizzazioni, nuovi utenti, assegnazioni degli stakeholder e portali web richiedono [ulteriori autorizzazioni](#permissions). Ciò che non può importare viene conteggiato come conflitto, con un messaggio che indica l'autorizzazione mancante; il resto del pacchetto viene importato.
- **Le immagini vengono controllate.** Un logo, una favicon o un logo di scheda che non sia davvero un'immagine PNG, JPEG, GIF o WebP viene escluso e segnalato.
- **Avviso di versione.** L'anteprima mostra da quale versione di Turbo EA è stato esportato il bundle e avverte quando differisce dall'istanza che importa. L'avviso è solo informativo — l'importazione viene comunque eseguita — ma esportare e importare sulla stessa versione è la via più sicura.
- **I riferimenti seguono le carte.** Carte, relazioni e tag ricevono nuovi ID interni sulla destinazione. Tutto ciò che vi fa riferimento — le carte e le relazioni disegnate su un diagramma, le carte collegate e i processi chiamati di un flusso di processo, l'ambito e i filtri di un report salvato, i destinatari e le risposte di un sondaggio, il filtro per tag di un portale o di una vista salvata, il link di un'attività — viene tradotto negli ID della destinazione. Espandete una sezione per vedere il dettaglio **Riferimenti**. Una voce contata come *non presente nel pacchetto* indica una carta archiviata o eliminata all'origine e resta invariata; selezionate **Includi carte archiviate** in esportazione per portare con sé le carte archiviate e tutto ciò che vi è collegato.
- **Bundle di una versione precedente.** Un bundle esportato prima di Turbo EA 2.158.13 non contiene ID interni. I suoi diagrammi vengono ricollegati per tipo di carta e nome, usando le carte collegate a ciascun diagramma per distinguere due carte con lo stesso nome; una forma che corrisponde ancora a più carte resta invariata ed è indicata nei messaggi. Gli altri riferimenti di un bundle di questo tipo non possono essere tradotti: se possibile, esportate di nuovo da un'origine con la 2.158.13 o successiva.
- **Riparare un'importazione precedente.** Se avete importato un bundle con una versione precedente e i suoi diagrammi mostrano ora le carte come eliminate, importate di nuovo lo stesso bundle. Le righe ancora esattamente come le ha lasciate la prima importazione vengono riparate e contate come *Righe di un'importazione precedente riparate*; ciò che è stato modificato nel frattempo non viene toccato.

## Dopo l'importazione

- Su un target **nuovo**, configurate il single sign-on, il provider di IA e la posta nelle rispettive schede delle impostazioni e decidete se autoregistrazione e MCP sono attivi. Un target che li aveva già li mantiene; non c'è nulla da reinserire.
- Gli utenti che la destinazione non ha ancora vengono creati **disattivati**, perché le password non vengono mai trasferite. L'anteprima e il risultato dell'importazione indicano quanti sono; attivateli in **Amministrazione → Utenti** secondo necessità.
- **I dati di proprietà degli utenti seguono l'utente, abbinato per email.** Todo, viste salvate, preferiti e altri dati personali appartengono all'account la cui email corrisponde a quella nel bundle. Se accedete al target con un'email diversa da quella usata sull'origine, i vostri elementi personali sembreranno mancare — sono collegati all'account corrispondente (eventualmente disattivato). Accedete con la stessa email, oppure attivate l'account corrispondente in **Amministrazione → Utenti**.
- Le viste salvate private sono visibili solo al loro proprietario; le viste condivise e pubbliche seguono le rispettive impostazioni di visibilità.

## Ripartire da zero

Non esiste una funzione integrata di «annulla importazione». Per reimpostare un'istanza target e reimportare da zero, riavviatela una volta con `RESET_DB=true` (elimina e ricrea tutte le tabelle, poi riesegue il seeding), quindi reimpostate `RESET_DB=false` **prima** del riavvio successivo per non cancellare i dati appena importati.

## Permessi { #permissions }

Il Trasferimento del workspace è protetto da due permessi dedicati, entrambi concessi agli amministratori:

- `admin.export_workspace` — esportare il bundle.
- `admin.import_workspace` — visualizzare l'anteprima e applicare un'importazione.

Un'importazione non fa nulla che chi importa non potrebbe fare nell'applicazione: ciò che decide chi può fare cosa, o chi può leggere l'area di lavoro, richiede l'autorizzazione della pagina in cui lo si imposta. Contano solo i diritti posseduti prima dell'importazione, non quelli portati dal pacchetto. Gli amministratori li possiedono tutti; per un ruolo personalizzato che può importare:

| Parte del pacchetto | Richiede anche | Senza |
|--------------------|------------|------------|
| Ruoli | `admin.roles` | Nessun ruolo viene creato o modificato |
| Autorizzazioni per ruolo sui tipi di scheda, autorizzazioni dei ruoli degli stakeholder | `admin.metamodel` | Restano come sono sulla destinazione. Un nuovo tipo di scheda non ha eccezioni, un nuovo ruolo di stakeholder non concede nulla e un ruolo di stakeholder archiviato resta archiviato |
| Utenti che la destinazione non ha | `admin.users` | Non vengono creati. Gli utenti esistenti vengono comunque abbinati |
| Stakeholder sulle schede | `stakeholders.manage`, o un ruolo di stakeholder su quella scheda che può gestirne gli stakeholder | L'assegnazione viene saltata |
| Assegnazioni a un ruolo di stakeholder archiviato o sconosciuto | `admin.metamodel` | L'assegnazione viene saltata |
| Nuovi portali web | `web_portals.manage` | Arrivano come bozze chiuse, vedi sotto |
| I filtri per stakeholder di un nuovo portale web | `stakeholders.view` sul tipo di scheda del portale | Il portale arriva senza la preimpostazione degli stakeholder e senza il filtro per stakeholder per i visitatori, e non pubblicato se la preimpostazione limitava le schede mostrate |

Una **bozza chiusa** non è pubblicata, chiede ai visitatori di accedere e ha disattivati il budget, le persone, i collegamenti degli elementi di processo e il filtro per stakeholder per i visitatori. Prima di pubblicarne una, la apra in [Portali web](web-portals.md) e controlli cosa mostra: campi, stakeholder e relazioni.

Chiunque la esegua, un'importazione non:

- concede né rimuove mai l'accesso amministrativo completo;
- cambia mai il ruolo di un utente già esistente;
- modifica né rimuove mai un'assegnazione di stakeholder già presente;
- cambia mai se un portale esistente è pubblicato, chi può aprirlo o cosa mostra.
