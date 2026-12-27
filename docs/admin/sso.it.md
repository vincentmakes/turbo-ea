# Autenticazione e SSO

![Impostazioni di autenticazione e SSO](../assets/img/it/25_admin_impostazioni_auth.png)

La scheda **Autenticazione** nelle Impostazioni consente agli amministratori di configurare come gli utenti accedono alla piattaforma.

#### Auto-registrazione

- **Consenti auto-registrazione**: Quando abilitata, i nuovi utenti possono creare account cliccando su "Registrati" nella pagina di login. Quando disabilitata, solo gli amministratori possono creare account tramite il flusso Invita utente.

!!! note "Queste impostazioni richiedono anche il diritto di gestire gli utenti"
    Attivare o disattivare l'auto-registrazione e modificare il provider di identità (se SSO è attivo, il provider, il tenant o dominio, gli endpoint, il client ID e il secret) decidono chi può accedere. Richiedono l'autorizzazione a gestire gli utenti (`admin.users`) oltre a quella per gestire le impostazioni. Salvare la pagina senza modificarli non la richiede.

#### Configurazione SSO (Single Sign-On)

SSO consente agli utenti di accedere utilizzando il proprio identity provider aziendale invece di una password locale. Turbo EA supporta quattro provider SSO:

| Provider | Descrizione |
|----------|-------------|
| **Microsoft Entra ID** | Per organizzazioni che utilizzano Microsoft 365 / Azure AD |
| **Google Workspace** | Per organizzazioni che utilizzano Google Workspace |
| **Okta** | Per organizzazioni che utilizzano Okta come piattaforma di identità |
| **OIDC generico** | Per qualsiasi provider compatibile con OpenID Connect (es. Authentik, Keycloak, Auth0) |

**Passaggi per configurare SSO:**

1. Andate su **Admin > Impostazioni > Autenticazione**
2. Attivate **Abilita SSO**
3. Selezionate il vostro **Provider SSO** dal menu a tendina
4. Inserite le credenziali richieste dal vostro identity provider:
   - **Client ID**: L'ID applicazione/client dal vostro identity provider
   - **Client Secret**: Il segreto dell'applicazione (memorizzato crittografato nel database)
   - Campi specifici per provider:
     - **Microsoft**: Tenant ID (es. `your-tenant-id` o `common` per multi-tenant)
     - **Google**: Hosted Domain (opzionale, limita il login a un dominio Google Workspace specifico)
     - **Okta**: Dominio Okta (es. `your-org.okta.com`)
     - **OIDC generico**: URL Issuer (es. `https://auth.example.com/application/o/my-app/`). Per OIDC generico, il sistema tenta l'auto-discovery tramite l'endpoint `.well-known/openid-configuration`
5. Cliccate su **Salva**

**Endpoint OIDC manuali (Avanzato):**

Se il backend non riesce a raggiungere il documento di discovery del vostro identity provider (es. a causa della rete Docker o certificati auto-firmati), potete specificare manualmente gli endpoint OIDC:

- **Authorization Endpoint**: L'URL dove gli utenti vengono reindirizzati per autenticarsi
- **Token Endpoint**: L'URL utilizzato per scambiare il codice di autorizzazione con i token
- **JWKS URI**: L'URL per il JSON Web Key Set utilizzato per verificare le firme dei token

Questi campi sono opzionali. Se lasciati vuoti, il sistema utilizza l'auto-discovery. Quando compilati, sovrascrivono i valori scoperti automaticamente.

**Test SSO:**

Dopo il salvataggio, aprite una nuova scheda del browser (o finestra in incognito) e verificate che il pulsante di login SSO appaia nella pagina di login e che l'autenticazione funzioni dall'inizio alla fine.

