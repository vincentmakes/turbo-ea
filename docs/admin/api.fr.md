# Référence API

Turbo EA expose une **API REST** complète qui alimente tout ce que vous pouvez faire dans l'interface web. Vous pouvez l'utiliser pour automatiser les mises à jour de l'inventaire, intégrer des pipelines CI/CD, construire des tableaux de bord personnalisés ou extraire des données EA vers d'autres outils (BI, GRC, ITSM, tableurs).

La spécification OpenAPI 3 complète est rendue en direct plus bas dans cette page : chaque endpoint, chaque paramètre et chaque forme de réponse, régénérée depuis le code source du backend à chaque version.

---

## URL de base

Tous les endpoints de l'API se trouvent sous le préfixe `/api/v1` :

```
https://votre-domaine.example.com/api/v1
```

En local (configuration Docker par défaut) :

```
http://localhost:8920/api/v1
```

La seule exception est l'endpoint de santé, monté sur `/api/health` (sans préfixe de version).

---

## Référence OpenAPI en direct

La Swagger UI interactive ci-dessous est générée directement depuis le code source FastAPI à chaque version et livrée avec le manuel utilisateur — aucune instance backend n'est nécessaire pour la consulter. Utilisez le filtre pour restreindre les endpoints par étiquette, dépliez n'importe quelle opération pour voir les paramètres, les schémas requête/réponse et les exemples. Le schéma brut peut être téléchargé en JSON depuis [`/api/openapi.json`](/api/openapi.json) pour les générateurs de code tels que `openapi-generator-cli`.

<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui.css">
<div id="swagger-ui"></div>
<script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>
window.addEventListener('DOMContentLoaded', function () {
  window.SwaggerUIBundle({
    url: '/api/openapi.json',
    dom_id: '#swagger-ui',
    deepLinking: true,
    filter: true,
    docExpansion: 'list',
    defaultModelsExpandDepth: 1,
    supportedSubmitMethods: []
  });
});
</script>

!!! info "Essayer les endpoints contre votre propre instance"
    « Try it out » est volontairement désactivé ici : le site de documentation ne relaie pas votre API. Pour envoyer des requêtes réelles, lancez Turbo EA en mode développement (`ENVIRONMENT=development`) et ouvrez `/api/docs` sur votre propre instance : cliquez sur **Authorize**, collez un JWT (sans le préfixe `Bearer `) et utilisez **Try it out**. En production, ces endpoints sont désactivés pour des raisons de sécurité ; cette page reste le navigateur en lecture seule.

---

## Authentification

Tous les endpoints, sauf `/auth/*`, le contrôle de santé et les portails web publics, requièrent un JSON Web Token envoyé dans l'en-tête `Authorization` :

```
Authorization: Bearer <access_token>
```

### Obtenir un jeton

`POST /api/v1/auth/login` avec votre e-mail et votre mot de passe :

```bash
curl -X POST https://votre-domaine.example.com/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "vous@example.com", "password": "votre-mot-de-passe"}'
```

La réponse contient un `access_token` :

```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIs...",
  "token_type": "bearer"
}
```

Les jetons sont valides 24 heures par défaut (`ACCESS_TOKEN_EXPIRE_MINUTES`). Utilisez `POST /api/v1/auth/refresh` pour prolonger une session sans ressaisir d'identifiants. Cela fonctionne jusqu'à 30 jours après la connexion (`SESSION_MAX_AGE_DAYS`) ; ensuite, ou dès que le mot de passe du compte a changé, reconnectez-vous.

!!! tip "Utilisateurs SSO"
    Un compte qui se connecte par authentification unique n'a pas de mot de passe ici, si bien que `POST /api/v1/auth/login` lui répond `403`. Pour l'automatisation, demandez à un administrateur de créer un compte **Local** distinct, avec son propre mot de passe et uniquement le rôle dont le script a besoin ; les comptes locaux peuvent toujours utiliser ce point de terminaison lorsque le SSO est activé.

    L'application web n'expose jamais son jeton aux scripts : le navigateur le conserve dans un cookie `httpOnly`. Pour un test rapide pendant le développement, vous pouvez copier, après vous être connecté, la valeur du cookie `access_token` depuis les outils de développement de votre navigateur (la vue de stockage des cookies) et l'envoyer comme jeton `Bearer`. Traitez-le comme un mot de passe, car il donne un accès complet à votre compte jusqu'à son expiration.

