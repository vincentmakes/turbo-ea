# Métamodèle

Le **Métamodèle** définit l'ensemble de la structure de données de votre plateforme -- quels types de fiches existent, quels champs elles possèdent, comment elles sont reliées entre elles, et comment les pages de détail des fiches sont disposées. Tout est **piloté par les données** : vous configurez le métamodèle via l'interface d'administration, sans modifier le code.

![Configuration du métamodèle](../assets/img/fr/20_admin_metamodele.png)

Naviguez vers **Admin > Métamodèle** pour accéder à l'éditeur de métamodèle. Il comporte sept onglets : **Types de fiches**, **Types de relations**, **Calculs**, **Tags**, **Graphe du métamodèle**, **Principes EA** et **Réglementations de conformité**.

## Types de fiches

L'onglet Types de fiches liste tous les types du système. Turbo EA est livré avec 14 types intégrés répartis sur quatre couches d'architecture :

| Couche | Types |
|--------|-------|
| **Stratégie et transformation** | Objectif, Plateforme, Initiative |
| **Architecture métier** | Organisation, Capacité Métier, Contexte Métier, Processus Métier |
| **Application et données** | Application, Interface, Objet de Données |
| **Architecture technique** | Composant IT, Catégorie Technique, Fournisseur, Système |

### Catégories (couches d'architecture)

Chaque type de fiche appartient à une **catégorie** — la couche d'architecture sous laquelle il est regroupé. L'ordre des catégories est celui des couches partout où elles sont dessinées : le filtre de types de l'inventaire, le **graphe du métamodèle** et les couloirs de la Layered Dependency View, chacune dans la couleur de sa catégorie et dans la langue du lecteur.

- **Les quatre couches intégrées sont verrouillées.** Stratégie et transformation, Architecture métier, Application et données et Architecture technique ne peuvent être ni renommées, ni recolorées, ni supprimées, et sont traduites dans toutes les langues prises en charge.
- **Créez les vôtres.** Dans le champ **Catégorie** de l'éditeur de type ou de **+ Nouveau type**, saisissez un nom qui n'existe pas encore et choisissez **Créer la catégorie « … »**. Choisissez une couleur, ajoutez éventuellement des traductions, et le type rejoint la nouvelle catégorie.
- **Déplacez n'importe quel type.** Les types intégrés peuvent aussi être déplacés — placez par exemple Interface dans une couche personnalisée *Intégration*.
- **Gérer les catégories.** Le bouton **Gérer les catégories**, à côté de **+ Nouveau type**, liste toutes les catégories avec leur couleur et le nombre de types de fiches qui les utilisent. Les flèches changent l'ordre des couches (une couche personnalisée peut se placer entre deux couches intégrées), le crayon renomme, recolore ou traduit une catégorie personnalisée, et la corbeille la supprime. Une catégorie encore utilisée par un type de fiche ne peut pas être supprimée — déplacez d'abord ses types vers une autre catégorie.

![Gérer les catégories](../assets/img/fr/100_admin_metamodele_categories.png)

### Création d'un type personnalisé

Cliquez sur **+ Nouveau type** pour créer un type de fiche personnalisé. Configurez :