**Note importanti:**
- Il **Client Secret** è memorizzato crittografato nel database e non viene mai esposto nelle risposte API
- Quando il provider di identità passa a **un altro indirizzo** (altro provider, dominio Okta, issuer o host dell'endpoint token), reinserisca il **Client Secret**. Un segreto salvato viene inviato soltanto all'indirizzo per cui è stato salvato
- Per impostazione predefinita, un accesso viene accettato anche quando il provider di identità segnala l'indirizzo email come **non verificato**, perché alcuni provider lo segnalano per ogni utente: authentik per impostazione predefinita, Keycloak per gli account creati da un amministratore. *Verificato* significa che il provider ha registrato che la persona ha confermato l'indirizzo, in genere tramite un link che le ha inviato; non dice nulla sul fatto che la vostra azienda si fidi di quell'indirizzo. In una directory aziendale in cui è il reparto IT a creare gli account e le persone non possono cambiare il proprio indirizzo, lasciate disattivato **Richiedi un indirizzo email verificato**. Se le persone possono registrarsi da sé presso il vostro provider, o impostare il proprio indirizzo, attivatelo in **Admin > Impostazioni > Autenticazione** e salvate. Per modificarlo è necessario il permesso di gestire gli utenti. Un primo accesso viene allora rifiutato quando l'indirizzo è segnalato come non verificato. Chi ha già effettuato l'accesso lo mantiene, e un provider che non segnala nulla, come Microsoft Entra ID, viene accettato. L'interruttore vale anche per l'[autenticazione tramite reverse proxy](#autenticazione-tramite-reverse-proxy), dove funziona anche con SSO disattivato, e per i portali web e i diagrammi pubblicati che richiedono SSO. Portali e diagrammi non hanno account, quindi lì ogni indirizzo segnalato come non verificato viene rifiutato. Per imporre la regola dal server, impostate `TURBO_EA_SSO_REQUIRE_VERIFIED_EMAIL=true` nell'ambiente del backend e riavviatelo: l'interruttore risulta allora attivato e non può essere modificato
- Quando SSO è abilitato, gli account locali possono continuare ad accedere con la loro password. Un account SSO non può, e **Password dimenticata?** non gli invia alcuna email
- Potete configurare l'URI di redirect nel vostro identity provider come: `https://your-turbo-ea-domain/auth/callback`

### Gli account sono collegati a una sola identità { #sso-account-link }

Il primo accesso SSO collega un account all'identità per cui il provider ha garantito. Da quel momento solo quell'identità apre l'account: un'altra con lo stesso indirizzo email, per esempio dopo che un indirizzo è stato assegnato a un nuovo collega, viene rifiutata con *Questo account è già collegato a un'identità diversa presso il suo provider di identità*, e il registro «Sicurezza e amministrazione» mostra il motivo `subject_mismatch`.

- **Per un solo account:** in **Admin > Utenti**, modifichi l'account, imposti il **Metodo di autenticazione** su **Locale** e salvi, poi lo reimposti su **SSO** e salvi. Il successivo accesso SSO lo collega di nuovo. Verifichi prima che l'indirizzo appartenga ancora alla stessa persona.
- **Dopo un cambio di provider di identità**, quando sono interessati tutti gli account: imposti `TURBO_EA_SSO_ALLOW_RELINK=true` nell'ambiente del backend e lo riavvii. Ogni account viene allora ricollegato tramite il suo indirizzo email al successivo accesso, e ogni nuovo collegamento è registrato come `auth.sso.relinked`. Riporti il valore a `false` quando tutti hanno effettuato l'accesso: finché è attivo, chiunque riceva dal provider un indirizzo ottiene l'account che lo possiede. Il log del backend riporta un avviso finché è attivo.

### Mappatura dei ruoli { #role-mapping }

Per impostazione predefinita ogni nuovo utente SSO arriva con il ruolo predefinito (o con quello del suo invito) e un amministratore lo modifica a mano in **Amministrazione → Utenti**. Se il vostro provider di identità sa già chi deve essere amministratore, membro o visualizzatore — tramite l'appartenenza a gruppi o i ruoli applicativi —, Turbo EA può leggerlo dal token ID e assegnare il ruolo da sé a ogni accesso. Il blocco **Mappatura dei ruoli** si trova nella sezione SSO, sotto i campi del provider, e si salva con lo stesso pulsante **Salva**. Poiché la mappatura assegna ruoli, modificare il nome del claim o le righe della mappatura richiede il permesso di gestire gli utenti in aggiunta al permesso di gestire le impostazioni; senza di esso il blocco è in sola lettura e si possono modificare solo gli scope aggiuntivi.

- **Nome del claim**: il claim del token ID che elenca i gruppi o i ruoli dell'utente, ad esempio `roles` (ruoli applicativi di Microsoft Entra), `groups` (Okta, Keycloak) o `cognito:groups` (Amazon Cognito). Un nome del claim è obbligatorio finché la mappatura ha righe. Per disattivare la mappatura dei ruoli, rimuovete tutte le righe: i ruoli restano allora interamente manuali.
- **Righe di mappatura**: ogni riga associa un **valore della directory** (un valore di gruppo o di ruolo applicativo così come lo porta il claim) a un ruolo di Turbo EA. Usate le frecce per ordinare le righe; vince la prima riga corrispondente.
- **Scope aggiuntivi**: scope separati da spazi richiesti all'accesso oltre a `openid email profile` — ad esempio `groups` per Okta. Vengono richiesti sia quando l'utente viene inviato al provider di identità sia quando il codice di accesso viene scambiato con il token ID. L'accesso del server MCP richiede gli stessi scope. Non vengono mai inviati a Google, che rifiuta gli scope che non conosce.

Le regole, tutte scelte perché un errore di configurazione non possa escludervi:

- **La mappatura viene applicata a ogni accesso**, non solo alla creazione dell'account. Sovrascrive un ruolo modificato a mano, quindi la rimozione di qualcuno da un gruppo della directory ha effetto al suo accesso successivo.
- **Vince la prima riga corrispondente**, nell'ordine delle righe e non nell'ordine in cui il provider di identità elenca i valori. Il confronto ignora le maiuscole.
- **Un valore del claim che non corrisponde a nessuna riga** dà il ruolo predefinito.
- **Un token senza il claim, o con il claim vuoto**, lascia invariato il ruolo attuale dell'utente. Un nome di claim digitato male, o un provider che ha smesso di inviare il claim, non può quindi declassare tutti gli utenti in una volta.
- **Una riga il cui ruolo non esiste o è stato archiviato** dà il ruolo predefinito. La pagina delle impostazioni contrassegna tale riga così da poter scegliere un ruolo attivo.
- **L'ultimo amministratore attivo non viene mai declassato.** Se la mappatura togliesse il ruolo di amministratore all'unico amministratore attivo, questi lo mantiene e il registro Sicurezza e amministrazione annota che il ruolo è stato mantenuto.
- **Finché è impostata una mappatura, il ruolo degli utenti SSO è bloccato in Amministrazione → Utenti** (il selettore del ruolo è disabilitato, con un suggerimento; una modifica di ruolo in blocco salta questi account e un'importazione Excel ne lascia invariato il ruolo, ed entrambe lo segnalano). Modificate invece il ruolo nella directory, oppure passate l'account all'accesso locale per gestirlo a mano. Gli account locali non sono mai interessati.

Note per provider di identità:

| Provider | Cosa configurare |
|----------|------------------|
| **Microsoft Entra ID** | Preferite i **ruoli applicativi**: dichiarateli nella registrazione dell'app, assegnate loro utenti o gruppi e usate il claim `roles`. La mappatura dei ruoli richiede un **ID tenant specifico**: con `organizations`, `common` o `consumers` qualsiasi tenant Microsoft può accedere e una mappatura non può essere salvata. Il claim `groups` contiene gli ID oggetto dei gruppi, non i nomi, ed Entra lo omette del tutto dal token per un utente in più di 200 gruppi. |
| **Okta** | Aggiungete un claim dei gruppi al token ID nel server di autorizzazione (o nelle impostazioni di accesso dell'app) e aggiungete `groups` in **Scope aggiuntivi**. Usate il nome del claim che gli avete dato, di solito `groups`. |
| **Keycloak** (Generic OIDC) | Aggiungete al client un mapper **Group Membership**, con il nome del claim del token `groups` e **Add to ID token** attivo, in modo che un claim `groups` di primo livello arrivi nel token ID (disattivate **Full group path** per ottenere nomi di gruppo semplici). I claim annidati come `realm_access.roles` non vengono letti. |
| **Amazon Cognito** (Generic OIDC) | Usate il claim `cognito:groups`. |
| **Google Workspace** | Non disponibile: i token ID di Google non contengono un claim dei gruppi, quindi il blocco è nascosto per Google. |

!!! warning "Limiti da tenere presenti"
    - **Mappate ruoli applicativi o ID di gruppo, non nomi visualizzati che gli utenti possono creare da soli.** Se chiunque può creare un gruppo chiamato `ea-admins`, chiunque può diventare amministratore.
    - **Il claim deve essere presente nel token ID.** Turbo EA legge solo il token ID — non l'endpoint userinfo né un'API della directory. Alcuni provider di identità richiedono sia lo scope in **Scope aggiuntivi** sia una configurazione del claim perché i gruppi compaiano nel token ID; accedete una volta e verificate il risultato prima di farci affidamento.
    - **Una modifica nella directory ha effetto al successivo accesso dell'utente**, non durante una sessione già aperta.
    - **Il ruolo di un invito viene sovrascritto al primo accesso** quando la mappatura ne assegna uno.
    - **Un utente il cui token non porta mai il claim mantiene il ruolo attuale**, e finché è impostata una mappatura nessuno può modificarlo in Amministrazione → Utenti. Correggete il claim nel provider di identità, oppure passate l'account all'accesso locale.
    - **Un claim vuoto conta come assente**: rimuovere qualcuno da tutti i gruppi mappati non lo declassa. Rimuovete invece il suo accesso all'applicazione nel provider di identità.

#### Autenticazione tramite reverse proxy

Se Turbo EA è in esecuzione dietro un proxy che autentica già i vostri utenti — l'autenticazione integrata di Azure App Service ("EasyAuth"), oauth2-proxy, Authelia, Cloudflare Access — può accettare direttamente quell'identità invece di eseguire un proprio SSO aggiuntivo. Nessun client OIDC, nessuna registrazione di app, nessun client secret. Gli utenti arrivano in Turbo EA già autenticati.

Questa funzionalità si configura interamente tramite variabili d'ambiente ed è **disattivata per impostazione predefinita**.

**Prima di ogni altra cosa, impostate l'amministratore di bootstrap.** L'auto-registrazione è chiusa quando l'autenticazione tramite proxy è attiva, quindi questo è il modo in cui il primo amministratore entra — a quell'email viene assegnato il ruolo admin al primo accesso:

```
TURBO_EA_PROXY_AUTH_BOOTSTRAP_ADMIN_EMAIL=you@yourcompany.com
```

**Azure App Service (EasyAuth) — configurazione consigliata.** Turbo EA verifica il token di identità firmato che Azure inoltra con ogni richiesta (ciò richiede il token store di App Service, attivo per impostazione predefinita). `AUDIENCE` è il client ID della registrazione app di EasyAuth; sostituite `TENANT` con l'ID della vostra directory (tenant):

```
TURBO_EA_PROXY_AUTH_ENABLED=true
TURBO_EA_PROXY_AUTH_TRUST_PLATFORM_HEADERS=true
TURBO_EA_PROXY_AUTH_VERIFY_ID_TOKEN=true
TURBO_EA_PROXY_AUTH_ISSUER=https://login.microsoftonline.com/TENANT/v2.0
TURBO_EA_PROXY_AUTH_AUDIENCE=your-easyauth-app-client-id
TURBO_EA_PROXY_AUTH_JWKS_URI=https://login.microsoftonline.com/TENANT/discovery/v2.0/keys
TURBO_EA_PROXY_AUTH_ALLOWED_DOMAINS=yourcompany.com
TURBO_EA_PROXY_AUTH_LOGOUT_URL=/.auth/logout
```

!!! warning "`TRUST_PLATFORM_HEADERS` è obbligatorio su App Service"
    App Service non può iniettare un header segreto personalizzato, quindi
    `TURBO_EA_PROXY_AUTH_TRUST_PLATFORM_HEADERS=true` prende il posto di
    `TURBO_EA_PROXY_AUTH_SHARED_SECRET`: è un riconoscimento esplicito del fatto
    che vi affidate ad Azure per rimuovere gli header di identità in ingresso
    prima che raggiungano la vostra app. Il controllo avviene **prima** ancora
    che il token di identità venga analizzato, perciò verificare il token non lo
    sostituisce. Se mancano sia questa impostazione sia un segreto condiviso,
    ogni accesso fallisce con *Proxy authentication is enabled but not secured*,
    anche con `VERIFY_ID_TOKEN=true`.

Se il vostro token store è disabilitato, impostate inoltre `TURBO_EA_PROXY_AUTH_VERIFY_ID_TOKEN=false` e affidatevi alla sola sanificazione degli header. Senza un token verificato **i nuovi account non vengono creati automaticamente**: invitate prima gli utenti, oppure usate l'email dell'amministratore di bootstrap.

**Proxy generico (oauth2-proxy, Authelia, Traefik forwardAuth, …).** Configurate il proxy in modo che inietti un header con un segreto condiviso su ogni richiesta, così una richiesta che non è passata dal proxy non potrà mai essere scambiata per una che lo ha fatto. Generate il valore con `openssl rand -hex 32`:

```
TURBO_EA_PROXY_AUTH_ENABLED=true
TURBO_EA_PROXY_AUTH_MODE=header
TURBO_EA_PROXY_AUTH_SHARED_SECRET=<valore generato, impostato anche sul proxy>
TURBO_EA_PROXY_AUTH_EMAIL_HEADER=X-Forwarded-Email
TURBO_EA_PROXY_AUTH_ALLOWED_DOMAINS=yourcompany.com
TURBO_EA_PROXY_AUTH_LOGOUT_URL=/oauth2/sign_out
```

**Note di sicurezza:**

- Il segreto condiviso (o, su Azure, il token di identità verificato) è ciò che rende affidabile l'identità — un header da solo può essere scritto da chiunque. La allowlist dei domini è obbligatoria; impostate `TURBO_EA_PROXY_AUTH_ALLOW_ANY_DOMAIN=true` solo se accettate davvero qualsiasi dominio email.
- **Il proxy deve impostare o rimuovere da sé ogni header di identità.** In modalità `header`, l'header dell'email decide chi accede e l'header del ruolo (`X-Forwarded-Groups`) quale ruolo ottiene, e un client può inviarli entrambi. Configuri il proxy in modo che li sovrascriva a ogni richiesta e rimuova quello che non valorizza: un'email o un gruppo che passa invariato viene creduto.
- Senza un token di identità verificato (modalità `header`, o Azure con `VERIFY_ID_TOKEN=false`) l'account viene trovato **solo tramite il suo indirizzo email**. L'header del soggetto non apre né collega alcun account; compare soltanto nel log.
- Un'identità che non è stata verificata crittograficamente può far accedere gli utenti esistenti ma non crea mai un nuovo account, e gli inviti in sospeso non conferiscono il proprio ruolo su questo percorso.
- **Richiedi un indirizzo email verificato** (vedere le note nella sezione SSO sopra) vale anche qui. Su Azure con `VERIFY_ID_TOKEN=false`, Turbo EA non può essere certo che si tratti della stessa persona di prima, quindi un indirizzo segnalato come non verificato viene rifiutato anche a chi ha già effettuato l'accesso. Microsoft Entra ID non segnala nulla, quindi ciò riguarda solo App Service davanti a un altro provider.
- `TURBO_EA_PROXY_AUTH_LOGOUT_URL` è l'indirizzo a cui Turbo EA reindirizza il browser dopo **Esci**, in modo che termini anche la sessione del proxy. Senza di esso, il proxy considera ancora l'utente autenticato — l'utente torna alla pagina di login e può rientrare con un clic.

**Dimensione delle intestazioni delle richieste.** Un proxy di accesso aggiunge cookie e intestazioni di token a ogni richiesta. Le richieste più lunghe di Turbo EA portano nell'URL un elenco di ID delle card — una riga di richiesta di poco meno di 8 KB —, quindi ogni passaggio tra il browser e Turbo EA deve accettare una riga di richiesta da 8 KB insieme a queste intestazioni. L'nginx di bordo incluso lo fa (16 KB per riga di intestazione dalla versione 2.217.1). Se davanti esegui anche un nginx o un ingress-nginx tuo, dagli lo stesso margine: `large_client_header_buffers 4 16k;`, oppure `large-client-header-buffers: "4 16k"` nella ConfigMap di ingress-nginx. Un passaggio troppo piccolo risponde `400 Request Header Or Cookie Too Large` o `414` sulle esportazioni dell'Inventario e sui diagrammi grandi, mentre tutto il resto funziona.

**Mappatura dei ruoli (opzionale).** Per impostazione predefinita tutti atterrano sul ruolo predefinito configurato e un amministratore li promuove da lì. Se il vostro provider di identità conosce già la risposta — una registrazione applicazione Entra che dichiara i propri ruoli applicativi, un oauth2-proxy che inoltra l'appartenenza ai gruppi — Turbo EA può leggerla e assegnare il ruolo da sé:

```
TURBO_EA_PROXY_AUTH_ROLE_CLAIM=roles
TURBO_EA_PROXY_AUTH_ROLE_MAP=ADMIN:admin,MANAGER:member,READ-ONLY:viewer
```

Ogni coppia si scrive `VALORE_DIRECTORY:chiave-ruolo-turbo-ea`. Quando un utente possiede più ruoli di directory, **vince la prima voce della mappatura** — l'ordine della mappatura, non quello in cui il provider li ha inviati, perché i due formati di identità Azure non concordano su questo. La corrispondenza ignora maiuscole e minuscole sul lato directory. In modalità proxy generica la stessa mappatura legge un'intestazione separata da virgole anziché un claim: `TURBO_EA_PROXY_AUTH_ROLE_HEADER=X-Forwarded-Groups`.

!!! warning "La mappatura è autorevole a ogni accesso"
    Non solo alla creazione dell'account — la rimozione del ruolo di directory di qualcuno deve avere effetto. Finché la mappa è in vigore, il ruolo di un account che accede tramite il proxy è quindi **bloccato in Amministrazione → Utenti**: il selettore del ruolo è disabilitato con un suggerimento, una modifica di ruolo in blocco salta l'account e un'importazione Excel ne lascia invariato il ruolo, invece di lasciare che una modifica fatta a mano venga sostituita silenziosamente al successivo accesso. Lasciate `TURBO_EA_PROXY_AUTH_ROLE_MAP` non impostata e nulla cambia: i ruoli restano interamente manuali.

I casi limite, scelti tutti perché un errore di configurazione non possa lasciarvi fuori:

- **`TURBO_EA_PROXY_AUTH_BOOTSTRAP_ADMIN_EMAIL` vince sempre** sulla mappatura. Se i due sono in disaccordo, quell'indirizzo è amministratore.
- **Un valore che non corrisponde a nulla nella mappatura** — o che indica un ruolo Turbo EA inesistente o archiviato — ricade sul ruolo predefinito.
- **L'ultimo amministratore attivo non viene mai declassato.** Se la mappa togliesse il ruolo di amministratore all'unico amministratore attivo, questi lo mantiene e il registro Sicurezza e amministrazione annota che il ruolo è stato mantenuto.
- **Un claim del tutto assente** lascia intatto il ruolo attuale dell'utente. È deliberatamente diverso dal caso precedente: un `ROLE_CLAIM` digitato male, o un archivio token che smette di inoltrare, retrocederebbe altrimenti tutti gli utenti dell'istanza in un colpo solo.
- **L'identità deve meritare che le si affidino permessi.** La mappatura dei ruoli si applica quando il token di identità è stato verificato (`TURBO_EA_PROXY_AUTH_VERIFY_ID_TOKEN=true`) o è configurato un segreto condiviso. Su App Service con l'archivio token disabilitato e senza segreto la mappatura viene ignorata e una riga nel log lo segnala — lo stesso ragionamento che impedisce a un'intestazione non verificata di creare un account.

**Tutte le variabili:**

| Variabile | Predefinito | Scopo |
|----------|---------|---------|
| `TURBO_EA_PROXY_AUTH_ENABLED` | `false` | Interruttore principale |
| `TURBO_EA_PROXY_AUTH_MODE` | `azure_easyauth` | `azure_easyauth` o `header` |
| `TURBO_EA_PROXY_AUTH_SHARED_SECRET` | — | Obbligatorio in modalità `header`; il proxy lo inietta |
| `TURBO_EA_PROXY_AUTH_SECRET_HEADER` | `X-Turbo-EA-Proxy-Secret` | Header che trasporta il segreto condiviso |
| `TURBO_EA_PROXY_AUTH_VERIFY_ID_TOKEN` | `false` | Verifica il token di identità inoltrato (modalità Azure) |
| `TURBO_EA_PROXY_AUTH_ISSUER` / `_AUDIENCE` / `_JWKS_URI` | — | Impostazioni di verifica del token |
| `TURBO_EA_PROXY_AUTH_TRUST_PLATFORM_HEADERS` | `false` | Solo Azure: affidarsi alla sanificazione degli header della piattaforma invece che a un segreto. Obbligatorio su App Service |
| `TURBO_EA_PROXY_AUTH_EMAIL_HEADER` | `X-Forwarded-Email` | Modalità `header`: header dell'email |
| `TURBO_EA_PROXY_AUTH_NAME_HEADER` | `X-Forwarded-User` | Modalità `header`: header del nome visualizzato |
| `TURBO_EA_PROXY_AUTH_SUBJECT_HEADER` | `X-Forwarded-Subject` | Modalità `header`: header dell'identificativo del soggetto, solo per il log. L'account viene scelto in base all'email |
| `TURBO_EA_PROXY_AUTH_ALLOWED_DOMAINS` | — | Domini email consentiti, separati da virgola (obbligatorio) |
| `TURBO_EA_PROXY_AUTH_ALLOW_ANY_DOMAIN` | `false` | Accetta esplicitamente qualsiasi dominio email |
| `TURBO_EA_PROXY_AUTH_BOOTSTRAP_ADMIN_EMAIL` | — | Riceve il ruolo admin al primo accesso |
| `TURBO_EA_PROXY_AUTH_ROLE_MAP` | — | `VALORE_DIRECTORY:chiave-ruolo,…` — vuoto significa che i ruoli restano manuali |
| `TURBO_EA_PROXY_AUTH_ROLE_CLAIM` | `roles` | Claim che porta il ruolo di directory (modalità Azure) |
| `TURBO_EA_PROXY_AUTH_ROLE_HEADER` | `X-Forwarded-Groups` | Modalità `header`: intestazione dei ruoli separati da virgole. Il proxy deve impostarla o rimuoverla |
| `TURBO_EA_PROXY_AUTH_LOGOUT_URL` | — | Dove Esci reindirizza il browser |

**Limitazioni:** il flusso OAuth del server MCP richiede che il normale SSO sia configurato; l'autenticazione tramite proxy da sola non lo copre.
