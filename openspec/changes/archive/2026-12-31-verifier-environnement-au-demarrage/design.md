## Context

Une fusion sur `main` part en production. Le `.env` du serveur n'est ni versionné ni lisible
depuis la CI : un contrôle trop strict ne se découvrirait qu'une fois l'API arrêtée.

## Goals / Non-Goals

**Goals:** ne jamais servir avec un secret public, et ne jamais couper le site pour le dire.

**Non-Goals:** contrôler SMTP, Keycloak et `R2_PUBLIC_URL`, lus au premier usage. Les variables
R2 d'envoi sont déjà exigées par `upload.utils.ts`.

## Decisions

**Le contrôle est appelé dans `main.ts`**, et non par l'option `validate` de `ConfigModule`. Avec
elle, `ConfigService` lit une copie figée des variables. Le test `mail-boot`, qui change
`SMTP_PORT` après l'import, passerait alors sans rien vérifier.

**Le déploiement lance le contrôle de la version qui arrive**, avant les migrations. Une copie en
bash des mêmes règles finirait par en différer.

**Le message nomme les variables, jamais leur valeur.** Il finit dans le journal public de la CI.

## Risks / Trade-offs

- Une variable posée dans l'interface de Plesk, et absente du `.env`, serait jugée manquante par
  le déploiement. Il s'arrêterait à tort, sans toucher au site. La copier dans le `.env` suffit.
