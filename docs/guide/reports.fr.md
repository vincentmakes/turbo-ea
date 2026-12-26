# Rapports

Turbo EA inclut un puissant module de **rapports visuels** permettant d'analyser l'architecture d'entreprise sous différents angles. Tous les rapports peuvent être [sauvegardés pour réutilisation](saved-reports.md) avec leurs filtres et paramètres d'affichage actuels.

![Menu des rapports disponibles](../assets/img/fr/09_menu_rapports.png)

## Les coûts dans les rapports { #costs-in-reports }

Un rapport ne montre les coûts d'une fiche qu'aux personnes autorisées à les voir sur la fiche elle-même : les utilisateurs dont le rôle détient `costs.view`, et les titulaires d'un [rôle de partie prenante](../admin/metamodel.md) qui affiche les coûts. Pour les autres, les champs de coût des fiches et des relations sont omis des rapports Dépendances et Matrice, de la carte de chaleur des capacités, de la carte des processus et des matrices BPM ; un total ne compte que les coûts que vous pouvez voir, et un filtre sur un coût est sans effet.

## Rapport Portefeuille

![Rapport Portefeuille](../assets/img/fr/10_rapport_portfolio.png)

Le **Rapport Portefeuille** (**Rapports → Portefeuille applicatif**) présente vos applications sous forme de pastilles colorées, regroupées dans des boîtes. Deux choix de la barre d'outils le pilotent :

- **Regrouper par** -- n'importe quel champ à sélection unique ou oui/non du type de fiche (par ex. Criticité métier, Modèle TIME), ou un type de fiche lié (par ex. Organisation, Capacité métier). Chaque valeur devient une boîte avec un compteur et une barre montrant sa répartition de couleurs ; les applications sans valeur atterrissent dans une boîte *Non assigné à un …*.
- **Colorier les applications par** -- n'importe quel champ de sélection, de sélection multiple ou oui/non (par ex. Modèle TIME), ou *Aucune couleur*.

À côté se trouvent un champ **Rechercher**, les filtres repliables (**Lié par**, **Étiquettes**, **Champs**, **Sous-types de relation**), le sélecteur de colonnes et la bascule **Vue graphique** / **Vue tableau**, qui liste les mêmes fiches dans un tableau triable.

**Colorer et filtrer par des champs oui/non et à sélection multiple** -- Tout champ de sélection, de sélection multiple ou oui/non du type de fiche peut colorer les fiches et les filtrer -- ici, dans le Portefeuille flexible, dans la carte des capacités (*Colorier les applications par*), dans la vue par plage de dates du rapport de cycle de vie et dans le menu *Colorer par* d'un diagramme. Un champ oui/non s'affiche en **Oui** et **Non**, une fiche portant plusieurs valeurs d'un champ à sélection multiple apparaît comme **Multiples**, et une option qu'un administrateur a laissée sans couleur reçoit sa propre couleur dans la légende au lieu du gris de *Non défini*. Les champs oui/non peuvent aussi regrouper les fiches -- ici, dans le tableau du rapport de coûts et dans l'[inventaire](inventory.md) ; un champ à sélection multiple ne le peut pas, car une fiche à deux valeurs appartiendrait à deux groupes.

**Filtrer par sous-type** — Lorsque le type de fiche possède des sous-types, la ligne de filtres **Champs** commence par un filtre **Sous-type**. Choisissez un ou plusieurs sous-types, ou *(vide)* pour les fiches qui n'en ont pas. Le filtre est enregistré avec le rapport et repris par **Voir dans l'inventaire**.

Un usage typique : regrouper par **Criticité métier** et colorier par **Modèle TIME**. Les applications critiques marquées *Migrer* sont vos premières priorités de modernisation, et les applications administratives marquées *Éliminer* ou *Migrer* sont vos candidates au retrait et à la consolidation. Le [Guide du débutant EA](../beginners-guide/your-first-analysis.md) montre comment dériver le Modèle TIME des évaluations d'adéquation à l'aide d'un calcul.

### Analyses IA du portefeuille { #ai-portfolio-insights }

Lorsque l'IA est configurée et que les analyses de portefeuille sont activées par un administrateur, le rapport de portefeuille affiche un bouton **Analyses IA**. Un clic envoie un résumé de la vue actuelle au fournisseur IA, qui renvoie des analyses stratégiques sur les risques de concentration, les opportunités de modernisation, les préoccupations de cycle de vie et l'équilibre du portefeuille. Le panneau d'analyses est repliable et peut être régénéré après modification des filtres ou du regroupement.

### Du rapport à l'inventaire

Cliquer sur un groupe ouvre un panneau listant les fiches de ce groupe. Son bouton **Voir dans l'inventaire** ouvre l'inventaire exactement sur cette tranche. Lorsque le rapport est regroupé par un champ propre au type de fiche, l'inventaire arrive regroupé par le même champ : le groupe cliqué est déplié, tous les autres sont repliés (les compteurs restent visibles), et la recherche ainsi que les filtres de sous-type, d'attributs, de relations, d'étiquettes et de parties prenantes du rapport sont repris — prêt pour un « tout sélectionner » suivi de la [modification en masse](inventory.md#mass-edit). Les filtres de sous-types de relation, les conditions sur le texte, les nombres et les dates ainsi que la date de la chronologie ne sont pas repris, pas plus qu'un choix de parties prenantes lorsque vous n'êtes pas autorisé à voir qui est affecté aux fiches. Lors d'un regroupement par un type de fiche lié (par exemple Organisation), l'inventaire arrive filtré sur cette fiche liée. Le bouton est masqué lorsque les *groupes imbriqués* sont actifs : un sous-arbre agrégé ne correspond à aucun filtre d'inventaire unique.

### Replier les filtres

La ligne **Filtres** se replie : cliquez sur son en-tête pour masquer les commandes de filtrage et rendre au graphique l'espace vertical. Le réglage est mémorisé avec le reste de la configuration du rapport, si bien qu'un rapport se rouvre tel que vous l'avez laissé. Une fois repliée, l'en-tête indique toujours combien de filtres sont actifs, et **Tout effacer** reste accessible — une section repliée ne masque jamais le fait que les données sont filtrées.

### Filtrer par parties prenantes {: #stakeholder-filter }

La ligne **Parties prenantes** filtre les fiches selon qui y tient un rôle de partie prenante, par exemple « Executive Sponsor est Anna, Ben ou Carla ». Elle comporte une liste de sélection par rôle du type de fiche (les deux premières sont affichées, les autres derrière une puce **+N autres**) ; chacune liste les personnes qui tiennent ce rôle sur au moins une fiche du rapport. Choisissez plusieurs personnes pour conserver les fiches où l'une d'elles tient le rôle, ou **(vide)** pour conserver les fiches où personne ne le tient. Les choix dans des rôles différents doivent tous correspondre. La ligne n'est affichée qu'aux personnes autorisées à voir qui est affecté à une fiche, et elle lit toujours les affectations du jour, y compris lorsque le rapport de portefeuille est déplacé dans le temps avec la chronologie. Une personne choisie dans un rapport enregistré qui ne tient plus le rôle reste dans la liste, afin que le choix soit visible et puisse être retiré. Le filtre Parties prenantes d'un rapport enregistré ou d'un lien partagé est ignoré pour un lecteur qui n'a pas la permission de voir qui est affecté aux fiches ; si ce lecteur enregistre le rapport, le filtre y reste.

### Ajouter des champs à filtrer {: #add-filter }

La ligne **Champs** affiche les champs de sélection et oui/non du type de fiche. Un administrateur peut désactiver une section de champs avec **Masqué des filtres** dans l'[éditeur de disposition des fiches](../admin/metamodel.md), ce qui est utile lorsqu'un type compte beaucoup de champs rarement filtrés. Ces champs ne sont pas affichés, mais ils ne sont pas perdus : la pastille en pointillés **Ajouter un filtre** au bout de la ligne ouvre une liste de tous les champs que la ligne n'affiche pas encore, regroupés par section. Saisissez du texte dans sa zone de recherche pour trouver un champ par son propre nom ou par le nom de sa section ; les meilleures correspondances viennent en premier. Utilisez les flèches et Entrée, ou cliquez sur un champ, pour l'ajouter à la ligne.

- Un champ ajouté reçoit un petit bouton **×**. Il retire la ligne et efface les valeurs qui y sont choisies.
- **Tout effacer** efface les valeurs mais conserve les champs que vous avez ajoutés, afin de choisir aussitôt de nouvelles valeurs.
- Les champs ajoutés sont mémorisés avec le rapport : ils reviennent à sa réouverture et sont stockés dans un rapport enregistré. **Réinitialiser les paramètres par défaut** et le choix d'un autre type de fiche ramènent la ligne aux champs par défaut du type.
- Un champ qui contient une valeur est toujours affiché, même issu d'une section masquée, de sorte qu'un rapport enregistré ne filtre jamais sur ce que vous ne voyez pas.
- La pastille n'est affichée que s'il reste un champ à ajouter.

**Ajouter un filtre** liste aussi les champs texte, nombre et date du type, qui ne sont jamais affichés par défaut. Chaque nature a son propre contrôle :

