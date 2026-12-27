# Transfert de workspace

Le transfert de workspace (**Administration → Paramètres → Migration → Transfert de workspace**) déplace un workspace Turbo EA entier d'une instance vers une autre sous forme d'un bundle unique et autonome. Le cas d'usage principal : vous étoffez un workspace sur une instance **locale** et devez tout promouvoir vers la **Production**.

![Transfert de workspace](../assets/img/fr/58_transfert_espace_travail.png)

## Ce qui est inclus

L'export capture le workspace complet dans un bundle `.zip` contenant un classeur Excel (toutes les données structurées, une feuille par domaine) et, le cas échéant, un dossier `assets/` pour les fichiers non structurés :

- **Métamodèle** — types de fiches et types de relations, y compris tous les champs personnalisés, sous-types, sections et traductions.
- **Configuration** — rôles, rôles de parties prenantes par type, groupes de tags et tags, champs calculés, principes EA et réglementations de conformité.
- **Paramètres** — devise, format de date, indicateurs de fonctionnalité, image de marque de connexion, langues activées, durées de conservation, types de fiches proposant des suggestions d'IA, et les autres préférences de l'espace de travail. Pas les paramètres qui relient une instance à l'extérieur : voir [Ce qui n'est jamais inclus](#ce-qui-nest-jamais-inclus).
- **Utilisateurs** — e-mail, nom affiché, rôle et indicateur d'activité (utilisés pour re-lier la propriété et les affectations sur la cible). Aucun mot de passe ni identité SSO.
- **Inventaire** — chaque fiche (avec sa hiérarchie, son cycle de vie et ses attributs), les tags de fiches et les relations.
- **Contexte de fiche** — parties prenantes, liens vers documents, commentaires, tâches et pièces jointes.
- **Données des modules** — BPM (diagrammes de processus, éléments, versions de flux, évaluations), PPM (rapports de statut, coûts, budgets, risques, tâches, WBS, dépendances), le registre des risques GRC (risques, tâches d'atténuation et occurrences, liaisons de fiches), les constats de conformité GRC (avec les exécutions d'analyse qu'ils référencent), décisions d'architecture (avec leurs liens vers des diagrammes en dessin libre) et Statements of Architecture Work (avec les images de leur texte), diagrammes en dessin libre, rapports enregistrés, favoris (vues enregistrées de l'inventaire, y compris leurs partages), portails web et enquêtes.
- **Assets** — les pièces jointes binaires, les images du texte des décisions et des SoAW, le XML des diagrammes et BPMN, ainsi que le logo/favicon voyagent sous forme de fichiers séparés dans le dossier `assets/` du bundle.

## Ce qui n'est jamais inclus

**La manière dont une instance authentifie ses utilisateurs, joint son fournisseur d'IA et envoie des e-mails appartient à cette instance.** Rien de tout cela n'est écrit dans un bundle, et un import ne le modifie jamais sur la cible :

- **Authentification unique (SSO)** — toute la configuration : fournisseur, ID client, tenant ou domaine, points de terminaison OIDC, activation ou non du SSO, et correspondance des rôles avec l'annuaire.
- **Fournisseur d'IA** — activation de l'IA, fournisseur, URL, modèle et version d'API. (Les types de fiches proposant des suggestions et l'interrupteur des analyses de portefeuille sont des préférences de l'espace de travail et sont bien transférés.)
- **E-mail** — toute la configuration : mode d'envoi, hôte SMTP, port, utilisateur et expéditeur, tenant et client OAuth, ainsi que l'**URL de base publique** utilisée dans les liens envoyés par Turbo EA.
- **Interrupteurs d'accès** — l'auto-inscription et l'interrupteur de l'intégration MCP.
- **Tous les mots de passe et clés** — le mot de passe SMTP, le secret client SSO, la clé API du fournisseur d'IA, les secrets OAuth de messagerie et les secrets des extensions.
- **ServiceNow** — connexions, identifiants et correspondances.

Ainsi, une instance de production continue de s'authentifier auprès de son propre fournisseur d'identité et d'envoyer ses e-mails via son propre serveur après l'import d'un bundle issu d'une instance de test, et un bundle ne dit rien de l'endroit où la source s'authentifie. Une nouvelle cible se configure à la main sous **Admin → Paramètres** ; les mots de passe et les clés ne pourraient de toute façon pas être transférés, car les valeurs chiffrées sont liées au `SECRET_KEY` de l'instance source.

!!! note "Bundles de la version 2.239.0 ou antérieure"
    Un bundle exporté avant la version 2.239.1 contient encore les paramètres SSO, IA et e-mail de la source (sans mots de passe ni clés). Un import en 2.239.1 ou ultérieure les ignore. Pour les exclure aussi du fichier lui-même, exportez de nouveau depuis une source mise à niveau.

Quelques autres éléments restent volontairement sur place :

- **État des avis** — ce que l'instance a vérifié et annoncé en dernier pour les mises à jour et les nouvelles extensions.
- **Les résultats d'analyse TurboLens** (analyse des fournisseurs, clusters de doublons, évaluations de modernisation, évaluations d'architecture enregistrées) et l'historique des KPI du tableau de bord sont locaux à l'instance — relancez les analyses sur la cible. Les constats de conformité font exception et sont bien transférés.
- **L'historique des versions des diagrammes.** Chaque diagramme est transféré tel qu'il est actuellement ; ses versions antérieures restent sur la source, car elles multiplieraient jusqu'à vingt fois la taille du lot pour chaque diagramme. Sur la cible, l'historique démarre à la prochaine sauvegarde du diagramme.
- **Les extensions installées et la licence d'extension.** Ce qu'une extension a ajouté à votre espace de travail voyage bel et bien — ses champs et sections sur les types de fiches, les valeurs sur les fiches et ses calculs —, mais l'extension installée elle-même ne voyage pas. Réinstallez-la sur la cible depuis **Admin → Extensions** et, pour une extension payante, collez de nouveau la licence ; l'ID d'instance voyage avec le bundle, la licence reste donc valide. L'aperçu de l'import et son résultat listent chaque extension utilisée par l'espace de travail qui n'est pas installée sur la cible, avec un lien vers **Admin → Extensions**.
- **L'état local au navigateur** n'est jamais transféré : l'ordre ad hoc des colonnes de la grille d'inventaire vit dans le stockage local de votre navigateur, pas dans la base de données. La disposition des colonnes que vous avez enregistrée **dans une vue enregistrée** est, elle, transférée avec la vue.

## Exporter

1. Ouvrez **Administration → Paramètres → Migration → Transfert de workspace**.
2. (Optionnel) cochez **Inclure les fiches archivées** pour ajouter l'inventaire archivé au bundle.
3. Cliquez sur **Exporter le bundle**. Votre navigateur télécharge `workspace_export_<timestamp>.zip`.

## Importer

1. Sur l'instance **cible**, ouvrez **Administration → Paramètres → Migration → Transfert de workspace**.
2. Sous **Importer un workspace**, cliquez sur **Choisir un bundle…** et sélectionnez le `.zip` que vous avez exporté.
3. Turbo EA analyse le bundle et affiche un **aperçu à blanc** (dry-run) — un tableau par section indiquant combien d'entités seraient créées, mises à jour, ignorées ou sont en conflit. Rien n'est encore écrit.
4. Examinez l'aperçu, puis cliquez sur **Appliquer l'import**.

L'import est **idempotent** : le métamodèle et la configuration sont appariés par clé, les fiches par identifiant externe ou par type + chemin hiérarchique, et les utilisateurs par e-mail. Réimporter le même bundle est sans risque — les entités déjà présentes sont ignorées plutôt que dupliquées. Les types de métamodèle built-in existants conservent leur identité ; seul leur schéma modifiable est fusionné. C'est aussi vrai pour les fiches archivées incluses dans le bundle : elles sont reconnues au lieu d'être créées à nouveau.

### Lire l'aperçu

- **« Ignoré » signifie « déjà présent — aucune action nécessaire ».** Sur une installation neuve, vous verrez typiquement des éléments ignorés pour le contenu livré avec Turbo EA (rôles de parties prenantes, types de ressources, paramètres par défaut), parce que la copie du bundle est identique à ce que la cible possède déjà. Dépliez une ligne de section (la flèche à gauche) pour voir la répartition par motif ainsi que les éventuels messages de conflit ou d'échec.
- **Écarté faute d'autorisation.** Les rôles, les autorisations, les nouveaux utilisateurs, les affectations de parties prenantes et les portails web exigent [des autorisations supplémentaires](#permissions). Ce que vous ne pouvez pas importer est compté comme un conflit, avec un message indiquant l'autorisation manquante ; le reste du lot est importé.
- **Les images sont vérifiées.** Un logo, un favicon ou un logo de fiche qui n'est pas réellement une image PNG, JPEG, GIF ou WebP est écarté et signalé.
- **Avis de version.** L'aperçu indique depuis quelle version de Turbo EA le bundle a été exporté et avertit lorsqu'elle diffère de l'instance qui importe. L'avertissement est purement indicatif — l'import s'exécute quand même — mais exporter et importer sur la même version reste la voie la plus sûre.
- **Les références suivent les fiches.** Les fiches, relations et étiquettes reçoivent de nouveaux identifiants internes sur la cible. Tout ce qui y fait référence — les fiches et relations dessinées sur un diagramme, les fiches liées et processus appelés d'un flux de processus, le périmètre et les filtres d'un rapport enregistré, les cibles et réponses d'une enquête, le filtre d'étiquettes d'un portail ou d'une vue enregistrée, le lien d'une tâche — est converti vers les identifiants de la cible. Dépliez une section pour voir le détail **Références**. Une entrée comptée comme *absente du paquet* désigne une fiche archivée ou supprimée à la source et reste inchangée ; cochez **Inclure les fiches archivées** à l'export pour emporter les fiches archivées et tout ce qui leur est lié.
- **Bundles d'une version antérieure.** Un bundle exporté avant Turbo EA 2.158.13 ne contient pas d'identifiants internes. Ses diagrammes sont reliés à nouveau par type de fiche et nom, en s'appuyant sur les fiches liées à chaque diagramme pour distinguer deux fiches de même nom ; une forme qui correspond encore à plusieurs fiches reste inchangée et est citée dans les messages. Les autres références d'un tel bundle ne peuvent pas être converties : réexportez si possible depuis une source en 2.158.13 ou plus récente.
- **Réparer un import précédent.** Si vous avez importé un bundle avec une version antérieure et que ses diagrammes affichent désormais leurs fiches comme supprimées, importez à nouveau le même bundle. Les lignes encore exactement telles que le premier import les a laissées sont réparées et comptées comme *Lignes d'un import précédent réparées* ; tout ce qui a été modifié depuis reste intact.

## Après l'import

- Sur une **nouvelle** cible, configurez l'authentification unique, le fournisseur d'IA et l'e-mail dans leurs onglets de paramètres, et décidez si l'auto-inscription et MCP sont activés. Une cible qui les avait déjà les conserve ; il n'y a rien à ressaisir.
- Les utilisateurs que la cible ne possède pas encore sont créés **désactivés**, car les mots de passe ne sont jamais transférés. L'aperçu et le résultat de l'import indiquent leur nombre ; activez-les sous **Administration → Utilisateurs** selon vos besoins.
- **Les données appartenant aux utilisateurs suivent l'utilisateur, apparié par e-mail.** Les tâches, vues enregistrées, fiches favorites et autres données personnelles appartiennent au compte dont l'e-mail correspond à celui du bundle. Si vous vous connectez à la cible avec un e-mail différent de celui utilisé sur la source, vos éléments personnels sembleront manquants — ils sont rattachés au compte correspondant (éventuellement désactivé). Connectez-vous avec le même e-mail, ou activez le compte correspondant sous **Administration → Utilisateurs**.
- Les vues enregistrées privées ne sont visibles que par leur propriétaire ; les vues partagées et publiques suivent leurs paramètres de visibilité.

## Repartir de zéro

Il n'existe pas d'« annulation d'import » intégrée. Pour réinitialiser une instance cible et réimporter de zéro, redémarrez-la une fois avec `RESET_DB=true` (supprime et recrée toutes les tables, puis relance l'amorçage des données), puis repassez à `RESET_DB=false` **avant** le redémarrage suivant afin de ne pas effacer les données fraîchement importées.

## Permissions { #permissions }

Le transfert de workspace est gardé par deux permissions dédiées, toutes deux accordées aux administrateurs :

- `admin.export_workspace` — exporter le bundle.
- `admin.import_workspace` — prévisualiser et appliquer un import.

Un import ne fait rien que son auteur ne pourrait faire dans l'application : ce qui détermine qui peut faire quoi, ou qui peut lire l'espace de travail, exige l'autorisation de la page où cela se règle. Seuls comptent les droits détenus avant l'import, pas ceux qu'apporte le lot. Les administrateurs les détiennent tous ; pour un rôle personnalisé autorisé à importer :

| Partie du lot | Exige aussi | Sans cela |
|--------------------|------------|------------|
| Rôles | `admin.roles` | Aucun rôle n'est créé ni modifié |
| Autorisations par rôle sur les types de fiches, autorisations des rôles de parties prenantes | `admin.metamodel` | Elles restent telles qu'elles sont sur la cible. Un nouveau type de fiche n'a aucune dérogation, un nouveau rôle de partie prenante n'accorde rien, et un rôle de partie prenante archivé reste archivé |
| Utilisateurs absents de la cible | `admin.users` | Ils ne sont pas créés. Les utilisateurs existants sont toujours mis en correspondance |
| Parties prenantes sur les fiches | `stakeholders.manage`, ou un rôle de partie prenante sur cette fiche autorisé à gérer ses parties prenantes | L'affectation est ignorée |
| Affectations à un rôle de partie prenante archivé ou inconnu | `admin.metamodel` | L'affectation est ignorée |
| Nouveaux portails web | `web_portals.manage` | Ils arrivent sous forme de brouillons fermés, voir ci-dessous |
| Les filtres de parties prenantes d'un nouveau portail web | `stakeholders.view` sur le type de fiche du portail | Le portail arrive sans son préréglage de parties prenantes et sans le filtre de parties prenantes pour les visiteurs, et non publié si le préréglage limitait les fiches qu'il affiche |

Un **brouillon fermé** n'est pas publié, demande aux visiteurs de se connecter, et a le budget, les personnes, les liens des éléments de processus et le filtre de parties prenantes pour les visiteurs désactivés. Avant d'en publier un, ouvrez-le sous [Portails web](web-portals.md) et examinez ce qu'il montre : ses champs, parties prenantes et relations.

Quelle que soit la personne qui le lance, un import ne fait jamais ce qui suit :

- accorder ou retirer l'accès administratif complet ;
- changer le rôle d'un utilisateur qui existe déjà ;
- changer ou supprimer une affectation de partie prenante déjà en place ;
- changer le fait qu'un portail existant soit publié, qui peut l'ouvrir ou ce qu'il montre.
