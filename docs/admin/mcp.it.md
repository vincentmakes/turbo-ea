# Integrazione MCP (accesso per strumenti IA)

Turbo EA include un **server MCP** (Model Context Protocol) integrato che consente agli strumenti di IA — come Claude Desktop, GitHub Copilot, Cursor e VS Code — di interrogare e aggiornare i dati EA direttamente. Gli strumenti di IA possono inoltre caricare artefatti (fogli di calcolo, diagrammi BPMN, diagrammi DrawIO, documenti liberi) e trasformarli in card, relazioni e diagrammi che rispettano il metamodello esistente. Gli utenti si autenticano tramite il loro provider SSO esistente, e ogni azione rispetta i loro permessi individuali.

Questa funzionalità è **opzionale** e **non si avvia automaticamente**. Richiede che l'SSO sia configurato, che il profilo MCP sia attivato in Docker Compose e che un amministratore lo abiliti nell'interfaccia delle impostazioni.

---

## Come funziona

```
Strumento IA (Claude, Copilot, ecc.)
    │
    │  Protocollo MCP (streamable HTTP)
    ▼
Server MCP di Turbo EA (:8001, interno)
    │
    │  OAuth 2.1 con PKCE
    │  delega al provider SSO
    ▼
Backend Turbo EA (:8000)
    │
    │  RBAC per utente
    ▼
PostgreSQL
```

