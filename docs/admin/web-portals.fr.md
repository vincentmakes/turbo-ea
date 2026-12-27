# Portails web

La fonctionnalité **Portails web** (**Admin > Paramètres > Portails web**) vous permet de créer des **vues publiques en lecture seule** de données de fiches sélectionnées -- accessibles sans authentification via une URL unique.

![Administration des portails web](../assets/img/fr/30_admin_parametres_portails_web.png)

## Cas d'utilisation

Les portails web sont utiles pour partager des informations d'architecture avec des parties prenantes qui n'ont pas de compte Turbo EA :

- **Catalogue technologique** -- Partager le paysage applicatif avec les utilisateurs métier
- **Annuaire de services** -- Publier les services IT et leurs responsables
- **Carte de capacités** -- Fournir une vue publique des capacités métier

## Type de portail

Chaque portail publie l'une de trois vues, choisie via **Type de portail** :

| Type | Ce que voient les visiteurs |
|------|-----------------------------|
| **Liste de fiches** | Une grille de fiches consultable et filtrable — le portail classique, configuré avec les propriétés ci-dessous. |
| **Tableau de portefeuille PPM** | Le [tableau de portefeuille PPM](../guide/ppm.md) en lecture seule — échéancier, indicateurs de santé et budget contre réalisé pour chaque initiative active. |
| **Navigateur de processus** | La [Maison des processus](../guide/bpm.md) en lecture seule — votre hiérarchie de processus métier et le flux BPMN publié de chaque processus. |

### Portails de portefeuille PPM

Choisir **Tableau de portefeuille PPM** transforme le portail en vue de direction de
votre portefeuille de projets, accessible par un lien public **sans compte, sans licence
et sans connexion**. Conçu pour le cas fréquent où la direction souhaite de la visibilité
sur le portefeuille sans gérer d'identifiants supplémentaires.

Le tableau porte toujours sur les fiches **Initiative** ; le sélecteur de type de fiche
est donc verrouillé. Les filtres par **sous-types** et par **étiquettes** restent actifs,
ce qui permet de publier un seul programme plutôt que tout le portefeuille.

Les visiteurs voient le même tableau que votre équipe dans Turbo EA : l'échéancier
trimestriel, les indicateurs délai/coût/périmètre, les barres CapEx et OpEx (lorsque vous les publiez), le
regroupement par n'importe quel type de fiche lié, et l'aperçu du rapport d'avancement
au survol de la date **Dernier rapport**. Cliquer sur une initiative mène dans Turbo EA
derrière la connexion habituelle — une fois connecté, vous arrivez sur l'initiative cliquée.

Trois interrupteurs contrôlent ce que le tableau publié révèle :

| Interrupteur | Par défaut | Publie |
|--------------|------------|--------|
| **Afficher le budget et les dépenses réelles** | **Désactivé** | Les barres CapEx et OpEx et le budget total. Désactivé par défaut, car le tableau est ouvert à toute personne disposant du lien |
| **Afficher les commentaires des rapports d'avancement** | Activé | Résumé, réalisations et prochaines étapes dans l'aperçu au survol. La date du rapport et les indicateurs de santé sont toujours affichés |
| **Afficher les noms des chefs de projet** | **Désactivé** | Les noms des chefs de projet et des auteurs de rapports. Désactivé par défaut car les noms sont des données personnelles |

!!! warning "Portails enregistrés avant la version 2.249.1"
    L'option de budget était auparavant activée par défaut. Un portail enregistré avec
    cette option activée continue de publier les CapEx, les OpEx et le budget total :
    ouvrez le portail ici et désactivez-la si ce n'était pas voulu. Un portail créé via
    l'API sans ce réglage cesse d'afficher les budgets après la mise à niveau.

Le tableau s'ouvre également sur un regroupement et un sous-type de votre choix :

| Paramètre | Par défaut | Effet |
|-----------|------------|-------|
| **S'ouvre groupé par** | Organisation | Le regroupement affiché en premier |
| **S'ouvre sur le sous-type** | Tous | Le sous-type sélectionné en premier |

**S'ouvre groupé par** accepte aussi un sous-type d'initiative : le tableau s'ouvre alors avec un groupe par initiative de ce sous-type (voir [Gestion de portefeuille de projets](../guide/ppm.md)). Un sous-type que le propre filtre de sous-type du portail exclut n'est pas proposé : le portail ne publierait aucune de ces initiatives, et chaque ligne se retrouverait sous « Non groupé ».

