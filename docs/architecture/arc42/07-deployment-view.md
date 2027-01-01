# 7. Vue de déploiement

Vue du modèle : `production`. Pour la voir, suivre la [section 5](05-building-block-view.md#voir-le-modèle).

| Où | Ce qui tourne |
| --- | --- |
| Navigateur | Le site, chargé depuis `httpdocs/` |
| Serveur Plesk, Apache | Les fichiers du site et `.htaccess`, qui redirige les robots d'aperçu |
| Serveur Plesk, sous-domaine `admin` | Les fichiers du backoffice et leur `.htaccess` |
| Serveur Plesk, Passenger | L'API, avec Node 22 |
| Serveur Plesk, PostgreSQL | La base |
| Cloudflare R2 | L'audio et les images |

Une version se déploie quand sa proposition est fusionnée, une fois les contrôles `backend`,
`frontend` et `e2e` verts. Les migrations passent avant le code : si elles échouent, l'ancien code
reste en ligne. Une fournée se publie en base, sans déploiement.

La procédure, les secrets et les règles de sûreté sont dans
[`backend/README.md`](../../../backend/README.md).

## En développement

`docker compose up -d` lance PostgreSQL et Mailpit, qui retient les courriels. L'API et le site
tournent avec Node, sans conteneur.