### Utiliser le jeton

```bash
curl https://votre-domaine.example.com/api/v1/cards \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIs..."
```

---

## Permissions

L'API applique **les mêmes règles RBAC que l'interface web**. Chaque endpoint mutateur vérifie à la fois le rôle applicatif de l'appelant et tous les rôles de partie prenante qu'il détient sur la fiche concernée. Il n'existe pas de « permissions API » distinctes ni de contournement par compte de service — les scripts d'automatisation s'exécutent avec les permissions de l'utilisateur dont ils utilisent le jeton.

Si une requête échoue avec `403 Forbidden`, le jeton est valide mais l'utilisateur n'a pas la permission requise. Consultez la page [Utilisateurs et rôles](users.md) pour le registre des permissions.

---

## Archiver et restaurer des fiches { #archiving-and-restoring-cards }

Le `status` d'une fiche ne change que par ses deux routes dédiées : `POST /api/v1/cards/{id}/archive` et `POST /api/v1/cards/{id}/restore`, ou `POST /api/v1/cards/bulk-archive` pour plusieurs fiches. Elles exigent l'autorisation d'archiver la fiche. `PATCH /api/v1/cards/{id}` et la mise à jour groupée répondent `422` lorsqu'on leur envoie un `status` différent ; renvoyer la valeur actuelle est accepté. Un script qui archivait des fiches avec `PATCH` doit utiliser la route d'archivage.

---

## Groupes d'endpoints courants

La référence en direct ci-dessus est la source complète de vérité ; le tableau ci-dessous est une cartographie rapide des groupes les plus utilisés :

