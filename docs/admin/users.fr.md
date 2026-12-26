# Utilisateurs et rôles

![Gestion des utilisateurs et des rôles](../assets/img/fr/21_admin_utilisateurs.png)

La page **Utilisateurs et rôles** comporte deux onglets : **Utilisateurs** (gestion des comptes) et **Rôles** (gestion des permissions).

#### Tableau des utilisateurs

La liste des utilisateurs est un **AG Grid** (la même mise en page Quartz que sur la page [Inventaire](../guide/inventory.md)) avec une barre latérale de filtres redimensionnable sur la gauche. Les colonnes affichées sont :

| Colonne | Description |
|---------|-------------|
| **Nom** | Nom d'affichage de l'utilisateur |
| **E-mail** | Adresse e-mail (utilisée pour la connexion) |
| **Rôle** | Rôle attribué (sélectionnable en ligne via une liste déroulante) |
| **Auth** | Méthode d'authentification : « Local », « SSO », « SSO + Mot de passe » ou « Configuration en attente » |
| **Dernière connexion** | Date et heure de la dernière connexion de l'utilisateur ou de sa dernière utilisation d'une session ouverte (une session laissée ouverte dans le navigateur se renouvelle d'elle-même toutes les quelques minutes). Affiche « — » si l'utilisateur ne s'est jamais connecté. |
| **Statut** | Actif ou Désactivé |
| **Actions** | Modifier, activer/désactiver ou supprimer l'utilisateur |

#### Barre latérale de filtres

Une barre latérale à deux onglets (**Filtres** et **Colonnes**) se trouve à gauche de la grille :

- **Recherche** — correspondance partielle sur le nom et l'e-mail.
- **Rôle** — puces à sélection multiple avec la couleur du rôle, pour pouvoir cibler par exemple « tous les membres + visualiseurs ».
- **Statut** — Actif / Désactivé.
- **Méthode d'authentification** — Local / SSO / SSO + Mot de passe / Configuration en attente.
- **Configuration de mot de passe en attente uniquement** — bascule rapide pour trouver les utilisateurs invités qui n'ont pas encore terminé leur onboarding.
- Onglet **Colonnes** — afficher/masquer les colonnes individuelles.

L'état des filtres, les colonnes visibles, la largeur des colonnes, la largeur de la barre latérale et son état réduit sont persistés **par utilisateur** dans `localStorage` sous la clé `turboea_usersAdmin` — ils survivent aux déconnexions et aux rechargements de page. **Réinitialiser** → **Réinitialiser les largeurs** dans l'onglet **Colonnes** ramène chaque colonne à sa largeur par défaut, et une cellule dont le texte est tronqué l'affiche en entier au survol.

#### Créer un utilisateur

1. Cliquez sur le bouton **Créer un utilisateur** (en haut à droite). L'envoi d'un e-mail d'invitation n'est qu'une option du dialogue — l'action principale est la création du compte.
2. Remplissez le formulaire :
   - **Nom d'affichage** (obligatoire) : Le nom complet de l'utilisateur
   - **E-mail** (obligatoire) : L'adresse e-mail qu'il utilisera pour se connecter
   - **Mot de passe** (optionnel) : Laissez vide pour que l'utilisateur choisisse son propre mot de passe à la première connexion. Si le SSO est activé, un utilisateur sans mot de passe peut se connecter via son fournisseur SSO à la place
   - **Rôle** : Sélectionnez le rôle à attribuer (Admin, Membre, Lecteur, ou tout rôle personnalisé). Le rôle marqué **Par défaut** dans l'onglet **Rôles** est présélectionné.
   - **Envoyer un e-mail d'invitation** : Cochez cette case pour envoyer une notification par e-mail à l'utilisateur avec les instructions de connexion
3. Cliquez sur **Créer un utilisateur** pour créer le compte.

**Ce qui se passe en arrière-plan :**
- Un compte utilisateur est créé dans le système
- Un enregistrement d'invitation SSO est également créé, de sorte que si l'utilisateur se connecte via SSO, il reçoit automatiquement le rôle pré-attribué
- Si aucun mot de passe n'est défini (un compte « En attente de configuration »), un lien de définition du mot de passe à usage unique est généré. Il est valable **7 jours**. Lorsque vous cochez **Envoyer un e-mail d'invitation**, il est envoyé sous forme de lien de définition du mot de passe ; sinon l'utilisateur définit son mot de passe à la première connexion via l'option **Mot de passe oublié ?** de la page de connexion — ce qui fonctionne même s'il n'a jamais eu de mot de passe

**Durée de validité d'un lien d'invitation :** sept jours. Il cesse de fonctionner plus tôt lorsque l'adresse e-mail du compte est modifiée, ou lorsque le compte passe en SSO, est désactivé ou dépasse sa date de fin d'accès. Renvoyer l'invitation depuis la ligne de l'utilisateur, ou utiliser **Mot de passe oublié ?** sur la page de connexion, crée un nouveau lien et met fin au précédent. **Mot de passe oublié ?** n'envoie rien à un compte SSO, qui n'a pas de mot de passe à réinitialiser.

#### Modifier un utilisateur

Cliquez sur l'**icône de modification** sur n'importe quelle ligne d'utilisateur pour ouvrir le dialogue de modification. Vous pouvez modifier :

- **Nom d'affichage** et **E-mail**
- **Méthode d'authentification** (visible uniquement lorsque le SSO est activé) : Basculer entre « Local » et « SSO ». Cela permet aux administrateurs de convertir un compte local existant en SSO, ou inversement. Lors du passage à SSO, le compte sera automatiquement lié lorsque l'utilisateur se connectera ensuite via son fournisseur SSO
- **Mot de passe** (uniquement pour les utilisateurs locaux) : Définir un nouveau mot de passe. Laissez vide pour conserver le mot de passe actuel. Un nouveau mot de passe déconnecte l'utilisateur partout, tout comme un changement de méthode d'authentification (voir [Durée d'une session](operations.md#how-long-a-session-lasts))
- **Rôle** : Modifier le rôle au niveau de l'application de l'utilisateur

!!! note "Vous ne pouvez ni vous rétrograder ni vous désactiver"
    Sur votre propre ligne, la liste **Rôle** et le bouton **Désactiver** sont désactivés, et l'API refuse également les deux modifications. Un administrateur qui abandonne son propre rôle perd les écrans d'administration du même clic, et seul un autre administrateur peut les lui rendre. Pour passer la main, demandez à un second administrateur de changer votre rôle. Si plus personne ne peut se connecter en tant qu'administrateur, suivez [Récupérer l'accès administrateur](operations.md#recovering-administrator-access).

#### Lier un compte local existant au SSO

Si un utilisateur possède déjà un compte local et que votre organisation active le SSO, l'utilisateur verra l'erreur « Un compte local avec cet e-mail existe déjà » lorsqu'il tentera de se connecter via SSO. Pour résoudre ce problème :

1. Allez dans **Admin > Utilisateurs**
2. Cliquez sur l'**icône de modification** à côté de l'utilisateur
3. Changez la **Méthode d'authentification** de « Local » à « SSO »
4. Cliquez sur **Sauvegarder les modifications**
5. L'utilisateur peut maintenant se connecter via SSO. Son compte sera automatiquement lié lors de la première connexion SSO

Un compte déjà lié à une autre identité chez le fournisseur est également refusé. Voir [Les comptes sont liés à une seule identité](sso.md#sso-account-link) pour savoir comment réinitialiser le lien.

#### Opérations en masse

Cochez les cases en début de ligne pour sélectionner plusieurs utilisateurs. Une barre d'outils s'affiche au-dessus du tableau avec les actions suivantes :

- **Changer de rôle** — appliquer un rôle unique à tous les utilisateurs sélectionnés
- **Activer** / **Désactiver** — basculer `is_active` pour la sélection
- **Supprimer** — supprimer définitivement les utilisateurs sélectionnés (seuls les utilisateurs désactivés sont supprimés ; les utilisateurs actifs présents dans la sélection sont ignorés avec un message explicatif)

Le garde-fou « dernier administrateur » s'applique : un changement de rôle en masse qui laisserait zéro administrateur actif est refusé. Il en va de même pour la désactivation ou la suppression du dernier administrateur. Pour la même raison, votre propre compte est ignoré par les changements de rôle et les désactivations en masse.

Supprimer un utilisateur, seul ou en masse, le retire aussi de chaque fiche sur laquelle il occupe un rôle de partie prenante. Chaque retrait est consigné dans l'onglet **Historique** de la fiche concernée, et le score de qualité des données de la fiche est recalculé immédiatement — une fiche dont le seul titulaire d'un [rôle de partie prenante obligatoire](metamodel.md#required-stakeholder-roles) a été supprimé manque alors de ce rôle.

#### Importer des utilisateurs depuis un tableur

1. Cliquez sur le bouton **Importer** (en haut à droite). L'assistant s'ouvre avec une zone glisser-déposer pour les fichiers `.xlsx`.
2. Déposez ou choisissez un fichier Excel. Les colonnes attendues sont :

   | Colonne | Obligatoire | Description |
   |---------|-------------|-------------|
   | `email` | Oui | Sert d'identité de l'utilisateur (insensible à la casse). |
   | `display_name` | Oui | Le nom complet affiché dans l'application. |
   | `role` | Non | Clé de rôle (ex. `admin`, `member`, `viewer`). Par défaut `viewer` si vide. |
   | `password` | Non | Comptes locaux uniquement. Laissez vide pour permettre aux invités de définir leur mot de passe via le lien d'invitation. |
   | `locale` | Non | Langue de l'interface (ex. `en`, `de`, `fr`). |
   | `is_active` | Non | `TRUE` / `FALSE` — remplace l'indicateur actif pour les utilisateurs existants. |

3. L'assistant valide le fichier et affiche un rapport : lignes à créer, lignes à mettre à jour (avec un comparatif champ par champ), erreurs bloquant l'import et avertissements non bloquants.
4. Si de nouvelles lignes sont présentes, activez **Envoyer des e-mails d'invitation aux nouveaux utilisateurs**. Lorsqu'elle est activée, chaque nouvel utilisateur reçoit un e-mail d'invitation avec un lien de connexion ou de définition de mot de passe.
5. Cliquez sur **Importer** pour appliquer. Une barre de progression affiche le statut ligne par ligne ; l'écran final liste les créations, mises à jour et échecs.

La façon la plus rapide de démarrer est de cliquer d'abord sur **Exporter**, de modifier le fichier `.xlsx` obtenu, puis de réimporter le même fichier — l'assistant détectera les e-mails existants comme des mises à jour plutôt que des créations.

#### Exporter la liste des utilisateurs

Cliquez sur le bouton **Exporter** (en haut à droite) pour télécharger la liste filtrée des utilisateurs au format Excel (`users_export_YYYY-MM-DD_HHMM.xlsx`). L'export respecte les filtres et termes de recherche définis dans la barre latérale, ce qui permet de restreindre l'export à un sous-ensemble (par ex. uniquement les utilisateurs invités, ou un seul rôle).

#### Invitations en attente

Sous le tableau des utilisateurs, une section **Invitations en attente** affiche toutes les invitations qui n'ont pas encore été acceptées. Chaque invitation montre l'e-mail, le rôle pré-attribué et la date d'invitation. Vous pouvez revoquer une invitation en cliquant sur l'icône de suppression.

#### Rôles

![Gestion des rôles et des permissions](../assets/img/fr/39_admin_roles.png)

L'onglet **Rôles** permet de gérer les rôles au niveau de l'application. Chaque rôle définit un ensemble de permissions qui contrôlent ce que les utilisateurs avec ce rôle peuvent faire. Rôles par défaut :

| Rôle | Description |
|------|-------------|
| **Admin** | Accès complet à toutes les fonctionnalités et à l'administration |
| **Admin BPM** | Toutes les permissions BPM plus l'accès à l'inventaire, sans paramètres d'administration |
| **Membre** | Créer, modifier et gérer les fiches, relations et commentaires. Pas d'accès administrateur |
| **Lecteur** | Accès en lecture seule dans tous les domaines |

Des rôles personnalisés peuvent être créés avec un contrôle granulaire des permissions sur l'inventaire, les relations, les parties prenantes, les commentaires, les documents, les diagrammes, le BPM, les rapports, et plus encore.

Un rôle peut être marqué comme rôle **par défaut**. Tout nouveau compte démarre avec lui : les utilisateurs qui s'inscrivent ou se connectent pour la première fois via SSO, ceux invités depuis l'onglet **Parties prenantes** d'une fiche, et le rôle présélectionné dans la boîte de dialogue **Créer un utilisateur**. Un rôle disposant de tous les droits d'administration ne peut pas être le rôle par défaut.

**Commenter les décisions d'architecture** (`adr.comment`) et **Commenter les documents SoAW** (`soaw.comment`) permettent à un rôle de publier, répondre, résoudre et rouvrir des fils dans la discussion d'une décision ou d'un Statement of Architecture Work. Les deux sont activées pour les rôles Admin, BPM Admin et Membre, et désactivées pour Lecteur ; lors d'une mise à niveau, chaque rôle existant qui pouvait déjà modifier ou signer ces documents les a reçues. Les signataires d'un document peuvent toujours le commenter, quel que soit leur rôle. Voir [Discussion](../guide/grc.md#decision-discussion).

Certaines autorisations fonctionnent ensemble, car le changement qu'elles permettent détermine qui peut se connecter, ce qu'un rôle peut faire ou ce que dit une fiche :

- **Paramètres** (`admin.settings`) : l'envoi du courrier (tout sauf l'adresse d'expéditeur), le fournisseur d'identité et l'auto-inscription exigent aussi **Gérer les utilisateurs** (`admin.users`).
- **Import d'espace de travail** (`admin.import_workspace`) : les rôles ne sont importés qu'avec `admin.roles`, les autorisations sur les types de fiches et les rôles de parties prenantes qu'avec `admin.metamodel`, et les nouveaux utilisateurs qu'avec `admin.users` ; les affectations de parties prenantes et les portails web exigent aussi leurs propres autorisations. Voir [Transfert d'espace de travail](workspace-transfer.md#permissions).
- **Enquêtes** (`surveys.manage`) : appliquer une réponse exige aussi le droit d'effectuer ce changement sur la fiche.
- **PPM** (`ppm.view`, `ppm.manage`) : le budget et les coûts d'un projet exigent aussi le droit de voir les coûts de sa fiche (`costs.view`, ou un rôle de partie prenante qui les affiche).
- **Tâches des autres utilisateurs** (`admin.todos`) : nécessaire pour lister les tâches de tout le monde, dans l'application comme via l'API.

**Voir en tant que rôle…** dans le menu utilisateur (`admin.impersonate`) montre l'application telle qu'un autre rôle la voit. Un utilisateur disposant d'un accès administratif complet peut choisir n'importe quel rôle sauf Admin ; les autres seulement un rôle qui ne détient aucune autorisation absente de leur propre rôle. La vue prend fin dès que le rôle de l'utilisateur change ou perd l'autorisation.

La permission **Gérer les tableaux de bord de la page d’accueil** (`admin.dashboards`, accordée par défaut au rôle Admin) permet à un rôle de personnaliser la page d’accueil : modifier les widgets et la disposition de chaque tableau de bord, créer, dupliquer, masquer, réordonner, réinitialiser et supprimer des tableaux de bord, et choisir quels rôles voient chacun d’eux. Voir un tableau de bord ne demande aucune permission particulière — chaque widget qu’il contient exige toujours la sienne (par exemple `reports.ea_dashboard` pour les graphiques de la vue d’ensemble). Voir [Personnaliser les tableaux de bord](../guide/dashboard.md#customizing-dashboards).

Les autorisations s'appliquent à la barre d'adresse comme au menu. Une page qu'un rôle ne peut pas ouvrir affiche la mention **Accès refusé** avec un lien vers le tableau de bord, qu'elle soit atteinte depuis la navigation, un favori ou un lien partagé — masquer une entrée de menu et bloquer la page sont donc toujours la même décision.

Les autorisations d'un rôle s'appliquent par défaut à tous les types de fiches. Un administrateur peut les restreindre par type de fiche — autoriser ou refuser **Voir**, **Créer**, **Modifier**, **Archiver** et **Supprimer** — dans l'onglet **Autorisations** du type de fiche dans le [Métamodèle](metamodel.md#permissions). C'est ainsi que l'on permet à tout le monde de créer des applications tout en réservant les organisations et les initiatives à une équipe centrale. Refuser **Voir** va plus loin : les fiches de ce type disparaissent partout pour le rôle, à l'exception de celles sur lesquelles ses utilisateurs détiennent un rôle de partie prenante (voir [Masquer un type de fiche à un rôle](metamodel.md#hiding-a-card-type-from-a-role)).

#### Désactiver un utilisateur

Cliquez sur l'**icône de bascule** dans la colonne Actions pour activer ou désactiver un utilisateur. Les utilisateurs désactivés :

- Ne peuvent pas se connecter et sont déconnectés sur-le-champ, outils d'IA compris
- Conservent leurs données (fiches, commentaires, historique) à des fins d'audit
- Peuvent être réactivés à tout moment

#### Verrouillage de compte

Cinq échecs de connexion par mot de passe consécutifs verrouillent un compte local pendant **15 minutes** ; jusque-là, même le bon mot de passe est refusé. Le verrouillage se lève de lui-même au bout des 15 minutes, et une connexion réussie remet le compteur à zéro.

Tant qu'un compte est verrouillé, sa ligne dans le tableau des utilisateurs affiche une puce **Verrouillé** — survolez-la pour voir quand le verrouillage prend fin — et la colonne Actions propose **Déverrouiller**. Déverrouiller lève le verrouillage et remet le compteur d'échecs à zéro immédiatement, afin que l'utilisateur puisse se connecter tout de suite. Chaque verrouillage est enregistré dans le [journal d'audit](audit-log.md) sous `auth.login.locked`, et chaque déverrouillage sous `admin.user.unlocked`.
