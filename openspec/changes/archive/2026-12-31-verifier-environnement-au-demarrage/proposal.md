---
summary: >-
  L'API refuse de démarrer sans base ou avec le secret public de l'exemple. Le déploiement fait
  le même contrôle avant de remplacer la version en ligne.
---

Issue served: nota2k/tambouille#73

## Why

L'API ne vérifie aucune variable au démarrage. `backend/.env.example` donne à `JWT_SECRET` une
valeur publique. Un déploiement parti avec elle laisserait n'importe qui signer une session au
nom d'un membre, sans alerte.

## What Changes

- L'API refuse de démarrer si `DATABASE_URL` ou `JWT_SECRET` manque, si `JWT_SECRET` garde la
  valeur d'exemple, ou si `PORT` n'est pas un port.
- Le déploiement passe le `.env` du serveur au même contrôle, avant les migrations. S'il est
  refusé, l'ancienne version reste en ligne.
- En local aussi, il faut désormais générer son propre `JWT_SECRET`.

## Capabilities

### New Capabilities
- `demarrage-de-l-api`: ce qui empêche l'API de démarrer, et ce qui ne le doit pas.

### Modified Capabilities

_Aucune._

## Impact

- **Backend** : `main.ts`, un contrôle partagé et un script qui le lance seul.
- **Déploiement** : une étape de plus dans `deploy/plesk-deploy.sh`.
- **Dépendances et base** : aucun changement.
