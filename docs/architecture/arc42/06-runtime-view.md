# 6. Vue d'exécution

## Écouter un mix hébergé en fichier

```mermaid
sequenceDiagram
  participant N as Client de podcast
  participant A as API
  participant S as R2 ou source distante
  N->>A: GET /api/mixes/:id/audio
  A-->>N: 302 vers le fichier
  N->>S: GET, avec Range
  S-->>N: Audio
```

L'adresse de l'API reste la même si l'hébergement change. Les flux RSS s'appuient dessus.

## Importer depuis un lien

```mermaid
sequenceDiagram
  participant M as Membre
  participant A as API
  participant S as Source
  M->>A: Une adresse
  A->>S: Lecture par l'importeur qui reconnaît l'adresse
  S-->>A: Titre, tracklist, pochette, durée
  alt La page contient plusieurs mixs
    A-->>M: Liste à choisir
    M->>A: Le mix choisi
  end
  A-->>M: Formulaire prérempli
  M->>A: Validation
  A->>A: Enregistrement
```

## Synchroniser le forum Musiques Incongrues

```mermaid
sequenceDiagram
  participant N as n8n
  participant A as API
  participant F as Forum
  participant B as Base
  N->>A: POST du webhook, avec le secret
  A->>F: Discussions récentes
  A->>B: Comptes vérifiés
  loop Chaque compte qui a posté
    A->>F: Ses discussions
    A->>B: Crée les mixs absents
  end
```

Si n8n se tait, une visite relance la synchronisation quand la dernière date de plus d'une heure.

## Déployer

Le déroulé complet est dans [`backend/README.md`](../../../backend/README.md#comment-une-version-arrive-en-production).
