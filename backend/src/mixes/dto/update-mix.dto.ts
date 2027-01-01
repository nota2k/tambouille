import { z } from 'zod';
import { adresseHttps, zodDto } from '../../common/zod-dto';
import { MIX_LIMITS } from '../mix-limits';
import { sourceRefLisible, SOURCE_REF_INVALIDE } from './source-ref.constraint';

export class UpdateMixDto extends zodDto(
  z
    .strictObject({
      title: z.string().min(1).max(MIX_LIMITS.title).optional(),
      description: z.string().max(MIX_LIMITS.description).optional(),
      /**
       * Le nom de l'artiste. Purement affiché — jamais rendu dans un `href` ni
       * passé à un `fetch` —, donc échappé par Vue et sans garde de protocole,
       * contrairement à `sourceRef`.
       */
      artist: z.string().max(MIX_LIMITS.artist).optional(),
      /** Comma-separated list of tags, e.g. "house,deep-house,live" */
      tags: z.string().max(MIX_LIMITS.tags).optional(),
      /** JSON-encoded array of { artist, title, timecodeSec }. Replaces the entire tracklist when present. */
      tracklist: z.string().optional(),
      /**
       * Which player engine the audio needs: 'mixcloud', 'remote' or
       * 'soundcloud'. Paired with `sourceRef`; `MixesService` refuses one without
       * the other.
       */
      sourceType: z.enum(['mixcloud', 'remote', 'soundcloud']).optional(),
      /**
       * What `sourceType` lets us interpret: a cloudcast key, or an https URL to a
       * directly playable audio file.
       *
       * A cloudcast key is later interpolated into a Mixcloud URL, so it must
       * satisfy the relay's own guard — the pattern is imported, never restated.
       * A remote URL is never fetched by the server, but it is served to every
       * visitor's browser, so it is held to https and to a public address.
       *
       * An empty string is deliberately let through instead of being rejected
       * here, so the service can name the real problem — no audio source at all —
       * rather than answering a blank field with a regex.
       */
      sourceRef: z.string().max(MIX_LIMITS.url).optional(),
      /**
       * La page où la source publie ce mix. Comme `artist`, le champ vide vaut
       * effacement — `EditMixView` envoie ce qu'il affiche, y compris rien.
       *
       * Rendue telle quelle dans un `:href` par `MixDetailView`, d'où https exigé.
       * La validation ne s'applique qu'à une valeur non vide, sans quoi effacer la
       * page se ferait refuser par un contrôle d'adresse.
       */
      sourcePageUrl: z
        .literal('')
        .or(adresseHttps.max(MIX_LIMITS.url))
        .optional(),
      /**
       * Une pochette à télécharger, quand « Récupérer depuis la source » en a
       * trouvé une. Comme à la création : le serveur la récupère et la stocke, et
       * un fichier envoyé dans la même requête l'emporte.
       */
      coverSourceUrl: z.string().max(MIX_LIMITS.url).optional(),
    })
    .refine(sourceRefLisible, SOURCE_REF_INVALIDE),
) {}
