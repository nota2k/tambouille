# 3. Contexte et périmètre

Vue du modèle : `context`. Pour la voir, suivre la [section 5](05-building-block-view.md#voir-le-modèle).

## Qui parle à Tambouille

| Voisin | Échange |
| --- | --- |
| Visiteur ou membre | Utilise le site dans un navigateur |
| Client de podcast | Lit les quatre flux RSS de l'API |
| Robot d'aperçu (Facebook, Discord, Slack…) | Demande une page au site, qui le redirige vers `/api/preview` |
| n8n | Surveille le flux du forum et appelle `/api/webhooks/musiques-incongrues` |

## À qui Tambouille parle

| Voisin | Échange |
| --- | --- |
| Cloudflare R2 | L'API y dépose l'audio et les images, le navigateur les y lit directement |
| Sources audio | L'API lit leurs pages, leurs API ou leurs flux ; le site joue Mixcloud et SoundCloud par leurs widgets |
| Forum Musiques Incongrues | L'API lit les discussions et les profils par l'API publique de Flarum |
| Keycloak et Google | Le navigateur y ouvre la connexion, l'API vérifie les jetons |
| Relais SMTP | L'API envoie les courriels, dont le lien de mot de passe oublié |

## Hors périmètre

Tambouille ne convertit pas l'audio et ne le diffuse pas lui-même : R2 ou la source répond au
navigateur.