| Type de champ | Contrôle | Conserve les fiches… |
|---------------|----------|----------------------|
| Texte, texte multiligne, URL | une zone de recherche | dont la valeur contient ce que vous saisissez, sans tenir compte des majuscules et minuscules |
| Nombre, pourcentage, coût | une zone **de** et une zone **à** | dont la valeur est comprise entre les deux nombres, bornes incluses ; laissez-en une vide pour « au moins » ou « au plus » |
| Date | une date **de** et une date **à** | dont la date est comprise entre les deux jours, bornes incluses ; laissez-en une vide pour « à partir du » ou « jusqu'au » |

Une fiche sans valeur dans ce champ ne correspond pas à un filtre texte, nombre ou date. Le rapport se restreint pendant la saisie ; une date s'applique quand vous quittez sa zone. Ces filtres sont comptés dans l'en-tête, nommés dans l'en-tête d'une impression ou d'un export (par exemple *Code : contient « ORG-12 »*), effacés par **Tout effacer** et enregistrés avec le rapport comme les autres.

Les champs de coût ne sont proposés qu'aux personnes autorisées à voir les coûts. Un rapport enregistré ou un lien partagé qui porte un filtre de coût ne restreint rien pour qui n'a pas cette permission, et le filtre ne lui est ni affiché ni compté. **Voir dans l'inventaire** dans le rapport de portefeuille laisse de côté les filtres texte, nombre et date, comme les sous-types de relation, car l'inventaire n'a pas d'équivalent.

Les rapports Portefeuille, Portefeuille flexible, Carte des capacités et Cycle de vie, le [tableau PPM](ppm.md) et la boîte de dialogue de filtres des portails web proposent tous **Ajouter un filtre**.

### Voyage dans le temps { #time-travel }

