## Purpose

Permet à deux personnes de confiance de supprimer ce qui n'a pas sa place sur le site, et de voir ce
qui y tombe en panne.

## ADDED Requirements

### Requirement: Donner et retirer le rôle

Le rôle d'administrateur MUST se donner et se retirer par une commande sur le serveur. Le site MUST NOT
offrir de moyen de le donner. Un retrait MUST prendre effet aussitôt, même dans une session ouverte.

#### Scenario: Rôle donné
- **WHEN** la commande donne le rôle à `nelly`, déjà connectée
- **THEN** ses gestes d'administration sont acceptés sans nouvelle connexion

#### Scenario: Rôle retiré
- **WHEN** la commande retire le rôle à `nelly`, toujours connectée
- **THEN** sa prochaine suppression du contenu d'un autre compte est refusée

#### Scenario: Compte inconnu
- **WHEN** la commande reçoit un nom qui n'est celui d'aucun compte
- **THEN** elle échoue en le disant, et aucun rôle ne change

### Requirement: Supprimer le contenu d'un autre compte

Un administrateur MUST pouvoir supprimer un mix, une playlist ou un commentaire de tout compte qui
n'est pas administrateur, depuis la page où il paraît et après confirmation. La suppression MUST être
définitive et avoir les mêmes effets que celle du titulaire.

#### Scenario: Mix de spam
- **WHEN** un administrateur supprime le mix de `spammeur` et confirme
- **THEN** la page du mix répond 404, et ses fichiers quittent le stockage

#### Scenario: Mix venu du forum ou d'une source
- **WHEN** un administrateur supprime un mix arrivé par synchronisation, puis celle-ci repasse
- **THEN** le mix ne revient pas

#### Scenario: Compte ordinaire
- **WHEN** `pierrot`, qui n'est pas administrateur, tente de supprimer un mix de `nelly`
- **THEN** le système refuse, et aucun bouton ne le lui proposait

### Requirement: Supprimer le compte d'un autre

Un administrateur MUST pouvoir supprimer, depuis son profil, un compte qui n'est pas administrateur.
Il MUST devoir retaper le nom du compte. Le profil, les mix, les playlists et les commentaires du compte
MUST disparaître avec lui.

#### Scenario: Dix mix de spam
- **WHEN** un administrateur supprime le compte `spammeur`, qui a publié dix mix
- **THEN** le profil et les dix mix répondent 404, et les dix mix quittent les playlists des autres

#### Scenario: Nom mal retapé
- **WHEN** le nom retapé n'est pas celui du compte
- **THEN** la suppression ne peut pas être lancée

### Requirement: Effacer les fichiers d'un compte supprimé

La suppression d'un compte, par son titulaire ou par un administrateur, MUST effacer du stockage
l'audio et les images que ce compte y avait déposés. Un effacement en échec MUST NOT annuler la
suppression du compte.

#### Scenario: Compte supprimé par son titulaire
- **WHEN** `pierrot` supprime son compte, avec trois mix déposés et une photo de profil
- **THEN** les trois fichiers audio, leurs pochettes et la photo quittent le stockage

#### Scenario: Audio hébergé ailleurs
- **WHEN** le compte supprimé avait un mix lu depuis Mixcloud
- **THEN** rien n'est demandé à Mixcloud

### Requirement: Ne rien modifier

Le rôle d'administrateur MUST NOT permettre de modifier un mix, une playlist, un commentaire ou un
profil d'un autre compte.

#### Scenario: Titre à corriger
- **WHEN** un administrateur tente de changer le titre d'un mix de `pierrot`
- **THEN** le système refuse et le mix est inchangé

### Requirement: Protéger les administrateurs

Un administrateur MUST NOT pouvoir supprimer, par son rôle, le compte ou un contenu d'un autre
administrateur. Il MUST garder les droits de tout titulaire sur ses propres mix.

#### Scenario: Mix de l'autre administrateur
- **WHEN** `tristan` ouvre un mix de `nelly`, administratrice elle aussi
- **THEN** aucun bouton de suppression n'apparaît, et le serveur refuse une demande directe

#### Scenario: Commentaire sur son propre mix
- **WHEN** `nelly` a commenté un mix de `tristan`, et que `tristan` supprime ce commentaire
- **THEN** la suppression est acceptée, parce que le mix est le sien

### Requirement: Garder une trace

Chaque suppression faite au titre du rôle MUST laisser une ligne dans le journal du serveur : la date,
l'administrateur, la nature, l'identifiant et le titulaire de ce qui est supprimé. La ligne MUST NOT
contenir d'adresse de courriel. Le système MUST NOT prévenir la personne concernée.

#### Scenario: Retrouver l'auteur d'une suppression
- **WHEN** `nelly` supprime une playlist de `spammeur`
- **THEN** le journal dit que `nelly` a supprimé cette playlist de `spammeur`, et quand

#### Scenario: Suppression ordinaire
- **WHEN** un administrateur supprime son propre mix
- **THEN** aucune ligne d'administration n'est écrite

### Requirement: Lister les sources en panne

Les administrateurs, et eux seuls, MUST disposer d'une page qui liste toute source de playlist ou de
veille en panne. Elle MUST donner le site, l'adresse de la source, le compte, l'erreur et la date de la
dernière lecture. Elle MUST NOT permettre d'agir sur une source ni déclencher de lecture.

#### Scenario: Importeur cassé
- **WHEN** les sources de quatre comptes échouent sur le même site
- **THEN** la page les montre ensemble, sous le nom de ce site

#### Scenario: Aucune panne
- **WHEN** toutes les sources se lisent
- **THEN** la page dit que rien n'est en panne

#### Scenario: Visiteur
- **WHEN** un compte ordinaire ou un visiteur ouvre l'adresse de la page
- **THEN** il voit la page « introuvable », et aucune erreur de source

### Requirement: Joindre les administrateurs

Les liens de contact du site MUST mener à une adresse lue par les administrateurs.

#### Scenario: Signaler un contenu
- **WHEN** un visiteur clique sur « Contact »
- **THEN** son message est adressé à `contact@tambouille.pantagruweb.club`
