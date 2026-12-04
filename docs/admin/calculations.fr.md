# Calculs

La fonctionnalité **Calculs** (**Admin > Métamodèle > onglet Calculs**) vous permet de définir des **formules qui calculent automatiquement des valeurs de champs** lorsque les fiches sont sauvegardées. C'est un outil puissant pour dériver des métriques, des scores et des agrégations à partir de vos données d'architecture.

## Comment ça marche

1. Un administrateur définit une formule ciblant un type de fiche et un champ spécifiques
2. Lorsqu'une fiche de ce type est créée ou mise à jour, la formule s'exécute automatiquement
3. Le résultat est écrit dans le champ cible
4. Le champ cible est marqué en **lecture seule** sur la page de détail de la fiche (les utilisateurs voient un badge « calculé »)

## Création d'un calcul

![L'éditeur de calcul](../assets/img/fr/83_admin_editeur_calcul.png)

Cliquez sur **+ Nouveau calcul** et configurez :

| Champ | Description |
|-------|-------------|
| **Nom** | Nom descriptif du calcul |
| **Type cible** | Le type de fiche auquel ce calcul s'applique |
| **Champ cible** | Le champ où le résultat est stocké. Il peut s'agir d'un champ nombre, coût, pourcentage, texte, sélection unique ou booléen du type cible (voir [Ce qu'un calcul peut cibler](#what-a-calculation-can-target)) |
| **Formule** | L'expression à évaluer (voir la syntaxe ci-dessous) |
| **Ordre d'exécution** | Ordre d'exécution lorsque plusieurs calculs existent pour le même type (le plus petit s'exécute en premier) |
| **Traiter les nombres vides comme zéro** | Un champ numérique vide est évalué à `0` au lieu d'échouer (voir [Gérer les valeurs vides](#handling-empty-values)) |
| **Recalculer chaque nuit** | Relance le calcul une fois par jour sur chaque fiche active du type, pour une formule qui lit la date (voir [Travailler avec les dates](#working-with-dates)) |

Un nouveau calcul est enregistré inactif. Activez-le avec l'interrupteur **Actif** de la liste.
Tant qu'il ne l'est pas, il ne calcule rien : son champ cible reste modifiable, l'enregistrement d'une fiche ne l'exécute pas, et **Recalculer** est indisponible sur sa ligne.

### Ce qu'un calcul peut cibler { #what-a-calculation-can-target }

La liste **Champ cible** propose les champs du type de fiche sélectionné dont le type est l'un des suivants :

| Type de champ | Ce que la formule doit renvoyer |
|------------|--------------------------------|
| **Nombre**, **Coût**, **Pourcentage** | Un nombre |
| **Texte** | Un texte |
| **Sélection unique** | La clé de l'une des options du champ |
| **Booléen** | `True` ou `False` |

Tout le reste est exclu de la liste et ne peut pas être calculé :

* les champs **texte multiligne**, **date**, **URL** et **sélection multiple** ;
* les **tags**. Un groupe de tags n'est pas un champ d'un type de fiche : un calcul ne peut donc ni définir les tags d'une fiche ni les lire. Pour dériver une étiquette à partir d'autres valeurs, ajoutez un champ à sélection unique au type de fiche et ciblez-le.

## Syntaxe des formules

Les formules utilisent un langage d'expression sécurisé et isolé. Vous pouvez référencer les champs de la fiche courante, les fiches liées et enfants, la fiche parente et les dates du cycle de vie.

!!! warning "Utilisez la clé du champ, pas son libellé"
    Les champs sont référencés par leur **clé**, généralement en camelCase (`costTotalAnnual`),
    et non par le libellé affiché sur la fiche (`Coût annuel total`). Un nom qui n'existe pas
    est résolu en `None`, et toute opération arithmétique sur `None` échoue avec une
    **erreur d'évaluation** générique.

    Vous trouverez la clé dans **Admin > Métamodèle >** *(type de fiche)* en ouvrant le champ
    et en lisant sa **Clé**. Plus simple : dans l'éditeur de formules, les puces situées sous
    la zone de saisie listent `data.<clé>` pour chaque champ du type sélectionné, et la saisie
    de `data.` ouvre l'autocomplétion.

### Variables de contexte

| Variable | Description | Exemple |
|----------|-------------|---------|
| `data.<cléDuChamp>` | N'importe quel champ personnalisé de la fiche courante, par sa clé | `data.costTotalAnnual` |
| `data.name`, `data.description`, `data.status`, `data.subtype`, `data.approval_status`, `data.reference` | Propriétés intégrées de la fiche | `data.subtype` |
| `data.lifecycle.<phase>` | Dates du cycle de vie, où la phase vaut `plan`, `phaseIn`, `active`, `phaseOut` ou `endOfLife` | `data.lifecycle.endOfLife` |
| `relations.<cléDuTypeDeRelation>` | Tableau des fiches liées par ce type de relation, dans les deux sens | `relations.relAppToITC` |
| `relation_count.<cléDuTypeDeRelation>` | Nombre de fiches liées par ce type de relation | `relation_count.relAppToITC` |
| `children` | Tableau des fiches enfants directes (types hiérarchiques) | `SUM(PLUCK(children, "attributes.costTotalAnnual"))` |
| `children_count` | Nombre d'enfants directs | `children_count` |
| `parent` | La fiche parente (objet avec `id`, `name`, `type`, `subtype`, `attributes`, `lifecycle`), ou `None` pour une fiche racine | `IF(parent, parent.attributes.businessCriticality, data.businessCriticality)` |
| `parent.lifecycle.<phase>` | Une date de cycle de vie de la fiche parente, avec les mêmes phases que `data.lifecycle` | `IF(parent, parent.lifecycle.endOfLife, None)` |
| `hierarchy_level` | Profondeur de la fiche actuelle dans sa hiérarchie parent-enfant (`1` = racine, non plafonnée). `1` pour les types de fiches non hiérarchiques | `hierarchy_level * 10` |

La clé du type de relation est celle affichée dans **Admin > Métamodèle > Relations**, par
exemple `relAppToITC` ou `relInitiativeToApp`. Le sens n'a pas d'importance : une fiche
retrouve un type de relation sous la même clé qu'elle se trouve à l'extrémité source ou
cible. Les fiches archivées sont exclues de `relations`, `relation_count` et `children`.

### Lire les champs d'une fiche liée { #reading-fields-off-a-related-card }

Chaque élément de `relations.<cléDuTypeDeRelation>` et de `children` est un objet
enveloppe, et non directement les champs de la fiche liée :

```json
{
  "id": "8f1c…",
  "name": "NexaCore ERP",
  "type": "Application",
  "attributes":     { "costTotalAnnual": 45000, "businessCriticality": "missionCritical" },
  "lifecycle":      { "active": "2021-03-01", "endOfLife": "2029-12-31" },
  "rel_attributes": { "costTotalAnnual": 12000 },
  "rel_lifecycle":  { "active": "2024-01-01" }
}
```

* `attributes` contient les valeurs des champs propres à la fiche liée.
* `lifecycle` contient les dates de cycle de vie de la fiche liée, sous les mêmes clés de
  phase que `data.lifecycle` (`plan`, `phaseIn`, `active`, `phaseOut`, `endOfLife`). Une fiche
  sans date a un `lifecycle` vide.
* `rel_attributes` contient les valeurs stockées **sur le lien lui-même**, si le type de
  relation définit un schéma d'attributs. Par exemple, `relAppToITC` porte son propre
  `costTotalAnnual`, ce qui permet d'enregistrer ce qu'une application dépense pour un
  composant IT donné.
* `rel_lifecycle` contient les dates stockées **sur le lien lui-même**, si la relation en a.
  `relations` ne liste que les relations en vigueur aujourd'hui : ce sont donc le début et la
  fin d'une relation en cours ; une relation terminée, ou pas encore commencée, n'est pas dans
  la liste.

Une entrée de `children`, ainsi que `parent`, portent aussi `lifecycle`, mais ni `rel_attributes`
ni `rel_lifecycle` : un lien parent-enfant n'est pas une relation.

C'est important pour `PLUCK` et `FILTER`, qui prennent un chemin de clé et ont donc besoin
du préfixe `attributes.` pour atteindre un champ :

```
# Somme du coût annuel des composants IT utilisés par cette application
SUM(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))

# Somme du coût enregistré sur chaque lien application-composant
SUM(PLUCK(relations.relAppToITC, "rel_attributes.costTotalAnnual"))

# La première date de fin de vie parmi ces composants IT
EARLIEST(PLUCK(relations.relAppToITC, "lifecycle.endOfLife"))
```

Extraire une clé nue comme `"costTotalAnnual"` la cherche sur l'objet enveloppe, ne trouve
rien et renvoie une liste de `None`, que `SUM` restitue sous la forme `0`. Une formule sur
les relations qui renvoie obstinément `0` est presque toujours un préfixe `attributes.`
manquant.

### Gérer les valeurs vides { #handling-empty-values }

Un champ sans valeur est résolu en `None`, et `None` dans une expression arithmétique
déclenche une erreur. Encadrez avec `COALESCE` chaque champ susceptible d'être vide :

```
COALESCE(data.licenseCost, 0) + COALESCE(data.supportCost, 0) + COALESCE(data.infraCost, 0)
```

`SUM`, `AVG`, `MIN` et `MAX` ignorent déjà les entrées non numériques : elles n'ont pas
besoin de protection.

### Travailler avec les dates { #working-with-dates }

Un champ date, et chaque date de cycle de vie, arrive dans une formule sous forme de texte au format `YYYY-MM-DD`. Ces fonctions les exploitent :

* `TODAY()` renvoie la date du jour sous ce même format.
* `DAYS_BETWEEN(start, end)` renvoie le nombre de jours entiers de `start` à `end`. Il est négatif lorsque `end` est la date la plus ancienne, et vaut `None` lorsque l'un des côtés est vide ou n'est pas une date, de sorte qu'un champ date vide ne fait pas échouer la formule.
* `YEAR(date)`, `MONTH(date)` et `DAY(date)` renvoient une partie d'une date sous forme de nombre : l'année, le mois (1 à 12) et le jour du mois (1 à 31). Chacune renvoie `None` pour une valeur vide ou qui n'est pas une date.
* `EARLIEST(list)` et `LATEST(list)` renvoient la date la plus ancienne et la plus récente d'une liste, comme celle que `PLUCK` construit à partir de fiches liées. Les entrées vides sont ignorées, et le résultat est `None` si la liste ne contient aucune date. `MIN` et `MAX` ne lisent que des nombres et ne peuvent donc pas le faire.

**Jours restants jusqu'à un champ date :**
```
DAYS_BETWEEN(TODAY(), data.endDate)
```

**Jours écoulés depuis qu'une fiche est devenue active :**
```
DAYS_BETWEEN(data.lifecycle.active, TODAY())
```

**Un indicateur plutôt qu'un nombre :**
```
IF(data.endDate is None, None, IF(data.endDate < TODAY(), "expired", "current"))
```

**Une date tombe-t-elle dans l'année en cours ?**
```
YEAR(data.endDate) == YEAR(TODAY())
```

**Le trimestre (1 à 4) dans lequel tombe une date :**
```
IF(data.endDate is None, None, (MONTH(data.endDate) + 2) // 3)
```

**Jours restants avant que le premier composant IT utilisé par une application atteigne sa fin de vie :**
```
DAYS_BETWEEN(TODAY(), EARLIEST(PLUCK(relations.relAppToITC, "lifecycle.endOfLife")))
```

**Jours restants avant que la première de ces relations prenne elle-même fin :**
```
DAYS_BETWEEN(TODAY(), EARLIEST(PLUCK(relations.relAppToITC, "rel_lifecycle.endOfLife")))
```

Les dates de cycle de vie fonctionnent de la même façon partout où elles apparaissent : `data.lifecycle.<phase>` sur la fiche elle-même, `parent.lifecycle.<phase>` sur sa fiche parente, et `"lifecycle.<phase>"` comme chemin de clé sur des fiches liées ou des `children` (voir [Lire les champs d'une fiche liée](#reading-fields-off-a-related-card)). L'éditeur de formules liste les cinq dates `data.lifecycle` sous **Champs disponibles** et les propose après `data.lifecycle.`.

Les dates sous ce format se comparent correctement avec `<`, `<=`, `>`, `>=` et `==`, comme dans le dernier exemple. Utilisez `DAYS_BETWEEN` pour une différence : soustraire une date d'une autre est une erreur.

!!! warning "Une formule qui utilise TODAY() a besoin de « Recalculer chaque nuit »"
    Une valeur calculée est enregistrée et, par défaut, elle n'est recalculée que lorsque la fiche est sauvegardée (voir [Quand les calculs s'exécutent](#when-calculations-run)). Un compte à rebours resterait donc au nombre du jour de la dernière sauvegarde de chaque fiche. Activez **Recalculer chaque nuit** sur le calcul pour le garder à jour. La liste affiche un avertissement sur un calcul qui utilise `TODAY()` sans cette option.

« Aujourd'hui » est le jour du serveur en UTC, le même pour tous les utilisateurs : autour de minuit, il peut différer de la date de votre propre horloge.

### Données PPM sur les fiches Initiative { #ppm-data-on-initiative-cards }

La racine `ppm` expose au moteur de formules les données du module PPM : les lignes de budget
et de coût, ventilées entre capex et opex et réparties par exercice — un détail que les
attributs `data.costBudget` / `data.costActual` consolidés sur la fiche ne peuvent pas donner —
et les chiffres de réalisation de l'initiative : son avancement global, ses lots de travaux,
ses tâches et ses risques, et le dernier rapport de statut.

| Variable | Description |
|----------|-------------|
| `ppm.capexBudget`, `ppm.opexBudget`, `ppm.totalBudget` | Budget prévu, d'après les lignes de budget PPM |
| `ppm.capexPlanned`, `ppm.opexPlanned`, `ppm.totalPlanned` | Montants prévus sur les lignes de coût PPM |
| `ppm.capexActual`, `ppm.opexActual`, `ppm.totalActual` | Réalisés sur les lignes de coût PPM |
| `ppm.byYear` | Les mêmes neuf mesures par exercice, sous forme de liste `{year, capexBudget, …}` |
| `ppm.currentFiscalYear` | L'exercice dans lequel tombe la date du jour |
| `ppm.unscheduledPlanned`, `ppm.unscheduledActual` | Lignes de coût sans date : comptées dans les totaux, rattachées à aucun exercice |
| `ppm.unscheduledCapexActual` | Le réel CapEx de ces lignes de coût sans date |
| `ppm.unscheduledOpexActual` | Le réel OpEx de ces lignes de coût sans date |
| `ppm.completion` | Avancement global en % — la moyenne des lots de travaux de premier niveau, exactement le chiffre qu'affiche l'onglet Vue d'ensemble de l'initiative |
| `ppm.wbsCount`, `ppm.milestoneCount` | Nombre de lots de travaux et de jalons |
| `ppm.taskCount`, `ppm.tasksTodo`, `ppm.tasksInProgress`, `ppm.tasksDone`, `ppm.tasksBlocked` | Nombre de tâches, au total et par statut |
| `ppm.tasksOverdue` | Tâches dont l'échéance est dépassée et qui ne sont pas terminées |
| `ppm.riskCount`, `ppm.risksOpen`, `ppm.riskScoreMax` | Risques PPM : tous, encore ouverts, et le score de risque le plus élevé |
| `ppm.reportCount`, `ppm.reportDate` | Nombre de rapports de statut, et date du plus récent (`None` tant qu'il n'y en a aucun) |
| `ppm.scheduleHealth`, `ppm.costHealth`, `ppm.scopeHealth` | Les indicateurs de santé du dernier rapport de statut : `onTrack`, `atRisk` ou `offTrack` (`None` tant qu'il n'y en a aucun) |

`data.costBudget` / `data.costActual` et `ppm.totalBudget` sont des totaux sur tous les exercices. Un champ de coût calculé censé représenter le chiffre d'un seul exercice doit lire cet exercice dans `ppm.byYear`, en utilisant `ppm.currentFiscalYear` plutôt qu'une année saisie dans la formule, qui deviendrait obsolète au changement d'exercice. Le rapport Coûts et le tableau de bord ne comptent déjà que le budget et le coût réel propres à une initiative pour l'exercice en cours.

`byYear` est une liste et non un objet indexé par année, afin que les fonctions `FILTER` et
`PLUCK` habituelles fonctionnent dessus :

```
# Budget capex total, tous exercices confondus
ppm.capexBudget

# Budget capex du seul exercice en cours
SUM(PLUCK(FILTER(ppm.byYear, "year", ppm.currentFiscalYear), "capexBudget"))

# Budget capex de chaque initiative liée à cette fiche
SUM(PLUCK(relations.relInitiativeToApp, "ppm.capexBudget"))

# Avancement global, et un indicateur de réalisation tiré du dernier rapport de statut
ppm.completion
IF(ppm.tasksOverdue > 0, "À risque", COALESCE(ppm.scheduleHealth, "Aucun rapport"))
```

Quelques règles à connaître :

* **Un exercice porte le nom de l'année civile où il se termine.** Avec un début d'exercice en
  octobre, le 15 oct. 2025 relève de l'exercice 2026 et le 30 sept. 2025 de l'exercice 2025.
  Avec le début en janvier par défaut, l'exercice correspond simplement à l'année civile.
* **Les lignes de budget et de coût tirent leur exercice de sources différentes.** Une ligne de
  budget porte l'exercice que vous avez saisi ; celui d'une ligne de coût est déduit de sa
  date. Si votre organisation nomme les exercices d'après leur année de *début*, les deux
  divergeront.
* `total*` est la somme de toutes les lignes, pas `capex + opex`. Une ligne dont la catégorie
  n'est ni l'une ni l'autre (issue d'un import, par exemple) compte quand même dans le total.
* Une fiche qui n'est pas une Initiative lit toutes les mesures `ppm` à `0` avec un `byYear`
  vide : une formule sur le mauvais type de fiche renvoie zéro au lieu d'échouer. Les champs
  du dernier rapport se lisent `None` et non `0` — « pas encore de rapport » et « en cours »
  sont deux faits différents — protégez-les donc avec `COALESCE`.

Modifier une ligne de budget ou de coût PPM, un lot de travaux, une tâche, un risque ou un
rapport de statut relance les calculs de l'initiative, si bien que tout ce qui en dérive est mis
à jour immédiatement et que la modification apparaît dans l'onglet Historique de la fiche. Les
fiches qui lisent les données PPM d'une *autre* fiche via une relation ne sont pas rafraîchies —
voir [Quand les calculs s'exécutent](#when-calculations-run).

#### Afficher l'avancement d'une initiative sur une fiche ou un portail { #show-initiative-progress-on-a-card-or-a-portal }

L'avancement d'une initiative vit dans son onglet Vue d'ensemble ; les fiches et les portails
publiés n'affichent jamais que des attributs. Pour mettre le même chiffre sur la fiche et dans
un [portail web](web-portals.md) :

1. Dans **Admin → Métamodèle**, ajoutez un champ de type **Pourcentage** au type Initiative —
   par exemple `progress`, libellé *Avancement*. Il s'affiche sous forme de barre de progression.
2. Dans **Admin → Calculs**, ajoutez un calcul sur Initiative avec la formule `ppm.completion`,
   ciblez ce champ et activez-le.
3. Dans les propriétés du portail, cochez le champ pour la liste des fiches et la vue détail.

Dès lors, marquer une tâche comme terminée, modifier l'achèvement d'un lot de travaux ou en
supprimer un fait bouger la barre partout où la fiche est affichée.

#### Agréger les montants PPM le long de la hiérarchie des initiatives { #rolling-ppm-figures-up-the-initiative-hierarchy }

Le tableau du portefeuille PPM affiche sur un parent sans ligne de budget ni de coût propre le
total des initiatives situées en dessous, mais ce montant n'existe que sur le tableau. Pour
afficher sur un programme — dans l'inventaire, les rapports et les portails — le budget de tout
ce qui se trouve en dessous,
utilisez un seul calcul qui lit le résultat de ses enfants :

1. Dans **Admin → Métamodèle**, ajoutez un champ de type **Coût** au type Initiative — par
   exemple `rolledUpBudget`, libellé *Budget agrégé*.
2. Dans **Admin → Calculs**, ajoutez un calcul sur Initiative avec la formule
   `ppm.totalBudget + SUM(PLUCK(children, "attributes.rolledUpBudget"))`, ciblez ce champ et activez-le.
3. Exécutez-le une fois depuis la liste pour renseigner les initiatives déjà existantes.

La même formule sert à chaque niveau : un projet ajoute son propre budget à rien, un programme
ajoute le sien aux totaux de ses projets, et ainsi de suite vers le haut. Comme chaque niveau lit
ce que contiennent ses enfants, l'ordre compte, et Turbo EA s'en charge : une exécution manuelle
traite la hiérarchie en commençant par le niveau le plus profond, et une modification d'une ligne
de budget, d'une ligne de coût, d'un lot de travaux, d'une tâche, d'un risque ou d'un rapport
d'avancement relance les ancêtres de l'initiative, en commençant par le parent direct. Remplacez
`ppm.totalBudget` par `ppm.totalActual`, `ppm.capexBudget` ou toute autre mesure `ppm` pour agréger
un autre montant — un champ par montant.

### Fonctions intégrées

| Fonction | Description | Exemple |
|----------|-------------|---------|
| `IF(condition, valeur_vraie, valeur_fausse)` | Logique conditionnelle. Seule la branche retenue est évaluée | `IF(data.businessCriticality == "missionCritical", 100, 25)` |
| `SUM(tableau)` | Somme des valeurs numériques | `SUM(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))` |
| `AVG(tableau)` | Moyenne des valeurs numériques | `AVG(PLUCK(children, "attributes.numberOfUsers"))` |
| `MIN(tableau)` | Valeur minimale | `MIN(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))` |
| `MAX(tableau)` | Valeur maximale | `MAX(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))` |
| `COUNT(tableau)` | Nombre d'éléments | `COUNT(relations.relAppToInterface)` |
| `ROUND(valeur, decimales)` | Arrondir un nombre | `ROUND(data.costTotalAnnual / 12, 2)` |
| `ABS(valeur)` | Valeur absolue | `ABS(data.budgetVariance)` |
| `LN(valeur)` | Logarithme naturel. Renvoie `None` pour zéro, les valeurs négatives et les entrées non numériques | `LN(data.numberOfUsers)` |
| `COALESCE(a, b, ...)` | Première valeur non nulle | `COALESCE(data.customScore, 0)` |
| `LOWER(texte)` | Texte en minuscules | `LOWER(data.productName)` |
| `UPPER(texte)` | Texte en majuscules | `UPPER(data.subtype)` |
| `CONCAT(a, b, ...)` | Concaténer des chaînes | `CONCAT(data.name, " (", data.subtype, ")")` |
| `CONTAINS(texte, recherche)` | Vérifier si le texte contient une sous-chaîne | `CONTAINS(data.description, "legacy")` |
| `PLUCK(tableau, chemin)` | Extraire un chemin de clé de chaque élément | `PLUCK(relations.relAppToITC, "attributes.costTotalAnnual")` |
| `FILTER(tableau, chemin, valeur)` | Conserver les éléments dont le chemin de clé vaut une valeur donnée | `FILTER(relations.relOrgToApp, "attributes.hostingType", "onPremise")` |
| `MAP_SCORE(valeur, correspondance)` | Associer des valeurs catégorielles à des scores | `MAP_SCORE(data.businessCriticality, {"missionCritical": 3, "businessCritical": 2})` |
| `TODAY()` | Date du jour (UTC) au format `YYYY-MM-DD`, la forme dans laquelle un champ date est stocké | `data.endDate < TODAY()` |
| `DAYS_BETWEEN(start, end)` | Nombre de jours entiers de `start` à `end`. Renvoie `None` si l'un des deux est vide ou n'est pas une date | `DAYS_BETWEEN(TODAY(), data.endDate)` |
| `YEAR(date)` | Année d'une date. Renvoie `None` si elle est vide ou n'est pas une date | `YEAR(data.endDate) == YEAR(TODAY())` |
| `MONTH(date)` | Mois d'une date, de 1 à 12. Renvoie `None` s'il est vide ou n'est pas une date | `(MONTH(data.endDate) + 2) // 3` |
| `DAY(date)` | Jour du mois d'une date, de 1 à 31. Renvoie `None` s'il est vide ou n'est pas une date | `DAY(data.lifecycle.active)` |
| `EARLIEST(array)` | Date la plus ancienne d'une liste, au format `YYYY-MM-DD`. Les entrées vides sont ignorées ; `None` s'il n'y a aucune date | `EARLIEST(PLUCK(relations.relAppToITC, "lifecycle.endOfLife"))` |
| `LATEST(array)` | Date la plus récente d'une liste, au format `YYYY-MM-DD`. Les entrées vides sont ignorées ; `None` s'il n'y a aucune date | `LATEST(PLUCK(children, "lifecycle.active"))` |

Les fonctions Python sûres `len`, `str`, `int`, `float`, `bool`, `abs`, `round`, `min`,
`max` et `sum` sont également disponibles, tout comme les opérateurs et comparaisons usuels.

### Exemples de formules { #example-formulas }

**Somme de plusieurs champs de coût de la même fiche :**
```
COALESCE(data.licenseCost, 0) + COALESCE(data.supportCost, 0) + COALESCE(data.infraCost, 0)
```

**Coût annuel total des composants IT utilisés par une application :**
```
SUM(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))
```

**Score de risque basé sur la criticité :**
```
IF(data.businessCriticality == "missionCritical", 100, IF(data.businessCriticality == "businessCritical", 75, 25))
```

**Nombre d'interfaces liées :**
```
relation_count.relAppToInterface
```

**Nombre d'applications on-premise dans une organisation :**
```
COUNT(FILTER(relations.relOrgToApp, "attributes.hostingType", "onPremise"))
```

**Remonter un coût depuis les fiches enfants :**
```
SUM(PLUCK(children, "attributes.costTotalAnnual"))
```

**Placement TIME Model (Tolerate / Invest / Migrate / Eliminate)**, le même exemple que vous verrez dans le panneau **Référence des formules** dans **Admin → Métamodèle → Calculs** lors de la création d'un nouveau calcul. Type cible = `Application`, champ cible = `timeModel`. Il lit les champs intégrés **Adéquation fonctionnelle** et **Adéquation technique** ; il fonctionne donc sur une installation standard sans ajouter aucun champ :
```
# ── TIME Model (Tolerate / Invest / Migrate / Eliminate) ──
# Target: Application → TIME Model. Uses the built-in fields
# functionalSuitability and technicalSuitability.
#
# Each rating maps to a 1-4 score (4 = best); threshold 2.5:
#   Invest    = high functional + high technical
#   Migrate   = high functional + low technical
#   Tolerate  = low functional  + high technical
#   Eliminate = low functional  + low technical
#
ff = MAP_SCORE(data.functionalSuitability, {"perfect": 4, "appropriate": 3, "insufficient": 2, "unreasonable": 1})
tf = MAP_SCORE(data.technicalSuitability, {"fullyAppropriate": 4, "adequate": 3, "unreasonable": 2, "inappropriate": 1})
IF(ff is None or tf is None, None, IF(ff >= 2.5, IF(tf >= 2.5, "invest", "migrate"), IF(tf >= 2.5, "tolerate", "eliminate")))
```

Comme le montre cet exemple, une formule peut s'étendre sur plusieurs lignes. Une ligne de
la forme `nom = expression` stocke une valeur intermédiaire réutilisable par les lignes
suivantes, et c'est la valeur de la dernière ligne qui est écrite dans le champ cible.

C'est aussi l'exemple opérationnel référencé par le [Guide du débutant EA](../beginners-guide/customise-the-metamodel.md#option-derive-a-field-automatically-with-a-calculation).

**Les commentaires** sont pris en charge avec `#` :
```
# Calculer le score de risque pondéré
IF(data.businessCriticality == "missionCritical", data.riskScore * 2, data.riskScore)
```

## Valider et tester

L'éditeur de formules propose deux vérifications distinctes, au comportement différent :

* **Valider** exécute la formule sur une fiche synthétique. Chaque champ numérique reçoit la
  valeur fictive `1`, et la fiche n'a **ni relations, ni enfants, ni données propres de
  parent**. Cela confirme que la syntaxe est correcte et que les noms utilisés existent, mais
  une formule qui agrège `relations` ou `children` affichera toujours `0` ou un résultat vide
  à cet endroit. C'est normal et ne signale pas une formule défectueuse.
* **Tester**, disponible sur un calcul enregistré, s'exécute sur une fiche réelle de votre
  choix. C'est l'option à utiliser dès qu'il est question de relations, d'enfants ou de la
  fiche parente. Rien n'est écrit sur la fiche, le résultat vous est seulement affiché.

## Lire les résultats d'une exécution manuelle

Exécuter un calcul depuis la liste l'évalue pour toutes les fiches du type cible et rend compte
de ce qui s'est passé, pas seulement du nombre de fiches traitées. Seuls les calculs **actifs**
s'exécutent : le bouton **Recalculer** est indisponible sur la ligne d'un calcul inactif, et une
exécution sur un type de fiche sans calcul actif indique que rien n'a été recalculé au lieu de
rapporter un résultat. **Voir le détail** dans le bandeau de résultat ouvre la ventilation :

* **Un bloc par calcul**, avec le nombre de fiches calculées sans erreur et le nombre en échec.
  Tous les calculs actifs du type s'exécutent ensemble : c'est donc ce qui indique lequel est en
  cause.
* **Une ligne par erreur distincte**, avec le nombre de fiches concernées. Une formule fausse
  l'est de la même façon partout ; vingt et un échecs correspondent donc généralement à une
  seule correction, pas à vingt et une.
* **Les fiches elles-mêmes**, listées sous chaque erreur et cliquables, pour ouvrir l'une
  d'elles et examiner les données en cause. Dix au maximum sont listées par erreur ; au-delà, le
  reste est indiqué sous forme de nombre.

**Copier le rapport** place l'ensemble de la ventilation dans le presse-papiers, en texte brut.

La pastille de statut dans la liste des calculs reflète la même exécution : rouge dès qu'une
fiche a échoué, verte seulement si toutes ont été calculées.

## Quand les calculs s'exécutent { #when-calculations-run }

Les calculs d'une fiche sont réévalués lorsque :

* la fiche est créée ou sauvegardée ;
* une relation touchant la fiche est créée, modifiée ou supprimée (les deux extrémités de la
  relation sont recalculées) ;
* la fiche change de parent, ce qui recalcule tout son sous-arbre ;
* vous exécutez le calcul manuellement depuis la liste, ce qui l'évalue pour toutes les
  fiches du type cible et sauvegarde les résultats ;
* une ligne de budget, une ligne de coût, un lot de travaux, une tâche, un risque ou un
  rapport de statut PPM de la fiche change, pour une Initiative;
* la modification ci-dessus porte sur une Initiative située plus bas dans la hiérarchie :
  toutes les Initiatives au-dessus d'elle sont recalculées aussi, en commençant par le parent
  direct, de sorte qu'une [agrégation](#rolling-ppm-figures-up-the-initiative-hierarchy) suit la modification;
* la nuit passe, pour un calcul dont **Recalculer chaque nuit** est activé (voir
  [Recalculer chaque nuit](#recalculating-every-night)).

Une exécution manuelle évalue les fiches d'un type hiérarchique en commençant par le niveau le
plus profond, les enfants avant leur parent, de sorte qu'une formule qui lit les valeurs
calculées de ses enfants aboutit en une seule exécution. Une exécution nocturne procède de la même façon.

Ils ne sont **pas** réévalués lorsqu'une autre fiche lue par la formule est modifiée. Si vous
changez un coût sur un composant IT, une application qui l'agrège ne bougera pas tant que
cette application n'est pas sauvegardée, qu'une de ses relations ne change pas, ou que le
calcul n'est pas exécuté pour le type. Pour les agrégats portant sur des données maintenues
par d'autres, exécutez le calcul périodiquement ou après un import en masse, ou activez **Recalculer chaque nuit** pour lui.

!!! note "Remarque"
    Il en va de même pour les valeurs dérivées de `parent` et de `hierarchy_level` : elles
    sont actualisées lors d'un changement de parent et lors d'une exécution manuelle, pas à
    chaque modification de la fiche parente. Protégez toujours une référence à `parent` avec
    `IF(parent, …)` afin que les fiches racines, où `parent` vaut `None`, ne génèrent pas
    d'erreur.

### Recalculer chaque nuit { #recalculating-every-night }

**Recalculer chaque nuit** est un interrupteur propre à chaque calcul, désactivé par défaut. Lorsqu'il est activé, le calcul est relancé une fois par jour, peu après minuit UTC, sur chaque fiche active de son type cible. Il sert aux formules qui lisent la date, comme un [compte à rebours jusqu'à une date de fin](#working-with-dates), dont le résultat change alors que personne ne sauvegarde rien.

* **Seuls les calculs dont l'interrupteur est activé sont relancés.** Tout autre calcul du même type conserve la valeur de sa dernière exécution. Un calcul qui lit le résultat d'un calcul nocturne a donc lui aussi besoin de l'interrupteur, avec un [ordre d'exécution](#execution-order) plus élevé.
* **L'exécution n'est pas une modification.** La date de *Modification* d'une fiche ne bouge pas et rien n'est ajouté à son historique. Son score de qualité des données est actualisé, car un champ calculé y contribue.
* **L'activer ne lance pas le calcul.** Les valeurs apparaissent à la prochaine exécution nocturne. Pour les obtenir tout de suite, utilisez **Recalculer** dans la liste.
* **Dernière exécution** dans la liste indique quand le calcul s'est exécuté pour la dernière fois, exécutions nocturnes comprises.

L'exécution couvre chaque nuit toutes les fiches du type : réservez donc l'interrupteur aux calculs qui en ont besoin.

## Ordre d'exécution { #execution-order }

Lorsque plusieurs calculs ciblent le même type de fiche, ils s'exécutent dans l'ordre spécifié par leur valeur d'**ordre d'exécution**. C'est important lorsqu'un calcul dépend du résultat d'un autre : définissez la dépendance pour qu'elle s'exécute en premier (numéro inférieur).

Turbo EA refuse un ensemble de calculs qui formerait un cycle, par exemple un champ A calculé à partir d'un champ B alors que B est calculé à partir de A.
