# Tableau de bord

Le tableau de bord est le premier écran que vous voyez après la connexion. Il fournit un **aperçu rapide** de l'état global de l'architecture d'entreprise.

![Tableau de bord - Vue supérieure](../assets/img/fr/01_tableau_de_bord.png)

## Barre de navigation supérieure

En haut de l'écran, vous trouverez la **barre de navigation principale** avec les éléments suivants :

- **Turbo EA** (logo) : Cliquez pour revenir au tableau de bord depuis n'importe quelle section
- **Tableau de bord** : Aperçu de l'état de l'architecture
- **Inventaire** : Liste complète de toutes les fiches
- **Rapports** : Rapports visuels et analytiques
- **BPM** : Gestion des processus métier (si activé)
- **Diagrammes** : Éditeur visuel de diagrammes d'architecture
- **EA Delivery** : Gestion des initiatives d'architecture
- **Tâches** : Tâches en attente et enquêtes assignées
- **Rechercher des fiches** : Barre de recherche rapide avec autocompletion
- **+ Créer** : Bouton pour créer rapidement de nouvelles fiches
- **Cloche de notification** : Alertes système et [notifications](notifications.md)
- **Icône de profil** : Sélection de la langue, bascule de thème, préférences de notification et accès à l'administration
- **Soutenir** : Un bouton violet-rose à côté du numéro de version dans le menu de profil ouvre une boîte de dialogue expliquant pourquoi le parrainage est important, avec un lien vers le blog et des options ponctuelles ou mensuelles via GitHub Sponsors

## Tableaux de bord et widgets

La page d’accueil est composée de **tableaux de bord**, affichés sous forme d’onglets en haut de la page. Trois tableaux de bord sont livrés avec Turbo EA :