Le curseur de la frise chronologique porte les mêmes instruments de transformation que le [Rapport Dépendances](#dependencies-report) : des repères à chaque date où une application entre en service (bleu) ou est retirée (rouge), des pastilles nommant les applications qui changent tant que le curseur se trouve sur un repère, des flèches qui passent de changement en changement, et des pastilles qui résument la transformation quand vous regardez vers l'avenir (« +4 arrivent · −7 retirées » — reprises aussi dans les en-têtes d'impression et d'export). Cliquer sur un repère ou une pastille met en lumière les applications qui changent à cette date — le reste de la vue s'estompe pendant qu'elles pulsent, et une application déjà disparue à la date sélectionnée est révélée le temps de la pulsation, puis masquée à nouveau.

Les [dates de cycle de vie](card-details.md#when-a-relation-applies) propres à une relation comptent aussi. Partout où une application est placée ou filtrée selon une fiche liée — regroupement par organisation ou par capacité, filtres de relation, coloration selon une valeur de relation, colonne de groupe du tableau —, seules les relations en vigueur à la date sélectionnée sont lues. Une application qu'une organisation commence à utiliser en 2027 figure sous cette organisation à partir de 2027, et reste dans le rapport sous ses autres groupes avant cette date. Tant que le rapport est regroupé par une fiche liée, la chronologie est aussi marquée là où ces relations commencent (bleu) ou se terminent (rouge), comptées comme relations et non comme applications.

## Portefeuille flexible

![Portefeuille flexible — portefeuille d'Objets de données regroupé par Application et coloré par Sensibilité des données](../assets/img/fr/57_rapport_portefeuille_flexible.png)

Le **Portefeuille flexible** utilise les mêmes contrôles que le Portefeuille applicatif mais ajoute un sélecteur **Type de fiche** en haut de la barre d'outils. Il permet d'analyser un portefeuille de Capacités métier, d'Initiatives, de Composants IT ou de tout autre type de fiche visible avec la même expérience de regroupement, de coloration et de filtrage.

La capture ci-dessus illustre un cas d'usage typique : choisissez **Objet de données** comme type de fiche, **Regrouper par → Application** pour voir quelle application détient quelles données, et **Colorier par → Sensibilité des données** pour repérer d'un coup d'œil où se trouvent les données confidentielles.

Changer de type de fiche réinitialise les sélections de regroupement, de coloration et de filtres (elles référencent des clés de champs qui n'existent pas sur le nouveau type) et le rapport est rechargé avec les champs, relations et tags applicables au type choisi. Le rapport partage la même permission que le Portefeuille applicatif (`reports.portfolio`) et est enregistré indépendamment.

### Sous-types de relation

Lorsque les relations d'une fiche portent une valeur de « type » — par exemple le **type d'utilisation** (Propriétaire / Utilisateur / Partie prenante) sur les relations Organisation→Application, ou le **type de support** sur les relations Application→Capacité métier — vous pouvez colorer les fiches selon cette valeur et filtrer dessus. **Groupez le rapport par le type de fiche lié** pour les utiliser (par ex. *Grouper par → Organisation* pour débloquer le *type d'utilisation*) : le sous-type apparaît alors sous le groupe **Sous-types de relation** dans la liste *Colorer par* et dans sa propre ligne de filtres. Comme chaque fiche est affichée sous une fiche liée, elle est colorée selon *cette* relation — une application qui est *Utilisateur* d'une organisation s'affiche comme Utilisateur à cet endroit, même si elle appartient à une autre.

### Inclure les sous-fiches

Lorsqu'un type de fiche lié possède une hiérarchie (comme Business Capability ou Organisation), la ligne **Lié par** porte un interrupteur **Inclure les sous-fiches**. Activé, une sélection couvre aussi tout ce qui se trouve en dessous : une capacité parente trouve alors les fiches liées à l'une de ses sous-capacités, et les parents sans lien direct propre peuvent aussi être sélectionnés. L'interrupteur est enregistré avec le rapport et s'applique aussi au rapport de cycle de vie. Tant qu'il élargit une sélection, le bouton **Voir dans l'inventaire** du panneau de groupe est masqué, car l'inventaire ne filtre que sur les liens directs.

### Groupes imbriqués

Lorsque vous regroupez par un type de fiche lié prenant en charge la hiérarchie (par exemple Capacité métier ou Organisation), un interrupteur **Groupes imbriqués** apparaît à côté du sélecteur *Regrouper par*. Activez-le pour afficher les groupes sous forme de boîtes imbriquées suivant la hiérarchie parent/enfant du type lié — comme dans la carte de capacités. Le sélecteur **Profondeur d’affichage** contrôle le nombre de niveaux développés : chaque fiche apparaît sous son groupe visible le plus profond, et les groupes situés au-delà de la limite de profondeur remontent leurs fiches vers l’ancêtre visible le plus proche. Les branches sans fiches sont masquées.

### Choisir le nombre de colonnes

La grille de fiches des rapports **Portefeuille**, **Portefeuille flexible**, **Carte des capacités** et **Carte des processus** dispose d'un **sélecteur de colonnes** dans la barre d'outils — trois boutons pour une, deux ou trois colonnes. Choisissez moins de colonnes lorsque les fiches sont denses et doivent rester assez larges pour être lues ; choisissez trois pour voir davantage du paysage d'un seul coup d'œil. Le choix est mémorisé par rapport, accompagne un [rapport enregistré](saved-reports.md) et est utilisé à l'impression comme à l'export. Les écrans étroits repassent d'eux-mêmes à une ou deux colonnes. Le choix se propage vers le bas : chaque niveau sous le premier reçoit une colonne de moins. Avec une colonne, le niveau 2 s'affiche sur trois colonnes et le niveau 3 sur deux ; avec trois colonnes, tout ce qui suit reste empilé sur toute la largeur. Un niveau se réduit toujours de lui-même lorsqu'une fiche est réellement trop étroite.

## Carte de capacités

Un clic sur une capacité ouvre un panneau latéral listant toutes les applications de son sous-arbre. Au niveau le plus bas, le panneau propose **Voir dans l'inventaire**, qui mène aux applications qui lui sont liées.


![Carte de capacités métier](../assets/img/fr/11_carte_capacites.png)

La **Carte de capacités** affiche une **carte thermique hiérarchique** des capacités métier de l'organisation. Chaque bloc représente une capacité, avec :

- **Hiérarchie** -- Les capacités principales contiennent leurs sous-capacités
- **Coloration thermique** -- Les blocs sont colorés en fonction d'une métrique sélectionnée (par ex. nombre d'applications de support, qualité moyenne des données, ou niveau de risque)
- **Cliquer pour explorer** -- Cliquez sur n'importe quelle capacité pour approfondir ses détails et ses applications de support

**Limiter à certaines capacités** — Par défaut, la fiche affiche toutes les capacités. Utilisez la puce de capacité dans la barre d'outils pour ouvrir un sélecteur et choisir une ou plusieurs capacités ; la fiche n'affiche alors que celles-ci et tout ce qui se trouve en dessous. Les sous-capacités sont incluses automatiquement : choisir une capacité de premier niveau vous donne donc toute sa branche. La **Profondeur d'affichage** se compte à partir des capacités sélectionnées, de sorte que *Niveau 2* signifie toujours deux niveaux sous ce que vous regardez. Le périmètre est enregistré avec le rapport, si bien qu'un rapport sauvegardé se rouvre sur la même branche.

**Voyage dans le temps** — Le curseur de la frise chronologique porte les mêmes instruments de transformation que le [Rapport Dépendances](#dependencies-report) : des repères à chaque date où une application entre en service (bleu) ou est retirée (rouge), des pastilles nommant les applications qui changent tant que le curseur se trouve sur un repère, des flèches qui passent de changement en changement, et des pastilles qui résument la transformation quand vous regardez vers l'avenir (reprises aussi dans les en-têtes d'impression et d'export). Cliquer sur un repère ou une pastille met le changement en lumière : avec **Afficher les applications** activé, les puces des applications qui changent pulsent pendant que le reste s'estompe, et une application déjà disparue à la date sélectionnée est révélée le temps de la pulsation ; avec l'option désactivée, la lumière tombe sur les blocs de capacité contenant les applications qui changent — bleu là où elles ne font qu'arriver, rouge là où elles ne font qu'être retirées, violet là où les deux se produisent. Une application ne figure sous une capacité que tant que la relation qui les lie est en vigueur à la date sélectionnée, selon les [dates de cycle de vie](card-details.md#when-a-relation-applies) de la relation : une application qui commence à soutenir une capacité en 2027 y apparaît à partir de 2027, et celle dont le lien est terminé la quitte, même si l'application elle-même est toujours en service. Les décomptes et les coûts suivent — **À parts égales** ne partage le coût d'une application qu'entre les capacités qu'elle soutient à cette date — et un lien qui commence ou se termine est marqué sur la chronologie comme une relation, non comme une application.

**Imputation du coût total** — Avec la métrique **Coût total**, une application qui soutient plusieurs capacités compte en totalité sur chacune d'elles (**Intégrale**) ou est répartie à parts égales entre elles (**À parts égales**). Les sous-capacités se cumulent dans leurs capacités parentes sans compter deux fois une application. Le sélecteur **Imputation** apparaît à côté de la Métrique de la carte de chaleur uniquement pour le Coût total et est enregistré avec le rapport.

**Replier les filtres** — La ligne **Filtres d’application** se replie ; cliquez sur son en-tête pour récupérer l'espace. L'état est enregistré avec le rapport, le nombre de filtres actifs reste visible sur l'en-tête replié, et **Tout effacer** reste accessible sans avoir à déplier.

## Rapport Cycle de vie {: #lifecycle-report }

![Rapport Cycle de vie](../assets/img/fr/12_cycle_de_vie.png)

Le **Rapport Cycle de vie** affiche une **visualisation chronologique** indiquant quand les composants technologiques ont été introduits et quand leur retrait est prévu. Essentiel pour :

- **Planification du retrait** -- Voir quels composants approchent de la fin de vie
- **Planification des investissements** -- Identifier les lacunes où une nouvelle technologie est nécessaire
- **Coordination des migrations** -- Visualiser les périodes de chevauchement entre mise en service et retrait progressif

Les composants sont affichés sous forme de barres horizontales couvrant leurs phases de cycle de vie : Planification, Mise en service, Actif, Retrait progressif et Fin de vie.

**Cycles de vie des relations** — Lorsqu'une fiche a des relations qui portent leurs propres dates (voir [Quand une relation s'applique](card-details.md#when-a-relation-applies)), un chevron et un compteur apparaissent à côté de son nom. Cliquez sur le chevron pour lister ces relations sous la fiche : chaque ligne commence par le nom de l'autre fiche, avec le verbe de la relation en dessous, et dessine les phases propres de la relation sous forme d'une barre plus fine sur le même axe temporel — les relations planifiées après aujourd'hui, les relations terminées en grisé. Un clic sur une ligne de relation ouvre l'autre fiche. Le bouton dans l'en-tête de la colonne des noms ouvre ou replie toutes les fiches d'un coup ; les fiches sont repliées par défaut, et celles que vous avez ouvertes sont enregistrées avec le rapport. Cela fonctionne avec *Tous les types* comme avec un type de fiche choisi, et une fiche sans date propre est listée lorsqu'elle a des relations datées, ce qui permet de voir, par exemple, à partir de quand chaque organisation utilise une application. Dans la vue tableau, chaque fiche ayant des relations datées porte le même chevron, et les relations ouvertes apparaissent sous forme de lignes à part, avec le type de l'autre fiche, l'indication *En vigueur*, *Planifiée* ou *Terminée* aujourd'hui, et ses cinq dates. Les impressions et les exports de diapositives montrent les lignes ouvertes ; l'export Excel de la vue tableau liste chacune sous la forme *autre fiche · verbe* sous sa fiche. Le nombre à côté du nom d'une fiche compte ses relations datées — survolez-le pour voir la phrase complète. Les lignes de relation ne sont pas affichées dans la vue par plage de dates. Seules sont listées les relations dont l'autre fiche vous est visible.

![Rapport de cycle de vie avec les relations datées listées sous leurs fiches](../assets/img/fr/105_cycle_de_vie_relations.png)

**Limiter à certaines fiches** — Une fois un type de fiche choisi, la puce voisine ouvre un sélecteur : choisissez une ou plusieurs fiches et la chronologie n'affiche que celles-ci et tout ce qui se trouve en dessous. Les fiches filles sont incluses automatiquement. La puce reste désactivée tant que le sélecteur est sur *Tous les types*, car un périmètre a besoin d'une seule hiérarchie.

**Filtrer** — Une fois un type de fiche choisi, le rapport propose la même ligne **Filtres** que le **Portefeuille flexible** : fiches liées (avec *Inclure les sous-fiches*), [parties prenantes](#stakeholder-filter), étiquettes, sous-type de la fiche et ses champs de sélection, sous-types de relation, ainsi qu'un champ de recherche. Des filtres différents se cumulent (une fiche doit tous les satisfaire), tandis que les valeurs choisies dans un même filtre sont des alternatives. Une légende indique combien de fiches correspondent, et **Tout effacer** retire tous les filtres tout en conservant les champs que vous avez [ajoutés à la ligne](#add-filter). Les filtres sont enregistrés avec le rapport et cités un à un dans l'en-tête d'une impression ou d'un export, afin que le public sache ce que couvre la chronologie. Le filtre Parties prenantes d'un rapport enregistré ou d'un lien partagé est ignoré pour un lecteur qui n'a pas la permission de voir qui est affecté aux fiches ; si ce lecteur enregistre le rapport, le filtre y reste. Par exemple, choisissez vos capacités opérationnelles avec *Inclure les sous-fiches* activé et l'étiquette *Développé en interne* pour ne passer en revue que les applications internes au cœur des opérations — un outil de notes de frais comme Concur reste dans l'inventaire mais quitte cette vue. Sur *Tous les types*, les filtres ne sont pas disponibles, car ils lisent les champs, relations et étiquettes d'un seul type de fiche.

**Trier** — Le menu **Trier par** ordonne la chronologie et le tableau de la même façon : par nom, type, sous-type, phase actuelle, date d'une phase (Planification, Mise en service, Actif, Retrait progressif, Fin de vie) ou l'un des champs à sélection unique du type de fiche, comme la criticité métier, qui suit l'ordre de ses options plutôt que l'alphabet. Dans la vue par plage de dates, il propose à la place la date de début, la date de fin et le champ de couleur. La flèche voisine bascule entre ordre croissant et décroissant ; les fiches sans valeur viennent toujours en dernier, quel que soit le sens. Un clic sur un en-tête de colonne du tableau trie de la même manière. Le tri est enregistré avec le rapport, et tout tri autre que par nom figure dans l'en-tête de l'export.

## Rapport Dépendances { #dependencies-report }

![Rapport Dépendances](../assets/img/fr/13_dependances.png)

Le **Rapport Dépendances** visualise les **connexions entre composants** sous forme de graphe réseau. Les nœuds représentent les fiches et les arêtes représentent les relations. Fonctionnalités :

- **Contrôle de profondeur** -- Limiter le nombre de sauts depuis le nœud central à afficher (limitation de profondeur BFS)
- **Filtrage par type** -- Afficher uniquement des types de fiches spécifiques et, dans la [Layered Dependency View](#layered-dependency-view), masquer des types de fiches ou des types de relations entiers
- **Exploration interactive** -- Cliquer sur n'importe quel nœud pour recentrer le graphe sur cette fiche
- **Analyse d'impact** -- Comprendre le rayon d'impact des modifications sur un composant spécifique
- **Voyage dans le temps** -- Une fois une fiche centrée (ou la vue tableau activée), déplacez le curseur de la frise chronologique pour voir le paysage tel qu'il se présente à une date donnée. Les fiches qui ne sont pas encore en service sont masquées — une fiche entre dans le paysage à sa date **Actif** ; si cette date est encore à venir, ou si elle est absente, la fiche reste hors de la vue par défaut. Les fiches qui **arrivent** entre aujourd'hui et une date future font simplement partie du paysage à cette date : elles portent un contour violet et aucune étiquette, car le voyage dans le temps montre l'état tel qu'il sera. Les fiches **retirées** restent affichées — estompées et marquées *RETIRÉ* — à toute date postérieure à leur retrait : une transformation montre ainsi ce qu'elle supprime autant que ce qu'elle laisse. L'interrupteur **Conserver les fiches retirées**, dans la barre d'outils, les masque pour n'afficher que les fiches actives à la date sélectionnée. Son pendant, **Prévisualiser les fiches planifiées**, affiche les fiches qui n'ont pas encore démarré — estompées et marquées *À VENIR* — à toute date antérieure à leur démarrage : même une vue présente ou passée montre ainsi ce qui arrive. La frise est jalonnée de chaque date où des fiches du diagramme affiché entrent en service (bleu) ou sont retirées (rouge) ; cliquez sur un repère pour amener le curseur directement sur ce changement, ou passez de changement en changement avec les flèches à côté du curseur. Tant que le curseur se trouve sur un repère, les fiches qu'il dénombre sont nommées sous forme de pastilles sous les repères, regroupées derrière un **+** pour celles qui entrent en service et un **−** pour celles qui sont retirées — chaque pastille porte la couleur de son type de fiche, et un clic ne met en évidence que cette fiche. Chaque repère est bleu lorsque des fiches y entrent seulement en service, rouge lorsqu'elles en sortent seulement, et violet lorsqu'il fait les deux. Lorsque des changements sont rapprochés, la frise les fusionne en un seul repère, tracé plus large et étiqueté avec la période couverte ; une fiche qui entre en service et est retirée dans cet intervalle est nommée des deux côtés. Les flèches traitent un repère fusionné comme un seul arrêt : une pression le dépasse entièrement au lieu de parcourir une à une les dates qu'il recouvre. Lorsque le curseur se trouve sur un repère fusionné, le paysage est celui de la **fin** de sa période — tout ce qu'il recouvre s'est produit — et la date à côté du curseur nomme cette période plutôt qu'un jour unique. Un clic — comme un saut avec les flèches — met aussi en évidence les fiches concernées : le canevas s'estompe brièvement pendant qu'elles pulsent dans la couleur du repère, et une fiche retirée masquée par **Conserver les fiches retirées** est révélée le temps de la pulsation. En regardant vers l'avenir, des pastilles au-dessus du curseur résument la transformation (+4 arrivent · −7 retirées). Les relations vers des fiches retirées s'affichent en pointillés rouges — les dépendances que la transformation rompt — et tant que le curseur se trouve sur un repère, les fiches qui y sont retirées restent affichées — estompées et marquées *RETIRÉ* — même avec **Conserver les fiches retirées** désactivé. Les fiches qui restent sont marquées là où leurs connexions changent : une icône rouge de lien rompu là où une voisine est retirée, une bleue là où une voisine entre en service, et les deux quand les deux se produisent. Le repère les porte : quittez-le et elles disparaissent, si bien qu'un retrait ne marque plus ses voisines à toutes les dates ultérieures. Le curseur s'applique à toutes les vues et la date est enregistrée avec le rapport.

    Une relation dotée de ses propres [dates de cycle de vie](card-details.md#when-a-relation-applies) détermine si la **fiche** vers laquelle elle mène fait partie de la vue, vue depuis la fiche centrée. Une fiche que la vue n'atteint que par des relations hors vigueur à la date sélectionnée est traitée exactement comme une fiche elle-même planifiée ou retirée à cette date : atteinte uniquement par des relations pas encore commencées (ou ayant une date de Planification ou de Mise en service mais pas de date Actif, donc jamais commencées), c'est une fiche à venir — masquée sauf si **Prévisualiser les fiches planifiées** est activé, puis estompée et marquée *À VENIR* ; atteinte uniquement par des relations terminées — à partir de leur date de Fin de vie —, c'est une fiche retirée, masquée sauf si **Conserver les fiches retirées** est activé, puis estompée et marquée *RETIRÉ*. Une fiche atteinte par au moins une relation en vigueur est simplement présente, et une relation sans dates est toujours en vigueur. Le principe est relatif à la fiche centrée : une application qu'une organisation ne commencera à utiliser qu'en 2027 est masquée aujourd'hui dans la vue de cette organisation, mais reste visible depuis toute fiche à laquelle elle est reliée par une relation en vigueur aujourd'hui. Les fiches plus éloignées — les voisines d'une fiche déployée — ne sont pas plus présentes que la fiche par laquelle on les atteint, tant dans la Layered Dependency View que dans l'arbre. La ligne vers une fiche estompée est dessinée estompée, dans sa propre couleur (violet pour pas encore commencée, gris pour terminée) et avec son propre style de tirets ; le survol indique *Planifiée · à partir du …* ou *Terminée le …*. Sur la chronologie, une relation qui fait entrer une fiche dans la vue marque cette fiche comme **entrant en service** à sa date de début — nommée dans les pastilles du repère, *À VENIR* avant —, et la fin de la dernière relation qui atteint une fiche la marque comme **retirée** ; tant que vous êtes sur ce repère, la fiche reste sur le diagramme, estompée et marquée *RETIRÉ*, même avec **Conserver les fiches retirées** désactivé, et disparaît dès que vous vous en éloignez. Seule une relation qui commence ou se termine entre deux fiches restant toutes deux dans la vue est comptée comme relation plutôt que comme fiche, et donne à ces deux fiches l'icône de connexion gagnée ou perdue à ce repère.

La fiche que vous placez au centre détermine ce que vous voyez : le sélecteur liste donc, pour chaque type, les fiches les mieux connectées en premier. Une capacité est généralement le choix le plus parlant, car c'est le seul type de fiche qui atteint en un seul saut les objectifs au-dessus et les applications en dessous. Le sélecteur liste **toutes les fiches de l'inventaire** — hors fiches archivées — quelle que soit la date où se trouve la frise chronologique : c'est ici que vous choisissez quoi regarder, et le curseur est masqué à cette étape ; une fiche déjà retirée, ou pas encore en service, reste donc centrable. Les fiches ayant atteint leur **fin de vie à ce jour** (et non à la date de la frise) portent l'étiquette *RETIRÉ* avec leur date de fin de vie ; l'interrupteur **Masquer les fiches en fin de vie**, à côté des pastilles de type, les filtre. Une fois une fiche placée au centre, la liste déroulante **Centrer sur** de la barre d'outils permet de passer à une autre : cette liste est **alphabétique**, car vous savez alors quelle fiche vous cherchez -- les deux tris diffèrent à dessein.

### Layered Dependency View (vue de dépendances par couches) { #layered-dependency-view }

![Layered Dependency View](../assets/img/fr/13b_dependances_c4.png)

Basculez vers la **Layered Dependency View** à l'aide des boutons de mode d'affichage dans la barre d'outils. Il s'agit de la notation maison de Turbo EA pour représenter les dépendances entre fiches selon les quatre couches EA — inspirée du principe de stratification d'ArchiMate et de la philosophie « bons défauts » du modèle C4, mais distincte des deux. Elle peut aussi être dessinée en [notation ArchiMate](#archimate-notation) depuis le menu **Options d'affichage**. La même vue est réutilisée sur la page de détail de fiche (montrant le voisinage de dépendances immédiat de la fiche) et dans l'assistant [TurboLens Architect](turbolens.md#architecture-ai), afin que les dépendances apparaissent de la même manière partout.

**Lire le diagramme**

- **Couloirs par couche** — Les fiches sont regroupées par couche architecturale (Stratégie & Transformation, Architecture Métier, Application & Données, Architecture Technique) dans des rectangles de périmètre en pointillés, dans un ordre fixe.
- **Nœuds colorés par type avec icônes** — Chaque nœud est coloré selon son type de fiche et affiche l'icône du type de fiche dans son coin supérieur gauche, de sorte que les types sont reconnaissables d'un coup d'œil, même sans couleur.
- **Arêtes orientées et étiquetées** — Les arêtes suivent la direction de la relation du métamodèle (source → cible) et portent l'étiquette directe de la relation (par ex. *utilise*, *supporte*, *s'exécute sur*). Lorsqu'une relation est qualifiée par une valeur (comme un Type de support *Principal*), celle-ci apparaît entre crochets après l'étiquette — par exemple *supporte [Principal]*.
- **Fiches proposées** — Dans l'assistant TurboLens Architect, les fiches non encore validées ont une bordure en pointillés et un badge vert **NOUVEAU**.

**Explorer et naviguer**

- **Déplacement, zoom, minimap** — Faites glisser le canevas pour vous déplacer, faites défiler pour zoomer et utilisez la minimap pour naviguer dans les grands diagrammes.
- **Cliquer pour inspecter** — Cliquez sur n'importe quel nœud pour ouvrir le panneau latéral de détail de la fiche.
- **Recentrer** — Maj+clic ou appui long sur une fiche pour centrer le diagramme dessus ; les boutons **Retour au sélecteur de fiches**, **Carte précédente** et **Carte suivante** de la barre d'outils parcourent votre historique de navigation.
- **Mode surbrillance** — Survolez une fiche pour mettre en surbrillance ses connexions ; sur les appareils tactiles, activez le **Mode surbrillance** dans le panneau de contrôle pour mettre en surbrillance par toucher.
- **Mode expansion** — Activez le **Mode expansion** dans le panneau de contrôle, puis cliquez sur une fiche pour révéler toutes ses relations à la demande. La fiche sur laquelle le diagramme est centré porte un double contour dans la couleur de son type, et chaque fiche que vous développez en porte un plus fin : vos repères restent visibles à mesure que le diagramme s'étoffe.
- **Afficher le parent / Afficher les enfants** — Deux alternatives ciblées au mode expansion. Activez **Afficher le parent** (flèche vers le haut) ou **Afficher les enfants** (flèche vers le bas) dans le panneau de contrôle, puis cliquez sur une fiche pour n'ajouter au diagramme que son parent hiérarchique ou ses enfants directs. Les fiches affichées restent sur le diagramme — vous pouvez ainsi superposer parents et enfants — et disparaissent lorsque vous recentrez ou réinitialisez la vue.
- **Pas de fiche centrale requise** — Dans le Rapport Dépendances, la Layered Dependency View affiche toutes les fiches correspondant au filtre de type actuel, vous n'avez donc pas à choisir une fiche de départ au préalable.

**Personnaliser la vue** (depuis la barre d'outils)

- **Afficher sur la fiche** — Un bouton dédié de la barre d'outils (l'icône en forme d'œil) répertorie sous forme de **cases à cocher** tout ce qu'une fiche peut afficher : le libellé de **type**, le **sous-type**, l'**alias** (uniquement sur les fiches qui en ont un), une **pastille de cycle de vie** et chaque **champ d'attribut** disponible, classé sous le type de fiche auquel il appartient. Les deux premières lignes cochées s'affichent sur la fiche elle-même, dans l'ordre où le menu les liste — le libellé de type compte pour l'une des deux — et l'ensemble complet apparaît dans l'infobulle. Un badge sur le bouton compte ce qui est actuellement affiché. Les choix sont mémorisés d'une visite à l'autre et suivent **Créer un diagramme** : un diagramme DrawIO généré depuis ce rapport s'ouvre avec les mêmes lignes, choisies depuis le même menu — toutes, car une forme de diagramme s'agrandit pour les contenir, contrairement à un nœud de rapport. Sur un téléphone, la liste s'ouvre en plein écran. **Tout effacer** décoche l'ensemble en une fois.
- **Filtrer la vue** — Le bouton en entonnoir ouvre un menu unique qui décide de ce que le diagramme dessine, en deux sections. Une pastille sur le bouton compte tout ce qui est actuellement masqué dans les deux. Sur un téléphone, le menu s'ouvre en feuille plein écran contenant les deux sections. Les choix sont mémorisés d'une visite à l'autre.
    - **Types de fiche** liste chaque type de fiche présent sur le diagramme avec le nombre de fiches correspondantes. Décochez-en un pour retirer ses fiches, et toutes les relations qui s'y rattachent, de la vue — pratique pour lire comment les applications dépendent des composants informatiques sans les capacités qui les accompagnent. La fiche sur laquelle vous êtes centré est toujours affichée, quel que soit son type.
    - **Types de relation**, en dessous, liste chaque type de relation dessiné sur le diagramme, nommé par son verbe et les deux types de fiche qu'il relie (par exemple *utilise · Application → Composant informatique*), avec le nombre de lignes correspondantes. Décochez-en un pour retirer ses lignes de la vue — pratique pour lire uniquement comment les applications s'exécutent sur les composants informatiques, sans les capacités qu'elles soutiennent. Une fiche qui n'était reliée à la fiche centrale que par les lignes masquées quitte aussi la vue, avec tout ce qu'elle seule reliait ; une fiche encore reliée à la fiche centrale par des types de relation conservés reste, et une fiche qui n'y était pas reliée au départ (par exemple parce que la section **Types de fiche** a masqué la fiche intermédiaire) reste telle quelle. La fiche sur laquelle vous êtes centré est toujours affichée. La section n'apparaît que lorsque le diagramme comporte des lignes.

    Dans les deux sections, une entrée masquée reste dans la liste pour pouvoir être réaffichée, l'en-tête de section compte ce que cette section masque, et le **Tout afficher** propre à la section rétablit tout ce qu'elle contient sans toucher à l'autre. Chaque section compte ce qui figure dans la vue avant l'application de son propre filtre, si bien qu'un nombre peut dépasser ce qui est dessiné — masquer un type de relation peut retirer des fiches que **Types de fiche** compte encore, et une ligne dont la fiche quitte la vue avec elles reste comptée sous son type de relation. Le menu appartient à la Layered Dependency View et s'applique donc partout où la vue apparaît : ce rapport, la section Dépendances de la fiche, l'assistant TurboLens Architect et une évaluation TurboLens enregistrée, ainsi que toute page d'extension qui intègre la vue. Les vues arborescente et tabulaire de ce rapport ne sont pas filtrées. Si les filtres ne laissent rien à dessiner, la vue vide propose **Tout afficher**, qui rétablit tous les types de fiche et de relation.
- **Notation** — Choisissez comment la vue est dessinée : **Notation standard** (par défaut), les fiches colorées et les flèches libellées propres à Turbo EA, ou **Notation ArchiMate**, qui dessine chaque fiche et chaque relation dont le type a une association ArchiMate® comme l'élément ou la relation ArchiMate correspondant — voir [Notation ArchiMate](#archimate-notation) ci-dessous. Le choix se trouve en haut du menu **Options d'affichage**, est mémorisé dans votre navigateur avec les autres options d'affichage et s'applique partout où la Layered Dependency View apparaît : ce rapport, la section Dépendances d'une fiche et les vues de TurboLens Architect. Il n'est pas enregistré dans un rapport sauvegardé.
- **Afficher les logos des fiches** — Une fiche qui possède son propre logo l'affiche dans le coin supérieur gauche, l'icône du type de fiche formant un petit badge par-dessus : on voit ainsi de quel produit il s'agit et de quel type de fiche. Activé par défaut ; désactivez-le dans le menu **Options d'affichage** pour un diagramme sans ornement. Les fiches sans logo — et toutes les fiches d'un type pour lequel un administrateur a désactivé les logos — restent inchangées dans les deux cas. Les logos sont inclus dans les exports d'image.
- **Afficher les fiches en fin de vie** — Les fiches liées ayant atteint la fin de vie **à la date choisie sur la frise chronologique** sont masquées par défaut pour garder le graphe lisible ; activez cette option (dans le menu **Options d'affichage**) pour les réafficher. La fiche sur laquelle vous êtes centré est toujours affichée, même si elle est elle-même en fin de vie.
- **Regrouper les relations** — Sur un diagramme chargé, chaque ligne tracée séparément peut masquer la forme du paysage. Activez cette option dans le menu **Options d'affichage** pour regrouper les fiches liées dans des cadres et tracer une seule connexion entre deux cadres, portant le nombre de relations qu'elle représente : le nombre s'affiche dans une pastille sur la ligne, et la ligne est tracée d'autant plus épaisse qu'elle porte de relations, de sorte que le poids d'une dépendance se lit d'un coup d'œil. Choisissez ce que sont les cadres : **Par couche**, **Par type de fiche** (un cadre par type, comme *Applications (8)*) ou **Par sous-type**. Les relations entre deux fiches d'un même cadre y restent tracées, et la fiche centrée reste isolée : vous voyez d'un coup d'œil comment elle se rapporte à chaque partie du paysage. Tant que les relations sont regroupées, les quatre couloirs de couches sont mis de côté et les cadres sont placés selon ce qu'ils relient, ce qui garde les connexions courtes au lieu de leur faire parcourir toute la hauteur du diagramme ; **Par couche** vous rend les couches. Survolez une connexion pour lister les relations regroupées, ou une fiche pour n'éclairer que les siennes. Les cadres se déplacent comme les couloirs de couches, et leurs fiches suivent. **Créer un diagramme** fonctionne aussi sur une vue regroupée, avec une réserve annoncée d'abord — voir ci-dessous.
- **Afficher les libellés de relation** — Le verbe de chaque relation (*prend en charge*, *utilise*, …) est tracé sur son trait. Activé par défaut ; désactivez-le dans le menu **Options d'affichage** pour un canevas plus lisible sur un paysage dense. Les traits et leurs pointes de flèche montrent toujours ce qui est relié à quoi, et dans quel sens.
- **Afficher les valeurs de relation** — De nombreuses relations peuvent être qualifiées par une valeur (par ex. une application *supporte* une capacité en tant que *Principal*, *Secondaire* ou *Aucun support*). Lorsque l'option est activée (par défaut), ces valeurs apparaissent entre crochets à côté de l'étiquette de la relation (*supporte [Principal]*) et sont incluses dans les exports d'image. Désactivez-la dans le menu **Options d'affichage** pour une vue plus épurée ; les relations sans valeur restent inchangées dans tous les cas. Les détails oui/non cochés sont également listés : une relation *CRUD* se lit ainsi *CRUD [Créer · Lire]*, avec seulement les cases cochées. Une étiquette trop longue pour une ligne se poursuit sur une deuxième ligne, les valeurs sous le verbe, au lieu d'être tronquée.
- **Style de ligne** — Choisissez la manière dont les lignes de connexion sont tracées au repos : **pleine**, **pointillée**, **tiretée** (par défaut) ou **grands tirets**, depuis le menu **Options d'affichage**. Au survol, une ligne est toujours pleine, et une dépendance rompue conserve ses propres tirets. En notation **ArchiMate**, le style de ligne ne s'applique qu'aux relations sans association ArchiMate : une ligne dessinée comme une relation ArchiMate conserve toujours la ligne propre à cette relation.
- **Relations hors vigueur** — Une relation peut porter ses propres [dates de cycle de vie](card-details.md#when-a-relation-applies). À la date pour laquelle la vue est dessinée — la date de la chronologie dans ce rapport, aujourd'hui partout ailleurs —, une relation hors vigueur masque la **fiche** vers laquelle elle mène, vue depuis la fiche centrée, sauf si une autre relation en vigueur atteint cette fiche : la fiche est traitée comme une fiche planifiée ou retirée. La section Dépendances de la fiche montre le paysage d'aujourd'hui, une telle fiche n'y figure donc simplement pas ; ce rapport l'affiche estompée et marquée lorsque son interrupteur **Aperçu des fiches planifiées** ou **Conserver les fiches retirées** la conserve. La ligne vers une telle fiche est dessinée estompée — en violet avec un tiret-point lorsque la relation n'a pas encore commencé, en gris avec de fins points lorsqu'elle est terminée — quel que soit le style de ligne, et le survol indique *Planifiée · à partir du …* ou *Terminée le …* avant sa description. **Créer un diagramme** reprend les fiches et lignes dessinées.
- **Réorganiser** — Faites glisser une fiche pour la déplacer au sein de sa couche, ou faites glisser un **bloc de couche** entier pour le déplacer avec toutes ses fiches. **Réinitialiser la vue** (dans la barre d'outils de gauche) restaure l'agencement automatique et efface toute exploration. Un bloc de couche s'agrandit de lui-même lorsque vous faites glisser une fiche contre son bord, de sorte qu'une fiche peut être déplacée au-delà de la limite initiale du bloc. Il rétrécit de nouveau lorsque vous ramenez la fiche, sans jamais descendre sous sa taille d'origine. Les cadres de **Regrouper les relations** s'agrandissent et rétrécissent de la même façon. **Créer un diagramme** reprend chaque bloc à sa taille actuelle, et **Réinitialiser la vue** rétablit les tailles automatiques.
- **Arrière-plan** — Faites défiler l'arrière-plan du canevas entre grille, points et aucun.
- **Exporter et plein écran** — Exportez le diagramme en **PNG** ou **SVG**, ou ouvrez-le en **plein écran**.
- **Créer un diagramme** — Transformez la vue actuelle en un nouveau diagramme modifiable dans le [module Diagrammes](diagrams.md). Les fiches, les relations et les quatre couches d'architecture sont recréées, et chaque forme reste liée à sa fiche d'inventaire. Le routage des connexions suit aussi : les lignes gardent les coudes et les points d'attache calculés par le rapport, si bien que le diagramme s'ouvre avec l'aspect du rapport au lieu d'être re-routé de zéro. Le bouton propose deux notations. La **notation standard** dessine les fiches et les lignes comme le fait le rapport. La **notation ArchiMate** dessine chaque fiche dont le type de fiche (ou le sous-type) est associé à un élément ArchiMate® sous la forme ArchiMate 4 de cet élément, dans la couleur de sa couche, et chaque ligne dont le type de relation est associé comme cette relation ArchiMate, sans le verbe ; une fiche ou un type de relation sans association garde l'aspect standard, et les couloirs de couche, les cadres et les connexions sont identiques dans les deux cas. Ce choix est indépendant de la **Notation** affichée à l'écran : chacune des deux vues propose les deux notations. Un nom vous est demandé, puis vous êtes dirigé directement vers le nouveau diagramme, qui s'ouvre dans la notation choisie. Disponible pour les utilisateurs autorisés à créer des diagrammes. Depuis une vue où **Regrouper les relations** est activé, chaque cadre devient dans le diagramme un conteneur avec ses fiches à l'intérieur — toujours liées à l'inventaire — tandis que les connexions entre cadres sont dessinées comme une décoration portant les nombres du jour : elles ne suivent pas l'inventaire, ne peuvent pas être synchronisées et ne sont pas signalées quand les relations changent. Une boîte de dialogue le précise avant que le nom vous soit demandé.

![Relations regroupées par type de fiche](../assets/img/fr/13c_dependances_agregees.png)

#### Notation ArchiMate {: #archimate-notation }

![La Layered Dependency View en notation ArchiMate](../assets/img/fr/13d_dependances_archimate.png)

Lorsque la **Notation** est réglée sur **Notation ArchiMate** dans le menu **Options d'affichage**, la Layered Dependency View dessine le paysage comme le fait un [diagramme ArchiMate®](diagrams.md#archimate-notation), partout où le métamodèle indique comment :

- **Les fiches comme éléments ArchiMate.** Une fiche dont le type de fiche — ou le sous-type — est associé à un élément ArchiMate dans le [métamodèle](../admin/metamodel.md#archimate-mapping) est dessinée comme cet élément ArchiMate 4 dans la couleur de sa couche : la même forme et la même couleur que celles d'un diagramme ArchiMate dans le module Diagrammes. La fiche garde son nom et les lignes de texte choisies sous **Afficher sur la fiche**, montre le symbole de l'élément dans son coin supérieur droit et la pastille de cycle de vie dans son coin supérieur gauche (y compris dans les langues de droite à gauche, car la forme n'est pas inversée), et ne porte ni logo ni icône de type de fiche — la forme dit de quel genre de chose il s'agit. Les formes gardent leurs remplissages clairs et leur texte foncé dans le thème sombre aussi.
- **Les états de la chronologie sur le contour.** Sur la chronologie, le contour de l'élément lui-même prend la couleur de l'état : plein pour une fiche qui entre en service au repère sélectionné, à grands tirets pour une fiche planifiée ou retirée ; une fiche proposée dans l'assistant TurboLens Architect a un contour à grands tirets. Les badges (*NOUVEAU*, *À VENIR*, *RETIRÉ*, …) et l'estompage restent comme en notation standard.
- **Les relations comme relations ArchiMate.** Une relation dont le type de relation est associé à une relation ArchiMate est dessinée avec les extrémités et les tirets de cette relation (Service rendu, Réalisation, Affectation, Accès, Flux, Déclenchement, …) et n'affiche aucun verbe ; survolez la ligne pour la lire, avec le sens du flux de la relation lorsqu'elle en a un et que la relation n'est pas *Flux*. Les tirets propres à la relation l'emportent toujours sur le **Style de ligne** et sur les tirets d'une relation hors vigueur : une relation planifiée, terminée ou rompue se reconnaît donc toujours à sa couleur et à son estompage. Un type de relation associé à *Flux* pointe dans le sens où va le flux propre à la relation.
- **Tout le reste reste inchangé.** Un type de fiche ou de relation sans association ArchiMate, les lignes parent / enfant, les couloirs de couche et, lorsque **Regrouper les relations** est activé, les cadres et les connexions fusionnées ont exactement le même aspect qu'en notation standard, verbes compris.

Un administrateur associe les types de fiche, les sous-types et les types de relation dans l'[association ArchiMate®](../admin/metamodel.md#archimate-mapping) du métamodèle. **Créer un diagramme** propose toujours les deux notations, quelle que soit celle affichée à l'écran.

## Rapport Coûts { #cost-report }

![Rapport Coûts](../assets/img/fr/34_rapport_couts.png)

Le **Rapport Coûts** fournit une analyse financière de votre paysage technologique :

- **Vue treemap** -- Rectangles imbriqués dimensionnés par coût, avec regroupement optionnel (par ex. par organisation ou capacité)
- **Vue graphique à barres** -- Comparaison des coûts entre composants
- **Type de fiche** -- Choisissez le type de fiche autour duquel le rapport est construit (Application, Composant IT, Fournisseur, …).

Seules les fiches dont vous pouvez voir les coûts sont listées et comptées. Cela importe lorsque votre rôle se voit refuser **Afficher** sur un type de fiche et qu'un rôle de partie prenante ouvre certaines fiches de ce type : une fiche dont ce rôle n'affiche pas les coûts est absente de la liste, des groupes et des totaux.

### Exercice fiscal

Les coûts sont annuels : le rapport les présente donc pour **l'exercice fiscal en cours**, qu'une puce de la barre d'outils nomme, par exemple **Exercice fiscal en cours : EF 2026** (ou *EF 2025–2026* lorsque votre exercice ne commence pas en janvier). Le coût annuel d'une fiche compte **en totalité** lorsque l'exercice en cours se situe entre celui où la fiche devient **Actif** et celui où tombe sa **Fin de vie**, les deux inclus. Rien n'est calculé au prorata : une application retirée en novembre porte encore la totalité de son coût annuel cette année. Une fiche dont la Fin de vie tombait dans un exercice antérieur n'est pas comptée.

Les dates de cycle de vie manquantes sont interprétées comme dans les rapports dotés du voyage dans le temps :

- **Pas de date Actif, mais une date de Planification ou de Mise en service** — la fiche est encore planifiée et n'est pas comptée.
- **Pas de date de Fin de vie** — la fiche compte à partir de l'exercice où elle devient active.
- **Aucune date de cycle de vie** — la fiche compte.

La règle s'applique à toute la page — les totaux, le treemap, le tableau, les agrégations par **Source des coûts** (un composant IT retiré cesse de s'ajouter au total de son application) et le forage — et l'exercice figure dans l'en-tête imprimé. Il n'existe pas de choix d'un autre exercice : une fiche ne porte qu'un seul montant annuel, et les coûts réels varient d'une année à l'autre, si bien que le même montant affiché pour un autre exercice induirait en erreur. Le mois de début de l'exercice est défini par un administrateur dans [Paramètres → Général](../admin/settings.md).

**Initiatives avec des lignes budgétaires ou de coût PPM.** Les champs **Budget** et **Coût réel** d'une initiative contiennent le total de ses lignes [PPM](ppm.md) sur tous les exercices ; le rapport ne les lit donc pas comme le coût d'un seul exercice. Lorsqu'une initiative a des lignes budgétaires, son budget ne compte que les lignes de l'exercice en cours ; lorsqu'elle a des lignes de coût, son coût réel ne compte que les lignes datées dans l'exercice en cours. Une ligne de coût sans date n'appartient à aucun exercice et est écartée. La règle s'applique partout où le champ est lu — l'initiative elle-même, un cumul **Source des coûts** vers des capacités métier ou des applications, et **À parts égales**, qui répartit le chiffre de l'exercice. Lorsque certaines de ses lignes tombent dans d'autres exercices, le tableau et l'infobulle du treemap ajoutent une note — *Issu des lignes PPM · ne compte que l'exercice 2026 · … tous exercices confondus* — indiquant l'exercice et le total de toutes ses lignes sur tous les exercices ; avec **À parts égales** dans une exploration, ce total est réparti de la même façon que le chiffre de l'exercice. Une initiative sans ligne de ce type compte tel quel le chiffre enregistré sur la fiche. Lorsque le module PPM est activé et que le chiffre a été saisi sur la fiche, une autre note le signale : c'est un chiffre tous exercices confondus compté en totalité, et l'ajout de lignes PPM le compterait par exercice. Un chiffre qu'écrit un champ calculé ne reçoit aucune note et est repris tel quel — il peut déjà être le chiffre de l'exercice, par exemple une formule sur `ppm.byYear` (voir [Calculs](../admin/calculations.md)). Lorsque le module PPM est activé, les deux champs s'intitulent **Budget (PPM)** et **Coût réel (PPM)** dans les sélecteurs **Champ de coût** et **Source des coûts**. Chaque icône d'aide et chaque note de la page s'ouvre d'un toucher comme au survol, et un toucher sur une note à côté du nom d'une fiche n'ouvre pas la fiche. La fiche elle-même affiche toujours ce total tous exercices confondus. La règle du cycle de vie ci-dessus décide toujours si une initiative compte ou non.

### Source des coûts

Lorsque le type de fiche sélectionné possède au moins un type de relation pointant vers un type qui détient un champ de coût, un sélecteur **Source des coûts** apparaît à côté du **Type de fiche**. Il permet de choisir d'où viennent les chiffres :

- **Direct (ce type de fiche)** -- valeur par défaut ; additionne le champ de coût sur les fiches affichées elles-mêmes. À utiliser pour examiner directement les *Applications* ou les *Composants IT*.
- **Agréger depuis des fiches liées** -- cochez une ou plusieurs entrées `Type · Champ` (par exemple `Application · Coût annuel total`, `Composant IT · Coût annuel total`). La valeur de chaque fiche primaire devient alors la somme de ce champ sur ses fiches liées.

Le sélecteur est **multi-sélection**, ce qui permet à une seule consolidation de combiner plusieurs types liés. Par exemple, en consultant le **Fournisseur** *Microsoft*, cocher à la fois `Application · Coût annuel total` et `Composant IT · Coût annuel total` montre l'empreinte complète de l'éditeur — Teams, M365, Azure et tout autre composant fourni par Microsoft — sous la forme d'un chiffre unique.

#### Imputation : Intégrale ou À parts égales

Au sein d'un même rectangle, rien n'est compté deux fois :

- Chaque entrée est une paire `(type cible, champ de coût)` unique -- la liste propose chaque paire exactement une fois, même lorsque plusieurs types de relation atteignent le même type cible.
- Au sein d'une même paire, une fiche reliée par plusieurs types de relation ne contribue son coût qu'une seule fois.

D'un rectangle à l'autre, une fiche liée peut être reliée à plusieurs des fiches affichées — une initiative qui améliore deux capacités, un composant IT qui sert trois applications. Le sélecteur **Imputation**, à côté du sélecteur de Source des coûts, détermine comment une telle fiche est comptée :

- **Intégrale** (par défaut) -- le coût total de la fiche liée compte sur chaque fiche affichée à laquelle elle est liée. C'est une vue d'impact : chaque rectangle montre combien d'argent dépend de cette fiche. Le chiffre **Coût total** compte toujours chaque fiche liée une seule fois ; il n'est donc pas la somme des rectangles, ce que rappelle une légende placée en dessous. Un rectangle dont les sources sont partagées avec d'autres fiches en indique le nombre dans son infobulle, et le tableau le signale par une icône de lien.
- **À parts égales** -- le coût de la fiche liée est divisé par le nombre de fiches en service du type affiché auxquelles elle est liée. Une initiative de 50 000 qui améliore deux capacités ajoute 25 000 à chacune, de sorte que la somme des rectangles égale le total.

La part est une propriété du paysage, pas de la vue : restreindre le rapport à quelques fiches ou forer dans un rectangle ne la modifie pas. Les fiches que vous n'êtes pas autorisé à voir ne comptent jamais, ni comme source de coût ni dans le nombre par lequel un coût est divisé. Le choix est enregistré avec le rapport.

Une petite **icône d'aide (?)** placée à côté du sélecteur explique au survol les deux choix d'imputation.

La liste des options est générée à partir de votre métamodèle -- les types de relation et les champs de coût sont découverts au moment du rendu, donc tout nouveau type de fiche ou toute nouvelle relation devient automatiquement une source de coûts valide.

### Forer dans un rectangle

Dès qu'au moins une Source de coût est active, les rectangles du treemap deviennent **cliquables**. Un clic remplace le graphique par la décomposition du coût de ce rectangle — les fiches liées qui ont contribué à son agrégation, dimensionnées par leur coût direct. Un fil d'Ariane apparaît au-dessus du graphique, par exemple **Toutes les applications › NexaCore ERP** ; cliquez sur n'importe quel segment pour remonter.

- **Une seule Source de coût active** — le forage affiche un treemap des fiches liées (par exemple, cliquer sur *NexaCore ERP* avec `Composant SI · Coût annuel total` coché montre les composants SI liés à NexaCore ERP, dimensionnés par leur coût annuel).
- **Plusieurs Sources de coût actives** — le forage affiche **un treemap par source côte à côte** (1 colonne sur écran étroit, 2 sur écran large). Chaque panneau possède son propre en-tête, son propre total et son propre `% du total` dans l'infobulle — ainsi les différents types de fiches conservent leur échelle au lieu d'être tassés dans un seul graphique.

Avec **À parts égales**, les fiches du forage affichent leur part dans le rectangle sur lequel vous avez cliqué, de sorte que le total du panneau égale le coût de ce rectangle.

La sélection de Source de coût et les autres filtres sont préservés pendant le forage, et le niveau de forage fait partie de la configuration du rapport sauvegardé — sauvegarder un rapport en cours de forage le rouvre directement à ce niveau. Sans Source de coût active, un clic sur un rectangle ouvre plutôt le panneau latéral de la fiche (il n'y a rien à décomposer).

**Limiter à certaines fiches** — La puce voisine du sélecteur de type ouvre un sélecteur : choisissez une ou plusieurs fiches et la treemap, les totaux et le tableau se limitent à celles-ci et à tout ce qui se trouve en dessous. La puce disparaît lorsque vous avez zoomé dans un rectangle, puisqu'un tel zoom vous a déjà déplacé vers un autre type de fiche ; quittez-le et le périmètre est toujours là.

## Rapport Matrice

![Rapport Matrice](../assets/img/fr/35_rapport_matrice.png)

Le **Rapport Matrice** crée une **grille de références croisées** entre deux types de fiches. Par exemple :

- **Lignes** -- Applications
- **Colonnes** -- Capacités Métier
- **Cellules** -- Indiquent si une relation existe (et combien)

Ceci est utile pour identifier les lacunes de couverture (capacités sans applications de support) ou les redondances (capacités supportées par trop d'applications).

Utilisez l'option **Masquer les fiches sans relation** pour masquer les lignes et colonnes des fiches qui n'ont aucune relation, en ne conservant que les fiches participant à au moins une relation. La vue complète affichant toutes les fiches reste le comportement par défaut.

### Ce qu'affiche chaque cellule

Le contrôle **Affichage des cellules** propose quatre options :

- **Existe (point)** — un point partout où une relation existe.
- **Nombre (carte de chaleur)** — combien de relations, nuancé selon la densité.
- **Valeurs (codes)** — une lettre colorée par valeur de relation, avec une légende au-dessus de la grille. Idéal pour une grande matrice.
- **Valeurs (libellés)** — les noms des valeurs en entier. Les colonnes s'élargissent, ce qui convient à une matrice plus petite.

Les lettres et les noms proviennent des attributs déclarés par vos types de relation, dans votre langue. Une relation CRUD se lit `C R U D` ; une relation de propriété affiche ses propres valeurs. Ajoutez une valeur à un type de relation dans le [métamodèle](../admin/metamodel.md) et elle apparaît ici sans autre configuration. Une cellule de groupe replié affiche toujours un nombre, car elle peut couvrir de nombreuses valeurs différentes — développez d'un niveau pour les voir.

Une fiche ayant des enfants dans la hiérarchie peut également porter ses propres relations. Le cas échéant, elle reçoit une ligne (ou une colonne) qui lui est propre, intitulée **(lui-même)**, directement sous son en-tête de groupe : ces relations ont ainsi un endroit où s'afficher au lieu de se perdre entre le parent et ses enfants. Repliez le niveau et elles sont comptées dans la cellule du groupe avec celles de ses enfants.

### Filtrer par relation

La barre de filtres au-dessus de la grille restreint la matrice aux relations qui vous intéressent :

- **Type de relation** — lorsque les deux types de fiches sont reliés dans les deux sens.
- **Sens** — si la fiche de la ligne est la source ou la cible de la relation.
- **Valeurs** — un filtre par attribut déclaré par les types de relation, y compris «(vide)» pour les relations dont la valeur n'a jamais été renseignée.

Le filtrage vide les cellules des fiches qui ne correspondent plus ; l'option **Masquer les fiches non correspondantes** ne laisse alors que celles qui correspondent. Quelques exemples :

- Application × Objet de données, filtré sur *Créer* — quelles applications font référence pour chaque objet de données.
- Application × Interface, filtré par sens — qui publie une interface et qui la consomme.
- Organisation × Application, filtré sur *Propriétaire* — la carte des propriétaires, sans que les utilisateurs l'encombrent.

### Repérer les lacunes de couverture

Deux tuiles comptent les fiches de chaque axe qui n'ont aucune relation. **Afficher seulement les manques** réduit la grille à celles-ci — les capacités que personne ne soutient, les objets de données que personne n'entretient.

### S'orienter dans une grande matrice

**Trouver une ligne** et **Trouver une colonne** filtrent les axes par nom ; un parent reste visible si l'un de ses enfants correspond. Le bouton de permutation dans la barre de titre échange les deux axes.

### Exporter

L'export Excel produit deux feuilles : la grille telle qu'elle apparaît à l'écran, et une ligne par relation avec ses valeurs réparties en colonnes — la feuille sur laquelle construire un tableau croisé. L'export PowerPoint capture l'image.

**Limiter chaque axe** — Chaque axe possède sa propre puce à côté de son sélecteur de type, ce qui permet de demander *ces capacités × ces applications*. Les indicateurs au-dessus de la grille suivent le périmètre, de sorte que les chiffres décrivent toujours ce que vous regardez. Changer le type d'un axe efface son périmètre ; la transposition échange les deux périmètres en même temps que les axes.

## Rapport Qualité des données { #data-quality-report }

![Rapport Qualité des données](../assets/img/fr/33_rapport_qualite_donnees.png)

Le **Rapport Qualité des données** est un **tableau de bord de complétude** qui montre à quel point vos données d'architecture sont bien renseignées. Basé sur les niveaux d'importance configurés dans l'onglet **Qualité des données** de chaque type de fiche (chaque champ ainsi que les facteurs intégrés Description, Cycle de vie, Relations obligatoires, Étiquettes obligatoires et Parties prenantes) :

- **Score global** -- Qualité moyenne des données sur toutes les fiches
- **Par type** -- Ventilation montrant quels types de fiches ont la meilleure/pire complétude
- **Fiches individuelles** -- Liste des fiches avec la qualité de données la plus faible, priorisées pour amélioration

Les fiches dont un **champ obligatoire** ou un attribut intégré obligatoire est vide, ou dont un rôle de partie prenante obligatoire n'est occupé par personne, obtiennent toujours **0 %** — le calcul pondéré ne reprend qu'une fois tous les éléments obligatoires remplis — la liste des scores les plus bas fait donc ressortir précisément les fiches dont les données obligatoires manquent encore.

### Explorer un chiffre

Chaque valeur du rapport est un point d'entrée, pas seulement un affichage :

- **Cliquez sur un segment de barre** dans *Complétude par type* — un panneau s'ouvre à droite avec les fiches de ce type dans cette plage (Complet, Partiel ou Minimal).
- **Cliquez sur une barre** dans *Complétude moyenne par type*, ou sur une ligne de la vue tableau, pour lister toutes les fiches de ce type.
- **Cliquez sur la tuile Orphelins ou Obsolètes** pour lister les fiches derrière ce compteur.

Depuis le panneau, cliquez sur une fiche pour ouvrir son panneau de détail, ou sur **Voir dans l'inventaire** pour poursuivre dans l'[Inventaire](inventory.md) — qui arrive groupé par qualité des données, la plage cliquée dépliée et les autres repliées à côté, afin de corriger les enregistrements immédiatement. Les panneaux Orphelins et Obsolètes mènent au filtre d'inventaire correspondant, tous types de fiches confondus.

Le rapport se termine par le graphique **Couverture de fin de vie** : pour les applications et composants informatiques, combien ont une fin de vie liée depuis endoflife.date, saisie à la main, ou pas renseignée du tout. Cliquez sur un segment pour lister les fiches correspondantes ; depuis le panneau **Non renseignée**, **Voir dans l'inventaire** ouvre exactement ces composants dans l'[Inventaire](inventory.md), où le filtre **Fin de vie** permet de les traiter.

## Rapport Fin de vie (EOL)

![Rapport Fin de vie](../assets/img/fr/32_rapport_eol.png)

Le **Rapport EOL** affiche le statut de support des produits technologiques liés via la fonctionnalité [Administration EOL](../admin/eol.md) :

- **Répartition des statuts** -- Combien de produits sont Supportés, Approchant la fin de vie, ou en Fin de vie
- **Chronologie** -- Quand les produits perdront leur support
- **Priorisation des risques** -- Se concentrer sur les composants critiques approchant la fin de vie
- **Source** — Chaque élément provient d'endoflife.date, de l'un de vos [produits EOL personnalisés](../admin/eol.md) (badge **Produit personnalisé**) ou d'une date de fin de vie saisie à la main (badge **Manuel**). Le filtre **Source** restreint le rapport à l'une d'elles.
- **Aucune donnée de fin de vie** — Fiches d'un type qui suit la fin de vie (applications et composants informatiques, sauf modification par un [administrateur](../admin/eol.md#fin-de-vie-sur-dautres-types-de-fiches)) sans lien vers endoflife.date (ni vers un produit EOL personnalisé) ni date de fin de vie propre. Ils sont listés avec le statut **Aucune donnée de fin de vie** ; cliquez sur la tuile du même nom pour n'afficher qu'eux, et de nouveau pour rétablir le reste. Une date saisie à la main dans le cycle de vie compte comme renseignée, donc un composant déjà évalué ne réapparaît pas ici.

## Rapports sauvegardés

![Galerie de rapports sauvegardés](../assets/img/fr/36_rapports_sauvegardes.png)

Sauvegardez n'importe quelle configuration de rapport pour un accès rapide ultérieur. Les rapports sauvegardés incluent un aperçu en miniature et peuvent être partagés dans toute l'organisation.

## Exporter les rapports

Chaque rapport prend en charge **Exporter vers Excel (.xlsx)** et **Exporter vers PowerPoint (.pptx)** depuis le menu **⋮** de la barre de titre (à côté de Imprimer et Copier le lien) ; le [Rapport d'initiative](ppm.md#initiative-report) ne propose que PowerPoint.

- **Excel** — Produit une feuille par tableau de données actuellement affiché, avec des colonnes dimensionnées automatiquement et le formatage des devises / nombres préservé. Basculez en **vue Tableau** avant l'export pour capturer les lignes sous-jacentes.
- **PowerPoint** — Génère un diaporama dont la première diapositive combine le titre du rapport, l'horodatage de génération, le résumé des filtres actifs et le graphique en direct en qualité de présentation. Sur les rapports aux graphiques longs (comme les rapports Portefeuille, Carte de capacités, Cycle de vie et Qualité des données), un graphique qui ne tient pas sur une diapositive se poursuit sur les suivantes, découpé entre les lignes ; les tableaux de données eux-mêmes vont dans l'export Excel.

Pendant la création d'un export, le bouton **⋮** affiche un indicateur de chargement ; en cas d'échec, un message l'indique et vous pouvez réessayer.

Les filtres et options de regroupement actifs au moment de l'export sont consignés sur la diapositive de titre ou dans l'en-tête, pour que les exports restent explicites.

## Carte de processus

La **Carte de processus** visualise le paysage des processus métier de l'organisation sous forme de fiche structurée, montrant les catégories de processus (Management, Cœur de métier, Support) et leurs relations hiérarchiques.

**Limiter à certains processus** — La puce voisine de *Profondeur d'affichage* ouvre un sélecteur : choisissez un ou plusieurs processus et la fiche n'affiche que ceux-ci et tout ce qui se trouve en dessous. Les sous-processus sont inclus automatiquement, et la **Profondeur d'affichage** se compte à partir de votre sélection. Le zoom par clic fonctionne toujours, désormais à l'intérieur du périmètre. Il s'agit d'un contrôle distinct de la ligne **Périmètre** située en dessous, qui filtre par Organisation ou Contexte métier lié.