| Préfixe | Objet |
|---------|-------|
| `/auth` | Connexion, enregistrement, callback SSO, rafraîchissement de jeton, informations utilisateur courant |
| `/cards` | CRUD sur les fiches (entité centrale), hiérarchie, historique, approbation, export CSV |
| `/relations` | CRUD sur les relations entre fiches |
| `/metamodel` | Types de fiches, champs, sections, sous-types, types de relation |
| `/reports` | KPI du tableau de bord, portefeuille, matrice, cycle de vie, dépendances, coût, qualité des données |
| `/bpm` | Gestion des processus métier — diagrammes, éléments, versions de flux, évaluations |
| `/ppm` | Gestion de portefeuille de projets — initiatives, rapports d'état, OTP, tâches, coûts, risques |
| `/turbolens` | Analyse pilotée par IA (fournisseurs, doublons, sécurité, IA d'architecture) |
| `/risks` | Registre des risques EA (TOGAF Phase G) |
| `/diagrams` | Diagrammes DrawIO |
| `/soaw` | Documents Statement of Architecture Work |
| `/adr` | Architecture Decision Records |
| `/users`, `/roles` | Administration des utilisateurs et des rôles (admin uniquement) |
| `/settings` | Paramètres applicatifs (logo, devise, SMTP, IA, interrupteurs de modules) |
| `/servicenow` | Synchronisation bidirectionnelle CMDB ServiceNow |
| `/events`, `/notifications` | Piste d'audit et notifications utilisateur (y compris flux SSE) |

---

## Pagination, filtres et tri

Les endpoints de liste acceptent un ensemble cohérent de paramètres de requête :

| Paramètre | Description |
|-----------|-------------|
| `page` | Numéro de page (commence à 1) |
| `page_size` | Éléments par page (défaut 50, maximum 200) |
| `sort_by` | Champ de tri (par exemple `name`, `updated_at`) |
| `sort_dir` | `asc` ou `desc` |
| `search` | Filtre plein texte (lorsque pris en charge) |

Les filtres spécifiques à une ressource sont documentés par endpoint dans la référence en direct ci-dessus (par exemple `/cards` accepte `type`, `status`, `parent_id`, `approval_status`).

---

## Événements en temps réel (Server-Sent Events)

`GET /api/v1/events/stream` est une connexion SSE longue durée qui pousse les événements à mesure qu'ils se produisent (fiche créée, mise à jour, approuvée, etc.). Tout client HTTP compatible SSE peut s'abonner — utile pour construire des tableaux de bord en temps réel ou des passerelles de notification externes.

Le paramètre de requête facultatif `scope` choisit ce que transporte la connexion :

| `scope` | Ce que vous recevez |
|---|---|
| `all` (par défaut) | Avec la permission `admin.events`, tous les événements de l'instance. Sans elle, uniquement les événements qui vous sont adressés (par exemple vos propres nouvelles notifications). |
| `self` | Uniquement les événements qui vous sont adressés, quelles que soient vos permissions. |

L'application web se connecte avec `scope=self` : elle n'a besoin que de vos propres notifications pour rafraîchir la cloche et les badges. Un client qui prend trop de retard (plus de 256 événements non lus) est déconnecté, tout comme celui qui cesse de lire pendant 60 secondes (le serveur l'abandonne) ; reconnectez-vous et relisez tout ce que vous gardez synchronisé, car les événements publiés pendant la déconnexion ne sont pas rejoués. Les clients SSE standard, tels que `EventSource` du navigateur, se reconnectent automatiquement. Une connexion ouverte est également vérifiée par rapport au compte toutes les trois minutes, et fermée lorsque la session est terminée ou que les droits avec lesquels elle a été ouverte ont disparu.

---

## Génération de code

Comme l'API est entièrement décrite par OpenAPI 3, vous pouvez générer des clients typés dans tous les langages majeurs :

```bash
# Télécharger le schéma (aucune instance en cours d'exécution requise)
curl https://docs.turbo-ea.org/api/openapi.json -o turbo-ea-openapi.json

# Générer un client Python
openapi-generator-cli generate \
  -i turbo-ea-openapi.json \
  -g python \
  -o ./turbo-ea-client-py

# … ou TypeScript, Go, Java, C#, etc.
```

Pour de l'automatisation Python, le plus simple est généralement `httpx` ou `requests` avec des appels écrits à la main — l'API est suffisamment compacte pour qu'un générateur soit rarement utile.

---

## Limitation de débit

Les endpoints sensibles à l'authentification (login, enregistrement, réinitialisation de mot de passe) sont limités via `slowapi` pour se protéger des attaques par force brute. Les autres endpoints ne sont pas limités par défaut ; si vous devez ralentir un script d'automatisation lourd, faites-le côté client ou derrière votre reverse proxy.

---

## Versionnage et stabilité

- L'API est versionnée via le préfixe `/api/v1`. Une rupture introduirait un `/api/v2` en parallèle.
- Au sein de `v1`, des changements additifs (nouveaux endpoints, nouveaux champs optionnels) peuvent paraître en versions mineures et correctives. Les suppressions ou changements de contrat sont réservés à un saut de version majeure.
- La version courante est renvoyée par `GET /api/health` afin que l'automatisation détecte les mises à niveau.

---

## Dépannage

| Problème | Solution |
|----------|----------|
| `/api/docs` renvoie 404 sur votre propre instance | Swagger UI est désactivée en production. Définissez `ENVIRONMENT=development` et redémarrez le backend, ou utilisez la référence en direct ci-dessus. |
| La référence en direct ci-dessus est vide | Vérifiez la console du navigateur — l'embed charge `/api/openapi.json` ; les proxys d'entreprise ou les bloqueurs stricts bloquent parfois les scripts servis par CDN. |
| `401 Unauthorized` | Jeton manquant, malformé ou expiré. Réauthentifiez-vous via `/auth/login` ou `/auth/refresh`. |
| `403 Forbidden` | Le jeton est valide mais l'utilisateur n'a pas la permission requise. Vérifiez son rôle dans [Utilisateurs et rôles](users.md). |
| `422 Unprocessable Entity` | La validation Pydantic a échoué. Le corps de la réponse liste les champs invalides et la raison. |
| Erreurs CORS depuis une application navigateur | Ajoutez l'origine du frontend à `ALLOWED_ORIGINS` dans `.env` et redémarrez le backend. |