Ce ne sont que des points de départ : un visiteur peut changer l'un ou l'autre, et
rien n'est mémorisé — rouvrir le portail revient à votre configuration. À ne pas
confondre avec le **filtre par sous-types** ci-dessus, qui décide quelles
initiatives sont publiées.

!!! note
    Certaines choses ne sont jamais publiées, quel que soit votre choix : les champs de
    coût stockés sur la fiche Initiative elle-même, les adresses e-mail des utilisateurs,
    et tout ce qui figure sur la page de détail d'une initiative — lots de travaux, jalons,
    risques, tâches et historique des rapports restent derrière la connexion.

Un portail de portefeuille peut être protégé par SSO comme n'importe quel autre portail.
Désactiver le module PPM dans **Admin > Paramètres** rend immédiatement inaccessibles
tous les portails de portefeuille, sans avoir à les dépublier un par un.

### Portails navigateur de processus

Choisir **Navigateur de processus** transforme le portail en une vue en lecture
seule de votre **Maison des processus**, accessible par un lien public **sans
compte, sans licence et sans connexion**. Il s'adresse à ceux qui ont le plus
besoin de comprendre le fonctionnement de l'organisation et qui ont le moins de
chances d'avoir un accès : nouveaux arrivants, auditeurs, équipes opérationnelles
et partenaires externes.

Le portail est toujours limité aux fiches **Processus métier**, le sélecteur de
type de fiche est donc verrouillé. Les filtres **sous-types** et **étiquettes**
s'appliquent toujours : c'est ainsi que vous publiez une branche de la maison
plutôt que l'ensemble.

Les visiteurs obtiennent la même maison que votre équipe dans Turbo EA : la
hiérarchie groupée en lignes par type de processus, le curseur de niveau, le zoom
et le fil d'Ariane, la recherche, les colorations, le filtre par organisation et le
choix du nombre de colonnes. L'ouverture d'un processus affiche sa vue d'ensemble,
ses étapes et son **flux BPMN publié** — en plein écran, avec déplacement et zoom,
exactement comme le voit votre équipe.

Deux réglages et deux états d'ouverture contrôlent la maison publiée :

| Réglage | Défaut | Effet |
|---------|--------|-------|
| **Afficher les systèmes liés à chaque étape** | **Désactivé** | Les noms des applications, objets de données, composants informatiques et organisations liés à chaque étape. Désactivé par défaut car cela révèle quels systèmes exécutent vos processus |
| **S'ouvre au niveau** | 2 | Profondeur de hiérarchie affichée en premier |
| **S'ouvre coloré par** | Type de processus | Quel attribut colore les cases en premier |

Les deux derniers ne sont qu'un point de départ — un visiteur peut modifier chaque
contrôle, et rien n'est mémorisé : rouvrir le portail revient à votre configuration.

!!! note
    Certaines choses ne sont jamais publiées, quel que soit votre choix : les
    applications, objets de données et coûts derrière un processus, la matrice
    Processus × Application et la vue des dépendances, ainsi que tout BPMN non
    **publié** — brouillons, versions en attente, archivées et retirées restent
    derrière la connexion.

Contrairement à un portail portefeuille, dont les lignes mènent dans Turbo EA après
la connexion habituelle, un portail navigateur de processus **ne mène nulle part**.
C'est délibéré : une maison publiée pour des lecteurs sans compte doit répondre à
« comment faisons-nous cela » sans présenter une porte qu'ils ne peuvent pas ouvrir.

Un portail navigateur de processus peut être protégé par SSO comme tout autre
portail. Désactiver le module BPM dans **Admin > Paramètres** éteint immédiatement
tous les portails de processus ; il n'est pas nécessaire de les dépublier un par un.

## Protection de l'accès

Chaque portail possède un **mode d'accès** qui détermine qui peut l'ouvrir :

| Mode | Comportement |
|------|--------------|
| **Toute personne disposant du lien** | Une fois publié, le portail est lisible par tous — toute personne connaissant l'URL peut le consulter. C'est le mode par défaut et le comportement historique. |
| **Se connecter via SSO** | Les visiteurs doivent s'authentifier auprès du fournisseur d'identité de votre organisation avant qu'aucune donnée ne s'affiche. |

