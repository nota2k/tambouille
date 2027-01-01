import { z } from 'zod';
import { adresseHttps, entier, zodDto } from '../../common/zod-dto';
import { MIX_LIMITS } from '../mix-limits';
import { sourceRefLisible, SOURCE_REF_INVALIDE } from './source-ref.constraint';

export class CreateMixDto extends zodDto(
  z
    .strictObject({
      title: z.string().min(1).max(MIX_LIMITS.title),
      description: z.string().max(MIX_LIMITS.description).optional(),
      /**
       * Le nom de l'artiste. Purement affiché — jamais rendu dans un `href` ni
       * passé à un `fetch` —, donc échappé par Vue et sans garde de protocole,
       * contrairement à `sourceRef`.
       */
      artist: z.string().max(MIX_LIMITS.artist).optional(),
      /** Comma-separated list of tags, e.g. "house,deep-house,live" */
      tags: z.string().max(MIX_LIMITS.tags).optional(),
      /** JSON-encoded array of { artist, title, timecodeSec }, e.g. [{"artist":"Daft Punk","title":"One More Time","timecodeSec":125}] */
      tracklist: z.string().optional(),
      /**
       * Cover to import from Mixcloud's CDN, used only when no cover file was
       * uploaded. The URL is validated server-side before anything is fetched.
       */
      coverSourceUrl: z.string().max(MIX_LIMITS.url).optional(),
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
       * La page où la source publie ce mix, quand l'import a su la rapporter.
       *
       * Elle n'est jamais lue par le serveur, mais `MixDetailView` la rend telle
       * quelle dans un `:href` — et Vue ne filtre pas les hrefs. D'où https exigé,
       * ce qui écarte au passage `javascript:`. Le service refuse une page sans
       * source distante à laquelle l'attacher.
       */
      sourcePageUrl: adresseHttps.max(MIX_LIMITS.url).optional(),
      /**
       * Duration in seconds, when the source reported one. Multipart bodies carry
       * everything as text, so this arrives as a string and needs coercing.
       * Absent for a hand-filled upload: nothing probes the audio server-side.
       */
      durationSec: entier(1, MIX_LIMITS.durationSec).optional(),
      /** La date que la source annonce. Libre ici : le service retombe sur la
       *  date de dépôt quand elle ne se lit pas, plutôt que de refuser le mix. */
      publishedAt: z.string().max(64).optional(),
      /** Une playlist du compte, où ranger ce mix. */
      playlistId: z.uuid().optional(),
    })
    .refine(sourceRefLisible, SOURCE_REF_INVALIDE),
) {}
