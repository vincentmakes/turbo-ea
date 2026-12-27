# Intégration MCP (accès pour outils IA)

Turbo EA inclut un **serveur MCP** (Model Context Protocol) intégré qui permet aux outils d'IA — tels que Claude Desktop, GitHub Copilot, Cursor et VS Code — d'interroger et de mettre à jour vos données EA directement. Les outils d'IA peuvent aussi téléverser des artefacts (tableurs, diagrammes BPMN, diagrammes DrawIO, documents libres) et les transformer en fiches, relations et diagrammes conformes au métamodèle existant. Les utilisateurs s'authentifient via leur fournisseur SSO existant, et chaque action respecte leurs permissions individuelles.

Cette fonctionnalité est **optionnelle** et **ne démarre pas automatiquement**. Elle nécessite que le SSO soit configuré, que le profil MCP soit activé dans Docker Compose et qu'un administrateur l'active dans l'interface de configuration.

---

## Fonctionnement

```
Outil IA (Claude, Copilot, etc.)
    │
    │  Protocole MCP (streamable HTTP)
    ▼
Serveur MCP Turbo EA (:8001, interne)
    │
    │  OAuth 2.1 avec PKCE
    │  délègue au fournisseur SSO
    ▼
Backend Turbo EA (:8000)
    │
    │  RBAC par utilisateur
    ▼
PostgreSQL
```