Le **mode SSO** réutilise l'authentification unique déjà configurée sous **Admin > Paramètres > Authentification** et protège les portails **sans** gérer d'utilisateurs supplémentaires :

- Les visiteurs se connectent via votre fournisseur d'identité, mais ne sont **jamais créés comme utilisateurs Turbo EA** — aucun compte, aucun rôle, aucune licence.
- Le visiteur obtient une session éphémère, propre au portail : 8 heures par défaut, durée réglable en minutes avec la variable d'environnement `PORTAL_TOKEN_EXPIRE_MINUTES` du backend. Rien n'est affiché avant la connexion.
- Vous pouvez éventuellement définir une liste de **domaines de messagerie autorisés** pour restreindre l'accès à certains domaines (par ex. `entreprise.com`). Laissez vide pour autoriser tout utilisateur authentifié par votre fournisseur d'identité.

!!! note
    **Se connecter via SSO** n'est disponible qu'une fois l'authentification unique configurée. Il réutilise la même URI de redirection que la connexion normale (`/auth/callback`) auprès de votre fournisseur d'identité, donc **aucune configuration supplémentaire n'est nécessaire** — si la connexion fonctionne, le SSO du portail fonctionne. Les visiteurs disposant d'une session active auprès du fournisseur d'identité sont connectés automatiquement, sans clic. Dépublier un portail révoque immédiatement l'accès dans tous les modes.

### Bonne pratique : limiter qui peut atteindre un portail

Un portail publie des données de votre référentiel d'architecture : décidez donc qui peut l'atteindre de la même façon que pour Turbo EA lui-même (voir [Exposition réseau](../getting-started/setup.md#exposition-reseau)).

- **Gardez un portail au contenu interne sur votre réseau interne.** Ne laissez que les appareils d'entreprise approuvés y accéder, via votre VPN ou une passerelle d'accès zero trust, avec des règles réseau en amont de Turbo EA.
- **Choisissez « Se connecter via SSO » pour tout ce qui n'est pas destiné à tout le monde.** Les règles réseau et le SSO se complètent ; aucun ne remplace l'autre.
- **N'ouvrez un portail à Internet en mode « Toute personne disposant du lien » que pour un contenu que vous publieriez sur votre site web.** Dans ce mode, le lien est la seule protection : quiconque le possède peut lire le portail.

## Création d'un portail

1. Naviguez vers **Admin > Paramètres > Portails web**
2. Cliquez sur **+ Nouveau portail**
3. Configurez le portail :

| Champ | Description |
|-------|-------------|
| **Nom** | Nom d'affichage du portail |
| **Slug** | Identifiant compatible URL (généré automatiquement à partir du nom, modifiable). Le portail sera accessible à `/portal/{slug}` |
| **Type de fiche** | Quel type de fiche afficher |
| **Sous-types** | Optionnellement restreindre à des sous-types spécifiques |
| **Afficher le logo** | Si le logo de la plateforme doit être affiché sur le portail |

### Filtres des fiches

Sur un portail **Liste de fiches**, la section **Filtres des fiches** restreint le portail aux fiches correspondantes. C'est le même jeu de filtres que celui du [rapport de portefeuille d'applications](../guide/reports.md) :

![Filtres des fiches dans la boîte de dialogue du portail](../assets/img/fr/102_admin_portail_web_filtres_fiches.png)

| Ligne | N'affiche que les fiches… |
|-------|---------------------------|
| **Lié par** | liées à l'une des fiches choisies — un contrôle par type de fiche lié, plus un par relation lorsque plusieurs relations mènent au même type. **Inclure les sous-fiches** compte aussi une fiche liée à un élément situé sous une sélection |
| **Étiquettes** | portant une étiquette choisie : n'importe quelle étiquette d'un même groupe, et une de chaque groupe dans lequel vous choisissez |
| **Champs** | ayant un sous-type choisi, ou une valeur choisie dans l'un des champs de sélection ou oui/non de la fiche Les champs texte, nombre et date peuvent être ajoutés via **Ajouter un filtre** : un champ texte conserve les fiches dont la valeur contient ce que vous saisissez (sans tenir compte de la casse), un champ nombre ou pourcentage les fiches comprises entre un minimum et un maximum, un champ date les fiches comprises entre deux jours |
| **Sous-types de relation** | ayant une relation dont l'attribut (par exemple *Type d'usage*) porte une valeur choisie |
| **Parties prenantes** | où l'une des personnes choisies tient le rôle — un contrôle par rôle de partie prenante du type de fiche, proposant les personnes qui tiennent ce rôle sur ses fiches. Les choix au sein d'un rôle sont des alternatives ; les choix dans deux rôles doivent être tous deux satisfaits. **(vide)** conserve les fiches où personne ne tient le rôle |

