---
summary: >-
  Un backoffice sur `admin-tambouille.pantagruweb.club`, réservé aux administrateurs : gérer les comptes et les mix, et
  voir les statistiques du site.
---

Issue served: none

## Why

Corriger ou retirer le mix d'un autre compte, ou supprimer un compte, demande aujourd'hui d'écrire dans la
base. Rien ne montre non plus comment le site évolue : combien de comptes, de mix ou d'écoutes.

## Décidé et proposé

Décidé dans la conversation du 1er janvier 2027 :

- un site à part, sur son sous-domaine, construit dans ce dépôt et branché sur l'API actuelle ;
- `nota2k` seul y accède, avec ses identifiants de Tambouille ;
- on y modifie et on y supprime des comptes et des mix ;
- son accueil montre les statistiques de Tambouille.

Proposé, à valider :

| # | Proposition |
|---|---|
| P1 | Connexion par mot de passe seulement : `nota2k` doit en avoir un. Google et la carte de membre demanderaient de déclarer la nouvelle adresse chez eux |
| P2 | D'un compte, on modifie le nom affiché et la bio, et on retire la photo ou la bannière. Le nom d'utilisateur et l'adresse mail se lisent sans se modifier |
| P3 | D'un mix, on modifie les mêmes champs que son titulaire |
| P4 | Un compte administrateur ne se supprime pas d'ici, le sien compris |
| P5 | Les suppressions sont définitives. Il n'y a pas de suspension |
| P6 | Les fournées restent dans les réglages du site. Le backoffice y renvoie par un lien |
| P7 | Les écoutes sont montrées en total. Aucun historique ne commence à être enregistré |

## À accorder avant de coder

La proposition `administrer-le-site` (nota2k/tambouille#120), de Tristan Rivoallan, est ouverte et dit le
contraire sur trois points : aucun backoffice, deux administrateurs, et aucun droit de modifier le contenu d'un
autre. Les deux créent une capacité `administration`. L'une doit céder ou s'adapter.

Ses autres sujets ne sont pas repris ici : playlists, commentaires, sources en panne, adresse de contact.

## What Changes

- Un second site, `frontend/dist-admin`, se construit et se déploie avec chaque version.
- L'API gagne des routes d'administration pour les comptes, les mix et les statistiques.
- L'API accepte les appels du sous-domaine.

## Capabilities

### New Capabilities

- `statistiques`: montrer aux administrateurs l'état du site et son évolution.

### Modified Capabilities

- `administration`: le backoffice, et la gestion des comptes et des mix.

## Impact

- **Base** : aucune migration.
- **Backend** : trois contrôleurs sous `/api/admin`, et une variable `ADMIN_URL`.
- **Documentation** : README, `.env.example`, pages d'architecture et la définition d'« administrateur » du glossaire.
- **Frontend** : une seconde entrée de construction, et un formulaire de mix partagé avec le site.
- **Livraison** : `ci.yml`, `deploy/` et leurs tests.
- **Hors du dépôt** : l'entrée DNS, le certificat, les droits du dossier et `ADMIN_URL` sur le serveur.