| Champ | Description |
|-------|-------------|
| **Clé** | Identifiant unique (une lettre suivie de lettres et de chiffres, sans espaces ni autres caractères, par exemple `myCustomType`) -- ne peut pas être modifié après la création |
| **Libellé** | Nom d'affichage dans l'interface |
| **Icône** | Nom de l'icône Google Material Symbol |
| **Couleur** | Couleur de marque pour le type (utilisée dans l'inventaire, les rapports et les diagrammes) |
| **Catégorie** | La couche d'architecture sous laquelle le type est regroupé — choisissez une catégorie existante ou saisissez un nouveau nom pour en créer une (voir [Catégories](#categories-couches-darchitecture)) |
| **Élément ArchiMate** | Facultatif : l'élément ArchiMate sous lequel les fiches de ce type sont dessinées dans les diagrammes ArchiMate (voir [Association ArchiMate®](#archimate-mapping)) |
| **À une hiérarchie** | Si les fiches de ce type peuvent avoir des relations parent/enfant |
| **Autoriser les logos personnalisés** | Si les éditeurs peuvent téléverser un logo par fiche, affiché à la place de l'icône du type (activé par défaut pour Application et Composant informatique) |

### Modification d'un type

Cliquez sur n'importe quel type pour ouvrir le **Tiroir de détail du type**. Vous pouvez y configurer :

#### Couleur du type

Chaque type de fiche — y compris les types intégrés — a une couleur personnalisable, utilisée dans l'inventaire, les rapports, les vues de dépendances et les diagrammes. Cela permet d'aligner Turbo EA sur les conventions visuelles de votre organisation. Pour colorer en une seule étape tous les types de fiche associés selon leur couche ArchiMate®, utilisez **Appliquer les couleurs ArchiMate** (voir [Couleurs ArchiMate](#archimate-colours)).

- Choisissez une couleur avec la pastille de couleur du panneau. Un avertissement apparaît lorsque la couleur choisie offre un contraste très faible sur fond clair ou sombre.
- Les types intégrés affichent un bouton de **réinitialisation** à côté de la pastille dès que la couleur diffère de la valeur par défaut de Turbo EA, afin de toujours pouvoir revenir à la palette standard.
- Le texte affiché sur les couleurs de type (puces, formes de diagramme) bascule automatiquement entre noir et blanc pour rester lisible, en mode clair comme en mode sombre.
- Le sélecteur affiche un **aperçu en direct** à côté de la palette : nom du type, puce, icône de fiche, sous-type, pastille d'ID de fiche et nœud de vue de dépendances, rendus une fois en mode clair et une fois en mode sombre, mis à jour au fil de la sélection.

#### Champs { #fields }

Les champs définissent les attributs personnalisés disponibles sur les fiches de ce type. Chaque champ possède :

| Paramètre | Description |
|-----------|-------------|
| **Clé** | Identifiant unique du champ |
| **Libellé** | Nom d'affichage |
| **Type** | text, multiline_text, number, cost, percentage, boolean, date, url, single_select ou multiple_select. Un pourcentage est un nombre de 0 à 100, affiché sous forme de barre de progression et modifié avec un curseur ou saisi exactement. Un booléen se choisit dans une liste Oui / Non, **Aucun** l'efface ; il s'affiche sous forme de pastille verte *Oui* ou bleue *Non*, ou sous la forme — s'il n'est pas renseigné, ce que le filtre **(vide)** de l'inventaire retrouve |
| **Options** | Pour les champs de sélection : les choix disponibles avec libellés et couleurs optionnelles. Réordonnez-les avec les flèches haut et bas à côté de chaque option : les menus et les filtres listent les options dans cet ordre, et les puces d'une valeur à choix multiple le suivent sur chaque fiche. |
| **Texte d'aide** | Conseil facultatif pour le champ. Pendant la lecture d'une fiche, il apparaît sous forme d'icône d'information à côté du libellé du champ (survolez-la ou donnez-lui le focus pour lire le texte) et sous forme d'infobulle sur l'en-tête de colonne du champ dans l'Inventaire ; pendant l'édition d'une fiche, la même icône se trouve à côté du champ. Il se rédige par langue et peut être défini par tout administrateur du métamodèle ; sur un champ apporté par une extension, il est en lecture seule |
| **Obligatoire** | Si le champ est obligatoire — voir les règles d'application ci-dessous |
| **Qualité des données** | La contribution de chaque champ au score est gérée dans le panneau **Qualité des données** (voir ci-dessous) |
| **Lecture seule** | Empêche la modification manuelle (utile pour les champs calculés) |

**Application des champs obligatoires.** La création d'une fiche n'exige jamais ces champs — les fiches peuvent être créées rapidement et complétées plus tard. Tant qu'un champ obligatoire reste vide, le score de qualité des données de la fiche reste à **0** et la page de détail affiche un bandeau d'avertissement listant les champs à remplir. Lors de la modification d'une section de fiche, un champ obligatoire encore vide est signalé par une note mais n'empêche pas l'enregistrement de la section, ce qui permet de compléter une fiche champ par champ ; vider un champ obligatoire déjà renseigné est refusé, aussi bien dans l'éditeur que par l'API. Les champs booléens et en lecture seule (calculés) sont exemptés.

Les attributs intégrés Description, Cycle de vie et Sous-type ne sont pas des champs, mais chacun a sa propre ligne dans l'éditeur de type de fiche, avec un bouton de modification, où il peut être rendu obligatoire (voir [Attributs intégrés obligatoires](#required-built-in-attributes)).

Cliquez sur **+ Ajouter un champ** pour créer un nouveau champ, ou cliquez sur un champ existant pour le modifier dans le **Dialogue de l'éditeur de champs**.

#### Sections

Les champs sont organisés en **sections** sur la page de détail des fiches. Vous pouvez :

- Créer des sections nommées pour regrouper des champs liés
- Définir les sections en disposition **1 colonne** ou **2 colonnes**
- Organiser les champs en **groupes** au sein d'une section (rendus comme des sous-en-tetes repliables)
- Réorganiser les champs au sein d'une section par glisser-déposer, et déplacer un champ vers une autre section via son action **déplacer**
- Sortir un champ de son groupe en le déposant sur la zone **Déposez ici pour sortir un champ de son groupe**, en bas de chaque colonne qui contient un groupe — le champ arrive à la fin de cette colonne, hors groupe

Le nom de section special `__description` ajoute les champs à la section Description de la page de détail des fiches.

#### ID de fiche

Activez la **génération d'ID de fiche** pour attribuer aux fiches de ce type un ID stable et lisible (par exemple `APP-00001`). L'ID apparaît sous forme de pastille copiable à côté du type de la fiche, comme colonne optionnelle (triable et filtrable) dans l'inventaire, dans les exports Excel et dans les formules des champs calculés (via `data.reference`).

Le **numéro est toujours généré automatiquement** ; vous ne contrôlez que le **préfixe**. À l'activation, un préfixe suggéré (dérivé du nom du type, ex. `APP-`) s'affiche sous forme de texte — cliquez sur le crayon pour le modifier. Deux réglages ajustent le numéro :

- **Début** — le premier numéro de la série (par défaut `1`).
- **Chiffres min.** — largeur du remplissage par des zéros (par défaut `5`), donc `1` s'affiche `00001`. C'est un minimum ; les numéros s'allongent une fois dépassés. Un **Exemple** affiche en direct le premier ID.

Les ID sont **uniques globalement, en lecture seule, jamais réutilisés ni modifiés**. La séquence de numéros est suivie **par préfixe sur tout l'espace de travail** : deux types partageant un préfixe forment une seule série continue et sans collision. Dès qu'une fiche de ce type a un ID, tout le format — préfixe, début et chiffres min. — est verrouillé (les champs deviennent en lecture seule) ; vous pouvez encore désactiver la génération. L'enregistrement n'attribue jamais d'ID aux fiches existantes ; utilisez le bouton dédié **Générer les ID** pour combler le retard à la demande (avec barre de progression et confirmation).

#### Évaluation de la qualité des données { #data-quality-scoring }

Le score de **qualité des données** d'une fiche mesure de manière pondérée son niveau de complétude. Chaque facteur contributeur – chaque champ ainsi que cinq facteurs intégrés – est géré au même endroit : l'onglet **Qualité des données** de l'éditeur de type de fiche. (L'éditeur est organisé en onglets – Principal, Relations, Rôles des parties prenantes et Qualité des données – les traductions sont accessibles via l'icône de l'en-tête.)

**Les champs obligatoires priment sur le score.** Tant qu'un champ obligatoire d'une fiche reste vide, son score reste à **0** quelles que soient les pondérations — le calcul pondéré ne s'applique qu'une fois tous les champs obligatoires remplis (les champs booléens et en lecture seule sont exemptés ; voir le réglage **Obligatoire** ci-dessus). Il en va de même pour un [attribut intégré obligatoire](#required-built-in-attributes) encore vide, et pour un [rôle de partie prenante obligatoire](#required-stakeholder-roles) que personne n'occupe sur la fiche.

Un champ est considéré comme renseigné dès qu'il contient une valeur. Pour un champ Oui / Non, **Oui** comme **Non** comptent — seul **Aucun** est vide — et un champ numérique compte lorsqu'il contient 0.

L'importance de chaque facteur se règle avec un simple curseur à quatre niveaux, qui affiche aussi le nombre sous-jacent :

- **Ignorer (0)** – entièrement exclu du score.
- **Normale (1)** – compte une fois (par défaut).
- **Important (2)** – compte deux fois plus.
- **Critique (3)** – compte trois fois plus.

Le panneau liste les cinq **facteurs intégrés** – **Description**, **Cycle de vie** (selon qu'une date de cycle de vie est renseignée), **Relations obligatoires**, **Étiquettes obligatoires** et **Rôles des parties prenantes** (un seul emplacement, satisfait dès qu'une personne est affectée à la fiche dans un rôle qui compte pour la qualité des données) – suivis de chaque champ regroupé par section, avec le même curseur. Par exemple, réglez le **Cycle de vie** sur *Ignorer* pour un type dont les fiches ne portent légitimement jamais de dates, afin qu'elles ne soient pas pénalisées. Une importance *Ignorer* ne fait que retirer un facteur du score pondéré : si Description ou Cycle de vie est aussi un [attribut intégré obligatoire](#required-built-in-attributes), un attribut vide ramène quand même le score à 0, tout comme un [rôle de partie prenante obligatoire](#required-stakeholder-roles) que personne n'occupe, quelle que soit l'importance des **Rôles des parties prenantes**.

Une barre de **composition du score**, sous les [exigences d'approbation](#approval-requirements), montre la part de chaque facteur dans le score maximal possible, pour voir d'un coup d'œil quels facteurs dominent. Dans la mise en page de la fiche de l'onglet **Principal**, chaque champ – ainsi que les sections intégrées Description, Cycle de vie et Relations – affiche un petit badge avec son niveau actuel, pour voir la pondération sans quitter cet onglet.

Les utilisateurs voient le résultat facteur par facteur sur la fiche elle-même : le survol de l'anneau de qualité des données liste les éléments qui augmenteraient le plus le score, et un clic ouvre le détail complet (voir [Détail d'une fiche](../guide/card-details.md#card-header)).

Modifier une importance recalcule immédiatement le score de chaque fiche existante de ce type. Les nouveaux champs sont *Normale* par défaut et comptent donc dans le score dès que vous les ajoutez.

#### Exigences d'approbation { #approval-requirements }

Une fiche ne peut jamais être approuvée tant que ses **relations obligatoires** et ses **groupes de tags obligatoires** ne sont pas en place. Deux règles supplémentaires peuvent être activées par type de fiche, dans le bloc **Exigences d’approbation** en haut de l'onglet **Qualité des données** de l'éditeur de type de fiche. Toutes deux sont **désactivées par défaut**. Chaque modification est enregistrée dès qu'elle est faite — un interrupteur dès que vous le basculez, le score minimal dès que vous quittez le champ ou appuyez sur Entrée —, il n'y a donc pas de bouton **Enregistrer** sur lequel cliquer.

- **Les champs obligatoires doivent être remplis** — une fiche ne peut pas être approuvée tant que l'un de ses champs obligatoires est vide. Obligatoire désigne le réglage **Obligatoire** du champ (voir [Champs](#fields)) ; les champs masqués pour le sous-type de la fiche, les champs oui/non et les champs en lecture seule ne comptent jamais. Les [attributs intégrés obligatoires](#required-built-in-attributes) et les [rôles de parties prenantes obligatoires](#required-stakeholder-roles) comptent aussi. Un champ obligatoire ou un attribut intégré vide, ou un rôle obligatoire que personne n'occupe, ramène déjà le score de qualité des données de la fiche à **0**, elle échoue donc aussi à tout score minimal ci-dessous.
- **Qualité des données minimale** — une fiche ne peut pas être approuvée tant que son score est inférieur au pourcentage défini dans **Score minimal** (1–100), le champ qui apparaît une fois l'interrupteur activé. La comparaison utilise le score tel que les utilisateurs le voient sur la fiche, arrondi au pourcentage entier : avec un minimum de 70, une fiche affichant 70 % passe et une fiche affichant 69 % non.

Les règles s'appliquent **uniquement au moment où une fiche est approuvée** :

- Les fiches déjà approuvées le restent. Activer une règle, relever le minimum ou un score qui baisse ensuite ne révoque aucune approbation. Modifier une fiche approuvée la fait toujours passer à **Rompu**, comme auparavant, et elle doit alors respecter les règles pour être de nouveau approuvée.
- **Rejeter** et **Remettre en brouillon** ne sont jamais bloqués.
- Le même contrôle s'applique partout où une fiche peut être approuvée : l'action **Approuver** sur la fiche, l'approbation de plusieurs fiches avec la [Modification en masse](../guide/inventory.md#mass-edit), la création de fiches en masse via l'API et le [serveur MCP](mcp.md). Lorsqu'il manque quelque chose, les utilisateurs voient l'action **Approuver** désactivée avec la liste de ce qui manque, chaque entrée menant à l'endroit où le compléter (voir [Workflow d'approbation](../guide/card-details.md#approval-workflow)).

**Choisir entre les deux règles.** Utilisez les **champs obligatoires**, les [attributs intégrés obligatoires](#required-built-in-attributes) et les [rôles de parties prenantes obligatoires](#required-stakeholder-roles) pour les quelques informations qui doivent être connues avant que quiconque ne valide — un responsable, une description, une criticité métier, un type d'hébergement. Utilisez un **score minimal** lorsque ce qui compte, c'est que la fiche soit complète dans l'ensemble, sans exiger un champ en particulier. Les deux peuvent être combinées. Un minimum n'a de sens que si chaque fiche du type peut l'atteindre : un élément qui ne s'applique pas à certaines fiches ne doit pas compter contre elles. Donnez-lui une importance *Ignorer* (voir [Évaluation de la qualité des données](#data-quality-scoring)), masquez le champ pour les sous-types auxquels il ne convient pas, ou marquez une relation obligatoire comme non requise pour un sous-type (voir [Sous-types](#subtypes-sub-templates)).

!!! warning "Ne rendez pas obligatoire un champ que personne ne peut remplir à la main"
    Un champ qui n'est pas en lecture seule mais n'est renseigné que par une extension installée ou par le module PPM ne peut pas être rempli depuis la fiche. Si un tel champ est marqué **Obligatoire** alors que **Les champs obligatoires doivent être remplis** est activé, les fiches dont ce champ est encore vide ne peuvent pas être approuvées tant que l'extension ou le PPM ne l'a pas rempli. Laissez ces champs facultatifs.

#### Attributs intégrés obligatoires { #required-built-in-attributes }

Description, Cycle de vie et Sous-type sont intégrés à chaque fiche au lieu d'être définis comme des champs, mais l'éditeur de type de fiche présente chacun d'eux comme une ligne de champ, dans le même cadre qu'un champ personnalisé, là où cet attribut se configure :

| Attribut | Emplacement de sa ligne |
|-----------|------------------|
| **Description** | Onglet **Principal**, mise en page de la fiche, dans la section **Description**, sous **Nom** |
| **Cycle de vie** | Onglet **Principal**, mise en page de la fiche, dans la section **Cycle de vie** |
| **Sous-type** | Onglet **Principal**, sous l'intitulé **Sous-types**, au-dessus de la liste des sous-types |

La ligne d'un attribut obligatoire porte le même point qu'un champ obligatoire. Survolez la ligne, ou placez-y le focus du clavier, et cliquez sur son bouton **Modifier** pour ouvrir **Modifier l’attribut intégré**. Comme la [boîte de dialogue de l'éditeur de champ](#fields), elle affiche la **Clé**, le **Libellé** et le **Type** de l'attribut, mais ceux-ci sont en lecture seule : seul **Obligatoire** peut être modifié. Cliquez sur **Enregistrer** pour appliquer la modification, ou sur **Annuler** pour laisser l'attribut tel quel. Les trois sont désactivés par défaut.

Un attribut intégré obligatoire se comporte comme un champ obligatoire :

- Tant qu'il est vide, le score de qualité des données de la fiche reste à **0** et le bandeau d'avertissement de la page de détail de la fiche le nomme, tout comme le détail de la qualité des données.
- Lorsque **Les champs obligatoires doivent être remplis** est activé (voir [Exigences d'approbation](#approval-requirements)), une fiche ne peut pas être approuvée tant qu'il est vide, et il figure parmi les éléments manquants. Un score de qualité des données minimal échoue aussi, puisque le score est à 0.

Ce qui compte comme rempli :

| Attribut | Rempli lorsque |
|-----------|-------------|
| **Description** | La description n'est pas vide |
| **Cycle de vie** | Au moins une date de cycle de vie est renseignée |
| **Sous-type** | Un sous-type est choisi |

Les parties prenantes ne sont pas un attribut intégré : elles se rendent obligatoires rôle par rôle, avec l'interrupteur **Obligatoire** de chaque rôle de partie prenante (voir [Rôles de parties prenantes obligatoires](#required-stakeholder-roles)).

Une exigence qu'aucune fiche ne pourrait satisfaire ne s'applique pas. **Obligatoire** ne peut pas être activé pour **Description** ou **Cycle de vie** tant que cette section est masquée dans le détail de la fiche, ni pour **Sous-type** sur un type de fiche sans sous-types ; la boîte de dialogue explique pourquoi. Une exigence déjà activée peut toujours être désactivée et enregistrée, de sorte que vous n'avez pas à réafficher la section ni à ajouter un sous-type simplement pour la lever. Tant qu'une section est masquée, sa ligne reste dans la mise en page de la fiche pour cette raison. Régler l'importance du facteur correspondant sur *Ignorer* ne lève pas une exigence.

Contrairement à un champ obligatoire, un attribut intégré obligatoire déjà rempli peut encore être vidé — une description effacée, les dates d'un cycle de vie supprimées. Modifier une fiche approuvée la fait toujours passer à **Rompu**, et elle doit alors satisfaire de nouveau les règles pour être approuvée.

Enregistrer une modification recalcule immédiatement le score des fiches existantes du type. Les fiches déjà approuvées le restent.

#### Sous-types (Sous-modèles) { #subtypes-sub-templates }

Les sous-types agissent comme des **sous-modèles** au sein d'un type de fiche. Chaque sous-type peut contrôler quels champs sont visibles pour les fiches de ce sous-type, tandis que tous les champs restent définis au niveau du type de fiche.

Par exemple, le type Application a pour sous-types : Application Métier, Microservice, Agent IA et Déploiement. Un administrateur pourrait masquer les champs liés aux serveurs pour le sous-type SaaS, car ils ne sont pas pertinents.

**Configuration de la visibilité des champs par sous-type :**

1. Ouvrez un type de fiche dans l'administration du métamodèle.
2. Cliquez sur n'importe quelle puce de sous-type pour ouvrir le dialogue **Modèle de sous-type**.
3. Activez ou désactivez la visibilité des champs à l'aide des interrupteurs — les champs désactivés seront masqués pour les fiches de ce sous-type.
4. Les champs masqués sont exclus du score de qualité des données, de sorte que les utilisateurs ne sont pas pénalisés pour des champs qu'ils ne peuvent pas voir.

Lorsqu'aucun sous-type n'est sélectionné sur une fiche (ou que le type n'a pas de sous-types), tous les champs sont visibles. Les champs masqués conservent leurs données — si le sous-type d'une fiche change, les valeurs précédemment masquées sont préservées.

**Renommer un sous-type :** cliquez sur le crayon à côté de sa puce, saisissez le nouveau libellé et appuyez sur Entrée (ou cliquez ailleurs) ; Échap annule. Seul le libellé change : la clé, que les fiches enregistrent, reste la même, et les traductions du sous-type (modifiées depuis l'icône de traduction de l'en-tête) restent telles quelles.

**Relations non requises pour un sous-type :**

Une relation marquée obligatoire sur le type de fiche s'applique à toutes les fiches de ce type. Lorsqu'elle ne convient pas à un sous-type — une application SaaS sans composant informatique d'hébergement, par exemple —, ouvrez la boîte de dialogue **Modèle de sous-type** et cochez-la sous **Relations non requises pour ce sous-type**. La liste ne montre que les relations obligatoires du type, chacune nommée par son verbe tel qu'il se lit depuis ce type de fiche. Pour les fiches de ce sous-type, la relation ne bloque plus l'approbation, ne pèse plus sur le score de qualité des données, et le détail de la fiche ne la marque plus **Obligatoire** ; elle reste affichée si le type de relation est paramétré comme visible. Les fiches des autres sous-types, et celles sans sous-type, en ont toujours besoin. L'enregistrement recalcule aussitôt le score des fiches existantes du type.

#### Rôles de parties prenantes

Définissez des rôles personnalisés pour ce type (par ex. « Responsable Applicatif », « Responsable Technique »). Chaque rôle porte des **permissions au niveau de la fiche** qui sont combinées avec le rôle au niveau de l'application de l'utilisateur lors de l'accès à une fiche. Voir [Utilisateurs et rôles](users.md) pour plus de détails sur le modèle de permissions.

Un type que vous créez démarre avec deux rôles, **Responsable** et **Observateur**, dotés des mêmes permissions que sur les types intégrés. Modifiez-les, archivez-les ou supprimez-les comme n'importe quel autre rôle. L'ajout de vos propres rôles les conserve.

Utilisez les flèches **haut** et **bas** d'un rôle pour changer sa place dans la liste. L'onglet **Parties prenantes** d'une fiche et le sélecteur de rôle affichent les rôles dans cet ordre. Les rôles qui ne comptent pas pour la qualité des données (voir **Compte pour la qualité des données** plus bas) viennent toujours en dernier sur une fiche, sous **Suivent cette fiche**, afin que les personnes qui ne font que suivre une fiche ne soient jamais prises pour ses responsables.

Chaque rôle possède une **clé** (l'identifiant stocké sur les fiches, utilisé par les colonnes d'import/export `stakeholder:<clé_du_rôle>`) et un **libellé** (ce que voient les utilisateurs). La clé suit la même convention que toute autre clé du métamodèle — uniquement des lettres et des chiffres, commençant par une lettre, 3 à 50 caractères, par convention en camelCase comme `businessArchitect`. Elle est renseignée automatiquement à partir du libellé, vous avez donc rarement besoin d'en saisir une.

Donnez à un rôle une **description** pour préciser ce qu'il signifie dans votre organisation – ce que signe un *Responsable du contrat*, de quoi répond un *Responsable technique*. Les utilisateurs la voient sous forme d'icône d'information à côté du rôle dans l'onglet **Parties prenantes** d'une fiche, sous le nom du rôle dans le sélecteur de rôle, sous forme d'infobulle sur l'en-tête de colonne du rôle dans l'Inventaire, dans **Mes rôles** sur le tableau de bord et dans l'annuaire des parties prenantes. La description se traduit par langue comme le libellé : chaque langue activée dispose de son propre champ de description sous **Traductions** dans l'éditeur de rôle, et la **boîte de dialogue de traduction** du type la liste aussi. Une langue laissée vide revient à la description anglaise. Les rôles intégrés (**Responsable**, **Observateur**, les deux responsables d'application, **Chef de projet IT** et **Responsable de processus**) sont fournis avec une description dans chaque langue, que vous pouvez modifier ou effacer comme n'importe quelle autre ; le bouton **Enregistrer** de l'en-tête du tiroir enregistre aussi un rôle que vous modifiez dans cet onglet.

Chaque rôle porte également un interrupteur **Compte pour la qualité des données**. Le score de qualité comporte un seul emplacement « parties prenantes », satisfait dès qu'une personne est affectée à la fiche dans un rôle où cet interrupteur est actif. Désactivez-le pour les rôles purement passifs — l'**Observateur** intégré est livré désactivé, afin qu'observer une fiche ne vaille jamais responsabilité. Un type dont tous les rôles sont désactivés ne contribue à aucun emplacement. Basculer l'interrupteur recalcule immédiatement le score de toutes les fiches du type.

Les autorisations d'un rôle déterminent aussi si ses titulaires voient les **champs de coût** d'une fiche. Les utilisateurs dont le rôle applicatif détient `costs.view` voient les coûts sur toutes les fiches. Pour tous les autres, cochez **card.view_costs** sur un rôle de partie prenante : ses titulaires voient alors les coûts des fiches sur lesquelles ils détiennent ce rôle, et peuvent les modifier si le rôle peut aussi modifier. Les rôles intégrés sont livrés avec cette autorisation activée, sauf **Observateur** — toute personne pouvant consulter une fiche peut s'en faire l'Observateur avec **Observer cette fiche**, de sorte que tout ce que le rôle Observateur autorise est ouvert à tous ; l'éditeur de rôles le signale sur ce rôle. Un rôle que vous créez démarre avec cette autorisation désactivée. Gardez à l'esprit qui peut attribuer un rôle : un utilisateur autorisé à gérer les parties prenantes (la permission `stakeholders.manage`, ou un rôle de partie prenante avec **card.manage_stakeholders**) peut attribuer à n'importe qui, lui-même compris, un rôle qui affiche les coûts. Lorsque les coûts doivent rester fermés à ces utilisateurs, retirez-leur cette permission ou décochez **card.view_costs** sur les rôles qu'ils peuvent attribuer. La même règle détermine quels coûts apparaissent dans les [rapports](../guide/reports.md#costs-in-reports), dans la [PPM](../guide/ppm.md#permissions) et dans les chiffres de TurboLens.

Les rôles peuvent être retirés de deux façons :

- **Archiver** — le rôle demeure sur les fiches qui l'utilisent déjà mais ne peut plus être attribué, et il cesse d'accorder ses permissions au niveau de la fiche. Les rôles archivés apparaissent derrière le commutateur **Afficher les archivés** et peuvent être restaurés à tout moment. C'est le bon choix pour un rôle réellement utilisé.
- **Supprimer** — définitif, et proposé uniquement tant que le rôle n'est pas utilisé. Turbo EA refuse de supprimer un rôle détenu par quelqu'un sur une fiche de ce type, ciblé par une enquête, ou qui est le dernier rôle actif du type ; la boîte de dialogue de confirmation précise le motif et propose de l'archiver à la place. C'est ainsi que l'on nettoie un rôle créé par erreur.

La clé d'un rôle peut être corrigée tant que **personne ne détient le rôle** — les enquêtes qui le ciblent suivent le renommage automatiquement, et renommer l'unique rôle d'un type ne pose pas de problème puisque le rôle lui survit. Dès que quelqu'un détient le rôle, la clé est verrouillée et le champ en explique la raison. Les rôles créés avant cette convention conservent leur clé existante et continuent de fonctionner ; seule une clé nouvelle ou modifiée est vérifiée.

##### Rôles de parties prenantes obligatoires { #required-stakeholder-roles }

Chaque rôle porte aussi un interrupteur **Obligatoire**, dans le formulaire de modification du rôle et dans le formulaire **Nouveau rôle de partie prenante**, sous **Compte pour la qualité des données**. Il est désactivé par défaut. Activez-le lorsque chaque fiche du type doit avoir quelqu'un dans ce rôle — un *Business Application Owner* pour chaque application, par exemple. Dans la liste des rôles, un rôle obligatoire affiche une puce **Obligatoire**.

Il manque un rôle obligatoire à une fiche tant que personne n'occupe ce rôle sur elle. Alors, comme pour un champ obligatoire vide :

- le bandeau d'avertissement de la page de détail de la fiche le nomme (par exemple *Partie prenante : Business Application Owner*), tout comme le détail de la qualité des données ;
- le score de qualité des données de la fiche reste à **0** ;
- lorsque **Les champs obligatoires doivent être remplis** est activé (voir [Exigences d'approbation](#approval-requirements)), la fiche ne peut pas être approuvée, et le menu d'approbation liste le rôle ; un clic dessus ouvre l'onglet **Parties prenantes** de la fiche.

Dans l'onglet **Parties prenantes** de la fiche, un rôle obligatoire est marqué du même astérisque rouge qu'un champ obligatoire et, tant que personne ne l'occupe, une puce **Obligatoire** figure à côté de *Aucun … assigné*.

**Obligatoire** est indépendant de **Compte pour la qualité des données** : un rôle peut être obligatoire sans remplir l'emplacement parties prenantes de la qualité des données, et inversement. Seuls les titulaires du rôle lui-même satisfont son exigence ; une personne dans un autre rôle ne la satisfait pas. Tant qu'un rôle est archivé, son exigence ne s'applique pas, et sa ligne affiche **Archivé** au lieu de **Obligatoire** ; restaurer le rôle la réapplique. Retirer le dernier titulaire d'un rôle obligatoire est permis ; il manque alors de nouveau à la fiche. Une fiche déjà approuvée le reste. Activer ou désactiver **Obligatoire**, archiver, restaurer ou supprimer un rôle obligatoire recalcule immédiatement le score de chaque fiche du type.

#### Autorisations { #permissions }

Les types de fiches peuvent restreindre ce que chaque rôle applicatif peut faire avec leurs fiches. Ouvrez l'onglet **Autorisations** dans le panneau du type pour afficher une matrice des rôles et des cinq actions — **Voir**, **Créer**, **Modifier**, **Archiver** et **Supprimer**.

![Autorisations par type de fiche](../assets/img/fr/85_admin_autorisations_type_fiche.png)

Chaque cellule a trois états :

- **Hériter** (par défaut) — l'autorisation globale du rôle décide. L'icône indique laquelle c'est actuellement.
- **Autoriser** — le rôle peut effectuer cette action sur les fiches de ce type, même s'il ne dispose pas de l'autorisation globale.
- **Refuser** — le rôle ne peut pas effectuer cette action sur les fiches de ce type, même s'il dispose de l'autorisation globale.

Cela permet de dire « tout le monde peut créer des applications, mais seule l'équipe centrale crée les organisations et les initiatives » sans inventer un rôle par type de fiche. Refuser **Créer** sur un type le retire aussi de la boîte de dialogue de création, de l'éditeur de diagrammes et de l'importateur de feuilles de calcul.

Quelques règles à connaître :

- **Les administrateurs ne sont jamais restreints.** La ligne administrateur est verrouillée.
- **Les rôles de parties prenantes s'appliquent toujours.** Refuser **Modifier** à un rôle sur un type supprime son autorisation à l'échelle du paysage, pas l'autorité détenue en tant que propriétaire désigné d'une fiche précise. Voir [Utilisateurs et rôles](users.md).
- **La modification en masse suit un refus, pas une autorisation.** Un type qui refuse **Modifier** bloque aussi les modifications en masse ; une autorisation n'accorde pas pour autant l'autorisation distincte de modification en masse.
- Les changements prennent effet pour les autres utilisateurs au prochain rechargement de l'application.

##### Masquer un type de fiche à un rôle { #hiding-a-card-type-from-a-role }

Refuser **Voir** masque entièrement le type au rôle. Pour ses utilisateurs, les fiches de ce type n'existent pas : elles sont absentes de l'inventaire, de la recherche, des décomptes et des exports, des relations et de la hiérarchie des autres fiches, de chaque rapport, graphique, graphe de dépendances et tableau de bord, ainsi que des listes du BPM, du PPM, de la GRC, des décisions, des diagrammes et de TurboLens. Ouvrir une telle fiche depuis un lien affiche **introuvable** plutôt qu'**accès refusé**, si bien que la page ne révèle même pas que la fiche existe.

- **Autoriser Voir fonctionne dans l'autre sens.** Un rôle qui ne peut pas du tout parcourir l'inventaire peut se voir autoriser **Voir** sur un type ; ses utilisateurs voient alors les fiches de ce type, et de ce type seulement.
- **Hériter se lit de deux façons pour Voir.** Dans l'inventaire, sur les pages de fiche, dans la recherche et dans les exports, *hériter* suit l'autorisation **Voir** du rôle à l'échelle du paysage. Dans les modules dotés de leur propre autorisation — rapports, BPM, PPM, risques, décisions, diagrammes, TurboLens —, seul un **Refuser** explicite masque quoi que ce soit : un rôle qui peut lire les rapports sans pouvoir parcourir l'inventaire conserve donc ses rapports.
- **Un refus de Voir verrouille les autres actions.** Un rôle qui ne peut pas voir un type ne peut pas non plus créer, modifier, archiver ni supprimer ses fiches. Les autres cellules de la ligne affichent une icône de cadenas et conservent leurs valeurs enregistrées, qui s'appliquent de nouveau dès que **Voir** n'est plus refusé.
- **Les parties prenantes conservent leurs fiches.** Une personne affectée à une fiche par un rôle de partie prenante qui accorde la consultation voit toujours cette fiche — et elle seule — même si son rôle applicatif ne peut pas voir le type de la fiche.
- **Un refus de Voir sur Initiative s'applique aussi au PPM.** L'autorisation PPM ne fait pas réapparaître les initiatives masquées ; le rôle ne voit que celles dont il est partie prenante.
- **Les liens invisibles sont conservés.** Lorsqu'une personne modifie les fiches liées à une décision, à un diagramme ou à une étape de processus, les liens vers des fiches qu'elle ne peut pas voir restent en place.
- **L'Architecture IA a besoin de tout le paysage.** L'Architecture IA de TurboLens raisonne sur l'ensemble des fiches ; elle est donc indisponible pour tout rôle auquel un type de fiche, quel qu'il soit, est masqué.

Quelques éléments ne sont volontairement pas filtrés, car ils relèvent de la publication ou de l'administration plutôt que de la consultation :

- les portails web publiés et les diagrammes publiés ;
- le dessin d'un diagramme et le texte rédigé dans une décision ou un Statement of Architecture Work (les fiches qui y sont liées sont, elles, filtrées) ;
- les valeurs des champs calculés, qui sont établies sur l'ensemble du paysage ;
- le journal des événements et le flux d'événements en direct destinés aux administrateurs, ainsi que l'export du workspace ;
- les enquêtes qu'un administrateur a envoyées à l'utilisateur ;
- les extensions, qui agissent pour le compte du système et non d'un utilisateur.

#### Traductions

Cliquez sur le bouton **Traduire** dans la barre d'outils du tiroir de type pour ouvrir le **Dialogue de traductions**. Vous pouvez y fournir des traductions pour tous les libellés du métamodèle dans chaque langue supportée :

- **Libellé du type** — Le nom d'affichage du type de fiche
- **Sous-types** — Libellés pour chaque sous-type
- **Types de lien hiérarchique** — Libellés pour chaque type de lien hiérarchique
- **Sections** — En-têtes de section sur la page de détail de la fiche
- **Champs** — Libellés des champs et des options de sélection
- **Texte d'aide** — Le texte d'aide d'un champ, listé sous le champ dès qu'il a été saisi dans l'éditeur de champ. Le modifier en anglais met aussi à jour le texte d'aide par défaut du champ
- **Rôles des parties prenantes** — Noms et descriptions des rôles. La description d'un rôle est listée sous son nom dès que le rôle a une description dans une langue quelconque ; la modifier en anglais met aussi à jour la description par défaut du rôle

Les traductions sont stockées avec chaque type de fiche et sont résolues au moment du rendu en fonction de la langue sélectionnée par l'utilisateur. Les libellés non traduits utilisent la valeur anglaise par défaut.

### Suppression d'un type

- Les **types intégrés** sont masqués (suppression logique) et peuvent être restaurés. Le bouton de suppression de l'éditeur de type est verrouillé pour eux — utilisez **Masquer le type** à la place.
- Les **types personnalisés** — ceux que vous avez créés — peuvent être **supprimés définitivement**. Ouvrez le type, cliquez sur **Supprimer le type** dans l'en-tête, et Turbo EA affiche tout ce que la suppression emportera : les fiches du type (avec leurs relations, parties prenantes, commentaires et pièces jointes), les types de relation qui le relient à d'autres types, les calculs qui le ciblent et ses rôles de partie prenante. Saisissez la clé du type pour déverrouiller **Supprimer définitivement**. La suppression est irréversible ; les fiches archivées du type sont également supprimées, et chaque fiche supprimée est consignée dans le journal de sécurité et d'administration ainsi que dans l'historique des événements.

## Types de relations {: #relation-types }

Les types de relations définissent les connexions autorisées entre les types de fiches. Chaque type de relation spécifie :

| Champ | Description |
|-------|-------------|
| **Clé** | Identifiant unique — proposé à partir de votre verbe, modifiable pendant la création et figé ensuite. La boîte de dialogue de modification du type de relation l’affiche, car c’est le nom utilisé par Excel : la colonne `rel:<key>` et la valeur `relation_type` de la feuille `Relations` (voir [Import / export Excel](../guide/inventory.md#excel-import)) |
| **Libellé** | Libellé dans le sens direct (par ex. « utilise ») |
| **Libellé inverse** | Libellé dans le sens inverse (par ex. « est utilisé par ») |
| **Type source** | Le type de fiche côté « depuis » |
| **Type cible** | Le type de fiche côté « vers » |
| **Cardinalité** | n:m (plusieurs-à-plusieurs) ou 1:n (un-à-plusieurs) |

Cliquez sur **+ Nouveau type de relation** pour créer une relation, ou cliquez sur un type existant pour modifier ses libellés et attributs.

Chaque ligne de relation porte également les interrupteurs **Visible** et **Obligatoire** pour *chacune* de ses deux extrémités, avec le nom du type de fiche auquel ils s'appliquent : Visible détermine si la relation apparaît sur la page de détail de ce type, Obligatoire si elle doit être renseignée. Un type de relation dont les deux extrémités sont le même type de fiche reçoit une paire d'interrupteurs par direction, de sorte que le côté entrant se configure séparément du côté sortant.

Activez **Suivre le cycle de vie** sur la ligne du type de relation dans la liste, ou dans sa boîte de dialogue de création ou de modification — types intégrés compris — pour donner aux relations de ce type leur propre cycle de vie — les cinq phases du cycle de vie d'une fiche — afin qu'une relation puisse être planifiée, active ou terminée indépendamment des deux fiches qu'elle relie. Dans le détail de la fiche, une horloge sur chaque relation de ce type en définit ou en efface les dates. C'est ainsi que l'on modélise, par exemple, une même application utilisée par plusieurs organisations à partir de dates différentes : une relation par organisation, chacune avec sa propre période. Une relation planifiée ou terminée ne compte plus dans les rapports, les indicateurs et les champs calculés, mais reste listée sur la fiche ; une relation planifiée satisfait toujours une relation obligatoire (et compte donc dans le score de qualité des données), une relation terminée, seulement une fois que la fiche elle-même a atteint sa Fin de vie (voir [Quand une relation s'applique](../guide/card-details.md#when-a-relation-applies)). L'interrupteur figure sur chaque ligne de la liste des relations — l'onglet **Relations** et l'onglet Relations propre à un type de fiche — après les interrupteurs Visible et Obligatoire, ce qui permet de voir quels types le suivent et de le modifier sans ouvrir la boîte de dialogue. C'est un réglage unique pour tout le type de relation : les deux lignes d'un type dont les deux extrémités sont le même type de fiche affichent et modifient la même valeur. L'interrupteur décide seulement si le cycle de vie peut être modifié sur la fiche : les dates que porte déjà une relation — issues d'un import, de l'API ou d'une extension — sont affichées et comptées quel que soit son réglage, et le désactiver ne supprime aucune date. Une paire de fiches a une relation par type de relation, de sorte que chaque relation a une seule période. La modification de l'interrupteur est consignée dans le journal de sécurité et d'administration.

![Liste des relations avec l'interrupteur Suivre le cycle de vie sur un type de relation](../assets/img/fr/104_admin_relation_suivre_cycle_vie.png)

Les champs **Libellé** et **Libellé inverse** sont saisis dans la langue que vous utilisez actuellement — l'intitulé du champ indique laquelle (par exemple *Libellé (Français)*). Renommer une relation met à jour cette langue partout où le verbe apparaît : la section **Relations** d'une fiche, les colonnes de relation de l'inventaire, les rapports, les portails et les diagrammes. Les autres langues conservent leur propre formulation jusqu'à ce que vous les traduisiez.

Utilisez **Gérer les traductions** en haut de l'onglet Relations, au-dessus de ses sous-onglets, pour traduire les verbes de toutes les relations dans chaque langue activée en une seule fois. Choisissez un onglet de langue, saisissez la formulation à côté de la source anglaise et enregistrez — le compteur de chaque onglet indique combien de verbes manquent encore dans cette langue. L'anglais n'y figure pas : c'est la formulation portée par la relation elle-même, et un verbe non traduit y revient. La même boîte de dialogue comporte une section distincte **Types de liens hiérarchiques** qui liste le vocabulaire de chaque type de fiche hiérarchique : les verbes et les types de liens se traduisent donc en une seule passe.

### Types de lien hiérarchique

Pour un type de fiche dont la hiérarchie est activée, vous pouvez définir des **types de lien** — un court vocabulaire qui qualifie chaque lien parent-enfant. Dans un arbre d'organisations, cela permet de marquer une filiale comme *commerciale* et une autre comme *vente*, sans créer un second type de relation.

1. Dans l'onglet **Relations**, ouvrez le sous-onglet **Types de liens hiérarchiques** — chaque type de fiche dont la hiérarchie est activée y figure. (Le premier sous-onglet, **Types de relations**, est la liste de relations habituelle.) L'onglet **Relations** d'un type de fiche affiche la même chose sur une seule ligne en haut, limitée à ce type.
2. Cliquez sur **Modifier les types de lien**, puis ajoutez une entrée par libellé avec une clé, un nom et une couleur.
3. Traduisez les noms avec le bouton **Traduire**, comme n'importe quel libellé du métamodèle.

Les éditeurs choisissent ensuite un type de lien dans la section **Hiérarchie** de la fiche, ou dans la colonne **Type de lien** de l'inventaire. Le libellé appartient à la fiche enfant : il est donc effacé automatiquement lorsque celle-ci est remontée au niveau supérieur.

Supprimer un type de lien ne réécrit **pas** les fiches qui l'utilisent déjà : elles conservent la valeur enregistrée et l'affichent comme type de lien inconnu jusqu'à ce que quelqu'un la modifie, de sorte qu'une suppression accidentelle ne perd rien. La boîte de dialogue indique le nombre de fiches concernées avant confirmation.

### Attributs de relation

Certaines relations portent des attributs supplémentaires que vous définissez sur chaque lien plutôt que sur le type de relation. Par exemple, la relation intégrée **Organisation → Application** (« utilise ») possède un attribut **Type d'usage** — définissez-le sur **Propriétaire**, **Utilisateur** ou **Partie prenante** pour chaque lien. Vous pouvez ainsi modéliser une application *détenue par* une organisation et *utilisée par* d'autres au moyen d'un seul type de relation. La valeur choisie apparaît sous forme de puce colorée dans la section **Relations** de la fiche ; définissez-la lors de l'ajout de la relation, ou plus tard via l'icône de modification sur la ligne de la relation.

Vous pouvez aussi créer **plusieurs types de relation entre la même paire de types de fiches** — par exemple une organisation qui *possède* une application et une autre qui l'*utilise*. Préférez un attribut lorsque vous décrivez des variantes d'une même relation (cela conserve une seule colonne dans l'inventaire et une seule ligne sur un diagramme) ; créez un second type de relation lorsque les relations sont réellement différentes et méritent leurs propres verbes, attributs ou filtres. Lorsqu'une paire porte plusieurs types de relation, l'inventaire affiche une colonne par type de relation, intitulée avec son verbe et le type de fiche lié (*possède Application*, *utilise Application*). Sur une fiche, chaque type de relation conserve sa propre section : les sections qui pointent vers le même type de fiche sont regroupées, et une fiche que vous avez reliée par plusieurs d'entre elles porte la mention *Également …* dans chacune de ses sections. Un type de relation dont les deux extrémités sont le même type de fiche — une organisation qui *a pour site* une autre organisation — affiche les *deux* verbes sur une fiche, sous forme de deux sections, et dans l'inventaire sous forme de deux colonnes et de deux lignes de filtre ; donnez à ce type un libellé inverse, sinon les deux sections se liront de la même façon.

Lorsqu'une paire porte plusieurs types de relation, les rapports, portails et enquêtes peuvent en cibler un en particulier : le rapport Portefeuille propose un axe de regroupement et un filtre par relation, la Carte des capacités ajoute un filtre par relation, les filtres et sections de relation des portails affichent leur verbe, et le filtre **lié à** d'une enquête gagne un sélecteur **Via la relation**. Ne rien choisir signifie toujours « relié par l'une quelconque d'entre elles ».

### Gérer les valeurs de relation

Cliquez sur l'icône **Gérer les valeurs de relation** (étiquette) sur une ligne de relation pour modifier les valeurs de ses attributs « type ». Vous pouvez :

- **Ajouter vos propres valeurs** à un sélecteur existant — par exemple un nouveau Type d'usage au-delà de Propriétaire / Utilisateur / Partie prenante.
- **Ajouter un tout nouveau sélecteur de type** à une relation qui n'en a pas, via **Ajouter un type** — y compris sur les relations intégrées.

Les valeurs intégrées (Propriétaire, Utilisateur, Partie prenante, les valeurs de sens du flux…) sont **verrouillées** : elles ne peuvent pas être renommées, recolorées ni supprimées. Vous pouvez toutefois **masquer** une valeur intégrée pour qu'elle n'apparaisse plus dans le sélecteur sur les fiches — une valeur déjà définie reste visible. Vos propres valeurs sont entièrement modifiables et supprimables.

## Calculs

Les champs calculés utilisent des formules définies par l'administrateur pour calculer automatiquement des valeurs lorsque les fiches sont sauvegardées. Voir [Calculs](calculations.md) pour le guide complet.

## Association ArchiMate® {: #archimate-mapping }

Turbo EA peut dessiner des diagrammes en [notation ArchiMate](../guide/diagrams.md#archimate-notation), et la vue des dépendances peut être affichée à l'écran en [notation ArchiMate](../guide/reports.md#archimate-notation). Ce qui détermine la façon dont une fiche ou une relation y est dessinée, c'est l'**association** que vous tenez à jour dans le métamodèle : chaque type de fiche (et, si vous le souhaitez, chaque sous-type) désigne l'élément ArchiMate 4 sous lequel il est dessiné, et chaque type de relation désigne la relation ArchiMate sous laquelle il est dessiné. Les types intégrés sont livrés associés ; chaque valeur peut être modifiée ou effacée, et les types personnalisés s'associent de la même manière. Un type laissé sans association conserve la forme ou la flèche standard de Turbo EA dans un diagramme ArchiMate.

### Types de fiche et sous-types

L'élément d'un type de fiche se définit dans le type de fiche lui-même, à trois endroits, tous avec le même sélecteur **Élément ArchiMate**. La liste est groupée par couche ArchiMate (Motivation, Stratégie, Métier, Application, Technologie, Implémentation et migration, Commun) et on peut y chercher par nom ; à côté de chaque élément, un petit dessin montre son aspect dans un diagramme ArchiMate, dans la couleur de sa couche. Effacez le champ pour laisser le type sans association.

**À la création du type.** La boîte de dialogue **Créer un type de fiche** qu'ouvre **+ Nouveau type** comporte un champ **Élément ArchiMate** juste sous la couleur. Il est facultatif : laissez-le vide et définissez-le plus tard.
**Dans le tiroir de détail du type.** Ouvrez un type de fiche : le champ **Élément ArchiMate** se trouve sous **Propriétés du type**, juste sous **Couleur** et au-dessus de **Supporte la hiérarchie (parent / enfant)**, et il est enregistré avec le reste du type.
**Par sous-type.** Un sous-type peut être dessiné comme un autre élément que son type de fiche — un composant IT *Hardware* comme un Dispositif, un composant *SaaS* comme un Service technologique. Quand vous ajoutez un sous-type avec **Ajouter un sous-type** dans le tiroir, un champ **Élément ArchiMate** sous la clé et le libellé permet de le choisir tout de suite. Pour un sous-type existant, cliquez sur sa pastille pour ouvrir la boîte de dialogue **Modèle de sous-type** et choisissez l'élément dans le champ **Élément ArchiMate** en haut. Laissé vide (le champ indique *Comme le type de fiche*), le sous-type est dessiné comme l'élément du type de fiche.

Si une valeur provient d'un espace de travail importé et que cette version de Turbo EA ne la connaît pas, le champ l'affiche sous **Absent de cette version d'ArchiMate** ; elle est traitée comme non associée tant que vous n'avez pas choisi un autre élément.

### Types de relation

Les boîtes de dialogue de création et de modification d'un type de relation comportent une liste **Relation ArchiMate** (choisissez **Non associé** pour l'effacer) et un interrupteur **Va de la cible vers la source**.

Une relation ArchiMate a son propre sens, qui n'est pas toujours celui dans lequel se lit le verbe de votre relation. L'interrupteur indique comment les deux s'ajustent : désactivé, la relation ArchiMate va du type de fiche source de la relation vers sa cible ; activé, elle va de la cible vers la source. La phrase sous l'interrupteur énonce le résultat en clair, pour que vous puissiez le vérifier avant d'enregistrer.

Par exemple, la relation intégrée **Organisation *utilise* Application** est associée à **Service rendu** avec l'interrupteur activé : en ArchiMate, c'est l'application qui sert l'organisation ; la ligne est donc dessinée comme *Application sert Organisation* — la pointe de flèche du service rendu est dirigée vers l'Organisation. **Application *supporte* Capacité métier**, associée à **Réalisation** avec l'interrupteur désactivé, est dessinée comme *Application réalise Capacité métier*.

L'interrupteur n'a de sens que lorsqu'une relation est choisie ; effacer la relation l'efface aussi.

### L'association par défaut

Les types de fiche intégrés sont associés comme suit. Un sous-type non listé est dessiné comme l'élément de son type de fiche.

| Type de fiche | Élément ArchiMate | Sous-types avec leur propre élément |
|---------------|-------------------|-------------------------------------|
| Objectif | Objectif | – |
| Plateforme | Regroupement | – |
| Initiative | Lot de travaux | – |
| Organisation | Acteur métier | Région → Localisation |
| Capacité métier | Capacité | – |
| Contexte métier | Fonction métier | Processus → Processus métier ; Chaîne de valeur et Parcours client → Chaîne de valeur ; Produit métier → Produit ; Capacité ESG → Capacité |
| Processus métier | Processus métier | – |
| Application | Composant applicatif | – |
| Interface | Interface applicative | – |
| Objet de données | Objet de données | – |
| Composant IT | Nœud | Logiciel → Logiciel système ; Matériel → Dispositif ; SaaS, PaaS et Service → Service technologique ; Modèle d'IA → Artefact |
| Catégorie technique | Regroupement | – |
| Fournisseur | Acteur métier | – |

Les types de relation intégrés sont eux aussi associés — à Réalisation, Service rendu, Accès, Affectation, Agrégation, Flux, Déclenchement, Influence ou Association, chacun avec son sens défini — ainsi que les types de relation de filiation (prédécesseur / successeur), dessinés comme un Déclenchement du prédécesseur vers le successeur. Ouvrez un type de relation pour voir ou modifier son association. Les modifications de l'association sont consignées dans le journal Sécurité et administration.

### Couleurs ArchiMate {: #archimate-colours }

Deux actions du menu **Plus d’actions** (le bouton **⋮** à la fin de la barre de l'onglet **Types de fiches**, après **+ Nouveau type**) modifient en une seule étape les couleurs des types de fiche :

- **Appliquer les couleurs ArchiMate** donne à chaque type de fiche associé à un élément ArchiMate la couleur de la couche de cet élément — une couleur pour les types métier, une autre pour les types applicatifs, etc. Les types de fiche sans élément gardent leur couleur. Cochez **Nuancer les types d'une même couche** pour donner à chaque type d'une couche sa propre nuance, plus claire ou plus foncée, de la couleur de la couche, afin que, par exemple, Organisation et Processus métier restent distinguables.
- **Rétablir les couleurs par défaut** remet chaque type de fiche intégré à la couleur d'origine. Les types de fiche personnalisés gardent leur couleur ; rétablissez-en un à la main dans son tiroir si nécessaire.

Chaque action ouvre d'abord une boîte de dialogue qui liste chaque type de fiche qui changerait, avec sa couleur actuelle et sa nouvelle couleur côte à côte, et ne fait rien tant que vous ne cliquez pas sur **Appliquer à N types** (ou **Rétablir N types**). Si tous les types ont déjà la couleur, la boîte de dialogue indique qu'il n'y a rien à modifier. Les types de fiche masqués sont inclus.

Ces actions modifient les **couleurs des types de fiche elles-mêmes** : les nouvelles couleurs apparaissent donc partout où une couleur de type est utilisée — l'inventaire, les rapports, la Layered Dependency View et les diagrammes en notation standard — pour tous les utilisateurs. Les couleurs de couche sont des tons distincts, plus foncés, des mêmes teintes que les remplissages pâles utilisés par les diagrammes ArchiMate, afin que les icônes et le texte restent lisibles sur une page blanche ; les diagrammes dessinés en notation ArchiMate utilisent toujours les propres remplissages de couche de la bibliothèque ArchiMate 4 (les couleurs que la bibliothèque ArchiMate 4 de DrawIO donne à chaque couche), quelles que soient les couleurs des types de fiche. Chaque changement de couleur est consigné dans le journal Sécurité et administration, et un type intégré peut toujours être réinitialisé seul avec le bouton de réinitialisation à côté de son échantillon de couleur.

ArchiMate® est une marque déposée de The Open Group.

## Tags

Les groupes de tags et les tags peuvent être gérés depuis cet onglet. Voir [Tags](tags.md) pour le guide complet.

## Principes EA

L'onglet **Principes EA** vous permet de définir les principes d'architecture qui régissent le paysage IT de votre organisation. Ces principes servent de garde-fous stratégiques — par exemple, « Réutiliser avant d'acheter avant de construire » ou « Si nous achetons, nous achetons du SaaS ».

Chaque principe comporte quatre champs :

| Champ | Description |
|-------|-------------|
| **Titre** | Un nom concis pour le principe |
| **Énoncé** | Ce que le principe stipule |
| **Justification** | Pourquoi ce principe est important |
| **Implications** | Les conséquences pratiques du respect du principe |

Les principes peuvent être **activés** ou **désactivés** individuellement via l'interrupteur sur chaque fiche.

Chaque principe porte un **numéro de référence** (`P-001`, `P-002`, …), attribué à sa création et affiché à côté de son titre. Les références sont numérotées par instance : un principe amené par le [transfert d'espace de travail](workspace-transfer.md) reçoit le prochain numéro libre sur la cible.

### Exporter et importer des principes {: #principles-import }

**Exporter** (à côté de **Nouveau principe**) télécharge tous les principes dans un fichier `.xlsx` avec les colonnes `reference_number`, `title`, `description`, `rationale`, `implications`, `is_active` et `sort_order`. L'export est un fichier d'import valide : vous pouvez donc modifier les principes dans Excel et les recharger.

**Importer** charge des principes en masse depuis un fichier `.xlsx`. Cliquez sur **Télécharger le modèle** pour obtenir un classeur de départ, renseignez un principe par ligne, puis importez-le. Chaque ligne est rapprochée d'un principe existant d'abord par sa `reference_number`, puis par son titre (sans tenir compte de la casse) :

- Un principe rapproché est **mis à jour** avec les valeurs qui diffèrent ; si rien ne diffère, la ligne est **ignorée**. L'aperçu liste chaque ligne mise à jour avec les champs qu'elle modifie.
- Toute autre ligne **crée** un nouveau principe avec la prochaine référence libre. Une référence qui n'existe pas sur cette instance n'est pas réutilisée ; l'aperçu vous en avertit.
- Une ligne sans référence dont le titre correspond à deux principes est refusée comme ambiguë : ajoutez la référence pour indiquer lequel vous visez.
- Une colonne absente de la feuille laisse le champ inchangé. Une cellule vide dans `description`, `rationale` ou `implications` efface ce texte ; une cellule vide dans `is_active` ou `sort_order` laisse la valeur telle quelle. `title` est la seule colonne obligatoire.
- `is_active` accepte `true` / `false` (ainsi que `yes` / `no`, `1` / `0`) ; `sort_order` doit être un nombre entier. Les nouveaux principes sans `sort_order` sont ajoutés à la fin de la liste.
- Un titre ou une référence présent deux fois dans le fichier, ou un renommage vers le titre d'un autre principe, fait échouer la ligne.

Avant toute écriture, vous obtenez un aperçu du nombre de lignes qui seront créées, mises à jour, ignorées et en échec, avec chaque erreur et avertissement listés par ligne ; rien ne change tant que vous n'avez pas confirmé. L'import requiert la permission `admin.metamodel` et est consigné dans le [journal de sécurité et d'administration](audit-log.md).

### Importer depuis le catalogue de principes

Turbo EA est livré avec un **catalogue de référence comprenant 10 principes EA standards de l'industrie** afin que vous n'ayez pas à partir d'une page blanche. Ouvrez le menu avatar en haut à droite et choisissez **Catalogues de référence → Catalogue de principes**. Vous pouvez alors :

- Rechercher et parcourir les principes inclus (titre, description, justification, implications).
- Sélectionner plusieurs entrées et cliquer sur **Importer** — les principes sélectionnés apparaissent dans l'onglet « Principes EA » comme des entrées standards entièrement modifiables.
- Réimporter en toute sécurité : les principes déjà existants (identifiés par leur ID de catalogue stable) sont ignorés, même si vous les avez renommés localement. Le catalogue affiche un badge vert « Déjà importé » pour ces entrées.

Utilisez le catalogue comme point de départ, puis adaptez le titre, l'énoncé, la justification et les implications de chaque principe à votre organisation.

### Comment les principes influencent les insights IA

Lorsque vous générez des **Insights IA du portefeuille** dans le [Rapport de portefeuille](../guide/reports.md#ai-portfolio-insights), tous les principes actifs sont inclus dans l'analyse. L'IA évalue vos données de portefeuille par rapport à chaque principe et rapporte :

- Si le portefeuille **est conforme** ou **enfreint** le principe
- Des points de données spécifiques comme preuves
- Des actions correctives recommandées

Par exemple, un principe « Acheter du SaaS » amènerait l'IA à signaler les applications hébergées on-premise ou en IaaS et à suggérer des priorités de migration cloud.

## Graphe du métamodèle

![Visualisation du graphe du métamodèle](../assets/img/fr/38_graphe_metamodele.png)

L'onglet **Graphe du métamodèle** affiche un diagramme SVG visuel de tous les types de fiches et de leurs types de relations. C'est une visualisation en lecture seule qui vous aide à comprendre les connexions de votre métamodèle en un coup d'oeil.

## Réglementations de conformité { #compliance-regulations }

L'onglet **Réglementations de conformité** gère les cadres réglementaires utilisés par le [scanner Conformité de GRC](../guide/grc.md#compliance). Six cadres sont activés par défaut :

| Réglementation | Périmètre |
|----------------|-----------|
| **AI Act européen** | Exigences applicables aux systèmes d'IA/ML mis sur le marché de l'UE |
| **RGPD** | Règlement général européen sur la protection des données |
| **NIS2** | Directive européenne sur la sécurité des réseaux et de l'information 2 |
| **DORA** | Règlement européen sur la résilience opérationnelle numérique des entités financières |
| **SOC 2** | Critères AICPA Service Organization Controls Trust Services |
| **ISO/IEC 27001** | Norme pour les systèmes de management de la sécurité de l'information |

Pour chaque ligne, vous pouvez :

- **Activer / désactiver** la réglementation via la bascule — les cadres désactivés sont ignorés lors de chaque scan suivant et leurs constats sont exclus des tableaux de bord. Les constats existants sont conservés (non supprimés) au cas où vous réactiveriez la réglementation plus tard.
- **Modifier** le titre, la description du périmètre et le contexte de prompt fourni au LLM.
- **Ajouter une réglementation personnalisée** avec **+ Nouvelle réglementation** — par exemple HIPAA, des politiques internes ou des cadres sectoriels. Les réglementations personnalisées sont de plein droit : elles apparaissent dans l'onglet dédié, contribuent au score global de conformité et prennent en charge les mêmes actions sur les constats (accuser, accepter, promouvoir en risque).
- **Supprimer** une réglementation personnalisée — les réglementations intégrées ne peuvent être supprimées, seulement désactivées.

Le scanner de conformité et le flux de promotion en risque fonctionnent **même sans fournisseur IA configuré** — la saisie manuelle de constats, les transitions de statut et le chemin de promotion en risque restent disponibles. L'IA n'est requise que lorsque vous lancez réellement un nouveau scan.

## Phases du cycle de vie {: #lifecycle-phases }

La section **Cycle de vie** de chaque fiche parcourt cinq phases fixes : Planification, Mise en service, Actif, Retrait progressif et Fin de vie. Le sens de chaque phase varie d'une organisation à l'autre – par exemple, si le *Retrait progressif* autorise encore de nouveaux utilisateurs, ou quand un composant est considéré en *Fin de vie*. L'onglet **Phases du cycle de vie** vous permet de le consigner une fois pour tout l'espace de travail.

L'onglet affiche un champ de texte par phase et une rangée d'onglets de langue (l'anglais d'abord, puis chaque langue activée). Dans un nouvel espace de travail, les champs sont préremplis avec une explication par défaut de chaque phase dans toutes les langues, de sorte que l'aide est présente dès le départ ; modifiez chaque texte selon le fonctionnement de votre organisation. Une langue laissée vide affiche le texte anglais. Laissez une phase vide pour n'afficher aucune aide à son sujet – vider les cinq phases et enregistrer supprime entièrement l'aide. Cliquez sur **Enregistrer** pour appliquer les textes.

Les utilisateurs voient l'aide d'une phase sous forme d'icône d'information à côté de la phase dans la chronologie du cycle de vie de chaque fiche, qui reste affichée pendant la modification du cycle de vie. Les textes s'appliquent à tous les types de fiches. L'enregistrement est consigné dans le **Journal de sécurité et d'administration**.

## Éditeur de mise en page des fiches { #card-layout-editor }

Pour chaque type de fiche, la section **Mise en page** dans le tiroir du type contrôle la structure de la page de détail des fiches :

- **Ordre des sections** -- Glissez les sections (Description, EOL, Cycle de vie, Hiérarchie, Étiquettes, Relations et sections personnalisées) pour les réorganiser
- **Visibilité** -- Masquez les sections non pertinentes pour un type. La section **Fin de vie** fait exception à la règle « affichée sauf si masquée » : elle est affichée par défaut uniquement sur les Applications et les Composants IT, et masquée sur tous les autres types, personnalisés compris, tant que vous ne l'activez pas. Son interrupteur décide aussi si le type participe au suivi de la fin de vie -- voir [Fin de vie sur d'autres types de fiches](eol.md#fin-de-vie-sur-dautres-types-de-fiches)
- **Développement par défaut** -- Choisissez si chaque section commence développée ou repliée
- **Masqué des filtres** — Sur une section personnalisée, et sur la section Description dès qu'elle contient ses propres champs, ce commutateur écarte les champs de la section des blocs de filtres des rapports, du tableau PPM et de la boîte de dialogue de filtres des portails web. Ils ne sont pas affichés par défaut, mais chacun peut toujours les ajouter avec **Ajouter un filtre** (voir [Filtrer les fiches d'un rapport](../guide/reports.md#add-filter)). Utilisez-le pour les sections qui comptent beaucoup de champs rarement filtrés, comme celles qu'apporte une extension. Il ne change que les lignes de filtre affichées : les champs peuvent toujours colorer et regrouper un rapport
- **Disposition en colonnes** -- Définissez 1 ou 2 colonnes par section personnalisée
- **Déplacer des champs entre sections** — Utiliser l'action **déplacer** d'un champ (à côté de ses boutons modifier et supprimer) pour le replacer dans une autre section, en conservant sa configuration

## Ressources

L'onglet **Ressources** gère les deux listes proposées dans l'onglet **Ressources** de chaque fiche :

- **Types de liens** — la catégorie d'un lien de document (p. ex. *Documentation*, *Contrat*, *Sécurité*). Chaque type de lien porte aussi une **icône** affichée à côté du lien.
- **Catégories de fichiers** — la catégorie attribuée à un fichier joint téléversé.

Pour chaque liste, vous pouvez :

- **Ajouter une entrée** — avec une clé (un identifiant en minuscules stocké sur les fiches, figé après création), un libellé d'affichage et — pour les types de liens — une icône.
- **Modifier** le libellé, l'icône, l'ordre de tri et les traductions par langue de chaque entrée, y compris celles intégrées. L'ordre de tri est aussi l'ordre dans lequel les groupes apparaissent dans l'onglet **Ressources** d'une fiche.
- **Activer / désactiver** une entrée avec le commutateur — les entrées désactivées disparaissent du sélecteur, mais les valeurs existantes sur les fiches sont conservées.
- **Supprimer** une entrée personnalisée — les entrées intégrées ne peuvent pas être supprimées, seulement désactivées.

Un type de lien **Contrat** intégré est activé par défaut. Les deux listes sont incluses dans le **Transfert d'espace de travail** et se clonent ainsi entre instances.
