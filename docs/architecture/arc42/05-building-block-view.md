# 5. Vue des blocs

La structure est décrite par le modèle LikeC4 de [`docs/architecture/model/`](../model/). Cette
page dit ce que le modèle ne montre pas.

## Voir le modèle

GitHub n'affiche pas les vues. En local, à la racine du dépôt :

```bash
npx likec4@1.62.0 start docs/architecture/model
```

| Vue | Ce qu'elle montre |
| --- | --- |
| `context` | Tambouille et ses voisins |
| `containers` | Le site, l'API et la base |
| `modules` | Les modules de l'API et leurs imports |
| `production` | Ce qui tourne sur le serveur |

## Le site, `frontend/src`

| Dossier | Rôle |
| --- | --- |
| `views/` | Un composant par écran, y compris les lecteurs `/embed` |
| `admin/` | Le backoffice, un second site construit à part dans `dist-admin/` |
| `components/` | Barre de lecture, cartes, boutons |
| `stores/` | L'état partagé : le compte (`auth`) et la lecture (`player`) |
| `api/` | Le client HTTP, qui ajoute le jeton et déconnecte sur une réponse 401 |
| `composables/` | Référencement, défilement, transitions, fournées |
| `utils/` | Logique pure, testée sans navigateur |
| `content/` | L'encart « Écoutez ailleurs », en fichier |

Le site public n'importe rien de `admin/`. L'inverse est permis : le backoffice reprend le
formulaire de mix, le compte (`auth`) et le client HTTP.

## L'API, `backend/src`

Le [README](../../../README.md#structure) décrit chaque module. Dans un module :

- le contrôleur reçoit la requête et vérifie l'accès ;
- le service porte la règle métier et parle à Prisma ;
- les DTO décrivent et valident les entrées.

Deux dossiers servent à tous : `prisma/` donne l'accès à la base, `common/` regroupe les fichiers
R2, les images, les slugs et la lecture protégée d'adresses extérieures.

Le module `admin` porte les routes `/api/admin/*` du backoffice, réservées aux administrateurs. Il
appelle les services de `mixes` et de `users`, pour appliquer les mêmes règles que le site.

**Deux boucles existent**, entre `mixes` et `incongrues`, et entre `mixes` et `playlists`. Lire la
liste des mixs déclenche la synchronisation du forum et la relecture des sources reliées. L'une et
l'autre créent des mixs. Ces modules utilisent `forwardRef`.