Chaque contrôle de sélection propose aussi **(vide)**, pour les fiches sans valeur, sans relation ou sans sous-type ; un filtre texte, nombre ou date ne conserve que les fiches qui ont une valeur. Un portail ne filtre jamais sur les champs de coût : la boîte de dialogue ne les propose pas, quelles que soient vos propres permissions. Les visiteurs ne voient que les fiches correspondantes : les filtres qu'ils choisissent sur le portail restreignent encore la liste, jamais ne l'élargissent, et les réglages de filtre eux-mêmes ne sont jamais envoyés au navigateur du visiteur.

!!! note
    Un portail créé avant la version 2.178.0 conserve ses filtres de sous-types et d'étiquettes tels quels jusqu'à son prochain enregistrement. Ensuite, des étiquettes choisies dans deux groupes différents doivent toutes deux figurer sur une fiche, comme dans le rapport de portefeuille.

La ligne **Parties prenantes** n'est affichée qu'à un administrateur autorisé à voir qui est affecté aux fiches du type du portail (**Voir les parties prenantes**). Un administrateur sans cette permission peut toujours modifier le portail, et un filtre de parties prenantes défini par quelqu'un d'autre reste exactement tel quel lorsqu'il enregistre, mais il ne peut ni le définir, ni le modifier, ni le retirer : envoyer un filtre de parties prenantes, ou changer la vue ou le type de fiche d'un portail qui en a un, est refusé. Il peut toujours dépublier ou supprimer le portail. La boîte de dialogue lui indique quand un tel filtre s'applique et combien de rôles il couvre, sans montrer qui il retient, et, sur un tel portail, verrouille le **Type de portail** et le type de fiche.

Lorsqu'un filtre de parties prenantes choisit des personnes pour un rôle qui n'est plus actif sur le type de fiche, la page publiée continue de l'appliquer. La boîte de dialogue le signale au-dessus des lignes de filtre et, pour un administrateur disposant de **Voir les parties prenantes**, propose **Retirer** pour abandonner ces choix ; **Tout effacer** les laisse en place.

!!! warning
    Toute personne pouvant consulter une fiche peut s'en déclarer **Observateur**. Un filtre qui choisit des personnes pour le rôle Observateur permet donc à ces personnes d'ajouter des fiches à la page publiée, et la boîte de dialogue le signale.

Les portails de portefeuille PPM et de navigateur de processus conservent leurs propres sélecteurs **Sous-types** et **Étiquettes**.

## Configuration de la visibilité

Pour chaque portail, vous contrôlez exactement quelles informations sont visibles.

Le tableau d'affichage présente les lignes par groupes : **Général** (les propriétés intégrées), puis chaque section de la mise en page du type de fiche avec ses champs, sous **Champs personnalisés**, puis **Éléments liés**. La ligne d'en-tête de chaque groupe comporte une case à cocher dans chaque colonne, qui coche ou décoche d'un coup toutes les lignes du groupe ; elle est à moitié remplie tant que seules certaines lignes sont cochées. La flèche au début d'une ligne d'en-tête replie le groupe, et ses cases continuent de fonctionner lorsqu'il est replié : une longue section, par exemple celle qu'ajoute une extension, peut ainsi être activée ou désactivée sans l'ouvrir.

Il y a deux contextes :

### Propriétés de la vue liste

Quelles colonnes/propriétés apparaissent dans la liste des fiches :

- **Propriétés intégrées** : description, cycle de vie, tags, qualité des données, statut d'approbation
- **Champs personnalisés** : Chaque champ du schema du type de fiche, regroupé par section, peut être activé/désactivé un par un ou section par section

