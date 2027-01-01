# Spec Delta

## ADDED Requirements

### Requirement: Backoffice réservé

Le backoffice MUST n'ouvrir ses écrans qu'à un compte administrateur, connecté avec son mot de passe de Tambouille. Il
MUST NOT charger d'outil de mesure d'audience ni être indexé.

#### Scenario: Administrateur
- **WHEN** `nota2k`, administrateur, se connecte au backoffice
- **THEN** l'accueil montre les statistiques

#### Scenario: Compte ordinaire
- **WHEN** un compte sans le droit se connecte avec de bons identifiants
- **THEN** le backoffice le refuse en le disant, et ne garde aucune session

#### Scenario: Droit retiré
- **WHEN** le droit est retiré pendant la visite
- **THEN** l'action suivante ramène à l'écran de connexion

#### Scenario: Refus ordinaire
- **WHEN** l'API refuse une action pour une autre raison que le droit
- **THEN** l'écran dit pourquoi, et la session reste ouverte

### Requirement: Retrouver un compte

Un administrateur MUST pouvoir lister les comptes et les chercher par nom d'utilisateur, nom affiché ou adresse mail.
Aucune réponse MUST NOT contenir de mot de passe, même haché, ni de jeton.

#### Scenario: Inscription inachevée
- **WHEN** un compte n'a pas encore choisi de nom d'utilisateur
- **THEN** il paraît dans la liste, et se trouve par son adresse mail

### Requirement: Corriger un compte

Un administrateur MUST pouvoir modifier le nom affiché et la bio d'un compte, et retirer sa photo ou sa bannière. Il
MUST NOT pouvoir modifier son nom d'utilisateur, son adresse mail, son mot de passe ni son droit d'administrer.

#### Scenario: Photo retirée
- **WHEN** un administrateur retire la photo d'un compte
- **THEN** le profil ne la montre plus, et son fichier quitte le stockage

#### Scenario: Champ interdit
- **WHEN** la modification contient `isAdmin` ou `email`
- **THEN** l'API répond 400, et rien ne change

### Requirement: Supprimer un compte

Un administrateur MUST pouvoir supprimer un compte ordinaire, après avoir retapé son nom. Ses mix, ses playlists, ses
commentaires et ses fichiers MUST partir avec lui. Un compte administrateur MUST NOT pouvoir être supprimé par cette voie.

#### Scenario: Compte ordinaire
- **WHEN** un administrateur supprime un compte qui a trois mix
- **THEN** le profil et les trois mix répondent 404, et leurs fichiers quittent le stockage

#### Scenario: Compte administrateur
- **WHEN** un administrateur demande la suppression de son compte ou de celui d'un autre administrateur
- **THEN** l'API répond 403, et rien n'est supprimé

#### Scenario: Compte dont un mix est en fournée
- **WHEN** un mix du compte à supprimer figure dans une fournée
- **THEN** la confirmation donne le numéro de cette fournée

#### Scenario: Session d'un compte supprimé
- **WHEN** la personne supprimée agit encore avec son ancienne session
- **THEN** l'API répond 401, et le site la déconnecte

### Requirement: Corriger un mix

Un administrateur MUST pouvoir modifier le mix de tout compte, avec les champs et les règles de son titulaire. Le mix
MUST garder son titulaire et son adresse.

#### Scenario: Titre corrigé
- **WHEN** un administrateur change le titre d'un mix de `pierrot`
- **THEN** le site montre le nouveau titre, à la même adresse, et toujours chez `pierrot`

#### Scenario: Compte ordinaire
- **WHEN** un compte sans le droit tente de modifier le mix d'un autre
- **THEN** l'API refuse, par les routes du site comme par celles d'administration

### Requirement: Supprimer un mix

Un administrateur MUST pouvoir supprimer le mix de tout compte, après confirmation. Les effets MUST être ceux d'une
suppression par le titulaire.

#### Scenario: Mix venu du forum
- **WHEN** un administrateur supprime un mix arrivé par synchronisation, puis celle-ci repasse
- **THEN** le mix ne revient pas

#### Scenario: Mix cité par une fournée
- **WHEN** le mix à supprimer figure dans une fournée
- **THEN** la confirmation donne le numéro de cette fournée

### Requirement: Garder une trace des suppressions

Chaque suppression faite par le backoffice MUST laisser une ligne au journal du serveur, avec l'administrateur, la
nature, l'identifiant et le titulaire. Elle MUST NOT contenir d'adresse mail.

#### Scenario: Retrouver l'auteur
- **WHEN** `nota2k` supprime un mix de `pierrot`
- **THEN** le journal le dit, avec la date

## MODIFIED Requirements

### Requirement: Accès réservé

Toute route d'administration MUST refuser un appel sans session, ou venant d'un compte sans le droit
d'administrer. Ce droit MUST être vérifié à chaque appel.

#### Scenario: Visiteur sans session
- **WHEN** un visiteur appelle une route d'administration sans session
- **THEN** l'API répond 401

#### Scenario: Compte ordinaire
- **WHEN** un compte sans le droit appelle une route d'administration
- **THEN** l'API répond 403, le site public lui montre la page introuvable, et le backoffice un refus

#### Scenario: Droit retiré
- **WHEN** le droit d'un compte est retiré pendant sa session
- **THEN** son appel suivant est refusé