| Tableau de bord | Ce qu’il affiche |
|-----------------|------------------|
| **Vue d’ensemble** | L’état de l’ensemble du paysage : tuiles KPI, graphiques, les types de fiche à parcourir et les dernières activités |
| **Mon espace** | Tout ce qui vous est attribué — favoris, rôles, tâches, enquêtes, vos modifications récentes (voir [Onglet «Espace de travail»](#workspace-tab)) |
| **Administration** | L’activité des utilisateurs, la couverture des parties prenantes, les approbations en attente et l’annuaire des parties prenantes (voir [Onglet «Administration»](#admin-tab-stakeholder-directory)) |

Chaque tableau de bord est une grille de **widgets**. Vous ne voyez que les widgets autorisés par votre rôle — les widgets de la vue d’ensemble nécessitent la permission `reports.ea_dashboard`, ceux d’administration `admin.users` — et un onglet disparaît lorsqu’aucun de ses widgets ne vous est visible. Les administrateurs peuvent modifier les tableaux de bord intégrés et ajouter les leurs (voir [Personnaliser les tableaux de bord](#customizing-dashboards)).

Cliquez sur l’icône **épingle** d’un onglet pour en faire le tableau de bord affiché à l’ouverture de Turbo EA.

## Tuiles KPI

La rangée de tuiles en haut du tableau de bord « Vue d’ensemble » affiche les chiffres clés du paysage :

- **Total des fiches** : nombre de tous les composants enregistrés dans la plateforme
- **Qualité moyenne des données** : la complétude moyenne de toutes les fiches — cliquez dessus pour ouvrir le [rapport Qualité des données](reports.md)
- **Approuvées** et **Cassées** : nombre de fiches portant chaque statut d’approbation

Chaque tuile affiche une **flèche de tendance** comparant la valeur du jour à celle du début de la fenêtre de comparaison — 30 jours, ou moins tant que l’historique est en cours de constitution. La légende sous les tuiles indique la fenêtre réellement utilisée. Les instantanés sont pris chaque jour à 02:00 UTC. Les tendances décrivent l’ensemble du paysage ; elles ne sont donc affichées qu’aux utilisateurs qui peuvent lire toutes les fiches : un utilisateur dont le rôle masque certaines fiches voit la valeur sans la flèche.

![Tableau de bord - Vue inférieure avec graphiques](../assets/img/fr/02_tableau_de_bord_bas.png)

## Graphiques et listes

Sous les tuiles, le tableau de bord « Vue d’ensemble » affiche :

- **Fiches par type** : la proportion de chaque type de fiche dans votre paysage
- **Statut d’approbation** : combien de fiches sont approuvées, en attente, cassées ou rejetées
- **Répartition de la complétude** : combien de fiches se trouvent dans chaque tranche de qualité des données
- **Vue d’ensemble du cycle de vie** : combien de fiches se trouvent dans chaque phase du cycle de vie
- **Parcourir par type** : chaque type de fiche avec son nombre — cliquez sur l’un d’eux pour ouvrir l’[Inventaire](inventory.md) pré-filtré sur ce type
- **Activité récente** : un fil des dernières modifications — qui a modifié quoi et quand
- **Classement de la qualité des données** : les personnes qui maintiennent leurs fiches complètes (voir ci-dessous)
- **Qualité des données par type de fiche** : un radar de la qualité moyenne des données de chaque type de fiche, pour repérer les types les plus faibles
- **Applications par modèle TIME** : un anneau des applications selon leur classification TIME (Tolerate, Invest, Migrate, Eliminate) — cliquez sur une portion pour ouvrir ces applications dans l’inventaire

Les deux derniers sont arrivés avec la version 2.232.0. Une installation existante conserve la vue d’ensemble qu’elle a : ajoutez-les depuis **Ajouter un widget**, ou utilisez **Réinitialiser par défaut** (voir [Gérer les tableaux de bord](#managing-dashboards)). Applications par modèle TIME est omis lorsque le type de fiche Application ou son champ Modèle TIME n’existe plus.

L'**Activité récente** répertorie aussi ce qui arrive aux décisions et aux Statements of Architecture Work — une décision créée ou liée à une fiche, des signatures demandées, signées, rappelées ou rejetées, un commentaire publié — pour les lecteurs autorisés à les ouvrir : les événements de décision exigent `adr.view` et ceux des SoAW `soaw.view`. Les événements de revue sont conservés à partir de la version 2.200.0 ; les précédents n'ont jamais été stockés.

Les modifications des [diagrammes](diagrams.md) dessinés librement — création, mise à jour ou suppression — sont également répertoriées ; un clic ouvre le diagramme (un diagramme supprimé est nommé sans lien). Elles ne sont montrées qu'aux lecteurs autorisés à consulter les diagrammes (`diagrams.view`).

Cliquer sur une barre ou une portion de graphique ouvre ce qui se cache derrière : l’[Inventaire](inventory.md) filtré sur ces fiches pour un type de fiche ou un statut d’approbation, le rapport Cycle de vie pour une phase du cycle de vie, le rapport Qualité des données pour une tranche de complétude.

### Classement de la qualité des données

Le **Classement de la qualité des données** classe les personnes qui détiennent un rôle de partie prenante sur des fiches. Par défaut, il les classe selon la **qualité des données moyenne** de leurs fiches ; passez à **nombre de fiches** pour voir qui en porte le plus. Chaque ligne affiche le rang de la personne, son nom, une barre de la couleur de la tranche de qualité des données de sa moyenne, la moyenne et le nombre de fiches qu’elle détient. Les personnes ayant la même valeur partagent un rang.

Une personne apparaît dès qu’elle détient un **nombre minimal de fiches** (trois par défaut), de sorte qu’une seule fiche parfaite ne place personne en tête. Une fiche compte une fois par personne, quel que soit le nombre de rôles qu’elle y détient, et seules les fiches actives comptent. Par défaut, seuls les rôles qui comptent pour la qualité des données sont pris en compte — un rôle passif comme *Observer* ne donne jamais de place ; les paramètres du widget permettent de restreindre le classement à certains types de fiches ou rôles, ou de compter tous les rôles. Les utilisateurs désactivés n’apparaissent jamais. Le classement est calculé pour vous : une fiche que vous n’avez pas le droit de voir n’ajoute rien au nombre de fiches de quiconque et ne modifie pas sa moyenne, si bien que deux lecteurs aux permissions différentes peuvent voir des chiffres différents. Seuls les noms sont affichés, jamais les adresses e-mail.

Le classement nécessite la permission `reports.ea_dashboard`, comme le reste du tableau de bord Vue d’ensemble, et un tableau de bord peut en contenir plusieurs — un par type de fiche, par exemple.

![Tableau de bord - Classement de la qualité des données](../assets/img/fr/04_tableau_de_bord_classement_qualite.png)

## Onglet «Espace de travail» { #workspace-tab }

Le tableau de bord **Mon espace** rassemble tout ce qui vous est attribué : favoris, rapports enregistrés, tâches, enquêtes en attente, les fiches que vous avez créées, l’activité récente sur vos fiches et la section **Fiches où j’ai un rôle**. Chacun de ces éléments est un widget : un administrateur peut donc les réorganiser ou les placer sur un autre tableau de bord.

Cette dernière section regroupe les fiches selon le rôle de partie prenante que vous détenez (Application Owner, Business Owner, etc.) et liste les fiches sous chaque rôle. Si votre rôle accorde la permission `stakeholders.view` (rôles admin, member et viewer par défaut), une petite icône de **recherche de personne** à côté du titre de la section vous permet de la pointer vers **quelqu’un d’autre** : choisissez un utilisateur dans la saisie semi-automatique et la section se recharge avec les rôles et les fiches de cet utilisateur. Le titre devient « Rôles détenus par {name} ». Cliquez sur la petite icône de fermeture pour revenir à vos propres rôles. Utile pour répondre à « qu’est-ce que cette personne possède ? » en un clic.

### Vues d’inventaire

Le widget **Vues d’inventaire** liste vos [vues d’inventaire](inventory.md) enregistrées sur un tableau de bord. Il ne figure sur aucun tableau de bord intégré : ajoutez-le depuis le panneau **Ajouter un widget** (voir [Ajouter et restaurer des widgets](#ajouter-et-restaurer-des-widgets)), où il se trouve avec les widgets de **Mon espace**.

Il affiche jusqu’à six vues, les plus récentes d’abord. Chaque ligne comporte l’icône du type de fiche de la vue, son nom et, sur une seconde ligne, son type de fiche — ou, pour une [vue de requête](inventory.md#query-views), son chemin suivi du nombre de ses conditions. Un cube signale une vue de requête, ou un robot lorsqu’un assistant IA l’a créée, et une icône de globe ou de groupe signale une vue publique ou partagée. Cliquez sur une ligne pour ouvrir la vue dans l’inventaire ; **Voir tout** ouvre l’inventaire.

![Widget Vues d’inventaire](../assets/img/fr/04b_tableau_de_bord_vues_inventaire.png)

Son bouton en forme d’engrenage règle **Vues à afficher** — **Toutes les vues que je peux ouvrir**, **Mes vues** ou **Vues partagées avec moi** — et un interrupteur **Vues de requête uniquement**, avec un aperçu en direct du résultat. Un tableau de bord peut contenir le widget plusieurs fois, par exemple **Mes vues** à côté de **Vues partagées avec moi**. Un rôle qui ne peut pas ouvrir les vues enregistrées voit un court message à la place de la liste.

## Onglet «Administration» — Annuaire des parties prenantes { #admin-tab-stakeholder-directory }

Le tableau de bord **Administration** est affiché aux rôles disposant de `admin.users`. Outre ses tuiles KPI (utilisateurs actifs, fiches sans partie prenante, tâches en retard, approbations bloquées, qualité globale) et ses listes (principaux contributeurs, couverture des parties prenantes, utilisateurs inactifs, pipeline d’approbation, activité système, tâches non attribuées), il se termine par un widget **Annuaire des parties prenantes**. Il liste chaque type de fiche comptant au moins une partie prenante, avec le nombre de détenteurs distincts. Développez un type de fiche pour voir ses rôles et, dans chaque rôle, les utilisateurs qui le détiennent avec le nombre de fiches qu’ils couvrent. Cliquez sur la pastille d’un utilisateur pour déplier sa liste de fiches sur place — chaque nom de fiche est lui-même un lien vers la page de détail de la fiche. L’arbre complet (type de fiche → rôle → utilisateur → fiches) est récupéré en un seul aller-retour, la navigation est donc instantanée. Les **Utilisateurs actifs** et les **Utilisateurs inactifs** reposent sur le même moment que **Dernière connexion** dans Utilisateurs et rôles : la dernière connexion d’un utilisateur ou sa dernière utilisation d’une session ouverte.

Un **filtre par nom** en haut du widget restreint l’arbre aux utilisateurs dont le nom ou l’e-mail correspond à la saisie ; les types de fiche correspondants se déplient automatiquement pour que les résultats soient visibles sans clic supplémentaire. Utilisez-le pour répondre à « où Alice apparaît-elle dans l’organisation ? » en une seconde.

Au-delà de l’annuaire, une petite **bulle au survol** s’ouvre dès que le curseur s’arrête sur un nom de partie prenante ailleurs dans l’application — sur l’onglet Parties prenantes d’une fiche, sur le propriétaire d’un risque dans le registre des risques ou sur la page de détail du risque — et affiche le portefeuille complet de cet utilisateur, regroupé par rôle. Cliquez sur n’importe quelle fiche dans la bulle pour y accéder. La bulle ne récupère les données qu’une fois par utilisateur et par session.

## Personnaliser les tableaux de bord { #customizing-dashboards }

Les utilisateurs dont le rôle accorde `admin.dashboards` (**Gérer les tableaux de bord de la page d’accueil** — le rôle Admin par défaut) peuvent modifier chaque tableau de bord et en créer de nouveaux. Tous les autres voient les tableaux de bord tels qu’ils sont configurés.

![Tableau de bord - Mode de personnalisation](../assets/img/fr/03_tableau_de_bord_personnaliser.png)

### Mode de personnalisation

Cliquez sur **Personnaliser** à côté des onglets de tableaux de bord pour modifier le tableau de bord actuel. La disposition fait 12 colonnes de large ; dans une fenêtre plus étroite, les widgets se réorganisent sur six colonnes, et sur un téléphone sur une seule, dans l’ordre de leur disposition. En mode de personnalisation :

- **Déplacez** un widget en le faisant glisser par sa poignée ; la grille compte 12 colonnes de large et les autres widgets lui laissent la place.
- **Redimensionnez** un widget depuis son bord droit, son bord inférieur ou son coin, à la souris ou au toucher (sur un téléphone ou une tablette tenus à la verticale, la disposition est en lecture seule). Le widget voisin s’ajuste pendant le glissement : il se rétrécit quand son voisin s’agrandit et s’élargit de nouveau quand celui-ci rétrécit ; s’il ne peut plus se rétrécir, il passe à la ligne suivante. Les lignes du dessous descendent puis remontent d’elles-mêmes. Le widget s’aligne sur la grille pendant le glissement, et en mode de personnalisation la page garde quatre lignes vides sous le dernier widget, afin de pouvoir agrandir la dernière ligne en hauteur ; faites d’abord défiler la page jusqu’à ce que la poignée soit bien à l’intérieur de la fenêtre.
- **Retirez** un widget avec son bouton de fermeture.
- **Configurez** une tuile KPI, un graphique, le fil d’activité ou un classement de la qualité des données ou un widget [Vues d’inventaire](#vues-dinventaire) avec son bouton en forme d’engrenage.
- **Annulez** et **rétablissez** vos modifications : **Annuler** et **Rétablir** parcourent pas à pas les changements effectués depuis l’ouverture de Personnaliser (un déplacement, un redimensionnement, un ajout, un retrait ou une configuration à la fois) — avec les deux boutons de la barre d’outils ou Ctrl+Z / Ctrl+Maj+Z (⌘ sur Mac). **Abandonner** les supprime toujours tous d’un coup.

Cliquez sur **Enregistrer** pour conserver les modifications pour tout le monde, ou sur **Annuler** pour revenir au tableau de bord tel qu’il était.

### Ajouter et restaurer des widgets

**Ajouter un widget** ouvre un panneau listant tous les widgets, regroupés en **KPI**, **Graphiques**, **Vue d’ensemble**, **Mon espace** et **Administration**. Cliquez sur l’un d’eux pour l’ajouter au tableau de bord ; une tuile KPI ou un graphique ouvre d’abord sa configuration. Certains widgets figurent uniquement dans le catalogue et sur aucun tableau de bord intégré — la liste [Vues d’inventaire](#vues-dinventaire), par exemple. Chaque widget intégré reste dans le catalogue : un widget retiré par erreur — **Activité récente**, par exemple — est restauré en l’ajoutant de nouveau. Les widgets qui ne peuvent apparaître qu’une seule fois sur un tableau de bord sont grisés et marqués comme déjà ajoutés lorsqu’ils sont présents.

Un widget conserve sa propre permission où qu’il soit placé : un widget d’administration ajouté au tableau de bord « Vue d’ensemble » n’est toujours affiché qu’aux utilisateurs disposant de `admin.users`.

### Configurer une tuile KPI

Une tuile KPI affiche soit l’une des mesures intégrées (total des fiches, qualité des données, tâches ouvertes, etc.), soit un chiffre que vous définissez :

- **Type de fiche** (facultatif) : ne compter que les fiches d’un type, éventuellement restreint à un sous-type, un statut d’approbation, une phase du cycle de vie ou les [filtres](#filters) ci-dessous.
- **Mesure** : **Nombre** de fiches, **Somme** ou **Moyenne** d’un champ numérique, de coût ou de pourcentage de ce type ou d’un [indicateur](#measures), ou une **Part** — le nombre restreint en pourcentage des mêmes fiches sans les filtres (par exemple la part des applications approuvées).
- **Une hausse est** : **Positive** ou **Négative** — détermine si une tendance à la hausse s’affiche en vert ou en rouge.
- **Courbe de tendance** : trace les 30 dernières valeurs quotidiennes de la tuile sous le chiffre.
- **Chiffre secondaire** : pour un nombre restreint, affiche **sur N** (le nombre non filtré) ou la **part du total** à côté du chiffre.

Une nouvelle tuile KPI enregistre sa première valeur dès que le tableau de bord est enregistré ; sa tendance démarre donc le lendemain. Une somme ou une moyenne d’un champ de coût n’est affichée qu’aux utilisateurs autorisés à voir les coûts, ne compte que les fiches actives pendant l’exercice fiscal en cours (la règle du rapport de coûts) et nomme cet exercice sous la valeur. Le budget ou le coût réel d'une initiative ne compte que ses lignes PPM de cet exercice lorsqu'elle en possède, comme dans le [rapport Coûts](reports.md). La tendance d'une telle tuile a été relancée une fois avec ce changement (version 2.203.2) : l'historique enregistré selon l'ancienne méthode a été supprimé, la tuile n'affiche donc aucune tendance tant qu'un nouveau point de comparaison n'a pas été enregistré.

Les tuiles alimentées par un rapport de module (risques ouverts, risques en retard, score de conformité, initiatives à risque, processus sans diagramme) figurent au catalogue lorsque le module est activé et que vous en détenez la permission ; elles n’affichent pas de tendance, car les rapports de module ne conservent aucun historique.

### Configurer un graphique

Un graphique regroupe les fiches selon une **dimension** et mesure chaque groupe avec une **mesure** :

| Dimension | Regroupe les fiches par |
|-----------|-------------------------|
| **Type de fiche** | Type de fiche |
| **Sous-type** | Sous-type du type de fiche choisi |
| **Statut d’approbation** | Approuvée, en attente, cassée, rejetée |
| **Phase du cycle de vie** | La phase actuelle du cycle de vie |
| **Qualité des données** | Tranche de qualité des données (0–25 %, 25–50 %, …) |
| **Mois de création** | Mois de création de la fiche |
| **Un champ** | Tout champ à choix unique ou oui/non du type de fiche choisi |
| **Chaque fiche** | Un groupe par fiche du type choisi — une treemap du coût par application, les applications ayant le plus de composants IT. Les plus grands groupes sont conservés (**Catégories affichées (au maximum)**, vingt par défaut, jusqu’à deux cents) et le reste est regroupé sous *Autres* — ou écarté d’une moyenne ou d’une part, qui ne peuvent pas être additionnées. Le widget l’indique alors sous le graphique : « Affichage des 20 plus grandes fiches ; 37 autres sont dans « Autres » ». Un clic sur une fiche l’ouvre |
| **Fiche liée** | La fiche à l’autre extrémité d’un type de relation — applications par organisation, composants IT par fournisseur, coût par capacité métier. Une fiche liée à plusieurs fiches est comptée sous chacune ; les fiches sans lien tombent sous *Aucune* ; les vingt plus grands groupes sont conservés et le reste est regroupé sous *Autres* |
| **Couverture EOL** | Si une application ou un composant IT a un lien endoflife.date, une date de fin de vie manuelle, ou aucun des deux |
| **Mois de mise en service** / **Mois de fin de vie** | Le mois dans lequel tombe la date d’activité ou de fin de vie de la fiche, sur 18 mois : six en arrière et onze en avant — les mises en service par mois, ou un calendrier de fin de vie |

Le menu des dimensions est groupé : **Fiche**, **Dates**, **Champs**, **Fiches liées** et **Santé**.

#### Indicateurs { #measures }

La mesure est le **Nombre de fiches**, la **Somme** ou la **Moyenne** d’un champ numérique, de coût ou de pourcentage, ou de l’un de ces indicateurs : les **relations d’un type** sur chaque fiche (combien de composants IT une application utilise) ou son score de **qualité des données**. **Part** affiche, pour chaque groupe, le nombre restreint en pourcentage du nombre non filtré. Seuls les types de fiche que vous pouvez lire sont proposés, et les champs de coût uniquement aux utilisateurs autorisés à voir les coûts ; un coût ne compte que les fiches actives pendant l’exercice fiscal en cours, et le graphique nomme cet exercice. Le budget ou le coût réel d'une initiative ne compte que ses lignes PPM de cet exercice lorsqu'elle en possède.

#### Filtres { #filters }

Outre un statut d’approbation et une phase du cycle de vie, un graphique ou un KPI peut être restreint aux fiches **orphelines** (aucune relation), **obsolètes** (non mises à jour depuis 90 jours), **sans parties prenantes**, avec une fin de vie **manquante**, ou qui **ont** ou **n’ont pas** une relation d’un type donné — avec les mêmes définitions que les filtres de l’Inventaire et le rapport de qualité des données.

| Graphique | Idéal pour |
|-----------|------------|
| **Barres** / **Colonnes** | Comparer des groupes, horizontalement ou verticalement |
| **Colonnes empilées** | Deux dimensions en barres empilées avec une légende — type de fiche par phase du cycle de vie, niveau de capacité par statut d’approbation |
| **Barres empilées** | La forme horizontale des colonnes empilées, pour deux dimensions dont la première a des noms longs — applications par organisation selon la phase du cycle de vie |
| **Courbe** | Une tendance dans le temps, comme les fiches créées par mois |
| **Aires** | Une courbe dont la surface sous la ligne est remplie — une tendance dans le temps, y compris l’historique d’un indicateur |
| **Secteurs** / **Anneau** | Les parts d’un tout |
| **Radar** | Plusieurs catégories comparées sur une seule forme — la qualité moyenne des données de chaque type de fiche ; avec une seconde dimension, une forme par valeur (voir ci-dessous) |
| **Bulles** | Les fiches d’un type placées sur deux mesures, avec une troisième facultative pour la taille de chaque bulle (voir ci-dessous) |
| **Carte de chaleur calendaire** | Combien de fiches ont été modifiées chaque jour au cours des trois derniers mois (voir ci-dessous) |
| **Mappemonde** | Où se trouvent les fiches : un point par ville ou par pays, lu dans un champ d’emplacement — organisations dimensionnées par effectif, une division à la fois (voir ci-dessous) |
| **Jauge** | Un taux par rapport à une cible : une part (les applications approuvées), la qualité moyenne des données, un champ en pourcentage ou un score de conformité sur un cadran de 0 à 100, ou un nombre ou une somme par rapport à une **Cible**. Deux seuils (**Avertissement au-dessus de**, **Bon au-dessus de**) répartissent le cadran en zones rouge, orange et verte, inversées lorsqu’une hausse est mauvaise ; deux jauges prêtes à l’emploi, **Qualité des données** et **Applications approuvées**, figurent dans le catalogue |
| **Carte de chaleur** | Deux dimensions à la fois — par exemple la phase du cycle de vie en fonction du statut d’approbation; **Afficher les valeurs sur le graphique** inscrit la valeur dans chaque cellule |
| **Treemap** | Les parts lorsqu’il y a de nombreux groupes; **Afficher les valeurs sur le graphique** inscrit la valeur sur chaque tuile |
| **Sankey** | Le flux d’un type de relation entre les fiches qu’il relie, avec une dimension de votre choix à chaque extrémité |

Un diagramme de Sankey prend un type de relation et regroupe **chaque extrémité** séparément : par type de fiche, sous-type, statut d’approbation, phase du cycle de vie, qualité des données, un champ du type de cette extrémité, ou les **fiches elles-mêmes** — Organisation → Application montre quelles organisations utilisent quelles applications, les vingt plus grandes fiches de chaque extrémité étant conservées et le reste regroupé sous *Autres* ; le widget l’indique alors sous le graphique, et **Catégories affichées (au maximum)** relève la limite. Cliquer sur un nœud de fiche ouvre la fiche.

Un **radar** trace une forme sur les valeurs de sa dimension, sur une échelle commune (0–100 pour un pourcentage). **Puis par** est facultatif : avec une seconde dimension, il trace une forme par valeur de celle-ci, six au plus parmi les plus grandes, chacune de sa propre couleur avec une légende. Avec moins de trois catégories, il est tracé en barres à la place — un radar sur deux dimensions en barres empilées. Cliquer sur un radar n’ouvre rien.

Un graphique à **bulles** montre chaque fiche du **Type de fiche** choisi sous la forme d’une bulle ; le type de fiche est donc obligatoire :

- **Axe horizontal (X)** et **Axe vertical (Y)** : les deux mesures qui placent la bulle — un champ numérique, de coût ou de pourcentage, le nombre de relations d’un type, ou le score de qualité des données. Une fiche sans valeur pour l’une des deux est écartée.
- **Taille des bulles** (facultatif) : une troisième mesure ; plus la valeur est grande, plus la bulle l’est. Sans mesure, toutes les bulles ont la même taille.
- **Colorer par** (facultatif) : une valeur que chaque fiche possède une seule fois — sous-type, statut d’approbation, phase du cycle de vie, qualité des données, couverture de fin de vie ou champ à sélection unique — avec une légende.
- **Bulles affichées (au plus)** : les fiches aux valeurs les plus élevées sont conservées, 100 par défaut et jusqu’à 500 — selon la taille s’il y a une mesure de taille, sinon selon la mesure horizontale ; le widget indique combien d’autres ne sont pas affichées.

Des lignes en pointillés marquent le milieu de chaque axe (50 pour un pourcentage) et découpent le graphique en quatre quadrants — adéquation technique contre fonctionnelle, coût contre qualité des données. Survoler une bulle affiche la fiche et ses chiffres ; avec le clic activé, cliquer dessus ouvre la fiche. Les filtres du graphique restreignent les fiches comme pour tout graphique. Une mesure de coût n’est proposée qu’aux utilisateurs autorisés à voir les coûts et ne compte que les fiches actives pendant l’exercice en cours, comme tout graphique de coûts.

Une **carte de chaleur calendaire** comporte une cellule par jour des 92 derniers jours, nuancée selon le nombre de fiches distinctes modifiées ce jour-là ; la légende en dessous indique le nombre de fiches modifiées sur toute la période. Elle est calculée à partir de l’historique des modifications : une fiche modifiée trois jours différents compte chacun de ces jours. Une modification est la création, la modification, l’archivage ou la restauration de la fiche elle-même, son statut d’approbation, ses relations, ses tags, ses parties prenantes ou ses documents ; un commentaire, une tâche ou une enquête envoyée au sujet de la fiche ne compte pas. Son seul réglage est un **Type de fiche** facultatif ; elle ne montre que les fiches que vous pouvez voir, et cliquer sur un jour n’ouvre rien.

Une **mappemonde** place les fiches d’un **Type de fiche** sur une carte du monde, un point par lieu, lu dans un champ texte de la fiche :

- **Champ d’emplacement** : le champ texte contenant l’emplacement de chaque fiche, écrit sous la forme **Ville, Pays** — `Munich, Germany`, `Chicago, USA`. Un pays seul (`Germany`), ou un pays écrit en toutes lettres après un lieu que la liste ne connaît pas (`Flaach, Switzerland`), place la fiche sur ce pays, dessiné plus pâle ; un emplacement citant plusieurs villes (`Munich & Berlin, Germany`) utilise la première. Un État américain, une province canadienne, un État australien ou une nation du Royaume-Uni peut tenir lieu de pays (`Austin, TX`, `London, Ontario`, `Perth, Scotland`) ; lorsque la dernière partie peut désigner deux pays (`CA` est le Canada et la Californie), la ville tranche, et si elle ne se trouve dans aucun des deux, la fiche n’est pas placée. Un code de deux ou trois lettres que la ville ne confirme pas est écarté plutôt que lu comme un pays, car un canton, un Land ou une province partage souvent ses lettres avec un pays : `Genève, GE` est Genève, pas la Géorgie, et `Milano, MI` est Milan. Pour la même raison, un code après un lieu que la liste ne connaît pas ne place rien (`Satigny, GE`, `Smalltown, US`) : la fiche est comptée comme non placée tant que le pays n’est pas écrit en toutes lettres. `St.` est lu comme *Saint* ou *Sankt* (`St. Gallen`), et les virgules chinoise, japonaise et arabe séparent les parties comme la virgule latine. Un texte provisoire tel que `NA` ou `APAC`, ou un texte de plus de 200 caractères, n’est pas placé. Les lieux sont recherchés hors ligne dans une liste intégrée des villes du monde de 15 000 habitants ou plus et de tous les pays, en anglais et selon les graphies locales courantes (`München`, `Köln`) : la mappemonde fonctionne donc sans connexion Internet et rien n’est envoyé à l’extérieur. Les positions des villes proviennent de [GeoNames](https://www.geonames.org/), sous licence CC BY 4.0. Seuls les types de fiche dotés d’un champ texte peuvent y figurer.
- **Taille des points** (facultatif) : un champ numérique, de coût ou de pourcentage. Les fiches situées au même endroit partagent un point, et sa taille additionne le champ sur les fiches **sans autre fiche placée en dessous** dans leur hiérarchie — l’effectif d’une division n’est donc pas compté une seconde fois en plus de celui de ses équipes. Une équipe sans valeur propre (ou, pour un coût, sans valeur sur l’exercice en cours) ne masque pas celle de sa division. Une équipe sans valeur propre (ou, pour un coût, sans valeur sur l’exercice en cours) ne masque pas celle de sa division. Avec **Nombre de fiches**, la taille d’un point dépend du nombre de fiches qui s’y trouvent.
- **Uniquement sous** (facultatif) : choisissez une fiche pour l’afficher avec tout ce qui se trouve en dessous dans sa hiérarchie. Le sélecteur présente les fiches sous forme d’arbre indenté, de sorte qu’une équipe se trouve sous sa division. Deux mappemondes côte à côte, chacune sous sa propre division, montrent où se situe chaque division. La fiche est enregistrée par son chemin de noms (`NexaTech Industries / Sales`) tel que sa hiérarchie vous le présente, et non par un identifiant interne, de sorte que le widget continue de fonctionner après un transfert d’espace de travail ; si la fiche est renommée ou déplacée, ou si vous n’avez pas le droit de la voir, le widget l’indique — choisissez-la de nouveau. Comme le nom est enregistré avec le widget, toute personne pouvant ouvrir le tableau de bord peut le lire, y compris celles qui n’ont pas le droit de voir la fiche elle-même : ne restreignez pas un tableau de bord très partagé à une fiche dont le nom est confidentiel.

La mappemonde s’ajuste à ses points ; faites glisser pour la déplacer. La molette de la souris continue de faire défiler le tableau de bord et ne zoome pas la mappemonde. Survoler un point affiche le lieu, sa taille et les fiches qui s’y trouvent ; lorsque le clic est activé, cliquer sur un point ne contenant qu’une seule fiche l’ouvre. Sous la mappemonde, le widget compte les fiches qu’il n’a pas pu placer — survolez ce nombre pour voir les emplacements non reconnus — ainsi que les fiches sans aucun emplacement. Les filtres du graphique restreignent les fiches comme pour tout graphique, et une taille en coût ne compte que les fiches actives pendant l’exercice en cours.

Les graphiques peuvent aussi représenter un rapport de module : risques par niveau ou statut, scores de conformité par réglementation, état du calendrier PPM et maturité BPM figurent au catalogue lorsque le module est activé et que vous en détenez la permission. Un rapport de module peut être tracé comme tout graphique à une seule dimension, radar et aires compris, mais pas comme carte de chaleur, graphique empilé, diagramme de Sankey, graphique à bulles, carte de chaleur calendaire ou mappemonde. Les tags ne peuvent pas encore servir de dimension ni de filtre.

Des graphiques prêts à l’emploi figurent dans la famille **Graphiques** du catalogue, chacun proposé lorsque votre métamodèle contient les éléments nécessaires :

- **Applications par organisation**, **Calendrier de fin de vie**, **Fiches obsolètes par type** et le diagramme de Sankey **Organisation → Application**
- **Applications par modèle TIME** : un anneau des applications par modèle TIME — proposé lorsque le type Application a son champ Modèle TIME
- **Adéquation fonctionnelle vs technique** : une carte de chaleur de l’adéquation technique des applications contre leur adéquation fonctionnelle, avec le nombre dans chaque cellule — proposée lorsque le type Application a les deux champs
- **Qualité des données par type de fiche** : le radar du tableau de bord Vue d’ensemble
- **Fiches mises à jour par jour** : une carte de chaleur calendaire de tous les types de fiche
- **Organisations sur une mappemonde** : chaque organisation placée selon son emplacement, dimensionnée par effectif — proposé lorsque le type Organisation a un champ texte **location** (et un champ numérique **headCount** pour la taille)

Activez le clic pour permettre aux lecteurs d’ouvrir l’[Inventaire](inventory.md) ou le rapport derrière une barre ou une portion (graphiques en barres, colonnes, colonnes empilées, barres empilées, courbe, aires, secteurs, anneau et treemap, ainsi que les nœuds de fiche d’un diagramme de Sankey et les bulles d’un graphique à bulles et les points à fiche unique d’une mappemonde). **Afficher les valeurs sur le graphique** inscrit la valeur sur chaque barre, colonne, tuile ou cellule (graphiques en barres, colonnes, colonnes empilées, barres empilées, treemap et carte de chaleur). Un aperçu dans la boîte de dialogue montre le graphique tel qu’il apparaîtra.

### Gérer les tableaux de bord { #managing-dashboards }

Le menu **⋮** à côté des onglets agit sur le tableau de bord actuel :

| Action | Ce qu’elle fait |
|--------|-----------------|
| **Nouveau tableau de bord** | Crée un tableau de bord vide, prêt à recevoir des widgets |
| **Dupliquer** | Copie le tableau de bord avec tous ses widgets — un bon point de départ pour une variante d’un tableau de bord intégré |
| **Paramètres** | Nom, description, icône et **Accès** : les rôles autorisés à voir le tableau de bord. Laissez l’accès vide pour l’afficher à tout le monde ; le tableau de bord Admin intégré est livré avec un accès réservé aux rôles autorisés à gérer les utilisateurs (le rôle Admin sur une installation neuve). Sous le champ figurent les permissions dont les widgets du tableau de bord ont besoin : un rôle qui ne les a pas n’y voit rien, quel que soit l’accès. Les utilisateurs disposant de `admin.dashboards` voient toujours tous les tableaux de bord |
| **Masquer** / **Afficher** | Retire le tableau de bord des onglets de tous les autres sans le supprimer |
| **Déplacer vers la gauche** / **Déplacer vers la droite** | Modifie l’ordre des onglets |
| **Réinitialiser par défaut** | Tableaux de bord intégrés uniquement : restaure les widgets et la disposition livrés avec Turbo EA — et, pour le tableau de bord Admin, les rôles que liste son accès |
| **Supprimer** | Tableaux de bord personnalisés uniquement : supprime le tableau de bord pour tout le monde |

Une mise à niveau de Turbo EA n’écrase jamais un tableau de bord que vous avez modifié. Lorsqu’une version améliore un tableau de bord intégré, **Réinitialiser par défaut** apporte la nouvelle version. Un widget par défaut construit sur un type de fiche ou un champ que votre métamodèle n’a plus — Applications par modèle TIME sans le champ Modèle TIME du type Application — est omis lors de la réinitialisation.

Chaque modification d’un tableau de bord — création, modification, duplication, réinitialisation ou suppression, y compris les widgets ajoutés ou retirés — est consignée dans le [Journal d’audit](../admin/audit-log.md#administrative-actions). Les tableaux de bord sont inclus dans un [transfert d’espace de travail](../admin/workspace-transfer.md).