La barre de **qualité des données** est le score de complétude de la fiche — combien de ses
champs sont renseignés — et non l'avancement du projet. Pour publier l'avancement réel d'une
Initiative, ajoutez un champ **Pourcentage** au type Initiative, alimentez-le par un calcul sur
`ppm.completion` et cochez ce champ ici ; la recette se trouve dans
[Calculs](calculations.md#show-initiative-progress-on-a-card-or-a-portal).

### Propriétés de la vue détail

Quelles informations apparaissent lorsqu'un visiteur clique sur une fiche :

- Mêmes contrôles de bascule que la vue liste, mais pour le panneau de détail développé

### Filtres visiteur

Sur un portail **Liste de fiches**, le tableau d'affichage comporte une troisième colonne, **Filtre visiteur**. Une ligne cochée apparaît dans la barre de filtres des visiteurs :

- **Sous-type** (une ligne à part, lorsque le type de fiche a des sous-types), **Tags**, chaque **type de relation** et chaque champ filtrable : champs de sélection et oui/non (choix de valeurs, **(vide)** compris), champs texte (« contient »), champs nombre et pourcentage (une plage) et champs date (une plage).
- **Un filtre exige que la propriété soit affichée.** Une ligne affichée ni sur la fiche résumée ni dans le détail étendu a sa case de filtre grisée : un visiteur ne peut jamais filtrer sur ce que le portail ne publie pas.
- **Les champs de coût ne sont jamais filtrables sur un portail** et n'ont pas de case.
- **Parties prenantes** (la ligne dans **Général**) offre aux visiteurs un filtre par rôle de partie prenante, listant les noms des personnes qui tiennent ce rôle sur les fiches affichées par le portail. Il n'est proposé que tant que le portail affiche les parties prenantes, il n'est jamais coché par défaut, et les visiteurs ne peuvent pas l'ajouter via **Ajouter un filtre** : tant que vous ne le cochez pas, le portail ignore tout filtre de parties prenantes qui lui est envoyé. Les visiteurs filtrent par nom d'affichage : deux personnes portant le même nom forment un seul choix. Seul un administrateur disposant de **Voir les parties prenantes** sur le type de fiche du portail peut le cocher ; un administrateur qui en est dépourvu peut le laisser coché ou le décocher, jamais le cocher sur un portail où il est désactivé, ni le garder coché en changeant le type de fiche.

Tant que vous ne modifiez pas la colonne, elle suit la valeur par défaut : le sous-type, les tags, chaque champ de sélection affiché avec des options et chaque type de relation affiché — la barre de filtres que les portails ont toujours eue — moins les champs d'une section marquée **Masqué des filtres** dans la disposition de la fiche. Tant que la colonne reste à sa valeur par défaut, rien n'est enregistré : un champ ajouté plus tard au type de fiche suit donc la même règle.

Sous le tableau, **Les visiteurs peuvent ajouter d'autres filtres** (activé par défaut) permet aux visiteurs d'ajouter tout autre champ affiché via une pastille **Ajouter un filtre** dans leur barre de filtres. Leur navigateur mémorise les champs ajoutés, jamais les valeurs. Les filtres de sous-type, de tags et de relation n'y sont pas proposés : ils n'apparaissent que s'ils sont cochés. Désactivez l'option et les visiteurs obtiennent exactement les filtres cochés ; le portail ignore tout autre filtre qui lui est envoyé.

Les filtres visiteur restreignent toujours les fiches que conservent les filtres de fiches du portail, sans jamais les élargir. Un filtre de tags correspond comme dans les rapports : n'importe quel tag au sein d'un groupe, et un de chaque groupe choisi.

## Accès au portail

Les portails sont accessibles à :

```
https://votre-domaine-turbo-ea/portal/{slug}
```

Aucune connexion n'est requise. Les visiteurs peuvent parcourir la liste des fiches, rechercher et consulter les détails des fiches -- mais seules les propriétés que vous avez activées sont affichées.

Sur un portail de type **Liste de fiches**, le champ de recherche porte sur le nom de la fiche, ainsi que sur la description tant que la ligne **Description** est activée pour le portail. L'alias d'une fiche n'est pas pris en compte par la recherche sur un portail.

!!! note
    Les portails sont en lecture seule. Les visiteurs ne peuvent pas modifier, commenter ou interagir avec les fiches. Les commentaires et l'historique ne sont jamais exposés sur les portails. Les parties prenantes ne sont affichées que tant que la ligne **Parties prenantes** est activée, et uniquement sous la forme d'un rôle et d'un nom d'affichage — jamais l'identifiant ni l'adresse e-mail d'un utilisateur.