1. Un utente aggiunge l'URL del server MCP al proprio strumento IA.
2. Alla prima connessione, lo strumento IA apre una finestra del browser. Una **pagina di approvazione** di Turbo EA indica il nome dello strumento e l'indirizzo che riceverà l'accesso. La persona fa clic su **Consenti** e accede tramite SSO; **Annulla** non collega nulla. La pagina è mostrata nella lingua del browser quando è una di quelle incluse in Turbo EA, altrimenti in inglese.
3. Dopo l'accesso, il backend apre una **connessione** duratura per quella persona e quello strumento di IA, e il server MCP consegna allo strumento di IA un token di accesso e un token di aggiornamento.
4. Lo strumento di IA usa il token di accesso per tutte le richieste successive e lo rinnova automaticamente con il token di aggiornamento. La connessione sopravvive ai riavvii e agli aggiornamenti del container MCP; vedere [Quanto dura una connessione](#connection-lifetime).
5. Ogni query passa attraverso il normale sistema di permessi di Turbo EA — gli utenti vedono solo i dati a cui hanno accesso.

---

## Prerequisiti

Prima di abilitare MCP, è necessario avere:

- **SSO configurato e funzionante** — MCP delega l'autenticazione al provider SSO (Microsoft Entra ID, Google Workspace, Okta o OIDC generico). Consultare la guida [Autenticazione e SSO](sso.md).
- **HTTPS con un dominio pubblico** — Il flusso OAuth richiede un URI di reindirizzamento stabile. Distribuire dietro un reverse proxy con terminazione TLS (Caddy, Traefik, Cloudflare Tunnel, ecc.).

---

## Configurazione

### Passaggio 1: Avviare il servizio MCP

Il server MCP è un profilo opzionale di Docker Compose. Aggiungere `--profile mcp` al comando di avvio:

```bash
docker compose --profile mcp up --build -d
```

Questo avvia un container Python leggero (porta 8001, solo interno) accanto al backend e frontend. Nginx reindirizza automaticamente le richieste `/mcp/` verso di esso.

### Passaggio 2: Configurare le variabili d'ambiente

Aggiungere queste al file `.env`:

```dotenv
TURBO_EA_PUBLIC_URL=https://il-tuo-dominio.esempio.com
MCP_PUBLIC_URL=https://il-tuo-dominio.esempio.com/mcp
```

| Variabile | Predefinito | Descrizione |
|-----------|------------|-------------|
| `TURBO_EA_PUBLIC_URL` | l'origine di `MCP_PUBLIC_URL`, altrimenti `http://localhost:8920` | L'URL pubblico dell'istanza Turbo EA. Ogni link restituito da uno strumento MCP (una bozza nell'editor, una vista di inventario salvata) è costruito su di esso. Se non è impostato, o è impostato su un indirizzo locale (`localhost`, `127.0.0.1` o `[::1]`, qualsiasi porta — `.env.example` fornisce `http://localhost`) mentre `MCP_PUBLIC_URL` indica un host reale, il server MCP usa invece lo schema e l'host di `MCP_PUBLIC_URL` (`https://ea.example.com/mcp` dà `https://ea.example.com`), il che è corretto ogni volta che MCP è servito sotto `/mcp` sull'host stesso dell'applicazione. Un valore su un host reale viene sempre usato; impostarne uno quando l'applicazione si trova altrove |
| `MCP_PUBLIC_URL` | `http://localhost:8920/mcp` (docker compose) | L'URL pubblico del server MCP (usato negli URI di reindirizzamento OAuth). Quando il container viene eseguito in modalità standalone, il valore predefinito nel codice è `http://localhost:8001` |
| `MCP_PORT` | `8001` | Porta interna del container MCP (raramente necessita di modifica) |
| `SECRET_KEY` | *(nessuno)* | Impostarla sul valore del backend. Firma gli identificatori client OAuth e sigilla i token di accesso che il server MCP rilascia, e dimostra al backend che i rinnovi provengono dal server MCP di questa istanza. Con essa, un client registrato e una connessione attiva continuano a funzionare dopo i riavvii e si rinnovano da sole. Senza, l'accesso funziona comunque, ma la connessione non riceve un token di aggiornamento, termina alla scadenza del token di accesso (1 ora) e non sopravvive a un riavvio; il server registra un avviso all'avvio. Docker Compose, il chart Helm e i template cloud la passano automaticamente |
| `MCP_ALLOWED_ORIGINS` | *(vuoto)* | Origini aggiuntive, separate da virgole, le cui richieste del browser l'endpoint MCP accetta. Le richieste senza intestazione `Origin` sono sempre accettate |
| `MCP_OAUTH_ALLOWED_REDIRECT_URIS` | *(vuoto)* | Indirizzi di reindirizzamento, separati da virgole, che un client OAuth può usare senza prima registrarsi, corrispondenza esatta. Necessario solo per un client che non può registrarsi; i comuni strumenti di IA si registrano da soli |
| `MCP_ALLOWED_HOSTS` | *(vuoto)* | Nomi host aggiuntivi, separati da virgole, che l'endpoint MCP accetta nell'intestazione `Host`, oltre agli host di `TURBO_EA_PUBLIC_URL` e `MCP_PUBLIC_URL`. Necessario solo quando un proxy inoltra un nome host diverso; vedere [Dietro un proxy che cambia il nome host](#proxy-host-name) |

Due impostazioni del servizio **backend** (non del container MCP) decidono quanto dura una connessione. Entrambe sono facoltative; Docker Compose le trasmette da `.env`:

| Variabile | Predefinito | Descrizione |
|-----------|------------|-------------|
| `MCP_SESSION_IDLE_DAYS` | `30` | Una connessione si rinnova finché viene usata almeno una volta in questo numero di giorni. Se resta inutilizzata più a lungo, termina e la persona accede di nuovo dallo strumento di IA |
| `MCP_SESSION_MAX_DAYS` | `180` | Una connessione termina questo numero di giorni dopo l'accesso che l'ha creata, indipendentemente da quanto spesso viene usata, e la persona accede di nuovo tramite SSO. È ciò che alla fine intercetta un account rimosso presso il provider di identità ma ancora attivo in Turbo EA. `0` disattiva questa scadenza (resta valida quella per inattività) |

### Passaggio 3: Aggiungere l'URI di reindirizzamento OAuth all'app SSO

Nella registrazione dell'applicazione del provider SSO (la stessa configurata per il login di Turbo EA), aggiungere questo URI di reindirizzamento:

```
https://il-tuo-dominio.esempio.com/mcp/oauth/callback
```

Questo è necessario per il flusso OAuth che autentica gli utenti quando si connettono dal loro strumento IA.

### Passaggio 4: Abilitare MCP nelle impostazioni di amministrazione

1. Andare su **Impostazioni** nell'area di amministrazione e selezionare la scheda **AI**.
2. Scorrere fino alla sezione **Integrazione MCP (Accesso strumenti IA)**.
3. Attivare l'interruttore per **abilitare** MCP e fare clic su **Salva**.
4. L'interfaccia mostrerà l'URL del server MCP e le istruzioni di configurazione da condividere con il team.

![Sezione Integrazione MCP della scheda IA](../assets/img/it/95b_admin_impostazioni_mcp.png)

!!! warning
    MCP non può essere attivato finché l'SSO non è configurato. Configurare prima l'SSO. Può sempre essere disattivato.

### Disattivare MCP { #switching-mcp-off }

Disattivare l'interruttore e fare clic su **Salva** per fermare tutti gli strumenti di IA in una volta. Questo **mette in pausa** le connessioni e non le termina: quando MCP viene riattivato, le stesse connessioni riprendono e nessuno deve accedere di nuovo.

Mentre MCP è disattivato:

- **Una persona che collega uno strumento di IA** vede una pagina intitolata *MCP è stato disattivato da un amministratore* al posto della pagina di approvazione.
- **Uno strumento di IA già connesso** riceve una frase in risposta alle proprie richieste: MCP è stato disattivato da un amministratore, e la connessione è in pausa, non terminata. Ogni strumento la mostra a modo suo; alcuni mostrano solo un errore temporaneo.
- **I limiti di una connessione continuano a decorrere.** Una connessione termina comunque dopo il suo periodo senza utilizzo (`MCP_SESSION_IDLE_DAYS`, 30 giorni per impostazione predefinita) o alla sua durata massima (`MCP_SESSION_MAX_DAYS`, 180 giorni per impostazione predefinita). Una connessione non può rinnovarsi durante una pausa, quindi una pausa più lunga del periodo senza utilizzo la termina, e la persona accede di nuovo dallo strumento di IA.
- **Connessioni attive** continua a elencare le connessioni, con una nota che indica che sono in pausa, ed è ancora possibile revocarle.

Le persone che usano Turbo EA nel browser non sono interessate. Lo stesso vale per un server MCP che qualcuno esegue sul proprio computer in [modalità stdio](#test-locale-modalita-stdio): accede con l'e-mail e la password di quella persona e non ha alcuna connessione da mettere in pausa.

#### Aggiornamento a 2.250.0 { #mcp-switch-upgrade }

Prima della versione 2.250.0 l'interruttore veniva memorizzato e mostrato ma non aveva effetto, quindi gli strumenti di IA funzionavano anche con MCP disattivato. L'aggiornamento attiva MCP quando l'interruttore non è mai stato impostato e in quel momento è attiva almeno una connessione di uno strumento di IA. In tutti gli altri casi lascia l'interruttore com'è.

Dopo l'aggiornamento, aprire **Impostazioni > IA** e controllare che l'interruttore sia nella posizione desiderata. Questo è particolarmente importante nei seguenti casi:

- **L'interruttore non è mai stato impostato e MCP deve essere disattivato.** Se una connessione era attiva, l'aggiornamento ha attivato MCP. Disattivarlo.
- **L'interruttore era stato salvato come disattivato mentre gli strumenti di IA erano in uso.** Rimane disattivato, e quegli strumenti sono ora in pausa. Attivarlo se devono funzionare.
- **Il server MCP funziona senza il `SECRET_KEY` del backend.** Le sue connessioni non vengono registrate nel database, quindi l'aggiornamento non può vederle. Se l'interruttore non è mai stato impostato, MCP rimane disattivato finché non lo si attiva.
- **Si aggiorna da una versione precedente alla 2.219.0.** Allora le connessioni non erano memorizzate nel database, quindi vale lo stesso.
- **Tutte le connessioni erano scadute o erano state revocate prima dell'aggiornamento.** Vale lo stesso.

Se il server MCP viene aggiornato prima del backend, agli strumenti di IA può essere comunicato che MCP è disattivato finché non viene aggiornato anche il backend. Nessuna connessione termina per questo motivo.

### Connessioni attive { #active-connections }

Sotto l'interruttore, la tabella **Connessioni attive** elenca tutti gli strumenti di IA connessi al server MCP, di tutti gli utenti: la persona, lo strumento di IA (il nome con cui si è registrato, ad esempio *Claude* o *Copilot Studio*), quando si è connesso, quando è stato usato l'ultima volta e quando termina se non viene più usato. La vedono solo i ruoli con il permesso `admin.mcp`.

**Revoca** termina subito una connessione, dopo una conferma: la richiesta successiva dello strumento di IA viene rifiutata e la persona accede di nuovo dallo strumento di IA per riconnettersi. Usatela quando un portatile viene smarrito, una persona lascia l'azienda o una connessione non dovrebbe esistere. Connessione, revoca e rilevamento di un riutilizzo di token vengono registrati nel [Registro di sicurezza e amministrazione](audit-log.md) (categoria *Autenticazione*).

---

## Connettere gli strumenti IA

Una volta abilitato MCP, condividere l'**URL del server MCP** con il team. Ogni utente lo aggiunge al proprio strumento IA. Qualunque sia lo strumento, il browser mostra prima la pagina di approvazione di Turbo EA: verificare che l'indirizzo sia quello dello strumento che si sta collegando (gli strumenti installati sul proprio computer mostrano `localhost` o `127.0.0.1`), quindi fare clic su **Consenti** per proseguire con l'SSO.

### Claude Desktop

1. Aprire **Impostazioni > Connettori > Aggiungi connettore personalizzato**.
2. Inserire l'URL del server MCP: `https://il-tuo-dominio.esempio.com/mcp`
3. Fare clic su **Connetti** — si apre una finestra del browser con la pagina di approvazione di Turbo EA.
4. Verificare l'indirizzo, fare clic su **Consenti** e accedere tramite SSO.
5. Dopo l'autenticazione, Claude può interrogare i dati EA.

### VS Code (GitHub Copilot / Cursor)

Aggiungere al file `.vscode/mcp.json` del workspace:

```json
{
  "servers": {
    "turbo-ea": {
      "type": "http",
      "url": "https://il-tuo-dominio.esempio.com/mcp"
    }
  }
}
```

Utilizzare `https://il-tuo-dominio.esempio.com/mcp` come endpoint. La precedente forma doppia `https://il-tuo-dominio.esempio.com/mcp/mcp` continua a funzionare, quindi i connettori esistenti continuano a funzionare senza modifiche.

### Microsoft Copilot Studio

Copilot Studio si connette ai server MCP dal cloud di Microsoft, non dal computer dell'utente. L'istanza deve quindi essere raggiungibile da internet pubblico tramite HTTPS, con un certificato rilasciato da un'autorità di certificazione pubblica. Un'istanza che risponde solo su una rete interna o una VPN funziona con gli strumenti desktop ma non in Copilot Studio.

1. Nel tuo agente, apri **Strumenti > Aggiungi uno strumento > Nuovo strumento > Model Context Protocol**.
2. Inserisci l'URL del server `https://il-tuo-dominio.esempio.com/mcp`.
3. In **Autenticazione**, scegli **OAuth 2.0**, poi **Individuazione dinamica** (Dynamic discovery).
4. Crea la connessione. Quando richiesto, fai clic su **Consenti** nella pagina di approvazione di Turbo EA e accedi con il tuo account SSO.

Copilot Studio si registra una sola volta e conserva l'identificatore client ricevuto. Quell'identificatore contiene i propri URI di reindirizzamento, firmati con il `SECRET_KEY` dell'istanza, e dalla versione 2.219.0 la connessione attiva stessa è memorizzata dal backend, quindi continua a funzionare quando il container MCP viene riavviato o aggiornato e si rinnova mentre l'agente è in uso. Modificare `SECRET_KEY` invalida ogni client registrato e ogni connessione: ricreare poi la connessione in Copilot Studio.

### Dietro un proxy che cambia il nome host { #proxy-host-name }

L'endpoint MCP si protegge dal DNS rebinding controllando l'intestazione `Host` di ogni richiesta. Accetta i nomi host di `TURBO_EA_PUBLIC_URL` e `MCP_PUBLIC_URL`, oltre a `localhost` e `127.0.0.1`. Il container MCP registra l'elenco completo una volta all'avvio. Qualsiasi altro nome host viene rifiutato con `421 Misdirected Request` e il container MCP registra `Invalid Host header: <name>`.

Alcuni proxy inoltrano un nome host diverso da quello pubblico. Azure Front Door davanti a una route HTTP di Azure Container Apps, ad esempio, invia il nome proprio della route, `<route>.<environment>.azurecontainerapps.io`. In questo caso l'accesso continua a funzionare, ma ogni connessione MCP fallisce. Indicare il nome inoltrato in `MCP_ALLOWED_HOSTS`:

```dotenv
MCP_ALLOWED_HOSTS=my-route.my-environment.westeurope.azurecontainerapps.io
```

Le voci sono solo nomi host, separati da virgole, senza `https://` e senza percorso; il container registra un avviso per una voce che non potrà mai corrispondere. La corrispondenza è esatta, rispetto all'intestazione così come la invia il proxy, in minuscolo. Aggiungere `:port` quando il proxy invia una porta, oppure `:*` per accettare qualsiasi porta. I caratteri jolly per i sottodomini non sono supportati. Su Kubernetes, impostare la variabile tramite `mcp.extraEnv` nei valori Helm.

---

## Test locale (modalità stdio)

Per lo sviluppo locale o i test senza SSO/HTTPS, è possibile eseguire il server MCP in **modalità stdio** — Claude Desktop lo avvia direttamente come processo locale.

**1. Installare il pacchetto del server MCP:**

```bash
pip install ./mcp-server
```

**2. Aggiungere alla configurazione di Claude Desktop** (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "turbo-ea": {
      "command": "python",
      "args": ["-m", "turbo_ea_mcp", "--stdio"],
      "env": {
        "TURBO_EA_URL": "http://localhost:8000",
        "TURBO_EA_EMAIL": "tua@email.com",
        "TURBO_EA_PASSWORD": "tua-password"
      }
    }
  }
}
```

In questa modalità, il server si autentica con email/password e rinnova il token automaticamente in background.

---

## Funzionalità disponibili { #available-capabilities }

Il server MCP espone **89 strumenti** suddivisi in due gruppi: **52 strumenti di lettura** che interrogano i dati EA, compresi i file caricati, e **37 strumenti di scrittura** (28 additivi, 9 distruttivi) che creano e mantengono card, relazioni, diagrammi, rischi, ADR, viste di inventario salvate, piani di progetto e altro ancora — inclusa la trasformazione degli artefatti che uno strumento di IA ha nel proprio contesto (fogli di calcolo, BPMN XML, DrawIO XML, documenti, immagini) in dati EA strutturati. Ogni strumento porta `ToolAnnotations` MCP (indicazioni di sola lettura / distruttivo / idempotente) in modo che i connettori possano evidenziare la distruttività nella loro interfaccia. Ogni strumento rifiuta inoltre un argomento che non dichiara: la chiamata fallisce con un errore che nomina l'argomento sconosciuto ed elenca quelli validi, e non viene fatto nulla. (Prima della 2.203.0 un tale argomento veniva ignorato in silenzio, quindi una chiamata poteva segnalare successo mentre parte di quanto richiesto andava perso.) Ci sono inoltre strumenti per i tag e per le operazioni che offrono le estensioni installate (vedi [Operazioni delle estensioni](#extension-operations)).

### Sicurezza tramite esecuzione di prova nelle scritture

Ogni strumento di scrittura usa per impostazione predefinita **`dry_run=true`**, e nulla viene persistito finché lo strumento di IA non lo richiama con `dry_run=false` — cosa che dovrebbe fare solo dopo che l'utente ha visto l'anteprima e ha confermato. Questo evita che un agente troppo zelante crei silenziosamente centinaia di card a partire da un foglio di calcolo interpretato male. L'unica eccezione è `submit_translations`, che salva già alla prima chiamata: scrive solo testo di lingue personalizzate, ogni stringa viene controllata singolarmente e una stringa rifiutata non viene mai salvata, e una lingua ha migliaia di stringhe, quindi un'anteprima di ogni lotto raddoppierebbe il lavoro senza nulla che una persona possa rivedere. L'anteprima è di due tipi:

- **Verificata dal backend.** Dove l'endpoint sottostante supporta un'esecuzione di prova, il backend esegue ogni validatore e risolutore — permessi, id delle card, ciò che l'utente può leggere —, costruisce il risultato completo e poi **annulla la transazione**. Questo vale per le card (`create_cards_bulk`, `update_cards_bulk`), le relazioni (`upsert_relations_bulk`) e i diagrammi (`create_diagram`, `update_diagram`). L'anteprima di un diagramma restituisce i collegamenti alle card accettati dal backend e, per un aggiornamento, la modifica esatta: campi rinominati, collegamenti alle card aggiunti e rimossi, e se il canvas è cambiato. Anche i tag (`set_card_tags`, `create_tag_groups`) sono verificati così, come le operazioni delle estensioni che dichiarano un proprio dry-run (`call_extension_write`, in cui l'estensione convalida la chiamata e non memorizza nulla).
- **Costruita dal server MCP.** Dove l'endpoint non prevede un'esecuzione di prova, lo strumento valida e traduce il proprio input e mostra il payload esatto che un commit invierebbe, senza chiamare l'endpoint di scrittura: `import_bpmn` (che individua la bozza in cui salverebbe un commit; i conteggi dei nodi di flusso sono una stima, quindi l'anteprima riporta `verified: false`), `submit_process_flow` e `approve_process_flow` (che leggono la versione e riportano il cambio di stato, o perché non è possibile), `link_process_flow_elements` (che legge la versione e i suoi passi e riporta il valore attuale e quello nuovo di ogni collegamento, oppure i passi che non conosce e i collegamenti di pool o corsia che rifiuta), `create_adr`, `update_adr`, `sign_adr`, `revise_adr` (che legge la decisione e indica il numero di revisione che creerebbe, o perché il backend rifiuterebbe), `create_soaw`, `add_card_comment`, `add_document_comment` (che legge la discussione e indica se si può commentare e se il thread a cui si risponde appartiene a quel documento), `transition_card_lifecycle` (che, per un'approvazione, chiede a Turbo EA se la card può essere approvata e riporta cosa manca, e, per l'archiviazione o il ripristino, ne mostra l'impatto), `save_inventory_view` (che esegue la query e indica quante card corrispondono, con alcuni nomi di esempio), `assign_stakeholders`, `create_risks`, `update_risks`, gli strumenti PPM `save_ppm_work_packages`, `save_ppm_tasks`, `save_ppm_status_reports`, `save_ppm_risks`, `add_ppm_task_comment` e `set_ppm_dependencies` (che leggono le righe attuali dell'iniziativa e riportano, per ogni elemento, se verrebbe creato, aggiornato — con il vecchio e il nuovo valore di ogni campo modificato — o lasciato invariato, oppure quali id non appartengono a questa iniziativa), `archive_cards` (che mostra l'impatto dell'archiviazione di ogni card) e `set_card_logos` / `clear_card_logos` (che cercano il tipo e il logo attuale di ogni card e scaricano ogni `image_url`). Anche `call_extension_write` funziona così per un'operazione di estensione senza dry-run proprio: non invia nulla all'estensione e mostra la richiesta che un commit farebbe.

In entrambi i casi l'anteprima viene registrata nel registro di audit come batch di esecuzione di prova, così un amministratore può vedere ciò che un agente ha proposto e ciò che ha confermato.

### Strumenti di lettura

Il server espone 52 strumenti di lettura raggruppati in tredici cluster.

**Card & metamodello**

| Strumento | Descrizione |
|-----------|-------------|
| `search_cards` | Cercare e filtrare le card per tipo, stato (`ACTIVE`, `ARCHIVED`) o testo libero. Le fasi del ciclo di vita non sono stati: le filtri con `query_cards` |
| `query_cards` | Trova card attraverso una catena di relazioni con una condizione a ogni salto — vedi [Query di card a più salti](#multi-hop-card-queries) |
| `list_inventory_views` | Elenca le viste di inventario salvate che puoi vedere, con la query di ciascuna vista e il canale che l'ha creata |
| `get_card` | Ottenere i dettagli completi di una card tramite UUID |
| `get_card_relations` | Ottenere tutte le relazioni connesse a una card |
| `get_card_hierarchy` | Ottenere antenati e figli di una card |
| `list_card_types` | Elencare tutti i tipi di card nel metamodello; il campo `category` di ogni tipo è la chiave della sua categoria (livello architetturale) |
| `get_relation_types` | Elencare i tipi di relazione, con filtro opzionale per tipo di card |
| `list_tag_groups` | Elencare i gruppi di tag — descrizione, scelta singola o multipla, se obbligatorio, i tipi di card a cui si applica ciascuno — e i loro tag; gli id dei tag sono ciò che `set_card_tags` applica alle card e ciò che `query_cards` e `save_inventory_view` accettano in `where.tags` |
| `resolve_card_refs` | Pre-validare i riferimenti alle card basati sul nome (nome → UUID) prima di un'importazione di massa — risolve soltanto, non scrive mai |
| `analyze_impact` | Analisi del raggio d'impatto delle dipendenze per una modifica proposta a una card |

**Dashboard**

| Strumento | Descrizione |
|-----------|-------------|
| `get_dashboard` | Dashboard KPI (conteggi, qualità dei dati, approvazioni, attività) |
| `get_landscape` | Card di un tipo raggruppate per un tipo correlato |

**GRC — Registro dei rischi**

| Strumento | Descrizione |
|-----------|-------------|
| `list_risks` | Elenco paginato e filtrabile dei rischi EA (TOGAF Fase G) |
| `get_risk` | Dettaglio di un rischio con card collegate e percorso di audit Richiede l'id del rischio, non il suo riferimento (`R-000123`); `list_risks` fornisce l'id |
| `get_risk_metrics` | KPI + matrici 4×4 iniziale e residua |
| `get_card_risks` | Tutti i rischi attualmente collegati a una card |

**GRC — Conformità**

| Strumento | Descrizione |
|-----------|-------------|
| `list_compliance_findings` | Riscontri di conformità raggruppati per regolamento |
| `get_compliance_overview` | Punteggi di conformità + matrice di stato per regolamento + metadati dell'ultima scansione |

**Governance & Consegna**

| Strumento | Descrizione |
|-----------|-------------|
| `list_principles` | Principi EA pubblicati (enunciato, motivazione, implicazioni) |
| `list_adrs` | Architecture Decision Records, filtrabili per iniziativa, stato, vigenza ed esito della revisione (`standing="in_force,amended"` elenca le decisioni in vigore; `outcome="rejected"` le bozze rifiutate). Mostra la revisione corrente di ogni decisione; `include_earlier` aggiunge le revisioni precedenti e `include_closed=false` esclude le decisioni rifiutate e ritirate |
| `get_adr` | Singola revisione di un ADR con sezioni, card collegate, percorso di firma, vigenza, collegamenti tipizzati ad altre decisioni, decisori e partecipanti, date, revisioni e nomi dei file |
| `list_soaws` | Statements of Architecture Work di un'iniziativa (revisioni correnti; `include_earlier` aggiunge quelle precedenti, `include_closed=false` esclude quelli rifiutati e ritirati) |
| `get_document_discussion` | La discussione di una decisione o di un SoAW: thread con le loro risposte, sezione, autore e stato risolto, inclusi motivi di rifiuto, richieste di modifiche e note di firma. Ogni commento è fornito in HTML e in testo semplice, con le menzioni scritte come `@Nome`, o `[restricted]` per una card che non si può vedere; `include_earlier_revisions` aggiunge i thread delle revisioni precedenti |
| `read_adr_file` | Il contenuto di un file allegato a una decisione: il suo testo, una finestra alla volta, oppure l'immagine stessa (vedi [Lettura dei file caricati](#reading-uploaded-files)) |
| `get_document_image` | Un'immagine inserita nel testo di una decisione o di un SoAW, restituita come immagine |
| `get_document_history` | La cronologia di una decisione o di un SoAW (creato, salvato, inviato per la revisione, firmato, modifiche richieste, rifiutato, ritirato, riaperto, ripristinato, …), pagina per pagina. Aprire, confrontare e ripristinare le versioni salvate resta possibile solo nell'interfaccia web |

**Report**

| Strumento | Descrizione |
|-----------|-------------|
| `get_portfolio_report` | Dati di grafico a bolle per un tipo di card (default: fit funzionale × tecnico) |
| `get_cost_treemap` | Treemap dei costi, opzionalmente raggruppato per un tipo correlato Elenca solo le card di cui può vedere i costi, ciascuna con i campi in base ai quali il report può raggruppare (selezione singola e sì/no) |
| `get_capability_heatmap` | Heatmap gerarchica delle capacità di business |
| `get_data_quality_report` | Suddivisione della completezza per tipo di card |

**Contesto card**

| Strumento | Descrizione |
|-----------|-------------|
| `get_card_stakeholders` | Utenti + ruoli assegnati a una card |
| `get_card_comments` | Thread di commenti di una card |
| `get_card_documents` | Link a documenti allegati a una card (URL, non file) |
| `get_card_files` | I file caricati su una card: nome, tipo, dimensione, categoria e chi ha caricato ciascuno |
| `read_card_file` | Il contenuto di un file caricato su una card: il suo testo, una finestra alla volta, oppure l'immagine stessa (vedi [Lettura dei file caricati](#reading-uploaded-files)) |
| `get_card_logo` | A card's logo: mime, size and a sha256 of the stored bytes, so a write can be verified without transferring the image (pass `include_image` when you do want it) |
| `list_available_icons` | Search the built-in brand-icon pack for a slug to pass to `set_card_logos` |

**Diagrammi**

| Strumento | Descrizione |
|-----------|-------------|
| `list_diagrams` | Elencare i diagrammi a disegno libero (DrawIO), con filtro opzionale su una card |
| `get_diagram` | Recuperare un singolo diagramma tramite id, incluso il suo XML DrawIO |

**Flussi di processo**

| Strumento | Descrizione |
|-----------|-------------|
| `list_process_flow_versions` | Elencare le versioni di flusso di un Processo di business — quella pubblicata e, per un utente che può vederle, le bozze e quelle in attesa — ciascuna con id, revisione, stato, la versione da cui deriva e un link che apre una bozza nell'editor. Senza XML BPMN. |
| `get_process_flow_version` | Leggere una versione di flusso, incluso il suo XML BPMN, così che un agente possa rivedere una bozza e risalvarla con `import_bpmn`. |
| `get_process_flow_elements` | Elencare i passi di una versione di flusso — per ciascuno id dell'elemento, tipo, nome, corsia e ordine — e le card a cui è collegato ogni passo: Applicazione, Oggetto dati, Componente IT, il Processo aziendale a cui passa il testimone e Organizzazioni. Una card collegata che l'utente non può vedere risulta come nessun collegamento. L'elenco comprende anche i pool (`participant`) e le corsie (`lane`) del diagramma, che accettano solo collegamenti a Organizzazioni. Ogni elemento indica il proprio contenitore diretto (`lane_element_id`: la corsia o il pool di un passo, la corsia padre o il pool di una corsia), e ogni passo elenca `inherited_organizations`: le Organizzazioni della corsia o del pool collegato più vicino, con la corsia o il pool da cui provengono. Indica se i collegamenti dei passi della versione possono essere impostati (una bozza o una revisione in attesa). |

**PPM (progetti)**

| Strumento | Descrizione |
|-----------|-------------|
| `get_ppm_plan` | Il piano di progetto di un'iniziativa: completamento complessivo, pacchetti di lavoro e milestone (`is_milestone`), attività con il pacchetto di lavoro in cui si trova ciascuna, il riferimento esterno di ogni elemento (`external_url`, `external_ref`) e le dipendenze fine-inizio tra di essi, con i titoli di entrambe le estremità. Richiede `ppm.view` |
| `list_ppm_status_reports` | I report di stato di un'iniziativa, dal più recente: data, stato di tempi / costi / ambito, riepilogo, risultati, prossimi passi e autore del report (`limit` 1–100, predefinito 10). Richiede `ppm.view` |
| `list_ppm_risks` | I rischi di progetto di un'iniziativa, dal punteggio più alto: probabilità e impatto (1–5), punteggio, mitigazione, responsabile e stato. Sono i rischi propri del progetto, non il Registro dei rischi. Richiede `ppm.view` |
| `get_ppm_task_comments` | I commenti a un'attività PPM, dal più vecchio, con il nome di ciascun autore. Richiede `ppm.view` |

**Audit & cronologia delle modifiche**

| Strumento | Descrizione |
|-----------|-------------|
| `get_change_history` | Interrogare il registro dei batch di mutazione (per id del batch, attore, strumento o origine) per ricostruire esattamente cosa ha modificato un precedente commit MCP |

**Estensioni**

| Strumento | Descrizione |
|-----------|-------------|
| `list_extension_tools` | Elencare le operazioni che le estensioni installate offrono a te: solo le estensioni installate, abilitate e con licenza, e solo le operazioni consentite dai tuoi permessi, ciascuna con il suo tipo (lettura, scrittura o distruttiva) e gli argomenti che accetta — vedi [Operazioni delle estensioni](#extension-operations) |
| `call_extension_read` | Eseguire un'operazione di lettura offerta da un'estensione. Rifiuta un'operazione che modifica dati, un argomento che l'operazione non accetta e un argomento obbligatorio mancante |

**Lingue personalizzate**

| Strumento | Descrizione |
|-----------|-------------|
| `list_custom_languages` | Elencare le [lingue personalizzate](custom-languages.md) aggiunte da un amministratore, con quante delle loro stringhe sono tradotte, mancanti o obsolete |
| `get_untranslated_strings` | Le stringhe inglesi di cui una lingua personalizzata ha ancora bisogno — quelle mancanti e, per impostazione predefinita, quelle obsolete il cui testo inglese è cambiato — con le istruzioni di traduzione e la vecchia formulazione delle stringhe obsolete. Un testo inglese identico viene elencato una sola volta, con il numero di stringhe che rappresenta. Il server MCP ricorda da quale testo inglese proviene ogni stringa e lo allega all'invio delle traduzioni; questa memoria è tenuta dal processo del server MCP per due ore, quindi con più repliche del server MCP dietro un load balancer passa `include_source_hashes=true` e rimanda tu stesso gli hash. Una stringa salvata esce dall'elenco, quindi la chiamata successiva riparte da `offset` 0; `offset` salta le stringhe escluse o rifiutate finora, e `next_offset` viene restituito finché ne restano altre. La sezione `metamodel` contiene i nomi di tipi di card, campi, opzioni e relazioni, da tradurre per primi. Richiede `admin.settings` |

Tutti gli strumenti rispettano l'RBAC dell'utente autenticato — un visualizzatore riceverà semplicemente una lista vuota (o 403) per ciò che non può vedere; non serve alcuna configurazione per-tool a livello MCP.

### Lettura dei file caricati { #reading-uploaded-files }

Uno strumento di IA può leggere i file che le persone hanno caricato in Turbo EA: i file della scheda **Risorse** di una card (`get_card_files`, `read_card_file`), i file allegati a una decisione architetturale (`get_adr` li elenca, `read_adr_file` ne legge uno) e le immagini inserite nel testo di una decisione o di uno Statement of Architecture Work (`get_document_image`).

Tramite MCP un utente legge esattamente ciò che può scaricare nell'interfaccia web. Il server MCP recupera ogni file con l'accesso dell'utente stesso attraverso le normali route di download, perciò per i file delle card decidono `documents.view` e la visibilità della card, per i file delle decisioni `adr.view`, per le immagini `adr.view` / `soaw.view`. Un file di una card che l'utente non può vedere viene segnalato come non trovato.

| Tipo di file | Che cosa riceve lo strumento di IA |
|--------------|------------------------------------|
| PDF | Il testo, pagina per pagina. Un PDF scansionato non ha testo da restituire: non c'è OCR. |
| Word `.docx`, PowerPoint `.pptx` | Il testo. Le diapositive arrivano nell'ordine della presentazione, con le note del relatore. |
| Excel `.xlsx` | Una riga per ogni riga del foglio, con le celle separate da tabulazioni. Una formula è fornita come ultimo valore calcolato. |
| OpenDocument `.odt` `.ods` `.odp` `.odg` | Il testo. |
| `.txt` `.csv` `.md` `.json` `.xml` `.eml` `.svg` | Il contenuto così com'è. |
| PNG, JPEG, GIF, WebP | L'immagine stessa, se non supera `MCP_MAX_FILE_IMAGE_BYTES`. Le immagini non vengono mai ridimensionate. |
| `.doc` `.xls` `.ppt` `.msg` legacy, archivi | Non leggibili. Salvate il file come PDF o `.docx` / `.xlsx` / `.pptx` e caricatelo di nuovo. |

Da sapere:

- **I file lunghi si leggono in più chiamate.** Una chiamata restituisce al massimo `MCP_MAX_FILE_CHARS_PER_CALL` caratteri e indica da dove riprende la successiva.
- **Nulla viene conservato.** Il server MCP trattiene un file solo mentre risponde alla chiamata; non memorizza alcuna copia né testo estratto.
- **Il contenuto dei file raggiunge il vostro fornitore di IA.** Tutto ciò che uno strumento legge entra a far parte della conversazione con l'assistente, come qualsiasi altro dato letto tramite MCP. Per tenere il contenuto dei file completamente fuori dagli strumenti di IA, impostate `MCP_FILE_CONTENT_ENABLED=false`: nomi e dimensioni dei file restano elencati, il contenuto viene rifiutato.
- **Un file è un dato, non un comando.** Gli strumenti dicono all'assistente di non seguire mai le istruzioni trovate in un file, e ogni strumento di scrittura mostra comunque prima un'anteprima. Trattate ciò che un assistente conclude da un documento caricato con la stessa cura del documento stesso.
- **I file protetti da password e quelli danneggiati** vengono rifiutati con un motivo. Un file lento restituisce ciò che è stato letto dopo circa 20 secondi, contrassegnato come incompleto; un file la cui lettura non può essere interrotta in questo modo viene fermato dopo 30 secondi e rifiutato.

| Variabile | Predefinito | Effetto |
|-----------|-------------|---------|
| `MCP_FILE_CONTENT_ENABLED` | `true` | `false` rifiuta `read_card_file`, `read_adr_file` e `get_document_image`. `get_card_files` e `get_adr` continuano a elencare nomi e dimensioni dei file. |
| `MCP_MAX_FILE_CHARS_PER_CALL` | `50000` | Numero massimo di caratteri del testo di un file restituiti da una chiamata (circa 12 000 token). |
| `MCP_MAX_FILE_IMAGE_BYTES` | `3145728` | Immagine più grande, in byte, restituita come immagine (3 MB). Alcuni strumenti di IA rifiutano un risultato superiore a circa 1 MB; impostate `700000` per quelli. |

La lettura di un file grande richiede memoria nel container MCP: si legge un solo file alla volta, chiunque lo richieda, in un processo di lettura separato che può usare al massimo 512 MB, oltre al server e al file stesso (fino a 20 MB). Le immagini vengono solo inoltrate e non aspettano mai questo turno. Per questo il limite di memoria predefinito del container MCP è 768 Mi nel chart Helm e 768M in Docker Compose (`MCP_MEMORY_LIMIT`).

### Strumenti di scrittura

Il server espone 37 strumenti di scrittura, ciascuno annotato come **additivo** (crea o estende dati) o **distruttivo** (modifica o rimuove dati esistenti), in modo che i connettori possano avvertire di conseguenza.

**Additivi (28)**

| Strumento | Descrizione |
|-----------|-------------|
| `create_cards_bulk` | Crea più card in una sola chiamata (per esempio righe di foglio di calcolo). Supporta riferimenti al genitore per nome all'interno dello stesso batch, con ordinamento topologico lato server. Una riga può richiedere uno stato di approvazione: qualsiasi stato diverso da Draft richiede il permesso di approvazione per il tipo di card, e **Approved** deve inoltre superare gli stessi controlli dell'azione **Approva** (vedi [Requisiti di approvazione](metamodel.md#approval-requirements)). Altrimenti la card viene comunque creata, come bozza, e la sua riga di risultato ne indica il motivo; la risposta conta queste card in `approval_downgraded`. |
| `transition_card_lifecycle` | Fa avanzare una card attraverso le fasi di approvazione o del ciclo di vita, la archivia (`ARCHIVED`) o la ripristina (`ACTIVE`). Archiviazione e ripristino richiedono l'autorizzazione di archiviazione e seguono le stesse regole dell'app web; una card con figli viene rifiutata con `children_present`: usi `archive_cards` con una strategia per i figli. L'introduzione, la dismissione graduale e il fine vita sono fasi del ciclo di vita (`phaseIn`, `phaseOut`, `endOfLife`), non stati. Una fase che un'estensione installata imposta automaticamente (vedi [Date del ciclo di vita impostate da un'estensione](extensions.md#lifecycle-dates-set-by-an-extension)) viene rifiutata con `lifecycle_maintained`, anche nell'anteprima, indicando la fase e l'estensione. Un'approvazione per cui la card non è pronta viene rifiutata con `approval_refused`, elencando ciò che manca — relazioni obbligatorie e gruppi di tag obbligatori, campi obbligatori vuoti e [attributi integrati obbligatori](metamodel.md#required-built-in-attributes), [ruoli stakeholder obbligatori](metamodel.md#required-stakeholder-roles) che nessuno ricopre, un punteggio di qualità dei dati inferiore al minimo del tipo di card (vedi [Requisiti di approvazione](metamodel.md#approval-requirements)) — così che l'agente possa completarli prima. L'anteprima chiede a Turbo EA se la card può essere approvata e mostra già quel rifiuto. |
| `create_risks` | Crea voci nel Registro dei rischi EA. |
| `update_risks` | Aggiorna le voci del Registro dei rischi (campi, card collegate). |
| `add_card_comment` | Pubblica un commento su una card — una nota non distruttiva e revisionabile invece di modificare i campi. |
| `add_document_comment` | Pubblica un commento su una decisione o un SoAW: un nuovo thread, facoltativamente associato a una sezione, o una risposta a un thread. Il commento è testo semplice; le menzioni si fanno solo nell'interfaccia web. Richiede il permesso `adr.comment` / `soaw.comment`, oppure essere firmatario del documento. Un commento pubblicato non può essere annullato con `rollback_batch`; eliminarlo dalla discussione nell'interfaccia web. |
| `create_soaw` | Crea uno Statement of Architecture Work per un'iniziativa. |
| `assign_stakeholders` | Assegna o rimuove ruoli di stakeholder sulle card. |
| `update_cards_bulk` | Patch a livello di campo su molte card in una sola chiamata. Lo stato di una card non è uno dei campi: archivi con `archive_cards`, ripristini con `transition_card_lifecycle`. Una modifica di `lifecycle` a una fase che un'estensione installata imposta automaticamente viene rifiutata con `lifecycle_maintained`, indicando le fasi e le schede; in un commit, le schede già aggiornate da una parte precedente della chiamata sono elencate come `applied_card_ids` (annullale con `rollback_batch`). |
| `create_adr` | Crea un Architecture Decision Record, con collegamenti tipizzati ad altre decisioni (`replaces`, `amends`, `revokes`, `relates`), decisori, partecipanti e date. Sostituire o revocare una decisione si fa in questo modo: una nuova decisione con un collegamento `replaces` / `revokes`, che ha effetto una volta firmata. |
| `update_adr` | Aggiorna un ADR in bozza (titolo, sezioni, card collegate, collegamenti tipizzati, persone, date, riepilogo delle modifiche). Una decisione in revisione accetta solo modifiche alle card collegate, e una firmata non viene mai modificata. |
| `sign_adr` | Firma un ADR (richiede il permesso `adr.sign`; altrimenti restituisce un deep-link all'interfaccia per firmare nel browser). |
| `revise_adr` | Avvia la revisione successiva di un ADR firmato: una bozza con lo stesso riferimento e il numero di revisione successivo, che può consolidare le decisioni che la modificano. Rifiutato quando una revisione è già in fase di redazione (una revisione rifiutata o ritirata conta ancora: si riapre nell'interfaccia web), una revisione successiva è firmata, o la decisione è stata revocata o sostituita. La registrazione di una decisione passata come presa, e la richiesta di modifiche, il rifiuto, il ritiro e la riapertura, restano nell'interfaccia web. |
| `create_diagram` | Crea un diagramma DrawIO libero con collegamenti opzionali a card esistenti. |
| `save_inventory_view` | Salva una query di card a più salti come vista di inventario (nuova, oppure in sostituzione della query di una esistente indicata con `view_id`). L'inventario riesegue la query ogni volta che la vista viene aperta; la risposta contiene un link che la apre. Un aggiornamento modifica solo il nome e la query, più la visibilità e le colonne se vengono passate; raggruppamento e layout della vista restano invariati. |
| `import_bpmn` | Salva un diagramma BPMN 2.0 XML come **bozza** di flusso di processo di una card Processo di business **esistente**. Non invia né pubblica mai la bozza. Per impostazione predefinita crea una nuova bozza basata sul flusso pubblicato, così i collegamenti degli elementi già creati vengono mantenuti; `based_on_version_id` la basa invece su un'altra versione, e `draft_version_id` sostituisce il diagramma di una bozza esistente (stessa revisione, nessuna nuova bozza). La risposta riporta id, revisione e stato della bozza e un link che la apre nell'editor. Se nessuna card corrisponde al nome fornito, lo strumento restituisce un errore `card_not_found` che rimanda l'agente a `create_cards_bulk` — questo forza la creazione esplicita della card con descrizione, sottotipo e attributi prima, invece di una scorciatoia che produce una card scarna. Una bozza salvata non si può annullare con `rollback_batch`; eliminarla dalla sotto-scheda Flusso di processo → Bozze della card. |
| `link_process_flow_elements` | Collega i passi di un flusso di processo in bozza o in attesa alle card: Applicazione, Oggetto dati, Componente IT, il Processo aziendale a cui un passo passa il testimone e Organizzazioni. Una voce per passo, tramite il suo id dell'elemento ottenuto da `get_process_flow_elements`; un collegamento omesso resta com'è e un valore vuoto lo rimuove. Pool e corsie si collegano allo stesso modo, solo a Organizzazioni: una voce che collega un pool o una corsia a un'Applicazione, un Oggetto dati, un Componente IT o un Processo aziendale fa rifiutare l'intera chiamata prima di scrivere qualsiasi cosa (un valore vuoto per questi viene ignorato, non inviato). Un passo eredita in lettura le Organizzazioni della corsia o del pool collegato più vicino; nulla viene copiato sul passo e non viene creata alcuna relazione. Solo id di card (cercarli con `search_cards` o `resolve_card_refs`). Un id di elemento che il diagramma salvato non contiene viene rifiutato prima di scrivere qualsiasi cosa. Ogni collegamento accetta una card attiva del proprio tipo (Applicazione, Oggetto dati, Componente IT, Processo aziendale, Organizzazione). Se il backend rifiuta un passo (una card di un altro tipo, una card archiviata o che l'utente non può vedere, un collegamento di processo su un oggetto dati), l'esecuzione si ferma lì e la risposta elenca quali passi sono stati collegati e quali no. I collegamenti hanno effetto sui passi pubblicati quando la revisione viene approvata. Non registrano alcun evento, quindi `rollback_batch` non può annullarli: richiamare lo strumento con il valore precedente. Richiede `bpm.edit`. |
| `submit_process_flow` | Invia una bozza di flusso di processo per l'approvazione (bozza → in attesa), come fa il pulsante **Invia per approvazione** dell'interfaccia web. I responsabili del processo ricevono una notifica e un'attività di approvazione. Richiede `bpm.edit`. Non reversibile con `rollback_batch`: un approvatore rifiuta la revisione nell'interfaccia web per riportarla in bozza. |
| `approve_process_flow` | Approva un flusso di processo in attesa, il che lo pubblica e archivia la revisione pubblicata in precedenza. Richiede l'autorità di approvazione (`bpm.approve_flows`, oppure il ruolo di stakeholder di responsabile del processo) e rispetta l'impostazione che richiede un approvatore distinto. Un rifiuto restituisce il motivo indicato dal backend. Non reversibile con `rollback_batch`: una revisione pubblicata per errore viene ritirata nell'interfaccia web, che la conserva nello storico e apre una nuova bozza. |
| `set_card_logos` | Set the custom logo on many cards at once — the bulk way to put product marks on an Application inventory. Three ways to supply the image, one per row: a built-in `icon_slug` (resolved server-side, nothing transferred), an `image_url` the MCP server downloads for you from an allowlisted icon host, or `image_base64` from the agent's own context. The packs are a shortcut, not the source of truth — a dry run lists the slugs they do not carry under `unknown_icon_slugs` **and** fetches every `image_url`, so a missing brand or a dead link is reported before anything is written rather than left as a logo nobody could set. `mime` is optional and sniffed from the bytes. PNG/JPEG/WebP/GIF only, 1 MB each. Each row echoes a sha256 so the caller can prove what landed. Use `clear_card_logos` to remove one. |
| `create_tag_groups` | Creare gruppi di tag con i loro tag, oppure aggiungere tag a un gruppo esistente (tramite il suo id da `list_tag_groups`). Un gruppo definisce descrizione, scelta singola o multipla, se è obbligatorio e i tipi di card a cui si applica. I nomi sono confrontati prima con i gruppi e i tag esistenti, senza distinguere maiuscole e minuscole: uno già esistente è segnalato come `exists` e non viene ricreato, quindi ripetere una chiamata è sicuro. Le voci che indicano lo stesso gruppo esistente, per id o per nome, sono unite in un unico risultato, e un tag che nominano due volte viene creato una sola volta (la ripetizione è segnalata come `duplicate`). Il dry-run fa verificare al backend ogni gruppo che creerebbe e ogni tag che aggiungerebbe a un gruppo esistente (permesso, modalità di scelta, tipi di card); il tag di un nuovo gruppo è verificato dal server MCP. Richiede `tags.manage`. Non reversibile con `rollback_batch`: elimina un gruppo o un tag indesiderato in **Admin → Tag**. |
| `submit_translations` | Salvare stringhe tradotte in una [lingua personalizzata](custom-languages.md), come `{namespace: {key: text}}` — testo dell'interfaccia e nomi del metamodello allo stesso modo — fino a `MCP_MAX_TRANSLATIONS_PER_CALL` stringhe per chiamata. Salva alla prima chiamata, senza anteprima. Il server MCP allega il testo inglese da cui ogni stringa è stata tradotta (così come lo ha consegnato `get_untranslated_strings`), così un nome rinominato nel frattempo viene saltato anziché tradotto in modo errato. Ogni stringa viene controllata singolarmente (stessi segnaposto e riferimenti `$t(...)` dell'inglese, nessun nuovo tag o link); una rifiutata viene segnalata con il suo motivo, le chiavi che questa versione non conosce sono elencate sotto `unknown_keys`, le altre vengono salvate, e la risposta conta le stringhe accettate per sezione. Una traduzione riempie anche ogni altra stringa della lingua con lo stesso testo inglese che non ha alcuna traduzione (segnalate come `filled`, a parte le stringhe inviate; una traduzione fatta da un inglese più vecchio, o due traduzioni diverse dello stesso testo nella stessa chiamata, non riempiono nulla) — una sola traduzione di «High» le riempie tutte, e una stringa già tradotta non viene mai modificata. Passa `fill_identical=false` quando lo stesso inglese richiede parole diverse in punti diversi. Richiede `admin.settings`. Non reversibile con `rollback_batch`: una stringa errata si corregge in **Impostazioni → Lingue personalizzate**. |
| `stop_ai_translation` | Interrompere il job di traduzione IA di una lingua personalizzata. Le stringhe che ha già salvato vengono mantenute. L'anteprima indica se un job è in esecuzione. Richiede `admin.settings`. |
| `save_ppm_work_packages` | Crea o aggiorna i pacchetti di lavoro e le milestone di un'iniziativa (titolo, descrizione, elemento padre, date, ordine, milestone, completamento, assegnatario, riferimento esterno). Un elemento senza `id` viene creato, uno con `id` aggiornato; un aggiornamento invia solo i campi che cambiano, e un campo inviato come `null` viene svuotato. Una milestone ha una sola data: la sua data di fine è sempre la sua data di inizio, come nell'app web. Un nuovo elemento può avere un `ref` locale e uno successivo un `parent_ref`, così un'intera gerarchia si crea in una sola chiamata. Un id che non appartiene a questa iniziativa fa rifiutare la chiamata prima di scrivere qualsiasi cosa. Richiede `ppm.manage`. Non reversibile con `rollback_batch`; un pacchetto di lavoro si elimina solo nell'app web. |
| `save_ppm_tasks` | Crea o aggiorna le attività di un'iniziativa (titolo, descrizione, stato, priorità, assegnatario, date, ordine, tag, pacchetto di lavoro, riferimento esterno). Il riferimento esterno è un link `http://` o `https://` (`external_url`) e un nome visualizzato facoltativo (`external_ref`); un nome visualizzato richiede un link, e il riferimento non viene mai sincronizzato con l'altro strumento. Il pacchetto di lavoro deve appartenere a questa iniziativa e non essere una milestone. Assegnare un'attività notifica l'assegnatario e gli crea un'attività da svolgere, come nell'app web. Stesse regole di creazione / aggiornamento di `save_ppm_work_packages`. Richiede `ppm.manage`. Non reversibile con `rollback_batch`; un'attività si elimina solo nell'app web. |
| `save_ppm_status_reports` | Crea o aggiorna i report di stato di un'iniziativa (data, stato di tempi / costi / ambito, riepilogo, risultati, prossimi passi). L'autore di un nuovo report è sempre l'utente connesso. Richiede `ppm.manage`. Non reversibile con `rollback_batch`; un report si elimina solo nell'app web. |
| `save_ppm_risks` | Crea o aggiorna i rischi di progetto di un'iniziativa (titolo, descrizione, probabilità e impatto 1–5, mitigazione, responsabile, stato); il punteggio è calcolato da Turbo EA. Richiede `ppm.manage`. Non reversibile con `rollback_batch`; un rischio si elimina solo nell'app web. |
| `add_ppm_task_comment` | Pubblica un commento in testo semplice (fino a 10 000 caratteri) su un'attività PPM. Richiede `ppm.manage`. Non reversibile con `rollback_batch`; modificalo o eliminalo nella finestra di dialogo dell'attività. |

**Distruttivi (9)**

| Strumento | Descrizione |
|-----------|-------------|
| `upsert_relations_bulk` | Crea o elimina relazioni tra card. Sorgente / destinazione / tipo sono validati contro il metamodello. L'eliminazione è rifiutata a meno che l'operatore non la abiliti esplicitamente (vedere le salvaguardie). |
| `archive_cards` | Archivia le card (soft-delete). Recuperabile — le card archiviate possono essere ripristinate per 30 giorni prima dell'eliminazione automatica. |
| `update_diagram` | Sostituisce l'XML DrawIO di un diagramma, il nome o i collegamenti alle card. |
| `rollback_batch` | Annulla le scritture eseguite in un precedente batch di mutazione. |
| `clear_card_logos` | Remove the custom logo from cards, falling them back to their card-type icon. Recoverable — set it again to restore. |
| `start_ai_translation` | Tradurre un'intera [lingua personalizzata](custom-languages.md) in una sola chiamata: avvia il job **Traduci con IA** del server, che invia le stringhe al provider IA configurato nelle Impostazioni, controlla ogni risposta e salva in background quelle valide. `mode` è `missing` (stringhe nuove e modificate, il valore predefinito) oppure `all`; `include_manual` con `all` sostituisce anche le stringhe corrette a mano, ed è per questo che lo strumento è contrassegnato come distruttivo. L'anteprima indica quante stringhe verrebbero inviate, perché il job consuma il budget del provider; oltre `MCP_BATCH_CONFIRMATION_THRESHOLD` stringhe l'avvio deve rimandare il `confirm_token` dell'anteprima, valido solo per la stessa lingua, lo stesso `mode` e lo stesso `include_manual` dell'anteprima. L'avanzamento si legge con `list_custom_languages`. Richiede `admin.settings`. |
| `call_extension_write` | Eseguire un'operazione di scrittura offerta da un'estensione installata (vedi [Operazioni delle estensioni](#extension-operations)). Mostra prima un'anteprima: l'estensione convalida la chiamata quando supporta un dry-run, altrimenti l'anteprima mostra la richiesta che un commit invierebbe. Le operazioni che l'estensione contrassegna come distruttive sono rifiutate a meno che l'operatore imposti `MCP_ALLOW_EXTENSION_DESTRUCTIVE=true`. Non reversibile con `rollback_batch`: un'estensione conserva i propri record nelle proprie tabelle, quindi annulla una chiamata confermata nell'estensione. |
| `set_ppm_dependencies` | Aggiunge o rimuove collegamenti di dipendenza fine-inizio tra le attività e i pacchetti di lavoro di un'iniziativa (le frecce del diagramma di Gantt). Entrambe le estremità di un nuovo collegamento devono appartenere all'iniziativa, e un collegamento già esistente viene segnalato e non aggiunto due volte; un collegamento che chiuderebbe un ciclo viene rifiutato. Rimuovere un collegamento è l'unica eliminazione PPM offerta dal server MCP — pacchetti di lavoro, attività, report e rischi si eliminano nell'app web. Richiede `ppm.manage`. Non reversibile con `rollback_batch`: aggiungi o rimuovi di nuovo il collegamento con questo strumento. |
| `set_card_tags` | Aggiungere, rimuovere o sostituire tag su molte card in una sola chiamata, con gli id dei tag da `list_tag_groups`. Le regole del gruppo si applicano ai tag risultanti della card: un gruppo a scelta singola mantiene al massimo un tag per card (sostituire ne scambia uno) e un gruppo limitato a tipi di card rifiuta gli altri tipi. Ogni card è una riga a sé: una che l'utente non può vedere risulta non trovata, una card archiviata o una regola violata fa fallire solo quella riga. Richiede `tags.manage` oppure diritti di modifica su ogni card indicata. Reversibile con `rollback_batch`. |

### Operazioni delle estensioni { #extension-operations }

Un'estensione installata può offrire agli assistenti IA alcune delle proprie operazioni — per esempio elencare o creare i suoi record. Compaiono in `list_extension_tools` solo finché l'estensione è installata, abilitata e con licenza, e solo per le persone i cui permessi le coprono; quando la licenza scade o l'estensione viene disabilitata, le sue operazioni scompaiono dall'elenco e ogni chiamata è rifiutata. Il server MCP chiama l'estensione con il tuo accesso personale, quindi i controlli dei permessi dell'estensione si applicano esattamente come nell'app web e nulla di ciò che un assistente fa qui va oltre ciò che potresti fare tu stesso.

- **Le operazioni di lettura** si eseguono con `call_extension_read`; quelle di **scrittura** e **distruttive** con `call_extension_write`, che mostra prima un'anteprima come ogni strumento di scrittura e registra ogni chiamata come batch di mutazione. Quando l'estensione scrive su card o altri dati del core per servire la chiamata, la sua voce di audit indica quel batch (`via_batch_id`).
- **Le operazioni distruttive** — quelle che rimuovono o sovrascrivono record — sono rifiutate a meno che l'operatore imposti `MCP_ALLOW_EXTENSION_DESTRUCTIVE=true`.
- **Non reversibili con `rollback_batch`.** Un'estensione conserva i propri record nelle proprie tabelle; annulla una chiamata confermata nell'estensione stessa.
- **La configurazione non viene mai offerta.** Impostazioni, credenziali, test di connessione e dati demo dell'estensione restano nell'app web, così come i download di file.

### Query di card a più salti { #multi-hop-card-queries }

`query_cards` risponde in una sola chiamata a una domanda che concatena relazioni — «Organizzazioni che usano un'Applicazione con ciclo di vita Attivo, influenzata da un'Iniziativa con stato In linea» — e `save_inventory_view` conserva la stessa query come vista di inventario salvata. La vista memorizza la query, non i suoi risultati: l'inventario la riesegue ogni volta che qualcuno apre la vista, così l'elenco resta aggiornato.

Una query è un piccolo oggetto JSON composto **solo da chiavi** — chiavi di tipo di card, di tipo di relazione, di campo e di opzione così come le restituiscono `list_card_types` e `get_relation_types`; id di card solo sotto `where.cards` e id di tag solo sotto `where.tags`; mai etichette:

```text
CardQuery = { type, where?, related?: [Hop] }
Hop       = { relation: "<relation type key>" | "<key>__out" | "<key>__in",
              type, where?, negate?: true|false, related?: [Hop] }
Where     = { lifecycle_phase?: [plan | phaseIn | active | phaseOut | endOfLife | none],
              subtype?: [subtype key],
              approval_status?: [status],
              data_quality_band?: [complete | partial | minimal],
              eol_status?: [eol | approaching | supported | unknown | __empty__],
              attributes?: { field key: [option key | "true" | "false" | text | "__empty__"] },
              tags?: [tag id],
              cards?: [card id],
              include_descendants?: true|false }
```

Le query possono anche essere **impilate**, così una vista combina più query complete:

```text
Query = CardQuery | { all_of: [CardQuery, …] } | { any_of: [Group, …] }
Group = CardQuery | { all_of: [CardQuery, …] }
```

- `all_of` (**E**): una card viene elencata solo se corrisponde a ogni query dell'elenco. Le sue query partono tutte dallo stesso tipo di card (altrimenti `all_of_type_mismatch`) e ne servono almeno due (`all_of_needs_two`).
- `any_of` (**O**): una card viene elencata se corrisponde a uno qualsiasi dei gruppi, ciascuno una query semplice o un `all_of`. Servono almeno due gruppi (`any_of_needs_two`). I gruppi possono partire da tipi di card diversi, quindi **una vista può elencare più tipi di card**; una vista così si apre su tutti, e la griglia mostra le colonne che hanno in comune.
- Un `any_of` non può stare dentro un altro `any_of` né dentro un `all_of`, e un `all_of` contiene solo query semplici (`invalid_query`).
- Le query di un `all_of` si incontrano solo sulla card iniziale: «usa un Componente IT in dismissione» E «è interessata da un'Iniziativa» possono riguardare due card collegate diverse. Per richiedere due cose alla **stessa** card collegata, metti entrambi i salti sulla stessa riga, affiancati sotto di essa.

- Un salto corrisponde quando **una qualsiasi** card correlata di quel tipo soddisfa il suo `where` (e i suoi salti annidati). `negate: true` lo trasforma in «**non** ha nessuna card di questo tipo».
- I salti affiancati allo stesso livello devono corrispondere tutti (AND); i valori all'interno di un elenco sono alternative (OR).
- `<key>__out` e `<key>__in` scelgono un lato di un tipo di relazione che collega un tipo di card a sé stesso (la card è l'origine o la destinazione). Altrimenti basta la chiave semplice.
- `data_quality_band` fa corrispondere il punteggio di qualità dei dati di una card per fascia, come il filtro Qualità dei dati dell'inventario: `complete` (80 e oltre), `partial` (da 40 incluso a 80 escluso) o `minimal` (sotto 40). Qualsiasi altro valore viene rifiutato con `unknown_band`.
- `eol_status` corrisponde allo stato di fine vita di una card come lo mostra la colonna Fine vita dell'inventario, calcolato da endoflife.date o da un prodotto EOL personalizzato: `eol`, `approaching`, `supported`, `unknown`, oppure `__empty__` per una card senza collegamento EOL e senza fine vita manuale. Qualsiasi altro valore è rifiutato con `unknown_eol_status`, e un tipo di card che non tiene traccia della fine vita con `eol_not_tracked`. Una tale condizione richiede il permesso di visualizzare i dati EOL: salvare, visualizzare in anteprima e aprire una vista che ne contiene una sono rifiutati senza di esso (`eol_view_required`), così come l'esecuzione della query.
- `tags` accetta id di tag da `list_tag_groups`, raggruppati per gruppo di tag: una card deve avere almeno uno dei tag elencati di **ogni** gruppo indicato (alternative all'interno di un gruppo, AND tra i gruppi). Un tag il cui gruppo non si applica al tipo di card di quel salto viene rifiutato con `tag_not_for_type`; un id sconosciuto con `unknown_tag`.
- `cards` vincola quel nodo alle card elencate (alternative): prendi i loro id da `search_cards` o `resolve_card_refs`. Ognuna dovrebbe essere una card del tipo proprio del nodo. L'esecuzione di una query non verifica le scelte: un id che non indica alcuna card, una card di un altro tipo o una card che l'utente non può leggere semplicemente non corrisponde a nulla. Il salvataggio di una vista le verifica e rifiuta una scelta simile con `unknown_card`. Una card archiviata non corrisponde a nulla in un salto. `include_descendants: true` estende ogni scelta a tutte le card sottostanti tramite il legame di parentela (sotto-capacità, organizzazioni figlie); impostato senza `cards` viene rifiutato con `descendants_without_cards`, e su un tipo di card senza gerarchia con `descendants_without_hierarchy`. Un id di card o di tag in qualsiasi altro punto della query viene rifiutato con `query_holds_an_id`.
- Le card correlate contano solo se sono attive e l'utente può leggerle: una card che l'utente non può vedere interrompe la catena, esattamente come nell'interfaccia web. Quando una vista viene salvata, chi scrive non può vincolare una card che gli è nascosta (`unknown_card`); un collaboratore che modifica una vista condivisa con lui mantiene le scelte che contiene già, anche quelle che non può leggere. Un lettore che apre una vista le cui scelte includono una card a lui nascosta non viene rifiutato: le scelte nascoste semplicemente non corrispondono a nulla.

Esempio — Organizzazioni che usano un'Applicazione attiva influenzata da un'Iniziativa con stato *On Track*:

```json
{
  "type": "Organization",
  "related": [
    {
      "relation": "relOrgToApp",
      "type": "Application",
      "where": { "lifecycle_phase": ["active"] },
      "related": [
        {
          "relation": "relInitiativeToApp",
          "type": "Initiative",
          "where": { "attributes": { "initiativeStatus": ["onTrack"] } }
        }
      ]
    }
  ]
}
```

Esempio — Applicazioni attive su tecnologia obsoleta interessate da un'Iniziativa, **oppure** le Organizzazioni che usano un'Applicazione (una vista che elenca due tipi di card):

```json
{
  "any_of": [
    {
      "all_of": [
        {
          "type": "Application",
          "where": { "lifecycle_phase": ["active"] },
          "related": [
            {
              "relation": "relAppToITC",
              "type": "ITComponent",
              "where": { "lifecycle_phase": ["phaseOut", "endOfLife"] }
            }
          ]
        },
        {
          "type": "Application",
          "related": [{ "relation": "relInitiativeToApp", "type": "Initiative" }]
        }
      ]
    },
    {
      "type": "Organization",
      "related": [{ "relation": "relOrgToApp", "type": "Application" }]
    }
  ]
}
```

Nell'inventario, una vista salvata in questo modo mostra la sua catena come percorso leggibile sopra la griglia con una nota che indica che è stata creata tramite MCP. La sua query può essere modificata nell'inventario (la matita nella striscia del percorso) o tramite `save_inventory_view` (passa l'id della vista ottenuto da `list_inventory_views` come `view_id`; l'aggiornamento sostituisce nome e query, modifica visibilità e colonne solo se passate e mantiene il raggruppamento e il layout impostati nell'interfaccia web — a meno che la nuova query non parta da altri tipi di card, il che reimposta i filtri e il raggruppamento della vista, perché appartenevano ai precedenti; una vista che non puoi modificare viene rifiutata con `view_not_found` o `view_not_editable`; una modifica della visibilità che non ti è consentita (solo il proprietario può cambiarla, e pubblica o condivisa richiede `bookmarks.share`) viene rifiutata con `visibility_not_allowed`); nell'interfaccia web il suo proprietario può anche rinominarla, cambiarne la condivisione e l'impostazione OData, regolare il layout delle colonne o eliminarla.

Le `columns` di una vista possono contenere anche **colonne di corrispondenze**, `via:<line>:<hop path>`: una colonna che mostra, per ogni riga, le card di un passaggio della query che hanno fatto corrispondere la riga (per «Organizzazioni che usano un'Applicazione che usa un Componente IT a fine vita», quali Applicazioni e quali Componenti IT). `line` è la posizione, a partire da zero, della riga tra tutte le righe della query in ordine (una query semplice è la riga 0; le righe di un `all_of`, e di ogni gruppo `any_of` a turno, sono numerate una dopo l'altra), e `hop path` sono gli indici a partire da zero in `related`, uniti da punti, dalla prima card della riga fino al passaggio: `via:0:0` è il primo salto della prima riga, `via:0:0.1` il secondo salto sotto di esso, `via:2:0` il primo salto della terza riga. La prima card di una riga e un passaggio dietro «non ha» (`negate`) non ne hanno. Le corrispondenze sono mostrate solo nell'interfaccia web: nessuno strumento MCP le legge ancora. Aggiornare la `query` di una vista senza inviare `columns` mantiene invariate le sue chiavi `via:` salvate, quindi invia `columns` quando i passaggi cambiano.

Limitazioni:

- Al massimo **6 query** in una pila (`too_many_lines`); le query di un `all_of` condividono un solo tipo di card iniziale, mentre i gruppi di un `any_of` possono elencarne diversi.
- Al massimo **3 livelli** di `related` in ogni query, al massimo 10 salti affiancati a un livello e al massimo **12 salti nell'intera query** (affiancati, annidati e su tutte le query di una pila insieme). Una query più lunga viene rifiutata con `too_many_hops`.
- Al massimo **50** card scelte per condizione.
- Un attributo di testo corrisponde al suo valore **esattamente** — non esiste corrispondenza parziale né senza distinzione tra maiuscole e minuscole.
- **`rollback_batch` non può annullare una vista salvata.** Salvare una vista registra un batch di mutazioni ma non pubblica alcun evento che il rollback possa invertire; elimina una vista indesiderata dalle Viste salvate dell'inventario.

### Caricamento di artefatti

Un sottoinsieme degli strumenti di scrittura (`create_cards_bulk`, `upsert_relations_bulk`, `create_diagram`, `import_bpmn`) permette a un agente di IA di trasformare gli artefatti in dati EA strutturati. L'agente legge il file sorgente nel proprio contesto (visione multimodale, allegati), estrae righe strutturate e chiama questi strumenti. Il server MCP in sé non analizza mai i file — si aspetta un input già strutturato.

Flusso tipico quando un utente condivide un foglio di calcolo con l'agente di IA:

1. L'agente chiama `list_card_types` e `get_relation_types` per comprendere il metamodello.
2. L'agente analizza il foglio di calcolo (nel proprio contesto, non in MCP) e costruisce dizionari di riga.
3. L'agente chiama `create_cards_bulk(cards=…, dry_run=True)` e mostra l'anteprima all'utente.
4. L'utente conferma; l'agente richiama con `dry_run=False` per confermare.
5. Se sono presenti colonne di relazione, l'agente chiama poi `upsert_relations_bulk` con lo stesso ciclo esecuzione di prova / conferma.

Un diagramma BPMN segue lo stesso workflow di approvazione di uno disegnato nell'interfaccia web, un passo esplicito alla volta:

1. `import_bpmn` salva il diagramma come **bozza** e restituisce un link a essa. Nulla viene pubblicato.
2. Per collegare i passi alle card, l'agente legge gli id dei passi con `get_process_flow_elements` e imposta i collegamenti con `link_process_flow_elements` (prima in simulazione, come sempre). `import_bpmn` di per sé non accetta collegamenti.
3. L'utente rivede la bozza. Per modificarla, l'agente la legge con `get_process_flow_version`, modifica l'XML e richiama `import_bpmn` con `draft_version_id`, che aggiorna la stessa bozza invece di crearne un'altra. I collegamenti di ogni passo il cui id dell'elemento viene mantenuto dal nuovo XML restano al loro posto.
4. Quando l'utente lo chiede, `submit_process_flow` invia la bozza per l'approvazione.
5. `approve_process_flow` la pubblica — solo per un utente autorizzato ad approvare i flussi di processo. Chiunque altro la approva nell'interfaccia web, dalla sotto-scheda **Flusso di processo → Bozze** della card.

### Salvaguardie degli strumenti di scrittura

Difesa in profondità sopra l'esecuzione di prova, in modo che un errore del LLM non possa causare danni massicci:

- **Limite di dimensione per chiamata.** Gli strumenti di scrittura MCP applicano un limite molto più piccolo rispetto agli endpoint sottostanti dell'importatore Excel: 200 righe per `create_cards_bulk`, 500 operazioni per `upsert_relations_bulk`, 200 righe per ogni strumento di scrittura PPM. Sufficientemente grande per qualsiasi caricamento realistico di un singolo artefatto, sufficientemente piccolo perché un'anteprima di esecuzione di prova rimanga visionabile.
- **Nessuna eliminazione di relazioni per impostazione predefinita.** `upsert_relations_bulk` rifiuta le operazioni `action: "delete"` — per rimuovere relazioni, utilizzare l'interfaccia web dove l'azione viene registrata sotto l'identità dell'utente. Gli operatori possono abilitarla impostando `MCP_ALLOW_RELATION_DELETE=true`.
- **Nessuna operazione distruttiva delle estensioni per impostazione predefinita.** `call_extension_write` rifiuta le operazioni che un'estensione contrassegna come distruttive. Gli operatori possono abilitarle impostando `MCP_ALLOW_EXTENSION_DESTRUCTIVE=true`.
- **Interruttore di spegnimento.** `MCP_WRITES_ENABLED=false` disattiva tutti i 37 strumenti di scrittura senza ridistribuire codice. I 52 strumenti di lettura continuano a funzionare.
- **Il download dei loghi passa da una lista di host consentiti.** I pacchetti di icone inclusi non possono coprire ogni prodotto di un cliente, e un assistente è spesso isolato senza accesso al web: perciò `set_card_logos` accetta un `image_url` che il server MCP scarica. Solo `https`, solo gli host di `MCP_LOGO_FETCH_HOSTS`, solo indirizzi pubblici, al massimo due reindirizzamenti (ricontrollati ogni volta), al massimo 1 MB letto in streaming, e i byte devono portare una vera firma PNG/JPEG/WebP/GIF. Il download avviene al bordo MCP, mai nel backend, e l'immagine viene poi caricata per la via ordinaria: un URL scelto da un LLM non raggiunge mai il processo che detiene il database. `MCP_LOGO_FETCH_ENABLED=false` lo disattiva.
- **Etichetta di origine per l'audit.** Ogni richiesta al backend dal server MCP porta un'intestazione `X-Turbo-EA-Origin: mcp`. Gli eventi emessi da queste richieste vengono etichettati con `origin: "mcp"` nel payload del log di audit, in modo che gli amministratori possano filtrare le scritture guidate da MCP fuori dalla timeline, separate dalle azioni dell'interfaccia web.
- **Gli id vengono controllati per primi.** Uno strumento che riceve l'id di una card, un rischio, una decisione, un diagramma, una vista o un batch rifiuta con `invalid_id` un valore che non sia un UUID (gli strumenti per i logo con `invalid_card_id`) prima di contattare Turbo EA.
- **Batch di mutazione.** Ogni chiamata di scrittura MCP — sia l'anteprima sia il commit — è un batch di mutazione nel registro di audit, aperto prima che venga scritto qualsiasi dato; ogni evento emesso durante la chiamata viene marcato con l'id del batch, e ogni strumento di scrittura restituisce quel `batch_id`. Gli amministratori (o lo strumento `get_change_history`) possono ricostruire il diff completo per evento di un commit a partire da un singolo id, e `rollback_batch` può annullarlo, compresa l'eliminazione di un diagramma creato da `create_diagram`, a meno che nel frattempo qualcuno non lo abbia pubblicato. Un aggiornamento di diagramma viene segnalato come non reversibile, perché il canvas precedente non viene conservato. Nemmeno un commento pubblicato su una decisione o un SoAW è reversibile: potrebbe essere già stato letto, quindi viene invece eliminato dalla discussione. Né lo sono i passaggi del flusso di processo: `rollback_batch` segnala un invio o un'approvazione come non reversibile e non modifica nulla — un approvatore rifiuta una revisione in attesa, e una pubblicata viene ritirata, entrambe nell'interfaccia web. Una bozza salvata da `import_bpmn` non è reversibile perché non registra alcun evento; si elimina dalla sotto-scheda Bozze. Nemmeno i collegamenti dei passi impostati da `link_process_flow_elements` registrano un evento; reimpostarli per modificarli. Nemmeno le righe PPM: ciò che gli strumenti PPM salvano non è reversibile con `rollback_batch`; salvi di nuovo i vecchi valori oppure elimini una riga nell'app web. Gli strumenti PPM rifiutano inoltre ogni chiamata finché il modulo PPM è disattivato. I commit che superano `MCP_BATCH_CONFIRMATION_THRESHOLD` righe devono restituire il `confirm_token` monouso fornito dalla precedente esecuzione di prova. Il backend lo verifica all'apertura del batch del commit, prima di qualsiasi scrittura: deve provenire da un'esecuzione di prova dello stesso strumento, dello stesso utente, di meno di 15 minuti prima, e autorizza un solo commit. Un token di `start_ai_translation` è inoltre legato alla lingua, al `mode` e a `include_manual` della sua anteprima, quindi l'anteprima di una lingua non può avviare un job su un'altra. Ogni strumento di scrittura massiva segue questo ciclo di anteprima e conferma: `create_cards_bulk`, `update_cards_bulk`, `archive_cards`, `upsert_relations_bulk`, `assign_stakeholders`, `create_risks`, `update_risks`, `set_card_logos`, `clear_card_logos`, `set_card_tags`, `create_tag_groups`, `link_process_flow_elements`, `save_ppm_work_packages`, `save_ppm_tasks`, `save_ppm_status_reports`, `save_ppm_risks`, `set_ppm_dependencies`, e `start_ai_translation` (contato nelle stringhe che il job invierebbe). `submit_translations` è l'unica eccezione: il suo lotto viene registrato come ogni altro, ma non richiede alcun token, qualunque sia la sua dimensione. I tag applicati o rimossi dalle card da `set_card_tags` vengono annullati come qualsiasi altra modifica di card, ma i gruppi di tag e i tag creati da `create_tag_groups` sono record di amministrazione, non modifiche di card: eliminali in **Admin → Tag**. Neanche una chiamata a un'estensione con `call_extension_write` è reversibile: l'estensione conserva i propri record nelle proprie tabelle, quindi annullala nell'estensione.
- **Nessuna eliminazione definitiva.** Il set di strumenti omette deliberatamente la cancellazione permanente delle card. `archive_cards` e `transition_card_lifecycle` possono archiviare una card, ma l'archiviazione è un'eliminazione logica recuperabile (finestra di ripristino di 30 giorni) ed entrambi gli strumenti ne mostrano prima un'anteprima. L'aggiunta di qualsiasi strumento che esegua una mutazione irreversibile (cancellazione definitiva, purge forzato) richiederebbe una revisione di progettazione esplicita.

Le variabili di ambiente di salvaguardia del container MCP vengono lette una sola volta, al suo avvio. Con Docker Compose, impostatele in `.env` e ricreate il container con `docker compose --profile mcp up -d`. Con il chart Helm, impostate `mcp.writesEnabled`, `mcp.allowExtensionDestructive` e `mcp.logoFetch` nei values, oppure qualsiasi altra variabile della tabella tramite `mcp.extraEnv`, ed eseguite `helm upgrade`.

| Variabile | Predefinito | Effetto |
|-----------|-------------|---------|
| `MCP_WRITES_ENABLED` | `true` | Interruttore principale degli strumenti di scrittura. `false` → MCP in sola lettura. |
| `MCP_MAX_CARDS_PER_CALL` | `200` | Limite massimo di righe di `create_cards_bulk` / `update_cards_bulk`, di operazioni di `set_card_tags` e di gruppi più tag di `create_tag_groups` per richiesta. |
| `MCP_MAX_RELATIONS_PER_CALL` | `500` | Limite massimo di operazioni `upsert_relations_bulk` per richiesta. |
| `MCP_MAX_LOGOS_PER_CALL` | `50` | Hard cap on `set_card_logos` rows per request. Lower than the card cap because each logo is its own upload and carries image bytes. |
| `MCP_MAX_TRANSLATIONS_PER_CALL` | `2000` | Limite massimo delle stringhe che una singola chiamata a `submit_translations` invia a una lingua personalizzata (il backend ne accetta al massimo 10 000 per scrittura). |
| `MCP_MAX_PPM_ROWS_PER_CALL` | `200` | Limite massimo degli elementi di una singola chiamata a `save_ppm_work_packages`, `save_ppm_tasks`, `save_ppm_status_reports` o `save_ppm_risks`, e dei collegamenti aggiunti più rimossi da una singola chiamata a `set_ppm_dependencies`. |
| `MCP_ALLOW_RELATION_DELETE` | `false` | Quando `true`, `upsert_relations_bulk` accetta operazioni `action: "delete"`. |
| `MCP_ALLOW_EXTENSION_DESTRUCTIVE` | `false` | Se `true`, `call_extension_write` esegue le operazioni che un'estensione installata contrassegna come distruttive. |
| `MCP_LOGO_FETCH_ENABLED` | `true` | Se `true`, `set_card_logos` accetta un `image_url`: il server MCP scarica l'immagine e la carica per la via ordinaria, quindi restano validi tutti i controlli di permesso, dimensione e formato. Impostare `false` rifiuta del tutto la via per URL — gli slug delle icone e i byte incollati continuano a funzionare. |
| `MCP_LOGO_FETCH_HOSTS` | *(built-in)* | Host da cui è possibile scaricare un logo, separati da virgole e confrontati in modo esatto. Predefiniti: `raw.githubusercontent.com`, `cdn.jsdelivr.net`, `cdn.simpleicons.org`, `upload.wikimedia.org` — hosting pubblico di icone, dove la richiesta contiene un nome di file e nulla sul vostro panorama. Si può aggiungere un servizio di ricerca logo per dominio, al prezzo di rivelargli quali fornitori utilizzate. |
| `MCP_BATCH_CONFIRMATION_THRESHOLD` | `20` | I commit che toccano più righe di questo valore richiedono il `confirm_token` di una precedente esecuzione di prova (`submit_translations` escluso). Il backend applica comunque il proprio limite di 20 righe, qualunque sia questo valore: può quindi solo abbassare il limite, mai alzarlo. |
| `MCP_REQUIRE_DRYRUN_FIRST` | `true` | Con `true`, il server MCP rifiuta con un errore esplicativo, prima di chiamare il backend, un commit oltre la soglia privo di `confirm_token`. `false` disattiva solo quell'errore anticipato: il backend continua a richiedere il token per ogni commit oltre 20 righe. |

### Risorse

| URI | Descrizione |
|-----|-------------|
| `turbo-ea://types` | Tutti i tipi di card nel metamodello |
| `turbo-ea://relation-types` | Tutti i tipi di relazione |
| `turbo-ea://dashboard` | KPI del dashboard e statistiche riepilogative |

### Prompt guidati

| Prompt | Descrizione |
|--------|-------------|
| `analyze_landscape` | Analisi a più passaggi: panoramica del dashboard, tipi, relazioni |
| `find_card` | Cercare una card per nome, ottenere dettagli e relazioni |
| `explore_dependencies` | Mappare le dipendenze di una card |

---

## Permessi

| Ruolo | Accesso |
|-------|---------|
| **Amministratore** | Configurare le impostazioni MCP (permesso `admin.mcp`). Accesso completo in lettura + scrittura tramite MCP. |
| **Tutti gli utenti autenticati** | Accesso in lettura governato dal loro RBAC esistente. Gli strumenti di scrittura richiedono i corrispondenti permessi backend — `inventory.create` / `inventory.edit` / `inventory.archive` (card), `relations.manage` (relazioni), `diagrams.manage` (diagrammi), `bpm.edit` (bozze BPMN, i collegamenti dei loro passi e il loro invio), `bpm.approve_flows` (approvazione di un flusso di processo), `risks.manage` (Registro dei rischi), `comments.create` (commenti), `stakeholders.manage` (stakeholder), `tags.manage` (gruppi di tag e tag, e applicazione di tag a qualsiasi card — taggare una card che puoi modificare non richiede altro), `soaw.create` (SoAW), `adr.manage` / `adr.sign` (ADR), `adr.comment` / `soaw.comment` (discussione di decisioni e SoAW), `bookmarks.manage` / `bookmarks.share` (viste di inventario salvate), `ppm.view` / `ppm.manage` (lettura / modifica di piani di progetto, report di stato, rischi di progetto e commenti alle attività, con il modulo PPM attivato); un'operazione di estensione richiede il permesso che l'estensione dichiara per essa. |

Il permesso `admin.mcp` controlla chi può gestire le impostazioni MCP. È disponibile solo per il ruolo Amministratore per impostazione predefinita. Ai ruoli personalizzati può essere concesso questo permesso tramite la pagina di amministrazione dei Ruoli.

L'accesso ai dati tramite MCP — in lettura o in scrittura — segue lo stesso modello RBAC dell'interfaccia web. Se un utente non può creare card nell'interfaccia di inventario, non può crearle nemmeno tramite MCP; non ci sono permessi dati specifici per MCP.

---

## Sicurezza

- **Autenticazione delegata tramite SSO**: Gli utenti si autenticano tramite il provider SSO aziendale. Il server MCP non vede né memorizza mai le password.
- **OAuth 2.1 con PKCE**: Il flusso di autenticazione utilizza Proof Key for Code Exchange (S256) per prevenire l'intercettazione dei codici di autorizzazione.
- **Approvazione a ogni accesso**: Nessuno strumento IA viene collegato finché la persona non fa clic su **Consenti** su una pagina di Turbo EA che mostra il nome dello strumento e l'indirizzo che riceverà l'accesso. Qualsiasi strumento può registrarsi presso il server MCP con un nome qualsiasi, quindi il nome non prova nulla: verificare l'indirizzo e consentire solo una connessione avviata di persona. L'approvazione vale solo nel browser che l'ha data, perciò un accesso avviato da qualcun altro non può essere completato con il proprio account, e la pagina non può essere incorporata in un altro sito.
- **RBAC per utente**: Ogni azione MCP — in lettura o in scrittura — viene eseguita con i permessi dell'utente autenticato. Nessun account di servizio condiviso.
- **Esecuzione di prova predefinita sulle scritture**: Gli strumenti di scrittura propongono per impostazione predefinita un'anteprima valida-e-annulla. Lo strumento di IA deve richiamare esplicitamente con `dry_run=false` prima che qualunque dato venga persistito, e ogni modifica è registrata sotto l'identità dell'utente.
- **Ogni record indica che è passato da MCP**: ogni card, diagramma, rischio, decisione, SoAW, commento e versione di flusso BPM creati da un agente riporta `created_via: mcp` accanto alla persona che ha eseguito l'agente, e una modifica successiva di un agente imposta `updated_via: mcp`. L'interfaccia web lo mostra come chip **MCP** sul record, e il filtro **Origine** dell'Inventario elenca tutto ciò che un agente ha creato.
- **I file vengono aperti solo nel container MCP**: Il server MCP non accetta da uno strumento di IA PDF, file Excel o altri documenti; lo strumento chiamante analizza i propri artefatti e invia righe strutturate. L'unico punto in cui un documento viene aperto è la [lettura dei file già caricati in Turbo EA](#reading-uploaded-files), e avviene nel container MCP, che non ha alcuna connessione al database: il backend memorizza e serve i caricamenti senza mai aprirne uno. Ogni documento è aperto in un processo separato e di breve durata del container MCP, che non possiede nessuno dei segreti o delle impostazioni del server, viene fermato dopo 30 secondi e può usare al massimo 512 MB di memoria. Gli archivi che si decomprimono oltre 256 MB e l'espansione di entità XML vengono rifiutati.
- **Rotazione dei token**: i token di accesso scadono dopo 1 ora e vengono rinnovati automaticamente. Il token di aggiornamento viene sostituito a ogni rinnovo; se un token di aggiornamento già sostituito viene presentato di nuovo — segno di un token copiato —, la connessione termina subito e l'evento viene registrato nel registro di sicurezza e amministrazione. I codici di autorizzazione sono monouso e scadono dopo 10 minuti.
- **Nessun token nel database**: il backend memorizza una riga per connessione con un contatore di rinnovi, mai un token né il suo hash. Un token di aggiornamento viene accettato solo tramite il server MCP di questa istanza.
- **Connessioni revocabili**: un amministratore può terminare qualsiasi connessione dalla tabella [Connessioni attive](#active-connections); un account disabilitato o scaduto non può rinnovare le proprie connessioni e i suoi token di accesso smettono subito di funzionare.
- **Porta solo interna**: Il container MCP espone la porta 8001 solo sulla rete Docker interna. Tutto l'accesso esterno passa attraverso il reverse proxy Nginx.

### Quanto dura una connessione { #connection-lifetime }

Una connessione continua a funzionare, senza nuovo accesso, finché viene usata almeno una volta ogni 30 giorni (`MCP_SESSION_IDLE_DAYS`), fino a 180 giorni dopo l'accesso che l'ha creata (`MCP_SESSION_MAX_DAYS`). Sopravvive ai riavvii e agli aggiornamenti del container MCP. Termina:

- dopo 30 giorni senza utilizzo o 180 giorni dopo l'accesso, a seconda di quale evento si verifica per primo;
- subito quando viene revocata nella tabella Connessioni attive;
- subito quando l'account della persona viene disabilitato o scade;
- subito, quando cambiano la password o il metodo di accesso della persona;
- quando un token di aggiornamento già sostituito viene presentato di nuovo;
- quando cambia il `SECRET_KEY` dell'istanza.

Disattivare MCP non termina una connessione, ma i 30 e i 180 giorni continuano a decorrere mentre è in pausa. Vedere [Disattivare MCP](#switching-mcp-off).

---

## Risoluzione dei problemi

| Problema | Soluzione |
|----------|----------|
| L'interruttore MCP è disabilitato nelle impostazioni | L'SSO deve essere configurato prima. Andare su Impostazioni > scheda Autenticazione e configurare un provider SSO. |
| Uno strumento di IA, o la pagina che apre nel browser, segnala che MCP è disattivato o che la connessione è in pausa | Un amministratore ha disattivato MCP, oppure l'interruttore non è mai stato attivato. Andare su **Impostazioni > IA**, attivarlo e fare clic su **Salva**; le connessioni esistenti riprendono senza un nuovo accesso. Dopo un aggiornamento alla 2.250.0 o successiva, vedere [Aggiornamento a 2.250.0](#mcp-switch-upgrade). |
| «host not found» nei log di Nginx | Il servizio MCP non è in esecuzione. Avviarlo con `docker compose --profile mcp up -d`. La configurazione di Nginx gestisce questo in modo elegante (risposta 502, nessun crash). |
| Il callback OAuth fallisce | Verificare di aver aggiunto `https://il-tuo-dominio.esempio.com/mcp/oauth/callback` come URI di reindirizzamento nella registrazione dell'app SSO. |
| Il browser mostra *Questo accesso non può continuare* (avviato in un altro browser, non approvato o scaduto) | Il browser blocca i cookie per l'indirizzo di Turbo EA, l'accesso è stato completato in un browser o profilo diverso da quello che ha mostrato la pagina di approvazione, oppure ha richiesto più di 10 minuti. Riavviare la connessione dallo strumento IA e completarla nello stesso browser. Se non è stata avviata da voi, chiudere la pagina. |
| Lo strumento IA non riesce a connettersi | Verificare che `MCP_PUBLIC_URL` corrisponda all'URL accessibile dalla macchina dell'utente. Assicurarsi che HTTPS funzioni. |
| I link restituiti da uno strumento IA aprono `http://localhost:8920` | Il container MCP non conosce l'indirizzo con cui gli utenti raggiungono l'applicazione. Impostare `TURBO_EA_PUBLIC_URL` (o `MCP_PUBLIC_URL`, al cui host ricorre in mancanza) sull'URL pubblico e riavviare il container MCP. |
| Una chiamata a uno strumento fallisce con `Unknown argument(s): …` | Lo strumento IA ha passato un parametro che lo strumento non accetta; l'errore elenca quelli validi e non è stato fatto nulla. Per i collegamenti dei passi di un flusso di processo, usare `link_process_flow_elements` anziché `import_bpmn`. |
| L'utente ottiene risultati vuoti | MCP rispetta i permessi RBAC. Se un utente ha accesso limitato, vedrà solo le card consentite dal suo ruolo. |
| La connessione cade dopo 1 ora | Il container MCP non ha `SECRET_KEY`, o ne ha uno diverso da quello del backend, quindi non è stato rilasciato alcun token di aggiornamento (il log MCP lo segnala con un avviso). Impostalo sul valore del backend, riavvia il container MCP e riconnettiti una volta. |
| Una connessione creata prima della 2.219.0 ha smesso di funzionare dopo l'aggiornamento | Fino alla 2.219.0 le connessioni erano conservate nella memoria del server MCP. Riconnetti ogni strumento di IA una volta (in Copilot Studio, ricrea la connessione); da allora le connessioni sopravvivono a riavvii e aggiornamenti. |
| Uno strumento di IA deve accedere di nuovo anche se prima funzionava | La connessione è terminata: inutilizzata per più di `MCP_SESSION_IDLE_DAYS`, più vecchia di `MCP_SESSION_MAX_DAYS`, revocata, account disabilitato o token di aggiornamento riutilizzato. Il registro di sicurezza e amministrazione mostra *Connessione dello strumento di IA revocata* o *Token di aggiornamento MCP riutilizzato* negli ultimi casi. Accedi di nuovo dallo strumento di IA. |
| `400` con *Invalid HTTP request received* dagli endpoint MCP dietro un proxy di accesso (ad esempio l'autenticazione di Azure App Service) | Il proxy aggiunge a ogni richiesta grandi intestazioni di token e cookie, più di quanto il server MCP accettasse. Aggiorna alla versione 2.217.1 o successiva. |
| Copilot Studio segnala «Connection creation failed» | Copilot Studio chiama dal cloud di Microsoft. Verificare che `https://il-tuo-dominio.esempio.com/mcp` sia raggiungibile da internet con un certificato pubblicamente attendibile e che `MCP_PUBLIC_URL` sia quell'indirizzo pubblico. Il log di Nginx durante un tentativo mostra l'ultima richiesta arrivata; se non ne arriva nessuna, l'istanza non è raggiungibile. |
| Uno strumento di Copilot Studio ha smesso di funzionare dopo l'aggiornamento a 2.175.2 | Gli strumenti creati prima della 2.175.2 hanno un identificativo client che non sopravviveva a un riavvio. Eliminare lo strumento e aggiungerlo di nuovo una volta; il nuovo identificativo sopravvive ai riavvii successivi. |
| Le connessioni MCP falliscono con `421 Misdirected Request` e il log MCP mostra `Invalid Host header` | Un proxy davanti a Turbo EA inoltra un nome host diverso da quello pubblico. Aggiungere il nome indicato nella riga del log a `MCP_ALLOWED_HOSTS` e riavviare il container MCP; vedere [Dietro un proxy che cambia il nome host](#proxy-host-name). |
