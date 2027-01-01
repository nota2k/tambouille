# 10. Exigences de qualité

| Exigence | Comment on la vérifie |
| --- | --- |
| Un déploiement raté laisse l'ancienne version en ligne | `deploy/plesk-deploy.test.sh`, lancé par la CI |
| Une panne SMTP n'empêche pas l'API de démarrer | `backend/test/mail-boot.e2e-spec.ts` |
| Une fournée incomplète ne se publie pas | `backend/src/fournees/fournee-rules.spec.ts` et `backend/test/fournees.e2e-spec.ts` |
| L'API ne lit pas une adresse interne | `backend/src/common/safe-fetch.spec.ts` |
| 90 % des lignes sont testées | Cible d'[ADR-0007](../../adr/ontrack-engineering/ADR-0007-tests.md), pas encore atteinte ni imposée |

Il n'y a pas d'objectif chiffré de temps de réponse ni de disponibilité.
