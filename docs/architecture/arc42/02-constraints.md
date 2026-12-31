# 2. Contraintes

| Contrainte | Effet sur l'architecture |
| --- | --- |
| Hébergement Plesk mutualisé | Pas de conteneur : l'API tourne sous Passenger, avec le Node 22 de Plesk |
| Passenger place un intermédiaire devant l'API | `trust proxy` vaut 1 dans `backend/src/main.ts`, sinon tous les visiteurs ont la même adresse |
| Le site est servi en fichiers statiques | Le plan de site et les aperçus de partage viennent de l'API |
| `bcrypt` et `sharp` sont des modules natifs | Les dépendances de l'API s'installent sur le serveur, pas en CI |
| Mixcloud n'expose aucun fichier audio | Ces mixs passent par son widget, et n'ont pas d'`enclosure` dans les flux |
| Le dépôt est public | Aucun secret n'y entre ([ADR-0015](../../adr/ontrack-engineering/ADR-0015-secrets.md)) |

Les conventions de développement sont des ADR : voir la [section 9](09-architecture-decisions.md).