1. Un utilisateur ajoute l'URL du serveur MCP à son outil IA.
2. Lors de la première connexion, l'outil ouvre une fenêtre de navigateur. Une **page d'approbation** de Turbo EA indique le nom de l'outil et l'adresse qui recevra l'accès. La personne clique sur **Autoriser** et se connecte via SSO ; **Annuler** ne connecte rien. La page s'affiche dans la langue du navigateur lorsqu'il s'agit d'une langue fournie avec Turbo EA, sinon en anglais.
3. Après la connexion, le backend ouvre une **connexion** durable pour cette personne et cet outil d'IA, et le serveur MCP remet à l'outil d'IA un jeton d'accès et un jeton d'actualisation.
4. L'outil d'IA utilise le jeton d'accès pour toutes les requêtes suivantes et le renouvelle automatiquement avec le jeton d'actualisation. La connexion survit aux redémarrages et aux mises à niveau du conteneur MCP ; voir [Durée de vie d'une connexion](#connection-lifetime).
5. Chaque requête passe par le système de permissions normal de Turbo EA — les utilisateurs ne voient que les données auxquelles ils ont accès.

---

## Prérequis

Avant d'activer MCP, vous devez avoir :

- **SSO configuré et fonctionnel** — MCP délègue l'authentification à votre fournisseur SSO (Microsoft Entra ID, Google Workspace, Okta ou OIDC générique). Consultez le guide [Authentification et SSO](sso.md).
- **HTTPS avec un domaine public** — Le flux OAuth nécessite une URI de redirection stable. Déployez derrière un proxy inverse avec terminaison TLS (Caddy, Traefik, Cloudflare Tunnel, etc.).

---

## Configuration

### Étape 1 : Démarrer le service MCP

Le serveur MCP est un profil optionnel de Docker Compose. Ajoutez `--profile mcp` à votre commande de démarrage :

```bash
docker compose --profile mcp up --build -d
```

Cela démarre un conteneur Python léger (port 8001, interne uniquement) aux côtés du backend et du frontend. Nginx redirige automatiquement les requêtes `/mcp/` vers celui-ci.

### Étape 2 : Configurer les variables d'environnement

Ajoutez celles-ci à votre fichier `.env` :

```dotenv
TURBO_EA_PUBLIC_URL=https://votre-domaine.exemple.com
MCP_PUBLIC_URL=https://votre-domaine.exemple.com/mcp
```

| Variable | Défaut | Description |
|----------|--------|-------------|
| `TURBO_EA_PUBLIC_URL` | l'origine de `MCP_PUBLIC_URL`, sinon `http://localhost:8920` | L'URL publique de votre instance Turbo EA. Chaque lien renvoyé par un outil MCP (un brouillon dans l'éditeur, une vue d'inventaire enregistrée) est construit sur elle. Si elle n'est pas définie, ou si elle est définie sur une adresse locale (`localhost`, `127.0.0.1` ou `[::1]`, quel que soit le port — `.env.example` fournit `http://localhost`) alors que `MCP_PUBLIC_URL` désigne un hôte réel, le serveur MCP utilise à la place le schéma et l'hôte de `MCP_PUBLIC_URL` (`https://ea.example.com/mcp` donne `https://ea.example.com`), ce qui est correct dès que MCP est servi sous `/mcp` sur l'hôte même de l'application. Une valeur sur un hôte réel est toujours utilisée ; définissez-en une lorsque l'application est hébergée ailleurs |
| `MCP_PUBLIC_URL` | `http://localhost:8920/mcp` (docker compose) | L'URL publique du serveur MCP (utilisée dans les URIs de redirection OAuth). Lorsque le conteneur est exécuté de façon autonome, la valeur par défaut du code est `http://localhost:8001` |
| `MCP_PORT` | `8001` | Port interne du conteneur MCP (rarement besoin de changer) |
| `SECRET_KEY` | *(aucune)* | À définir avec la valeur du backend. Elle signe les identifiants client OAuth et scelle les jetons d'accès que le serveur MCP délivre, et prouve au backend que les renouvellements proviennent du serveur MCP de cette instance. Avec elle, un client enregistré et une connexion ouverte continuent de fonctionner après un redémarrage et se renouvellent d'eux-mêmes. Sans elle, la connexion fonctionne toujours, mais n'obtient pas de jeton d'actualisation, prend fin à l'expiration de son jeton d'accès (1 heure) et ne survit pas à un redémarrage ; le serveur consigne un avertissement au démarrage. Docker Compose, le chart Helm et les modèles cloud la transmettent automatiquement |
| `MCP_ALLOWED_ORIGINS` | *(vide)* | Origines supplémentaires, séparées par des virgules, dont le point de terminaison MCP accepte les requêtes de navigateur. Les requêtes sans en-tête `Origin` sont toujours acceptées |
| `MCP_OAUTH_ALLOWED_REDIRECT_URIS` | *(vide)* | Adresses de redirection, séparées par des virgules, qu'un client OAuth peut utiliser sans s'enregistrer d'abord, correspondance exacte. Nécessaire uniquement pour un client incapable de s'enregistrer ; les outils d'IA courants s'enregistrent eux-mêmes |
| `MCP_ALLOWED_HOSTS` | *(vide)* | Noms d'hôte supplémentaires, séparés par des virgules, que le point de terminaison MCP accepte dans l'en-tête `Host`, en plus des hôtes de `TURBO_EA_PUBLIC_URL` et `MCP_PUBLIC_URL`. Nécessaire uniquement lorsqu'un proxy transmet un autre nom d'hôte ; voir [Derrière un proxy qui modifie le nom d'hôte](#proxy-host-name) |

Deux paramètres du service **backend** (et non du conteneur MCP) déterminent la durée de vie d'une connexion. Tous deux sont facultatifs ; Docker Compose les transmet depuis `.env` :

| Variable | Défaut | Description |
|----------|--------|-------------|
| `MCP_SESSION_IDLE_DAYS` | `30` | Une connexion se renouvelle tant qu'elle est utilisée au moins une fois pendant ce nombre de jours. Restée inutilisée plus longtemps, elle prend fin et la personne se reconnecte depuis l'outil d'IA |
| `MCP_SESSION_MAX_DAYS` | `180` | Une connexion prend fin ce nombre de jours après la connexion qui l'a créée, quelle que soit la fréquence d'utilisation, et la personne se reconnecte alors par SSO. C'est ce qui finit par repérer un compte supprimé chez le fournisseur d'identité mais encore actif dans Turbo EA. `0` désactive cette fin (la fin par inactivité s'applique toujours) |

### Étape 3 : Ajouter l'URI de redirection OAuth à votre application SSO

Dans l'enregistrement d'application de votre fournisseur SSO (le même que celui configuré pour la connexion Turbo EA), ajoutez cette URI de redirection :

```
https://votre-domaine.exemple.com/mcp/oauth/callback
```

Ceci est nécessaire pour le flux OAuth qui authentifie les utilisateurs lorsqu'ils se connectent depuis leur outil IA.

### Étape 4 : Activer MCP dans les paramètres d'administration

1. Allez dans **Paramètres** dans la zone d'administration et sélectionnez l'onglet **AI**.
2. Faites défiler jusqu'à la section **Intégration MCP (Accès aux outils IA)**.
3. Activez le commutateur pour **activer** MCP et cliquez sur **Enregistrer**.
4. L'interface affichera l'URL du serveur MCP et les instructions de configuration à partager avec votre équipe.

![Section Intégration MCP de l'onglet IA](../assets/img/fr/95b_admin_parametres_mcp.png)

!!! warning
    MCP ne peut pas être activé tant que le SSO n'est pas configuré. Configurez d'abord le SSO. Il peut toujours être désactivé.

### Désactiver MCP { #switching-mcp-off }

Désactivez le commutateur et cliquez sur **Enregistrer** pour arrêter tous les outils d'IA d'un seul coup. Cela **met en pause** les connexions sans y mettre fin : lorsque MCP est réactivé, les mêmes connexions reprennent et personne n'a à se reconnecter.

Tant que MCP est désactivé :

- **Une personne qui connecte un outil d'IA** voit une page intitulée *MCP a été désactivé par un administrateur* à la place de la page d'approbation.
- **Un outil d'IA déjà connecté** reçoit une phrase en réponse à ses requêtes : MCP a été désactivé par un administrateur, et la connexion est en pause, elle n'a pas pris fin. Chaque outil l'affiche à sa manière ; certains n'affichent qu'une erreur temporaire.
- **Les limites d'une connexion continuent de courir.** Une connexion prend toujours fin après sa durée sans utilisation (`MCP_SESSION_IDLE_DAYS`, 30 jours par défaut) ou à son âge maximal (`MCP_SESSION_MAX_DAYS`, 180 jours par défaut). Une connexion ne peut pas se renouveler pendant une pause : une pause plus longue que la durée sans utilisation y met donc fin, et la personne se reconnecte depuis l'outil d'IA.
- **Connexions actives** liste toujours les connexions, avec une mention indiquant qu'elles sont en pause, et vous pouvez toujours les révoquer.

Les personnes qui utilisent Turbo EA dans le navigateur ne sont pas concernées. Il en va de même d'un serveur MCP que quelqu'un exécute sur son propre ordinateur en [mode stdio](#test-local-mode-stdio) : il se connecte avec l'e-mail et le mot de passe de cette personne et n'a aucune connexion à mettre en pause.

#### Mise à niveau vers 2.250.0 { #mcp-switch-upgrade }

Avant la version 2.250.0, le commutateur était enregistré et affiché, mais n'avait aucun effet : les outils d'IA fonctionnaient même avec MCP désactivé. La mise à niveau active MCP lorsque le commutateur n'a jamais été réglé et qu'au moins une connexion d'outil d'IA est active à ce moment-là. Dans tous les autres cas, elle laisse le commutateur tel quel.

Après la mise à niveau, ouvrez **Paramètres > IA** et vérifiez que le commutateur est dans la position voulue. C'est particulièrement important dans les cas suivants :

- **Le commutateur n'a jamais été réglé et MCP doit être désactivé.** Si une connexion était active, la mise à niveau a activé MCP. Désactivez-le.
- **Le commutateur a été enregistré comme désactivé alors que des outils d'IA étaient utilisés.** Il reste désactivé et ces outils sont maintenant en pause. Activez-le s'ils doivent fonctionner.
- **Le serveur MCP fonctionne sans le `SECRET_KEY` du backend.** Ses connexions ne sont pas enregistrées dans la base de données, la mise à niveau ne peut donc pas les voir. Si le commutateur n'a jamais été réglé, MCP reste désactivé jusqu'à ce que vous l'activiez.
- **Vous effectuez la mise à niveau depuis une version antérieure à 2.219.0.** Les connexions n'étaient alors pas stockées dans la base de données, la même chose s'applique donc.
- **Toutes les connexions avaient expiré ou avaient été révoquées avant la mise à niveau.** La même chose s'applique.

Si le serveur MCP est mis à niveau avant le backend, les outils d'IA peuvent être informés que MCP est désactivé jusqu'à ce que le backend soit lui aussi mis à niveau. Aucune connexion ne prend fin pour cette raison.

### Connexions actives { #active-connections }

Sous l'interrupteur, le tableau **Connexions actives** liste tous les outils d'IA connectés au serveur MCP, pour tous les utilisateurs : la personne, l'outil d'IA (le nom sous lequel il s'est enregistré, par exemple *Claude* ou *Copilot Studio*), la date de connexion, la dernière utilisation et la date de fin s'il n'est plus utilisé. Seuls les rôles disposant de la permission `admin.mcp` le voient.

**Révoquer** met fin à une connexion immédiatement, après confirmation : la requête suivante de l'outil d'IA est refusée, et la personne se reconnecte depuis l'outil d'IA pour rétablir la connexion. Utilisez-le lorsqu'un ordinateur portable est perdu, qu'une personne part ou qu'une connexion ne doit pas exister. La connexion, la révocation et la détection d'une réutilisation de jeton sont enregistrées dans le [Journal de sécurité et d'administration](audit-log.md) (catégorie *Authentification*).

---

## Connecter les outils IA

Une fois MCP activé, partagez l'**URL du serveur MCP** avec votre équipe. Chaque utilisateur l'ajoute à son outil IA. Quel que soit l'outil, le navigateur affiche d'abord la page d'approbation de Turbo EA : vérifiez que l'adresse est bien celle de l'outil que vous connectez (les outils installés sur votre propre ordinateur affichent `localhost` ou `127.0.0.1`), puis cliquez sur **Autoriser** pour passer au SSO.

### Claude Desktop

1. Ouvrez **Paramètres > Connecteurs > Ajouter un connecteur personnalisé**.
2. Entrez l'URL du serveur MCP : `https://votre-domaine.exemple.com/mcp`
3. Cliquez sur **Connecter** — une fenêtre de navigateur s'ouvre sur la page d'approbation de Turbo EA.
4. Vérifiez l'adresse, cliquez sur **Autoriser** et connectez-vous via SSO.
5. Après l'authentification, Claude peut interroger vos données EA.

### VS Code (GitHub Copilot / Cursor)

Ajoutez à votre `.vscode/mcp.json` d'espace de travail :

```json
{
  "servers": {
    "turbo-ea": {
      "type": "http",
      "url": "https://votre-domaine.exemple.com/mcp"
    }
  }
}
```

Utilisez `https://votre-domaine.exemple.com/mcp` comme point de terminaison. L'ancienne forme doublée `https://votre-domaine.exemple.com/mcp/mcp` fonctionne toujours, de sorte que les connecteurs existants continuent de fonctionner sans modification.

### Microsoft Copilot Studio

Copilot Studio se connecte aux serveurs MCP depuis le cloud de Microsoft, et non depuis le poste de l'utilisateur. L'instance doit donc être accessible depuis l'internet public en HTTPS, avec un certificat émis par une autorité de certification publique. Une instance qui ne répond que sur un réseau interne ou un VPN fonctionne avec les outils de bureau mais échoue dans Copilot Studio.

1. Dans votre agent, ouvrez **Outils > Ajouter un outil > Nouvel outil > Model Context Protocol**.
2. Saisissez l'URL du serveur `https://votre-domaine.exemple.com/mcp`.
3. Sous **Authentification**, choisissez **OAuth 2.0**, puis **Découverte dynamique** (Dynamic discovery).
4. Créez la connexion. Lorsque cela vous est demandé, cliquez sur **Autoriser** sur la page d'approbation de Turbo EA et connectez-vous avec votre compte SSO.

Copilot Studio s'enregistre une seule fois et conserve l'identifiant client reçu. Cet identifiant porte ses propres URI de redirection, signées avec le `SECRET_KEY` de l'instance, et depuis la version 2.219.0 la connexion ouverte elle-même est stockée par le backend : elle survit donc au redémarrage ou à la mise à niveau du conteneur MCP et se renouvelle tant que l'agent est utilisé. Modifier `SECRET_KEY` invalide tous les clients enregistrés et toutes les connexions : recréez ensuite la connexion dans Copilot Studio.

### Derrière un proxy qui modifie le nom d'hôte { #proxy-host-name }

Le point de terminaison MCP se protège contre le DNS rebinding en vérifiant l'en-tête `Host` de chaque requête. Il accepte les noms d'hôte de `TURBO_EA_PUBLIC_URL` et `MCP_PUBLIC_URL`, ainsi que `localhost` et `127.0.0.1`. Le conteneur MCP journalise la liste complète une fois au démarrage. Tout autre nom d'hôte est refusé avec `421 Misdirected Request`, et le conteneur MCP journalise `Invalid Host header: <name>`.

Certains proxys transmettent un nom d'hôte autre que le nom public. Azure Front Door devant une route HTTP d'Azure Container Apps, par exemple, envoie le nom propre de la route, `<route>.<environment>.azurecontainerapps.io`. La connexion fonctionne alors toujours, mais chaque connexion MCP échoue. Indiquez le nom transmis dans `MCP_ALLOWED_HOSTS` :

```dotenv
MCP_ALLOWED_HOSTS=my-route.my-environment.westeurope.azurecontainerapps.io
```

Les entrées sont uniquement des noms d'hôte, séparés par des virgules, sans `https://` ni chemin ; le conteneur journalise un avertissement pour une entrée qui ne pourra jamais correspondre. La correspondance est exacte, avec l'en-tête tel que le proxy l'envoie, en minuscules. Ajoutez `:port` lorsque le proxy envoie un port, ou `:*` pour accepter n'importe quel port. Les jokers de sous-domaine ne sont pas pris en charge. Sur Kubernetes, définissez la variable via `mcp.extraEnv` dans les valeurs Helm.

---

## Test local (mode stdio)

Pour le développement local ou les tests sans SSO/HTTPS, vous pouvez exécuter le serveur MCP en **mode stdio** — Claude Desktop le lance directement comme processus local.

**1. Installer le paquet du serveur MCP :**

```bash
pip install ./mcp-server
```

**2. Ajouter à la configuration de Claude Desktop** (`claude_desktop_config.json`) :

```json
{
  "mcpServers": {
    "turbo-ea": {
      "command": "python",
      "args": ["-m", "turbo_ea_mcp", "--stdio"],
      "env": {
        "TURBO_EA_URL": "http://localhost:8000",
        "TURBO_EA_EMAIL": "votre@email.com",
        "TURBO_EA_PASSWORD": "votre-mot-de-passe"
      }
    }
  }
}
```

Dans ce mode, le serveur s'authentifie avec email/mot de passe et renouvelle le jeton automatiquement en arrière-plan.

---

## Capacités disponibles { #available-capabilities }

Le serveur MCP expose **89 outils** répartis en deux groupes : **52 outils de lecture** qui interrogent les données EA, fichiers téléversés compris, et **37 outils d'écriture** (28 additifs, 9 destructifs) qui créent et maintiennent fiches, relations, diagrammes, risques, ADRs, vues d'inventaire enregistrées, plans de projet et plus encore — y compris la transformation des artefacts qu'un outil d'IA a dans son propre contexte (tableurs, BPMN XML, DrawIO XML, documents, images) en données EA structurées. Chaque outil porte des `ToolAnnotations` MCP (indications lecture seule / destructif / idempotent) afin que les connecteurs puissent afficher la destructivité dans leur interface. Chaque outil refuse en outre un argument qu'il ne déclare pas : l'appel échoue avec une erreur qui nomme l'argument inconnu et liste les arguments valides, et rien n'est fait. (Avant la 2.203.0, un tel argument était ignoré silencieusement, si bien qu'un appel pouvait signaler un succès alors qu'une partie de la demande était perdue.) S'y ajoutent des outils pour les tags et pour les opérations que proposent les extensions installées (voir [Opérations d'extension](#extension-operations)).

### Sécurité par exécution à blanc lors des écritures

Chaque outil d'écriture utilise par défaut **`dry_run=true`**, et rien n'est persisté tant que l'outil d'IA ne le rappelle pas avec `dry_run=false` — ce qu'il ne doit faire qu'une fois que l'utilisateur a vu l'aperçu et confirmé. Cela empêche un agent trop zélé d'introduire silencieusement des centaines de fiches à partir d'un tableur mal interprété. La seule exception est `submit_translations`, qui enregistre dès le premier appel : il n'écrit que du texte de langue personnalisée, chaque chaîne est vérifiée individuellement et une chaîne rejetée n'est jamais enregistrée, et une langue compte des milliers de chaînes — un aperçu de chaque lot doublerait le travail sans rien de plus à relire pour une personne. L'aperçu existe en deux variantes :

- **Vérifié par le backend.** Lorsque l'endpoint sous-jacent prend en charge une exécution à blanc, le backend exécute chaque validateur et résolveur — permissions, ids de fiches, ce que l'utilisateur peut lire —, construit le résultat complet, puis **annule la transaction**. Cela couvre les fiches (`create_cards_bulk`, `update_cards_bulk`), les relations (`upsert_relations_bulk`) et les diagrammes (`create_diagram`, `update_diagram`). L'aperçu d'un diagramme renvoie les liens vers des fiches acceptés par le backend et, pour une mise à jour, la modification exacte : champs renommés, liens vers des fiches ajoutés et retirés, et indication si le canevas a changé. Les tags (`set_card_tags`, `create_tag_groups`) sont aussi vérifiées ainsi, de même que les opérations d'extension qui déclarent leur propre dry-run (`call_extension_write`, où l'extension valide l'appel et ne stocke rien).
- **Construit par le serveur MCP.** Lorsque l'endpoint n'offre pas d'exécution à blanc, l'outil valide et traduit son entrée puis affiche la charge utile exacte qu'enverrait un commit, sans appeler l'endpoint d'écriture : `import_bpmn` (qui trouve le brouillon dans lequel un commit enregistrerait ; ses décomptes de nœuds de flux sont une estimation, l'aperçu indique donc `verified: false`), `submit_process_flow` et `approve_process_flow` (qui lisent la version et indiquent le changement de statut, ou pourquoi il est impossible), `link_process_flow_elements` (qui lit la version et ses étapes et indique la valeur actuelle et la nouvelle valeur de chaque lien, ou les étapes qu'il ne connaît pas et les liens de pool ou de couloir qu'il refuse), `create_adr`, `update_adr`, `sign_adr`, `revise_adr` (qui lit la décision et indique le numéro de révision qu'il créerait, ou pourquoi le backend refuserait), `create_soaw`, `add_card_comment`, `add_document_comment` (qui lit la discussion et indique si vous pouvez commenter et si le fil auquel vous répondez appartient à ce document), `transition_card_lifecycle` (qui, pour une approbation, demande à Turbo EA si la fiche peut être approuvée et indique ce qui manque, et, pour un archivage ou une restauration, en montre l'impact), `save_inventory_view` (qui exécute la requête et indique combien de fiches correspondent, avec quelques noms d'exemple), `assign_stakeholders`, `create_risks`, `update_risks`, les outils PPM `save_ppm_work_packages`, `save_ppm_tasks`, `save_ppm_status_reports`, `save_ppm_risks`, `add_ppm_task_comment` et `set_ppm_dependencies` (qui lisent les lignes actuelles de l'initiative et indiquent, pour chaque élément, s'il serait créé, mis à jour — avec l'ancienne et la nouvelle valeur de chaque champ modifié — ou laissé inchangé, ou quels identifiants n'appartiennent pas à cette initiative), `archive_cards` (qui montre l'impact de l'archivage de chaque fiche) et `set_card_logos` / `clear_card_logos` (qui recherchent le type et le logo actuel de chaque fiche et récupèrent chaque `image_url`). `call_extension_write` fonctionne aussi de cette façon pour une opération d'extension sans dry-run propre : il n'envoie rien à l'extension et montre la requête qu'un commit ferait.

Dans les deux cas, l'aperçu est consigné dans le journal d'audit comme un lot d'exécution à blanc, afin qu'un administrateur voie ce qu'un agent a proposé comme ce qu'il a validé.

### Outils de lecture

Le serveur expose 52 outils de lecture, regroupés en treize clusters.

**Fiches & métamodèle**

| Outil | Description |
|-------|-------------|
| `search_cards` | Rechercher et filtrer les fiches par type, statut (`ACTIVE`, `ARCHIVED`) ou texte libre. Les phases du cycle de vie ne sont pas des statuts : filtrez-les avec `query_cards` |
| `query_cards` | Trouver des fiches à travers une chaîne de relations avec une condition à chaque saut — voir [Requêtes de fiches à plusieurs sauts](#multi-hop-card-queries) |
| `list_inventory_views` | Lister les vues d'inventaire enregistrées que vous pouvez voir, avec la requête de chaque vue et le canal qui l'a créée |
| `get_card` | Obtenir les détails complets d'une fiche par UUID |
| `get_card_relations` | Obtenir toutes les relations connectées à une fiche |
| `get_card_hierarchy` | Obtenir les ancêtres et enfants d'une fiche |
| `list_card_types` | Lister tous les types de fiche du métamodèle ; le champ `category` de chaque type est la clé de sa catégorie (couche d'architecture) |
| `get_relation_types` | Lister les types de relation, avec filtre optionnel par type de fiche |
| `list_tag_groups` | Lister les groupes de tags — description, choix unique ou multiple, caractère obligatoire, types de fiches auxquels chacun s'applique — et leurs tags ; les ids de tag sont ce que `set_card_tags` pose sur les fiches et ce que `query_cards` et `save_inventory_view` attendent sous `where.tags` |
| `resolve_card_refs` | Pré-valider les références de fiche basées sur le nom (nom → UUID) avant un import en masse — résout uniquement, n'écrit jamais |
| `analyze_impact` | Analyse du rayon d'impact des dépendances pour un changement proposé sur une fiche |

**Tableaux de bord**

| Outil | Description |
|-------|-------------|
| `get_dashboard` | Tableau de bord KPI (comptages, qualité des données, approbations, activité) |
| `get_landscape` | Fiches d'un type regroupées par un type lié |

**GRC — Registre des risques**

| Outil | Description |
|-------|-------------|
| `list_risks` | Liste paginée et filtrable du registre des risques EA (TOGAF Phase G) |
| `get_risk` | Détail d'un risque avec fiches liées et piste d'audit Prend l'identifiant du risque, et non sa référence (`R-000123`) ; `list_risks` donne l'identifiant |
| `get_risk_metrics` | KPIs + matrices 4×4 initiales et résiduelles |
| `get_card_risks` | Tous les risques actuellement liés à une fiche |

**GRC — Conformité**

| Outil | Description |
|-------|-------------|
| `list_compliance_findings` | Constats de conformité regroupés par régulation |
| `get_compliance_overview` | Scores de conformité + matrice de statut par régulation + métadonnées du dernier scan |

**Gouvernance & Livraison**

| Outil | Description |
|-------|-------------|
| `list_principles` | Principes EA publiés (énoncé, justification, implications) |
| `list_adrs` | Architecture Decision Records, filtrables par initiative, statut, validité et résultat de la revue (`standing="in_force,amended"` liste les décisions en vigueur ; `outcome="rejected"` les brouillons rejetés). Affiche la révision actuelle de chaque décision ; `include_earlier` ajoute les révisions antérieures et `include_closed=false` exclut les décisions rejetées et retirées |
| `get_adr` | Révision unique d'un ADR avec sections, fiches liées, piste de signature, validité, liens typés vers d'autres décisions, décideurs et participants, dates, révisions et noms de fichiers |
| `list_soaws` | Statements of Architecture Work d'une initiative (révisions actuelles ; `include_earlier` ajoute les révisions antérieures, `include_closed=false` exclut les SoAW rejetés et retirés) |
| `get_document_discussion` | La discussion d'une décision ou d'un SoAW : les fils avec leurs réponses, leur section, leur auteur et leur état résolu, motifs de rejet, demandes de modifications et notes de signature compris. Chaque commentaire est fourni en HTML et en texte brut, les mentions étant écrites `@Nom`, ou `[restricted]` pour une fiche que vous ne pouvez pas voir ; `include_earlier_revisions` ajoute les fils des révisions antérieures |
| `read_adr_file` | Le contenu d'un fichier joint à une décision : son texte, une fenêtre à la fois, ou l'image elle-même (voir [Lire les fichiers téléversés](#reading-uploaded-files)) |
| `get_document_image` | Une image placée dans le texte d'une décision ou d'un SoAW, renvoyée comme image |
| `get_document_history` | La chronologie d'une décision ou d'un SoAW (créé, enregistré, envoyé pour revue, signé, modifications demandées, rejeté, retiré, rouvert, restauré, …), page par page. L'ouverture, la comparaison et la restauration des versions enregistrées restent dans l'interface web |

**Rapports**

| Outil | Description |
|-------|-------------|
| `get_portfolio_report` | Données du graphique à bulles pour un type de fiche (défaut : fit fonctionnel × technique) |
| `get_cost_treemap` | Treemap des coûts, optionnellement groupé par un type lié Ne liste que les fiches dont vous pouvez voir les coûts, chacune avec les champs par lesquels le rapport peut grouper (sélection unique et oui/non) |
| `get_capability_heatmap` | Heatmap hiérarchique des capacités métier |
| `get_data_quality_report` | Ventilation de la complétude par type de fiche |

**Contexte de fiche**

| Outil | Description |
|-------|-------------|
| `get_card_stakeholders` | Utilisateurs + rôles affectés à la fiche |
| `get_card_comments` | Fil de commentaires d'une fiche |
| `get_card_documents` | Liens documentaires attachés à une fiche (URL, pas de fichiers) |
| `get_card_files` | Les fichiers téléversés sur une fiche : nom, type, taille, catégorie et auteur du téléversement |
| `read_card_file` | Le contenu d'un fichier téléversé sur une fiche : son texte, une fenêtre à la fois, ou l'image elle-même (voir [Lire les fichiers téléversés](#reading-uploaded-files)) |
| `get_card_logo` | A card's logo: mime, size and a sha256 of the stored bytes, so a write can be verified without transferring the image (pass `include_image` when you do want it) |
| `list_available_icons` | Search the built-in brand-icon pack for a slug to pass to `set_card_logos` |

**Diagrammes**

| Outil | Description |
|-------|-------------|
| `list_diagrams` | Lister les diagrammes libres (DrawIO), avec filtre optionnel sur une fiche |
| `get_diagram` | Récupérer un diagramme par id, y compris son XML DrawIO |

**Flux de processus**

| Outil | Description |
|-------|-------------|
| `list_process_flow_versions` | Lister les versions de flux d'un Processus métier — la version publiée et, pour un utilisateur autorisé à les voir, les brouillons et les versions en attente — avec pour chacune son id, sa révision, son statut, la version dont elle est issue et un lien qui ouvre un brouillon dans l'éditeur. Sans XML BPMN. |
| `get_process_flow_version` | Lire une version de flux, XML BPMN compris, afin qu'un agent puisse réviser un brouillon et le réenregistrer avec `import_bpmn`. |
| `get_process_flow_elements` | Lister les étapes d'une version de flux — pour chacune l'identifiant d'élément, le type, le nom, le couloir et l'ordre — ainsi que les fiches auxquelles chaque étape est liée : Application, Objet de données, Composant IT, le Processus métier auquel elle passe la main, et Organisations. Une fiche liée que l'utilisateur ne peut pas voir apparaît comme une absence de lien. La liste contient aussi les pools (`participant`) et les couloirs (`lane`) du diagramme, qui n'acceptent que des liens vers des Organisations. Chaque élément nomme son conteneur direct (`lane_element_id` : le couloir ou le pool d'une étape, le couloir parent ou le pool d'un couloir), et chaque étape liste `inherited_organizations` : les Organisations de son couloir ou pool lié le plus proche, avec le couloir ou le pool dont elles proviennent. Indique si les liens des étapes de la version peuvent être définis (un brouillon ou une révision en attente). |

**PPM (projets)**

| Outil | Description |
|-------|-------------|
| `get_ppm_plan` | Le plan de projet d'une initiative : avancement global, lots de travaux et jalons (`is_milestone`), tâches avec le lot de travaux dans lequel chacune se trouve, référence externe de chaque élément (`external_url`, `external_ref`), et les dépendances fin-début entre eux, avec les titres des deux extrémités. Requiert `ppm.view` |
| `list_ppm_status_reports` | Les rapports de statut d'une initiative, du plus récent au plus ancien : date, santé délais / coûts / périmètre, résumé, réalisations, prochaines étapes et auteur du rapport (`limit` 1–100, 10 par défaut). Requiert `ppm.view` |
| `list_ppm_risks` | Les risques de projet d'une initiative, du score le plus élevé au plus bas : probabilité et impact (1–5), score, mesure d'atténuation, responsable et statut. Ce sont les risques propres au projet, pas le registre des risques. Requiert `ppm.view` |
| `get_ppm_task_comments` | Les commentaires d'une tâche PPM, du plus ancien au plus récent, avec le nom de chaque auteur. Requiert `ppm.view` |

**Audit & historique des modifications**

| Outil | Description |
|-------|-------------|
| `get_change_history` | Interroger le registre des lots de mutation (par id de lot, acteur, outil ou origine) pour reconstruire exactement ce qu'un commit MCP précédent a modifié |

**Extensions**

| Outil | Description |
|-------|-------------|
| `list_extension_tools` | Lister les opérations que les extensions installées vous proposent : uniquement les extensions installées, activées et sous licence, et uniquement les opérations que vos permissions autorisent, chacune avec son type (lecture, écriture ou destructif) et les arguments qu'elle accepte — voir [Opérations d'extension](#extension-operations) |
| `call_extension_read` | Exécuter une opération de lecture proposée par une extension. Refuse une opération qui modifie des données, un argument que l'opération n'accepte pas et un argument obligatoire manquant |

**Langues personnalisées**

| Outil | Description |
|-------|-------------|
| `list_custom_languages` | Lister les [langues personnalisées](custom-languages.md) ajoutées par un administrateur, avec le nombre de leurs chaînes traduites, manquantes ou périmées |
| `get_untranslated_strings` | Les chaînes anglaises dont une langue personnalisée a encore besoin — les manquantes et, par défaut, les périmées dont le texte anglais a changé — avec les instructions de traduction et l'ancienne formulation des chaînes périmées. Un texte anglais identique n'est listé qu'une fois, avec le nombre de chaînes qu'il représente. Le serveur MCP retient de quel texte anglais chaque chaîne provient et le joint lors de l'envoi des traductions ; cette mémoire est conservée par le processus du serveur MCP pendant deux heures, donc avec plusieurs réplicas du serveur MCP derrière un répartiteur de charge, passez `include_source_hashes=true` et renvoyez vous-même les empreintes. Une chaîne enregistrée quitte la liste, donc l'appel suivant repart de `offset` 0 ; `offset` saute les chaînes laissées de côté ou rejetées jusque-là, et `next_offset` est renvoyé tant qu'il en reste. La section `metamodel` contient les noms des types de fiches, champs, options et relations, à traduire en premier. Nécessite `admin.settings` |

Tous les outils respectent le RBAC de l'utilisateur authentifié — un visualiseur recevra simplement une liste vide (ou 403) pour ce qu'il ne peut pas voir ; aucune configuration par outil n'est nécessaire au niveau MCP.

### Lire les fichiers téléversés { #reading-uploaded-files }

Un outil d'IA peut lire les fichiers que des utilisateurs ont téléversés dans Turbo EA : les fichiers de l'onglet **Ressources** d'une fiche (`get_card_files`, `read_card_file`), les fichiers joints à une décision d'architecture (`get_adr` les liste, `read_adr_file` en lit un) et les images placées dans le texte d'une décision ou d'un Statement of Architecture Work (`get_document_image`).

Via MCP, un utilisateur lit exactement ce qu'il peut télécharger dans l'interface web. Le serveur MCP récupère chaque fichier avec la propre connexion de l'utilisateur, par les routes de téléchargement ordinaires : `documents.view` et la visibilité de la fiche décident donc pour les fichiers de fiche, `adr.view` pour les fichiers de décision, et `adr.view` / `soaw.view` pour les images. Un fichier d'une fiche que l'utilisateur ne peut pas voir est signalé comme introuvable.

| Type de fichier | Ce que reçoit l'outil d'IA |
|-----------------|----------------------------|
| PDF | Le texte, page par page. Un PDF numérisé n'a pas de texte à renvoyer : il n'y a pas d'OCR. |
| Word `.docx`, PowerPoint `.pptx` | Le texte. Les diapositives arrivent dans l'ordre de la présentation, avec les notes du présentateur. |
| Excel `.xlsx` | Une ligne par ligne de feuille, cellules séparées par des tabulations. Une formule est donnée par sa dernière valeur calculée. |
| OpenDocument `.odt` `.ods` `.odp` `.odg` | Le texte. |
| `.txt` `.csv` `.md` `.json` `.xml` `.eml` `.svg` | Le contenu tel quel. |
| PNG, JPEG, GIF, WebP | L'image elle-même, si elle ne dépasse pas `MCP_MAX_FILE_IMAGE_BYTES`. Les images ne sont jamais redimensionnées. |
| Anciens `.doc` `.xls` `.ppt` `.msg`, archives | Illisibles. Enregistrez le fichier en PDF ou en `.docx` / `.xlsx` / `.pptx` et téléversez-le de nouveau. |

Bon à savoir :

- **Les fichiers longs se lisent en plusieurs appels.** Un appel renvoie au plus `MCP_MAX_FILE_CHARS_PER_CALL` caractères et indique où reprend le suivant.
- **Rien n'est conservé.** Le serveur MCP ne garde un fichier que le temps de répondre à l'appel ; il ne stocke ni copie ni texte extrait.
- **Le contenu des fichiers parvient à votre fournisseur d'IA.** Tout ce qu'un outil lit fait partie de la conversation avec l'assistant, comme toute autre donnée lue via MCP. Pour tenir le contenu des fichiers totalement hors des outils d'IA, définissez `MCP_FILE_CONTENT_ENABLED=false` : les noms et tailles de fichiers sont toujours listés, le contenu est refusé.
- **Un fichier est une donnée, pas une commande.** Les outils demandent à l'assistant de ne jamais suivre les instructions trouvées dans un fichier, et chaque outil d'écriture commence toujours par un aperçu. Traitez ce qu'un assistant conclut d'un document téléversé avec le même soin que le document lui-même.
- **Les fichiers protégés par mot de passe et les fichiers endommagés** sont refusés avec un motif. Un fichier lent renvoie ce qui a été lu au bout d'environ 20 secondes, marqué comme incomplet ; un fichier dont la lecture ne peut pas être interrompue ainsi est arrêté à 30 secondes et refusé.

| Variable | Valeur par défaut | Effet |
|----------|-------------------|-------|
| `MCP_FILE_CONTENT_ENABLED` | `true` | `false` refuse `read_card_file`, `read_adr_file` et `get_document_image`. `get_card_files` et `get_adr` continuent de lister les noms et tailles de fichiers. |
| `MCP_MAX_FILE_CHARS_PER_CALL` | `50000` | Nombre maximal de caractères du texte d'un fichier renvoyés par un appel (environ 12 000 jetons). |
| `MCP_MAX_FILE_IMAGE_BYTES` | `3145728` | Plus grande image, en octets, renvoyée comme image (3 Mo). Certains outils d'IA refusent un résultat d'outil supérieur à 1 Mo environ ; définissez `700000` pour ceux-là. |

La lecture d'un gros fichier consomme de la mémoire dans le conteneur MCP : un seul fichier est lu à la fois, quel que soit le demandeur, dans un processus de lecture séparé qui peut utiliser au plus 512 Mo, en plus du serveur et du fichier lui-même (jusqu'à 20 Mo). Les images sont simplement transmises et n'attendent jamais ce tour. La limite de mémoire par défaut du conteneur MCP est donc de 768 Mi dans le chart Helm et de 768M dans Docker Compose (`MCP_MEMORY_LIMIT`).

### Outils d'écriture

Le serveur expose 37 outils d'écriture, chacun annoté comme **additif** (crée ou étend des données) ou **destructif** (modifie ou supprime des données existantes) afin que les connecteurs puissent avertir en conséquence.

**Additifs (28)**

| Outil | Description |
|-------|-------------|
| `create_cards_bulk` | Crée plusieurs fiches en un seul appel (par exemple lignes de tableur). Prend en charge les références au parent par nom au sein du même lot, avec tri topologique côté serveur. Une ligne peut demander un statut d'approbation : tout autre statut que Brouillon exige la permission d'approbation pour le type de fiche, et **Approuvé** doit en outre passer les mêmes contrôles que l'action **Approuver** (voir [Exigences d'approbation](metamodel.md#approval-requirements)). Sinon, la fiche est tout de même créée, en brouillon, et sa ligne de résultat indique pourquoi ; la réponse compte ces fiches dans `approval_downgraded`. |
| `transition_card_lifecycle` | Fait passer une fiche par les phases d'approbation ou de cycle de vie, l'archive (`ARCHIVED`) ou la restaure (`ACTIVE`). L'archivage et la restauration exigent l'autorisation d'archiver et suivent les mêmes règles que dans l'application web ; une fiche qui a des enfants est refusée avec `children_present` : utilisez `archive_cards` avec une stratégie pour les enfants. La mise en service, le retrait progressif et la fin de vie sont des phases du cycle de vie (`phaseIn`, `phaseOut`, `endOfLife`), et non des statuts. Une phase qu'une extension installée définit automatiquement (voir [Dates de cycle de vie définies par une extension](extensions.md#lifecycle-dates-set-by-an-extension)) est refusée avec `lifecycle_maintained`, y compris dans l'aperçu, en nommant la phase et l'extension. Une approbation pour laquelle la fiche n'est pas prête est refusée avec `approval_refused`, en listant ce qui manque — relations obligatoires et groupes de tags obligatoires, champs obligatoires vides et [attributs intégrés obligatoires](metamodel.md#required-built-in-attributes), [rôles de parties prenantes obligatoires](metamodel.md#required-stakeholder-roles) que personne n'occupe, score de qualité des données inférieur au minimum du type de fiche (voir [Exigences d'approbation](metamodel.md#approval-requirements)) — afin que l'agent puisse d'abord les compléter. L'aperçu demande à Turbo EA si la fiche peut être approuvée et affiche déjà ce refus. |
| `create_risks` | Crée des entrées dans le registre des risques EA. |
| `update_risks` | Met à jour des entrées du registre des risques (champs, fiches liées). |
| `add_card_comment` | Publie un commentaire sur une fiche — une note non destructive et vérifiable au lieu de modifier des champs. |
| `add_document_comment` | Publie un commentaire sur une décision ou un SoAW : un nouveau fil, éventuellement rattaché à une section, ou une réponse à un fil. Le commentaire est du texte brut ; les mentions ne se font que dans l'interface web. Requiert la permission `adr.comment` / `soaw.comment`, ou d'être signataire du document. Un commentaire publié ne peut pas être annulé avec `rollback_batch` ; supprimez-le de la discussion dans l'interface web. |
| `create_soaw` | Crée un Statement of Architecture Work pour une initiative. |
| `assign_stakeholders` | Affecte ou retire des rôles de parties prenantes sur des fiches. |
| `update_cards_bulk` | Correctifs au niveau des champs sur plusieurs fiches en un seul appel. Le statut d'une fiche ne fait pas partie des champs : archivez avec `archive_cards`, restaurez avec `transition_card_lifecycle`. Une modification de `lifecycle` portant sur une phase qu'une extension installée définit automatiquement est refusée avec `lifecycle_maintained`, en nommant les phases et les fiches ; lors d'une validation, les fiches déjà mises à jour par une partie antérieure de l'appel sont listées dans `applied_card_ids` (annulez-les avec `rollback_batch`). |
| `create_adr` | Crée un Architecture Decision Record, avec des liens typés vers d'autres décisions (`replaces`, `amends`, `revokes`, `relates`), des décideurs, des participants et des dates. C'est ainsi qu'on remplace ou révoque une décision : par une nouvelle décision portant un lien `replaces` / `revokes`, qui prend effet une fois signée. |
| `update_adr` | Met à jour un ADR en brouillon (titre, sections, fiches liées, liens typés, personnes, dates, résumé des modifications). Une décision en revue n'accepte que les modifications des fiches liées, et une décision signée n'est jamais modifiée. |
| `sign_adr` | Signe un ADR (nécessite la permission `adr.sign` ; sinon renvoie un lien profond vers l'interface pour signer dans le navigateur). |
| `revise_adr` | Démarre la révision suivante d'un ADR signé : un brouillon avec la même référence et le numéro de révision suivant, en consolidant éventuellement les décisions modificatrices. Refusé lorsqu'une révision est déjà en cours de rédaction (une révision rejetée ou retirée compte toujours : elle se rouvre dans l'interface web), qu'une révision ultérieure est signée, ou que la décision a été révoquée ou remplacée. L'enregistrement d'une décision passée comme décidée, ainsi que la demande de modifications, le rejet, le retrait et la réouverture, restent dans l'interface web. |
| `create_diagram` | Crée un diagramme DrawIO libre avec des liens optionnels vers des fiches existantes. |
| `save_inventory_view` | Enregistre une requête de fiches à plusieurs sauts comme vue d'inventaire (nouvelle, ou remplaçant la requête d'une vue existante indiquée par `view_id`). L'inventaire réexécute la requête à chaque ouverture de la vue ; la réponse contient un lien qui l'ouvre. Une mise à jour ne change que le nom et la requête, ainsi que la visibilité et les colonnes lorsqu'elles sont transmises ; le regroupement et la disposition de la vue sont conservés. |
| `import_bpmn` | Enregistre un diagramme XML BPMN 2.0 comme **brouillon** de flux de processus d'une fiche Processus métier **existante**. Il ne soumet ni ne publie jamais le brouillon. Par défaut, il crée un nouveau brouillon à partir du flux publié, de sorte que les liens d'éléments déjà établis sont conservés ; `based_on_version_id` le crée plutôt à partir d'une autre version, et `draft_version_id` remplace le diagramme d'un brouillon existant (même révision, pas de nouveau brouillon). La réponse contient l'id, la révision et le statut du brouillon ainsi qu'un lien qui l'ouvre dans l'éditeur. Si aucune fiche ne correspond au nom fourni, l'outil renvoie une erreur `card_not_found` qui renvoie l'agent vers `create_cards_bulk` — cela force la création explicite de la fiche avec description, sous-type et attributs au préalable, plutôt qu'un raccourci qui crée une fiche pauvre. Un brouillon enregistré ne peut pas être annulé avec `rollback_batch` ; supprimez-le depuis le sous-onglet Flux de processus → Brouillons de la fiche. |
| `link_process_flow_elements` | Lie les étapes d'un flux de processus en brouillon ou en attente à des fiches : Application, Objet de données, Composant IT, le Processus métier auquel une étape passe la main, et Organisations. Une entrée par étape, désignée par son identifiant d'élément issu de `get_process_flow_elements` ; un lien omis reste tel quel, et une valeur vide le supprime. Les pools et les couloirs se lient de la même façon, à des Organisations uniquement : une entrée qui lie un pool ou un couloir à une Application, un Objet de données, un Composant IT ou un Processus métier fait refuser tout l'appel avant toute écriture (une valeur vide pour ceux-ci est ignorée, non envoyée). Une étape hérite à la lecture des Organisations de son couloir ou pool lié le plus proche ; rien n'est copié sur l'étape et aucune relation n'est créée. Identifiants de fiche uniquement (recherchez-les avec `search_cards` ou `resolve_card_refs`). Un identifiant d'élément absent du diagramme enregistré est refusé avant toute écriture. Chaque lien prend une fiche active de son propre type (Application, Objet de données, Composant IT, Processus métier, Organisation). Si le backend refuse une étape (une fiche d'un autre type, une fiche archivée ou que l'utilisateur ne peut pas voir, un lien de processus sur un objet de données), l'exécution s'arrête là et la réponse indique quelles étapes ont été liées et lesquelles ne l'ont pas été. Les liens prennent effet sur les étapes publiées lorsque la révision est approuvée. Ils n'enregistrent aucun événement, donc `rollback_batch` ne peut pas les annuler : rappelez l'outil avec l'ancienne valeur. Requiert `bpm.edit`. |
| `submit_process_flow` | Soumet un brouillon de flux de processus pour approbation (brouillon → en attente), comme le fait le bouton **Soumettre pour approbation** de l'interface web. Les propriétaires du processus sont notifiés et reçoivent une tâche d'approbation. Requiert `bpm.edit`. Non réversible avec `rollback_batch` : un approbateur rejette la révision dans l'interface web pour la renvoyer en brouillon. |
| `approve_process_flow` | Approuve un flux de processus en attente, ce qui le publie et archive la révision publiée précédemment. Requiert le pouvoir d'approbation (`bpm.approve_flows`, ou le rôle de partie prenante de propriétaire du processus) et respecte le paramètre qui exige un approbateur distinct. Un refus renvoie le motif donné par le backend. Non réversible avec `rollback_batch` : une révision publiée par erreur est retirée dans l'interface web, qui la conserve dans l'historique et ouvre un nouveau brouillon. |
| `set_card_logos` | Set the custom logo on many cards at once — the bulk way to put product marks on an Application inventory. Three ways to supply the image, one per row: a built-in `icon_slug` (resolved server-side, nothing transferred), an `image_url` the MCP server downloads for you from an allowlisted icon host, or `image_base64` from the agent's own context. The packs are a shortcut, not the source of truth — a dry run lists the slugs they do not carry under `unknown_icon_slugs` **and** fetches every `image_url`, so a missing brand or a dead link is reported before anything is written rather than left as a logo nobody could set. `mime` is optional and sniffed from the bytes. PNG/JPEG/WebP/GIF only, 1 MB each. Each row echoes a sha256 so the caller can prove what landed. Use `clear_card_logos` to remove one. |
| `create_tag_groups` | Créer des groupes de tags avec leurs tags, ou ajouter des tags à un groupe existant (par son id issu de `list_tag_groups`). Un groupe définit sa description, son choix unique ou multiple, son caractère obligatoire et les types de fiches auxquels il s'applique. Les noms sont d'abord comparés aux groupes et tags existants, sans tenir compte de la casse : un nom déjà présent est signalé `exists` et n'est pas recréé, donc répéter un appel est sans risque. Les entrées qui désignent le même groupe existant, par son id ou par son nom, sont fusionnées en un seul résultat, et un tag qu'elles nomment deux fois n'est créé qu'une fois (la répétition est signalée `duplicate`). Le dry-run fait vérifier par le backend chaque groupe qu'il créerait et chaque tag qu'il ajouterait à un groupe existant (permission, mode de choix, types de fiches) ; le tag d'un nouveau groupe est vérifié par le serveur MCP. Nécessite `tags.manage`. Non réversible avec `rollback_batch` : supprimez un groupe ou un tag indésirable dans **Admin → Tags**. |
| `submit_translations` | Enregistrer des chaînes traduites dans une [langue personnalisée](custom-languages.md), sous la forme `{namespace: {key: text}}` — texte de l'interface et noms du métamodèle confondus — dans la limite de `MCP_MAX_TRANSLATIONS_PER_CALL` chaînes par appel. Il enregistre dès le premier appel, sans aperçu. Le serveur MCP joint le texte anglais dont chaque chaîne a été traduite (tel que `get_untranslated_strings` l'a fourni), de sorte qu'un nom renommé entre-temps est ignoré plutôt que mal traduit. Chaque chaîne est vérifiée individuellement (mêmes espaces réservés et références `$t(...)` que l'anglais, ni nouvelles balises ni nouveaux liens) ; une chaîne rejetée est signalée avec son motif, les clés inconnues de cette version sont listées sous `unknown_keys`, les autres sont enregistrées, et la réponse compte les chaînes acceptées par section. Une traduction remplit aussi toute autre chaîne de la langue ayant le même texte anglais et n'ayant aucune traduction (signalées sous `filled`, à part des chaînes envoyées ; une traduction faite à partir d'un anglais plus ancien, ou deux traductions différentes d'un même texte dans le même appel, ne remplissent rien) — une seule traduction de « High » les remplit toutes, et une chaîne déjà traduite n'est jamais modifiée. Passez `fill_identical=false` quand un même texte anglais demande des mots différents selon l'endroit. Nécessite `admin.settings`. Non réversible avec `rollback_batch` : corrigez une chaîne erronée sous **Paramètres → Langues personnalisées**. |
| `stop_ai_translation` | Arrêter le job de traduction par IA d'une langue personnalisée. Les chaînes qu'il a déjà enregistrées sont conservées. L'aperçu indique si un job est en cours. Nécessite `admin.settings`. |
| `save_ppm_work_packages` | Créer ou mettre à jour les lots de travaux et jalons d'une initiative (titre, description, parent, dates, ordre, jalon, avancement, responsable, référence externe). Un élément sans `id` est créé, un élément avec `id` est mis à jour ; une mise à jour n'envoie que les champs modifiés, et un champ envoyé à `null` est effacé. Un jalon n'a qu'une date : sa date de fin est toujours sa date de début, comme dans l'application web. Un nouvel élément peut porter un `ref` local et un élément suivant un `parent_ref`, ce qui permet de créer toute une hiérarchie en un seul appel. Un identifiant qui n'appartient pas à cette initiative fait refuser l'appel avant toute écriture. Requiert `ppm.manage`. Non annulable avec `rollback_batch` ; un lot de travaux ne se supprime que dans l'application web. |
| `save_ppm_tasks` | Créer ou mettre à jour les tâches d'une initiative (titre, description, statut, priorité, responsable, dates, ordre, tags, lot de travaux, référence externe). La référence externe est un lien `http://` ou `https://` (`external_url`) et un nom affiché facultatif (`external_ref`) ; un nom affiché nécessite un lien, et la référence n'est jamais synchronisée avec l'autre outil. Le lot de travaux doit appartenir à cette initiative et ne pas être un jalon. Assigner une tâche notifie le responsable et lui crée une tâche à faire, comme dans l'application web. Mêmes règles de création / mise à jour que `save_ppm_work_packages`. Requiert `ppm.manage`. Non annulable avec `rollback_batch` ; une tâche ne se supprime que dans l'application web. |
| `save_ppm_status_reports` | Créer ou mettre à jour les rapports de statut d'une initiative (date, santé délais / coûts / périmètre, résumé, réalisations, prochaines étapes). L'auteur d'un nouveau rapport est toujours l'utilisateur connecté. Requiert `ppm.manage`. Non annulable avec `rollback_batch` ; un rapport ne se supprime que dans l'application web. |
| `save_ppm_risks` | Créer ou mettre à jour les risques de projet d'une initiative (titre, description, probabilité et impact 1–5, mesure d'atténuation, responsable, statut) ; le score est calculé par Turbo EA. Requiert `ppm.manage`. Non annulable avec `rollback_batch` ; un risque ne se supprime que dans l'application web. |
| `add_ppm_task_comment` | Publier un commentaire en texte brut (jusqu'à 10 000 caractères) sur une tâche PPM. Requiert `ppm.manage`. Non annulable avec `rollback_batch` ; modifiez-le ou supprimez-le dans la boîte de dialogue de la tâche. |

**Destructifs (9)**

| Outil | Description |
|-------|-------------|
| `upsert_relations_bulk` | Crée ou supprime des relations entre fiches. Source / cible / type sont validés contre le métamodèle. La suppression est refusée sauf si l'opérateur l'a explicitement activée (voir garde-fous). |
| `archive_cards` | Suppression douce de fiches. Récupérable — les fiches archivées peuvent être restaurées pendant 30 jours avant la purge automatique. |
| `update_diagram` | Remplace le XML DrawIO, le nom ou les liens de fiches d'un diagramme. |
| `rollback_batch` | Annule les écritures effectuées dans un lot de mutation précédent. |
| `clear_card_logos` | Remove the custom logo from cards, falling them back to their card-type icon. Recoverable — set it again to restore. |
| `start_ai_translation` | Traduire toute une [langue personnalisée](custom-languages.md) en un seul appel : lance le job **Traduire avec l'IA** du serveur, qui envoie les chaînes au fournisseur d'IA configuré dans les Paramètres, vérifie chaque réponse et enregistre les valides en arrière-plan. `mode` vaut `missing` (chaînes nouvelles et modifiées, par défaut) ou `all` ; `include_manual` avec `all` remplace aussi les chaînes corrigées à la main, ce qui explique que l'outil soit marqué destructif. L'aperçu indique combien de chaînes seraient envoyées, car le job consomme le budget du fournisseur ; au-delà de `MCP_BATCH_CONFIRMATION_THRESHOLD` chaînes, le démarrage doit renvoyer le `confirm_token` de l'aperçu, valable uniquement pour la même langue, le même `mode` et le même `include_manual` que l'aperçu. La progression se lit avec `list_custom_languages`. Nécessite `admin.settings`. |
| `call_extension_write` | Exécuter une opération d'écriture proposée par une extension installée (voir [Opérations d'extension](#extension-operations)). Prévisualise d'abord : l'extension valide l'appel lorsqu'elle prend en charge un dry-run, sinon l'aperçu montre la requête qu'un commit enverrait. Les opérations que l'extension marque comme destructives sont refusées, sauf si l'opérateur définit `MCP_ALLOW_EXTENSION_DESTRUCTIVE=true`. Non réversible avec `rollback_batch` : une extension conserve ses enregistrements dans ses propres tables, annulez donc un appel validé dans l'extension. |
| `set_ppm_dependencies` | Ajouter ou supprimer des liens de dépendance fin-début entre les tâches et les lots de travaux d'une initiative (les flèches du diagramme de Gantt). Les deux extrémités d'un nouveau lien doivent appartenir à l'initiative, et un lien déjà existant est signalé et non ajouté une seconde fois ; un lien qui fermerait un cycle est refusé. Supprimer un lien est la seule suppression PPM que propose le serveur MCP — les lots de travaux, tâches, rapports et risques se suppriment dans l'application web. Requiert `ppm.manage`. Non annulable avec `rollback_batch` : ajoutez ou supprimez de nouveau le lien avec cet outil. |
| `set_card_tags` | Ajouter, retirer ou remplacer des tags sur de nombreuses fiches en un seul appel, avec les ids de tag de `list_tag_groups`. Les règles de groupe s'appliquent aux tags résultants de la fiche : un groupe à choix unique garde au plus un tag par fiche (remplacer en échange un) et un groupe limité à des types de fiches refuse les autres types. Chaque fiche est une ligne à part : une fiche que l'utilisateur ne peut pas voir est signalée comme introuvable, une fiche archivée ou une règle enfreinte ne fait échouer que cette ligne. Nécessite `tags.manage`, ou des droits de modification sur chaque fiche citée. Réversible avec `rollback_batch`. |

### Opérations d'extension { #extension-operations }

Une extension installée peut proposer certaines de ses propres opérations aux assistants IA — par exemple lister ou créer ses enregistrements. Elles n'apparaissent dans `list_extension_tools` que tant que l'extension est installée, activée et sous licence, et seulement pour les personnes dont les permissions les couvrent ; lorsque la licence expire ou que l'extension est désactivée, ses opérations disparaissent de la liste et tout appel est refusé. Le serveur MCP appelle l'extension avec votre propre connexion : les contrôles de permission de l'extension s'appliquent exactement comme dans l'application web, et rien de ce qu'un assistant fait ici ne dépasse ce que vous pourriez faire vous-même.

- **Les opérations de lecture** s'exécutent avec `call_extension_read` ; **les opérations d'écriture** et **destructives** avec `call_extension_write`, qui prévisualise d'abord comme tout outil d'écriture et enregistre chaque appel comme un lot de mutation. Lorsque l'extension écrit dans des fiches ou d'autres données du cœur pour servir l'appel, sa propre entrée d'audit nomme ce lot (`via_batch_id`).
- **Les opérations destructives** — celles qui suppriment ou écrasent des enregistrements — sont refusées, sauf si l'opérateur définit `MCP_ALLOW_EXTENSION_DESTRUCTIVE=true`.
- **Non réversibles avec `rollback_batch`.** Une extension conserve ses enregistrements dans ses propres tables ; annulez un appel validé dans l'extension elle-même.
- **La configuration n'est jamais proposée.** Les paramètres, identifiants, tests de connexion et données de démonstration de l'extension restent dans l'application web, tout comme les téléchargements de fichiers.

### Requêtes de fiches à plusieurs sauts { #multi-hop-card-queries }

`query_cards` répond en un seul appel à une question qui enchaîne des relations — « Organisations qui utilisent une Application dont le cycle de vie est Actif, affectée par une Initiative dont le statut est Dans les temps » — et `save_inventory_view` conserve la même requête comme vue d'inventaire enregistrée. La vue stocke la requête, pas ses résultats : l'inventaire la réexécute à chaque ouverture de la vue, de sorte que la liste reste à jour.

Une requête est un petit objet JSON composé **uniquement de clés** — clés de type de fiche, de type de relation, de champ et d'option telles que les renvoient `list_card_types` et `get_relation_types`; des identifiants de fiche uniquement sous `where.cards` et des identifiants de tag uniquement sous `where.tags` ; jamais des libellés :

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

Les requêtes peuvent aussi être **empilées** : une même vue combine alors plusieurs requêtes complètes :

```text
Query = CardQuery | { all_of: [CardQuery, …] } | { any_of: [Group, …] }
Group = CardQuery | { all_of: [CardQuery, …] }
```

- `all_of` (**ET**) : une fiche n'est listée que si elle correspond à chaque requête de la liste. Ses requêtes partent toutes du même type de fiche (sinon `all_of_type_mismatch`), et il en faut au moins deux (`all_of_needs_two`).
- `any_of` (**OU**) : une fiche est listée si elle correspond à l'un des groupes, chacun étant une requête simple ou un `all_of`. Il faut au moins deux groupes (`any_of_needs_two`). Les groupes peuvent partir de types de fiche différents : **une même vue peut donc lister plusieurs types de fiche** ; une telle vue s'ouvre sur tous ces types, et la grille affiche les colonnes qu'ils ont en commun.
- Un `any_of` ne peut pas figurer dans un autre `any_of` ni dans un `all_of`, et un `all_of` ne contient que des requêtes simples (`invalid_query`).
- Les requêtes d'un `all_of` ne se rejoignent que sur la fiche de départ : « utilise un Composant IT en fin de vie » ET « est affectée par une Initiative » peuvent désigner deux fiches liées différentes. Pour exiger deux choses de la **même** fiche liée, placez les deux sauts sur une seule ligne, côte à côte en dessous.

- Un saut correspond lorsque **n'importe quelle** fiche liée de ce type satisfait son `where` (et ses propres sauts imbriqués). `negate: true` le transforme en « n'a **aucune** fiche de ce type ».
- Les sauts côte à côte à un même niveau doivent tous correspondre (ET) ; les valeurs d'une même liste sont des alternatives (OU).
- `<key>__out` et `<key>__in` choisissent un côté d'un type de relation qui relie un type de fiche à lui-même (la fiche est la source, ou la cible). Sinon, la clé simple suffit.
- `data_quality_band` fait correspondre le score de qualité des données d'une fiche par tranche, comme le filtre Qualité des données de l'inventaire : `complete` (80 et plus), `partial` (de 40 inclus à 80 exclu) ou `minimal` (moins de 40). Toute autre valeur est refusée avec `unknown_band`.
- `eol_status` correspond au statut de fin de vie d’une fiche tel que l’affiche la colonne Fin de vie de l’inventaire, calculé à partir d’endoflife.date ou d’un produit de fin de vie personnalisé : `eol`, `approaching`, `supported`, `unknown`, ou `__empty__` pour une fiche sans lien de fin de vie et sans fin de vie manuelle. Toute autre valeur est refusée avec `unknown_eol_status`, et un type de fiche qui ne suit pas la fin de vie avec `eol_not_tracked`. Une telle condition exige la permission de consulter les données de fin de vie : l’enregistrement, l’aperçu et l’ouverture d’une vue qui en contient une sont refusés sans elle (`eol_view_required`), tout comme l’exécution de la requête.
- `tags` prend des identifiants de tag issus de `list_tag_groups`, regroupés par groupe de tags : une fiche doit porter au moins un des tags listés de **chaque** groupe nommé (alternatives au sein d'un groupe, ET entre les groupes). Un tag dont le groupe ne s'applique pas au type de fiche de ce saut est refusé avec `tag_not_for_type` ; un identifiant inconnu avec `unknown_tag`.
- `cards` épingle ce nœud aux fiches listées (alternatives) : prenez leurs identifiants dans `search_cards` ou `resolve_card_refs`. Chacune doit être une fiche du type propre au nœud. L'exécution d'une requête ne vérifie pas ces choix : un identifiant qui ne désigne aucune fiche, une fiche d'un autre type ou une fiche que l'utilisateur ne peut pas lire ne correspond simplement à rien. L'enregistrement d'une vue les vérifie, lui, et refuse un tel choix avec `unknown_card`. Une fiche archivée ne correspond à rien à un saut. `include_descendants: true` étend chaque choix à toutes les fiches situées en dessous par le lien parent (sous-capacités, organisations enfants) ; défini sans `cards`, il est refusé avec `descendants_without_cards`, et sur un type de fiche sans hiérarchie avec `descendants_without_hierarchy`. Un identifiant de fiche ou de tag ailleurs dans la requête est refusé avec `query_holds_an_id`.
- Les fiches liées ne comptent que si elles sont actives et que l'utilisateur peut les lire : une fiche que l'utilisateur ne peut pas voir rompt la chaîne, exactement comme dans l'interface web. Lors de l'enregistrement d'une vue, un rédacteur ne peut pas épingler une fiche qui lui est masquée (`unknown_card`) ; un collaborateur qui modifie une vue partagée avec lui conserve les choix qu'elle contient déjà, même ceux qu'il ne peut pas lire. Un lecteur qui ouvre une vue dont les choix incluent une fiche qui lui est masquée n'est pas refusé — les choix masqués ne correspondent simplement à rien.

Exemple — Organisations qui utilisent une Application active affectée par une Initiative dont le statut est *On Track* :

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

Exemple — les Applications actives sur une technologie vieillissante qu'une Initiative affecte, **ou** les Organisations qui utilisent une Application (une vue listant deux types de fiche) :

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

Dans l'inventaire, une vue enregistrée ainsi affiche sa chaîne sous forme de chemin lisible au-dessus de la grille avec une note indiquant qu'elle a été créée via MCP. Sa requête peut être modifiée dans l'inventaire (le crayon de la bande de chemin) ou par `save_inventory_view` (transmettez l'identifiant de la vue, obtenu avec `list_inventory_views`, comme `view_id` ; la mise à jour remplace le nom et la requête, ne change la visibilité et les colonnes que si elles sont transmises, et conserve le regroupement et la disposition définis dans l'interface web — sauf si la nouvelle requête part d'autres types de fiche, ce qui réinitialise les filtres et le regroupement de la vue, car ils appartenaient aux anciens types ; une vue que vous ne pouvez pas modifier est refusée avec `view_not_found` ou `view_not_editable` ; un changement de visibilité qui ne vous est pas permis (seul le propriétaire peut la modifier, et publique ou partagée exige `bookmarks.share`) est refusé avec `visibility_not_allowed`) ; dans l'interface web, son propriétaire peut aussi la renommer, modifier son partage et son réglage OData, ajuster la disposition des colonnes ou la supprimer.

Les `columns` d'une vue peuvent aussi contenir des **colonnes de correspondances**, `via:<line>:<hop path>` : une colonne qui affiche, pour chaque ligne, les fiches d'une étape de la requête qui ont fait correspondre la ligne (pour « Organisations qui utilisent une Application qui utilise un Composant IT en fin de vie », quelles Applications et quels Composants IT). `line` est la position, à partir de zéro, de la ligne parmi toutes les lignes de la requête dans l'ordre (une requête simple est la ligne 0 ; les lignes d'un `all_of`, puis de chaque groupe `any_of` tour à tour, sont numérotées à la suite), et `hop path` est la suite d'indices à partir de zéro dans `related`, reliés par des points, de la première fiche de la ligne jusqu'à l'étape : `via:0:0` est le premier saut de la première ligne, `via:0:0.1` le deuxième saut en dessous, `via:2:0` le premier saut de la troisième ligne. La première fiche d'une ligne et une étape placée derrière « n'a aucune » (`negate`) n'en ont pas. Les correspondances ne sont affichées que dans l'interface web : aucun outil MCP ne les lit encore. Mettre à jour la `query` d'une vue sans envoyer `columns` conserve telles quelles ses clés `via:` enregistrées ; envoyez donc `columns` lorsque les étapes changent.

Limites :

- Au plus **6 requêtes** dans une pile (`too_many_lines`) ; les requêtes d'un `all_of` partagent un même type de fiche de départ, tandis que les groupes d'un `any_of` peuvent en lister plusieurs.
- Au plus **3 niveaux** de `related` dans chaque requête, au plus 10 sauts côte à côte à un même niveau, et au plus **12 sauts dans l'ensemble de la requête** (côte à côte, imbriqués et sur toutes les requêtes d'une pile confondus). Une requête plus longue est refusée avec `too_many_hops`.
- Au plus **50** fiches choisies par condition.
- Un attribut texte correspond à sa valeur **exactement** — il n'y a pas de correspondance partielle ni insensible à la casse.
- **`rollback_batch` ne peut pas annuler une vue enregistrée.** L'enregistrement d'une vue crée un lot de modifications mais ne publie aucun événement que l'annulation pourrait inverser ; supprimez une vue indésirable depuis les Vues enregistrées de l'inventaire.

### Téléversement d'artefacts

Un sous-ensemble des outils d'écriture (`create_cards_bulk`, `upsert_relations_bulk`, `create_diagram`, `import_bpmn`) permet à un agent d'IA de transformer des artefacts en données EA structurées. L'agent lit le fichier source dans son propre contexte (vision multimodale, pièces jointes), extrait des lignes structurées et appelle ces outils. Le serveur MCP lui-même ne parse jamais les fichiers — il attend des entrées déjà structurées.

Flux typique lorsqu'un utilisateur partage un tableur avec l'agent d'IA :

1. L'agent appelle `list_card_types` et `get_relation_types` pour comprendre le métamodèle.
2. L'agent parse le tableur (dans son propre contexte, pas dans MCP) et construit des dicts de ligne.
3. L'agent appelle `create_cards_bulk(cards=…, dry_run=True)` et montre l'aperçu à l'utilisateur.
4. L'utilisateur confirme ; l'agent rappelle avec `dry_run=False` pour valider.
5. Si des colonnes de relation sont présentes, l'agent appelle ensuite `upsert_relations_bulk` selon le même cycle exécution à blanc / confirmation.

Un diagramme BPMN suit le même workflow d'approbation qu'un diagramme dessiné dans l'interface web, une étape explicite à la fois :

1. `import_bpmn` enregistre le diagramme comme **brouillon** et renvoie un lien vers celui-ci. Rien n'est publié.
2. Pour lier les étapes à des fiches, l'agent lit les identifiants des étapes avec `get_process_flow_elements` et définit les liens avec `link_process_flow_elements` (en simulation d'abord, comme toujours). `import_bpmn` lui-même n'accepte aucun lien.
3. L'utilisateur relit le brouillon. Pour le modifier, l'agent le lit avec `get_process_flow_version`, édite le XML et rappelle `import_bpmn` avec `draft_version_id`, ce qui met à jour le même brouillon au lieu d'en créer un autre. Les liens de chaque étape dont le nouveau XML conserve l'identifiant d'élément restent en place.
4. Lorsque l'utilisateur le demande, `submit_process_flow` soumet le brouillon pour approbation.
5. `approve_process_flow` le publie — uniquement pour un utilisateur autorisé à approuver les flux de processus. Toute autre personne l'approuve dans l'interface web, depuis le sous-onglet **Flux de processus → Brouillons** de la fiche.

### Garde-fous des outils d'écriture

Défense en profondeur en plus de l'exécution à blanc, afin qu'une mauvaise interprétation du LLM ne puisse pas causer de dommages massifs :

- **Plafond de taille par appel.** Les outils d'écriture MCP appliquent un plafond beaucoup plus petit que les endpoints sous-jacents de l'importateur Excel : 200 lignes pour `create_cards_bulk`, 500 opérations pour `upsert_relations_bulk`, 200 lignes pour chaque outil d'écriture PPM. Suffisamment grand pour tout téléversement d'artefact unique réaliste, suffisamment petit pour qu'une prévisualisation d'exécution à blanc reste scannable.
- **Pas de suppression de relation par défaut.** `upsert_relations_bulk` refuse les opérations `action: "delete"` — pour supprimer des relations, utilisez l'interface web où l'action est consignée sous l'identité de l'utilisateur. Les opérateurs peuvent activer cette possibilité en définissant `MCP_ALLOW_RELATION_DELETE=true`.
- **Pas d'opérations d'extension destructives par défaut.** `call_extension_write` refuse les opérations qu'une extension marque comme destructives. Les opérateurs peuvent les autoriser en définissant `MCP_ALLOW_EXTENSION_DESTRUCTIVE=true`.
- **Interrupteur d'arrêt.** `MCP_WRITES_ENABLED=false` désactive les 37 outils d'écriture sans redéployer de code. Les 52 outils de lecture continuent de fonctionner.
- **Le téléchargement de logos passe par une liste d'hôtes autorisés.** Les jeux d'icônes fournis ne peuvent pas couvrir tous les produits d'un client, et un assistant est souvent isolé sans accès au web ; `set_card_logos` accepte donc une `image_url` que le serveur MCP va chercher. Uniquement `https`, uniquement les hôtes de `MCP_LOGO_FETCH_HOSTS`, uniquement une adresse publique, au plus deux redirections (revérifiées à chaque fois), au plus 1 Mo lu en flux, et les octets doivent porter une véritable signature PNG/JPEG/WebP/GIF. Le téléchargement a lieu à la périphérie MCP, jamais dans le backend, puis l'image est envoyée par la voie habituelle : une URL choisie par un LLM n'atteint jamais le processus qui détient la base de données. `MCP_LOGO_FETCH_ENABLED=false` désactive le tout.
- **Étiquette d'origine d'audit.** Chaque requête backend du serveur MCP transporte un en-tête `X-Turbo-EA-Origin: mcp`. Les événements émis depuis ces requêtes sont étiquetés `origin: "mcp"` dans le payload du journal d'audit, ce qui permet aux administrateurs de filtrer les écritures pilotées par MCP hors de la chronologie, séparément des actions de l'interface web.
- **Les identifiants sont vérifiés d'abord.** Un outil qui prend l'identifiant d'une fiche, d'un risque, d'une décision, d'un diagramme, d'une vue ou d'un lot refuse une valeur qui n'est pas un UUID avec `invalid_id` (les outils de logo avec `invalid_card_id`) avant de contacter Turbo EA.
- **Lots de mutation.** Chaque appel d'écriture MCP — l'aperçu comme le commit — constitue un lot de mutation dans le journal d'audit, ouvert avant toute écriture ; chaque événement émis pendant l'appel est estampillé avec l'id du lot, et chaque outil d'écriture renvoie ce `batch_id`. Les administrateurs (ou l'outil `get_change_history`) peuvent reconstruire le diff complet, événement par événement, d'un commit à partir d'un seul id, et `rollback_batch` peut l'annuler — y compris en supprimant un diagramme créé par `create_diagram`, sauf si quelqu'un l'a publié depuis. Une mise à jour de diagramme est signalée comme non réversible, car le canevas précédent n'est pas conservé. Un commentaire publié sur une décision ou un SoAW n'est pas réversible non plus : il a peut-être déjà été lu ; il est donc supprimé de la discussion à la place. Les étapes de flux de processus non plus : `rollback_batch` signale une soumission ou une approbation comme non réversible et ne modifie rien — un approbateur rejette une révision en attente, et une révision publiée est retirée, les deux dans l'interface web. Un brouillon enregistré par `import_bpmn` n'est pas réversible car il n'enregistre aucun événement ; il se supprime depuis le sous-onglet Brouillons. Les liens d'étapes définis par `link_process_flow_elements` n'enregistrent pas non plus d'événement ; redéfinissez-les pour les modifier. Les lignes PPM non plus : ce que les outils PPM enregistrent n'est pas annulable avec `rollback_batch` ; enregistrez de nouveau les anciennes valeurs, ou supprimez une ligne dans l'application web. Les outils PPM refusent aussi tout appel tant que le module PPM est désactivé. Les commits dépassant `MCP_BATCH_CONFIRMATION_THRESHOLD` lignes doivent renvoyer le `confirm_token` à usage unique retourné par l'exécution à blanc précédente. Le backend le vérifie à l'ouverture du lot du commit, avant toute écriture : il doit provenir d'une exécution à blanc du même outil, par le même utilisateur, il y a moins de 15 minutes, et il n'autorise qu'un seul commit. Un jeton `start_ai_translation` est en outre lié à la langue, au `mode` et à `include_manual` de son aperçu : l'aperçu d'une langue ne peut donc pas lancer un job sur une autre. Chaque outil d'écriture en masse suit ce cycle aperçu → confirmation : `create_cards_bulk`, `update_cards_bulk`, `archive_cards`, `upsert_relations_bulk`, `assign_stakeholders`, `create_risks`, `update_risks`, `set_card_logos`, `clear_card_logos`, `set_card_tags`, `create_tag_groups`, `link_process_flow_elements`, `save_ppm_work_packages`, `save_ppm_tasks`, `save_ppm_status_reports`, `save_ppm_risks`, `set_ppm_dependencies`, et `start_ai_translation` (compté en chaînes que le job enverrait). `submit_translations` est la seule exception : son lot est enregistré comme les autres, mais il n'exige aucun jeton, quelle que soit sa taille. Les tags posés ou retirés sur des fiches par `set_card_tags` sont annulés comme toute autre modification de fiche, mais les groupes de tags et les tags créés par `create_tag_groups` sont des enregistrements d'administration, pas des modifications de fiches : supprimez-les dans **Admin → Tags**. Un appel à une extension avec `call_extension_write` n'est pas non plus réversible : l'extension conserve ses enregistrements dans ses propres tables, annulez-le donc dans l'extension.
- **Aucune suppression définitive.** La panoplie d'outils omet délibérément la suppression permanente de fiches. `archive_cards` et `transition_card_lifecycle` peuvent archiver une fiche, mais l'archivage est une suppression logique réversible (fenêtre de restauration de 30 jours) et les deux outils en montrent d'abord un aperçu. L'ajout de tout outil effectuant une mutation irréversible (suppression définitive, purge forcée) nécessiterait une revue de conception explicite.

Les variables d'environnement de garde-fou du conteneur MCP sont lues une seule fois, à son démarrage. Avec Docker Compose, définissez-les dans `.env` et recréez le conteneur avec `docker compose --profile mcp up -d`. Avec le chart Helm, définissez `mcp.writesEnabled`, `mcp.allowExtensionDestructive` et `mcp.logoFetch` dans les valeurs, ou toute autre variable du tableau via `mcp.extraEnv`, puis exécutez `helm upgrade`.

| Variable | Défaut | Effet |
|----------|--------|-------|
| `MCP_WRITES_ENABLED` | `true` | Interrupteur principal des outils d'écriture. `false` → MCP en lecture seule. |
| `MCP_MAX_CARDS_PER_CALL` | `200` | Plafond strict de lignes `create_cards_bulk` / `update_cards_bulk`, d'opérations `set_card_tags` et de groupes plus tags de `create_tag_groups` par requête. |
| `MCP_MAX_RELATIONS_PER_CALL` | `500` | Plafond strict du nombre d'opérations `upsert_relations_bulk` par requête. |
| `MCP_MAX_LOGOS_PER_CALL` | `50` | Hard cap on `set_card_logos` rows per request. Lower than the card cap because each logo is its own upload and carries image bytes. |
| `MCP_MAX_TRANSLATIONS_PER_CALL` | `2000` | Plafond strict du nombre de chaînes qu'un seul appel à `submit_translations` envoie à une langue personnalisée (le backend en accepte au plus 10 000 par écriture). |
| `MCP_MAX_PPM_ROWS_PER_CALL` | `200` | Plafond strict des éléments d'un seul appel à `save_ppm_work_packages`, `save_ppm_tasks`, `save_ppm_status_reports` ou `save_ppm_risks`, et des liens ajoutés plus supprimés par un seul appel à `set_ppm_dependencies`. |
| `MCP_ALLOW_RELATION_DELETE` | `false` | Lorsque `true`, `upsert_relations_bulk` accepte les opérations `action: "delete"`. |
| `MCP_ALLOW_EXTENSION_DESTRUCTIVE` | `false` | Lorsque `true`, `call_extension_write` exécute les opérations qu'une extension installée marque comme destructives. |
| `MCP_LOGO_FETCH_ENABLED` | `true` | Si `true`, `set_card_logos` accepte une `image_url` : le serveur MCP télécharge l'image et l'envoie par la voie habituelle, de sorte que tous les contrôles de permission, de taille et de format s'appliquent toujours. Mettre `false` refuse entièrement la voie par URL — les slugs d'icônes et les octets collés continuent de fonctionner. |
| `MCP_LOGO_FETCH_HOSTS` | *(built-in)* | Hôtes autorisés pour le téléchargement d'un logo, séparés par des virgules et comparés à l'identique. Par défaut : `raw.githubusercontent.com`, `cdn.jsdelivr.net`, `cdn.simpleicons.org`, `upload.wikimedia.org` — hébergement public d'icônes, où la requête ne contient qu'un nom de fichier et rien sur votre patrimoine. Un service de recherche de logo par domaine peut être ajouté, au prix de lui révéler quels fournisseurs vous utilisez. |
| `MCP_BATCH_CONFIRMATION_THRESHOLD` | `20` | Les commits touchant plus de lignes que ce seuil exigent le `confirm_token` issu d'une exécution à blanc préalable (`submit_translations` excepté). Le backend applique sa propre limite de 20 lignes quelle que soit cette valeur : elle ne peut donc qu'abaisser la limite, jamais la relever. |
| `MCP_REQUIRE_DRYRUN_FIRST` | `true` | À `true`, le serveur MCP refuse, avec une erreur explicative et avant d'appeler le backend, un commit au-delà du seuil qui ne porte pas de `confirm_token`. `false` ne désactive que cette erreur précoce : le backend exige toujours le jeton pour tout commit de plus de 20 lignes. |

### Ressources

| URI | Description |
|-----|-------------|
| `turbo-ea://types` | Tous les types de fiche du métamodèle |
| `turbo-ea://relation-types` | Tous les types de relation |
| `turbo-ea://dashboard` | KPIs du tableau de bord et statistiques résumées |

### Prompts guidés

| Prompt | Description |
|--------|-------------|
| `analyze_landscape` | Analyse en plusieurs étapes : aperçu du tableau de bord, types, relations |
| `find_card` | Rechercher une fiche par nom, obtenir les détails et relations |
| `explore_dependencies` | Cartographier les dépendances d'une fiche |

---

## Permissions

| Rôle | Accès |
|------|-------|
| **Administrateur** | Configurer les paramètres MCP (permission `admin.mcp`). Accès complet en lecture + écriture via MCP. |
| **Tous les utilisateurs authentifiés** | Accès en lecture régi par leur RBAC existant. Les outils d'écriture exigent les permissions backend correspondantes — `inventory.create` / `inventory.edit` / `inventory.archive` (fiches), `relations.manage` (relations), `diagrams.manage` (diagrammes), `bpm.edit` (brouillons BPMN, liens de leurs étapes et leur soumission), `bpm.approve_flows` (approbation d'un flux de processus), `risks.manage` (registre des risques), `comments.create` (commentaires), `stakeholders.manage` (parties prenantes), `tags.manage` (groupes de tags et tags, et étiquetage de toute fiche — étiqueter une fiche que vous pouvez modifier n'exige rien de plus), `soaw.create` (SoAW), `adr.manage` / `adr.sign` (ADRs), `adr.comment` / `soaw.comment` (discussion des décisions et des SoAW), `bookmarks.manage` / `bookmarks.share` (vues d'inventaire enregistrées), `ppm.view` / `ppm.manage` (lecture / modification des plans de projet, rapports de statut, risques de projet et commentaires de tâches, le module PPM étant activé); une opération d'extension requiert la permission que l'extension déclare pour elle. |

La permission `admin.mcp` contrôle qui peut gérer les paramètres MCP. Elle n'est disponible que pour le rôle Administrateur par défaut. Les rôles personnalisés peuvent recevoir cette permission via la page d'administration des Rôles.

L'accès aux données via MCP — en lecture ou en écriture — suit le même modèle RBAC que l'interface web. Si un utilisateur ne peut pas créer de fiches dans l'inventaire, il ne peut pas non plus en créer via MCP ; il n'y a pas de permissions de données spécifiques à MCP.

---

## Sécurité

- **Authentification déléguée par SSO** : Les utilisateurs s'authentifient via leur fournisseur SSO d'entreprise. Le serveur MCP ne voit ni ne stocke jamais les mots de passe.
- **OAuth 2.1 avec PKCE** : Le flux d'authentification utilise Proof Key for Code Exchange (S256) pour empêcher l'interception des codes d'autorisation.
- **Approbation à chaque connexion** : Aucun outil IA n'est connecté tant que la personne n'a pas cliqué sur **Autoriser** sur une page Turbo EA qui affiche le nom de l'outil et l'adresse qui recevra l'accès. N'importe quel outil peut s'enregistrer auprès du serveur MCP, sous n'importe quel nom ; le nom ne prouve donc rien : vérifiez l'adresse et n'autorisez qu'une connexion que vous avez lancée vous-même. L'approbation ne vaut que dans le navigateur qui l'a donnée, de sorte qu'une connexion lancée par quelqu'un d'autre ne peut pas être terminée avec votre compte, et la page ne peut pas être intégrée dans un autre site.
- **RBAC par utilisateur** : Chaque action MCP — lecture ou écriture — s'exécute avec les permissions de l'utilisateur authentifié. Pas de comptes de service partagés.
- **Exécution à blanc par défaut sur les écritures** : Les outils d'écriture proposent par défaut un aperçu valider-puis-annuler. L'outil d'IA doit rappeler explicitement avec `dry_run=false` avant qu'aucune donnée ne soit persistée, et chaque modification est journalisée sous l'identité de l'utilisateur.
- **Chaque enregistrement indique qu'il est passé par MCP** : chaque fiche, diagramme, risque, décision, SoAW, commentaire et version de flux BPM qu'un agent crée porte `created_via: mcp` à côté de la personne qui a lancé l'agent, et une modification ultérieure par un agent positionne `updated_via: mcp`. L'interface web l'affiche sous forme de pastille **MCP** sur l'enregistrement, et le filtre **Origine** de l'inventaire liste tout ce qu'un agent a créé.
- **Les fichiers ne sont ouverts que dans le conteneur MCP** : Le serveur MCP n'accepte d'un outil d'IA ni PDF, ni fichiers Excel, ni autres documents ; l'outil appelant analyse ses propres artefacts et envoie des lignes structurées. Le seul endroit où un document est ouvert est la [lecture de fichiers déjà téléversés dans Turbo EA](#reading-uploaded-files), et cela se passe dans le conteneur MCP, qui n'a aucune connexion à la base de données : le backend stocke et sert les téléversements sans jamais en ouvrir un. Chaque document est ouvert dans un processus distinct et éphémère du conteneur MCP, qui ne détient aucun des secrets ni réglages du serveur, est arrêté au bout de 30 secondes et peut utiliser au plus 512 Mo de mémoire. Les archives qui se décompressent en plus de 256 Mo et l'expansion d'entités XML sont refusées.
- **Rotation des jetons** : les jetons d'accès expirent après 1 heure et sont renouvelés automatiquement. Le jeton d'actualisation est remplacé à chaque renouvellement ; si un jeton d'actualisation déjà remplacé est présenté de nouveau — signe d'un jeton copié —, la connexion prend fin immédiatement et l'événement est enregistré dans le journal de sécurité et d'administration. Les codes d'autorisation sont à usage unique et expirent après 10 minutes.
- **Aucun jeton dans la base de données** : le backend stocke une ligne par connexion avec un compteur de renouvellements, jamais un jeton ni son empreinte. Un jeton d'actualisation n'est accepté que par le serveur MCP de cette instance.
- **Connexions révocables** : un administrateur peut mettre fin à n'importe quelle connexion depuis le tableau [Connexions actives](#active-connections) ; un compte désactivé ou expiré ne peut pas renouveler ses connexions, et ses jetons d'accès cessent aussitôt de fonctionner.
- **Port interne uniquement** : Le conteneur MCP expose le port 8001 uniquement sur le réseau Docker interne. Tout accès externe passe par le proxy inverse Nginx.

### Durée de vie d'une connexion { #connection-lifetime }

Une connexion continue de fonctionner, sans nouvelle connexion, tant qu'elle est utilisée au moins une fois tous les 30 jours (`MCP_SESSION_IDLE_DAYS`), jusqu'à 180 jours après la connexion qui l'a créée (`MCP_SESSION_MAX_DAYS`). Elle survit aux redémarrages et aux mises à niveau du conteneur MCP. Elle prend fin :

- après 30 jours sans utilisation, ou 180 jours après la connexion, selon ce qui arrive en premier ;
- immédiatement lorsqu'elle est révoquée dans le tableau Connexions actives ;
- immédiatement lorsque le compte de la personne est désactivé ou expire ;
- immédiatement lorsque le mot de passe ou la méthode de connexion de la personne change ;
- lorsqu'un jeton d'actualisation déjà remplacé est présenté de nouveau ;
- lorsque le `SECRET_KEY` de l'instance change.

Désactiver MCP ne met pas fin à une connexion, mais les 30 et 180 jours continuent de courir pendant la pause. Voir [Désactiver MCP](#switching-mcp-off).

---

## Dépannage

| Problème | Solution |
|----------|----------|
| Le commutateur MCP est désactivé dans les paramètres | Le SSO doit être configuré d'abord. Allez dans Paramètres > onglet Authentification et configurez un fournisseur SSO. |
| Un outil d'IA, ou la page qu'il ouvre dans le navigateur, indique que MCP est désactivé ou que la connexion est en pause | Un administrateur a désactivé MCP, ou le commutateur n'a jamais été activé. Allez dans **Paramètres > IA**, activez-le et cliquez sur **Enregistrer** ; les connexions existantes reprennent sans nouvelle connexion. Après une mise à niveau vers 2.250.0 ou une version ultérieure, voir [Mise à niveau vers 2.250.0](#mcp-switch-upgrade). |
| «host not found» dans les journaux Nginx | Le service MCP n'est pas en cours d'exécution. Démarrez-le avec `docker compose --profile mcp up -d`. La configuration Nginx gère cela gracieusement (réponse 502, pas de plantage). |
| Le callback OAuth échoue | Vérifiez que vous avez ajouté `https://votre-domaine.exemple.com/mcp/oauth/callback` comme URI de redirection dans l'enregistrement de votre application SSO. |
| Le navigateur affiche *Cette connexion ne peut pas continuer* (connexion lancée dans un autre navigateur, non approuvée ou expirée) | Le navigateur bloque les cookies pour l'adresse de Turbo EA, la connexion a été terminée dans un autre navigateur ou profil que celui qui a affiché la page d'approbation, ou elle a pris plus de 10 minutes. Relancez la connexion depuis l'outil IA et terminez-la dans le même navigateur. Si vous ne l'avez pas lancée vous-même, fermez la page. |
| L'outil IA ne peut pas se connecter | Vérifiez que `MCP_PUBLIC_URL` correspond à l'URL accessible depuis la machine de l'utilisateur. Assurez-vous que HTTPS fonctionne. |
| Les liens renvoyés par un outil IA ouvrent `http://localhost:8920` | Le conteneur MCP ne connaît pas l'adresse à laquelle les utilisateurs accèdent à l'application. Définissez `TURBO_EA_PUBLIC_URL` (ou `MCP_PUBLIC_URL`, dont l'hôte sert de valeur de repli) sur l'URL publique et redémarrez le conteneur MCP. |
| Un appel d'outil échoue avec `Unknown argument(s): …` | L'outil IA a passé un paramètre que l'outil n'accepte pas ; l'erreur liste les paramètres valides et rien n'a été fait. Pour les liens d'étapes d'un flux de processus, utilisez `link_process_flow_elements` plutôt que `import_bpmn`. |
| L'utilisateur obtient des résultats vides | MCP respecte les permissions RBAC. Si un utilisateur a un accès restreint, il ne verra que les fiches que son rôle autorise. |
| La connexion s'interrompt après 1 heure | Le conteneur MCP n'a pas de `SECRET_KEY`, ou en a un différent de celui du backend, donc aucun jeton d'actualisation n'a été délivré (le journal MCP l'indique par un avertissement). Définissez-le avec la valeur du backend, redémarrez le conteneur MCP et reconnectez-vous une fois. |
| Une connexion établie avant la 2.219.0 ne fonctionne plus après la mise à niveau | Jusqu'à la 2.219.0, les connexions étaient conservées dans la mémoire du serveur MCP. Reconnectez chaque outil d'IA une fois (dans Copilot Studio, recréez la connexion) ; ensuite, les connexions survivent aux redémarrages et aux mises à niveau. |
| Un outil d'IA doit se reconnecter alors qu'il fonctionnait auparavant | La connexion a pris fin : inutilisée depuis plus de `MCP_SESSION_IDLE_DAYS`, plus ancienne que `MCP_SESSION_MAX_DAYS`, révoquée, compte désactivé ou jeton d'actualisation réutilisé. Le journal de sécurité et d'administration affiche *Connexion d'outil d'IA révoquée* ou *Jeton d'actualisation MCP réutilisé* dans les deux derniers cas. Reconnectez-vous depuis l'outil d'IA. |
| `400` avec *Invalid HTTP request received* depuis les points de terminaison MCP derrière un proxy d'authentification (par exemple l'authentification d'Azure App Service) | Le proxy ajoute à chaque requête de gros en-têtes de jeton et des cookies, plus que ce que le serveur MCP acceptait. Passez à la version 2.217.1 ou ultérieure. |
| Copilot Studio signale « Connection creation failed » | Copilot Studio appelle depuis le cloud de Microsoft. Vérifiez que `https://votre-domaine.exemple.com/mcp` est accessible depuis internet avec un certificat publiquement reconnu, et que `MCP_PUBLIC_URL` est bien cette adresse publique. Le journal Nginx pendant une tentative montre la dernière requête reçue ; si aucune n'arrive, l'instance n'est pas accessible. |
| Un outil Copilot Studio ne fonctionne plus après la mise à jour vers 2.175.2 | Les outils créés avant 2.175.2 détiennent un identifiant de client qui ne survivait pas à un redémarrage. Supprimez l'outil et ajoutez-le de nouveau une fois ; le nouvel identifiant survit aux redémarrages suivants. |
| Les connexions MCP échouent avec `421 Misdirected Request`, et le journal MCP affiche `Invalid Host header` | Un proxy placé devant Turbo EA transmet un nom d'hôte autre que le nom public. Ajoutez le nom indiqué dans la ligne de journal à `MCP_ALLOWED_HOSTS` et redémarrez le conteneur MCP ; voir [Derrière un proxy qui modifie le nom d'hôte](#proxy-host-name). |
