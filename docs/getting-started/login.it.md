# Accesso alla piattaforma

## Login

![Schermata di login](../assets/img/it/24_accesso.png)

Quando si accede alla piattaforma, viene visualizzata la schermata di login dove è necessario inserire il proprio indirizzo email e la password.

**Passaggi per effettuare il login:**

1. Aprite il browser web e inserite l'URL della piattaforma
2. Nel campo **Email**, digitate il vostro indirizzo email registrato
3. Nel campo **Password**, digitate la vostra password
4. Cliccate sul pulsante **Accedi**

**Nota importante:** Il primo utente a registrarsi sulla piattaforma riceve automaticamente il ruolo di **Amministratore**, che consente di configurare l'intero sistema.

## Login con SSO (Single Sign-On)

Se la vostra organizzazione ha configurato SSO, un pulsante **Accedi con [Provider]** appare nella pagina di login sotto il modulo della password. L'etichetta del pulsante mostra il nome del provider configurato (es. "Accedi con Microsoft", "Accedi con Okta", "Accedi con SSO").

**Passaggi per effettuare il login con SSO:**

1. Aprite il browser web e inserite l'URL della piattaforma
2. Cliccate sul pulsante **Accedi con [Provider]**
3. Verrete reindirizzati alla pagina di login del vostro identity provider (es. Microsoft Entra ID, Google Workspace, Okta o il provider OIDC della vostra organizzazione)
4. Autenticatevi con le vostre credenziali aziendali
5. Dopo l'autenticazione riuscita, verrete reindirizzati a Turbo EA e connessi automaticamente

**Note:**

- Se il vostro account non esiste ancora in Turbo EA, verrà creato automaticamente al primo login SSO (se l'auto-registrazione è abilitata) o associato a un invito pre-creato
- Se un amministratore vi ha già invitato tramite email, il vostro login SSO verrà collegato a quell'account e erediterete il ruolo pre-assegnato
- Se l'accesso indica che l'account è già collegato a un'identità diversa, chieda a un amministratore di [reimpostare il collegamento](../admin/sso.md#sso-account-link)
- Un account SSO accede solo tramite SSO: non ha una password in Turbo EA, e **Password dimenticata?** non gli invia alcuna email. Se necessario, un amministratore può passare l'account a una password locale

## Registrazione di nuovi utenti

Se è la prima volta che accedete alla piattaforma, potete registrarvi cliccando su "Registrati". Gli amministratori possono anche invitare utenti dal pannello di amministrazione (vedi [Utenti e ruoli](../admin/users.md)).

## Cambio della lingua

La piattaforma supporta otto lingue. Per cambiare la lingua:

1. Cliccate sull'icona del profilo (angolo in alto a destra)
2. Selezionate **Lingua**
3. Scegliete la lingua desiderata:
   - English
   - Español
   - Français
   - Deutsch
   - Italiano
   - Português
   - 中文 (Chinese)
   - Русский (Russian)
