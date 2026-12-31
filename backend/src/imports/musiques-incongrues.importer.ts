import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FlarumClient, type FlarumDiscussion } from './flarum.client';
import { MixcloudImporter } from './mixcloud.importer';
import { SoundcloudImporter } from './soundcloud.importer';
import {
  encodeRef,
  type MixImport,
  type SourceImporter,
  type SourceItem,
} from './source-importer';

export type Embed =
  | { kind: 'mixcloud'; ref: string } // clé /compte/slug/ prête pour KEY_PATTERN
  | { kind: 'soundcloud'; ref: string }; // URL https://api.soundcloud.com/tracks/<id>

/** L'ordre est la priorité : Mixcloud donne durée, tags et tracklist là où
 *  l'oEmbed SoundCloud n'en donne aucun. */
const PRIORITE: Embed['kind'][] = ['mixcloud', 'soundcloud'];

const HOST = 'musiques-incongrues.net';

/** Le forum rend `&` échappé en `&amp;` dans les attributs `src`. Seules ces
 *  quatre entités apparaissent dans une URL rendue par s9e ; on ne déroule pas
 *  un décodeur HTML complet pour un attribut. */
function decodeEntites(valeur: string): string {
  return valeur
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

/** Les `src` des lecteurs portant un `data-s9e-mediaembed` du service demandé.
 *
 *  Le marqueur est porté par l'iframe elle-même (mixcloud, soundcloud) ou par
 *  un span englobant (bandcamp) : on part du marqueur et on prend le premier
 *  `src` qui suit. La fenêtre de 400 caractères borne la recherche au lecteur
 *  courant — sans elle, un service absent du message capterait le `src` du
 *  lecteur suivant, d'un autre service. */
function srcsDuService(contentHtml: string, service: string): string[] {
  const motif = new RegExp(
    `data-s9e-mediaembed="${service}"[\\s\\S]{0,400}?src="([^"]*)"`,
    'g',
  );
  return [...contentHtml.matchAll(motif)].map((trouve) =>
    decodeEntites(trouve[1]),
  );
}

function cleMixcloud(src: string): string | null {
  let url: URL;
  try {
    // Les `src` sont relatifs au protocole (`//www.mixcloud.com/...`).
    url = new URL(src, 'https://www.mixcloud.com');
  } catch {
    return null;
  }
  // `URLSearchParams` décode déjà le percent-encodage. Ne pas décoder une
  // seconde fois : une clé contenant un `%` littéral serait corrompue.
  const feed = url.searchParams.get('feed');
  if (!feed) return null;

  const segments = feed.split('/').filter(Boolean);
  if (segments.length < 2) return null;

  // Ré-encodage segment par segment. `KEY_PATTERN` n'accepte que l'ASCII
  // restreint ou des échappements `%XX` : une clé accentuée brute, comme le
  // forum en publie, serait refusée par `MixcloudService`.
  return `/${segments.map(encodeURIComponent).join('/')}/`;
}

function pisteSoundcloud(src: string): string | null {
  let url: URL;
  try {
    url = new URL(src, 'https://w.soundcloud.com');
  } catch {
    return null;
  }
  const cible = url.searchParams.get('url');
  if (!cible) return null;

  let piste: URL;
  try {
    piste = new URL(cible);
  } catch {
    return null;
  }
  if (piste.hostname.toLowerCase() !== 'api.soundcloud.com') return null;

  // Le widget traîne un `secret_token=` vide. Le garder ferait deux
  // `sourceRef` différents pour une même piste selon le chemin d'import, et
  // `findBySource` cesserait de reconnaître le doublon.
  piste.search = '';
  return piste.toString();
}

export function extractEmbed(contentHtml: string): Embed | null {
  for (const kind of PRIORITE) {
    for (const src of srcsDuService(contentHtml, kind)) {
      const ref = kind === 'mixcloud' ? cleMixcloud(src) : pisteSoundcloud(src);
      if (ref) return { kind, ref };
    }
  }
  return null;
}

function estLeForum(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  return host === HOST || host === `www.${HOST}`;
}

export function isDiscussionUrl(url: URL): boolean {
  return estLeForum(url) && /^\/d\/[^/]+/.test(url.pathname);
}

/** Le pseudo porté par la page d'un membre (`/u/<pseudo>`, quel que soit
 *  l'onglet) ou par l'un de ses flux (`/atom/u/<pseudo>/posts`, `/rss/u/…`). */
export function forumMember(url: URL): string | null {
  if (!estLeForum(url)) return null;
  const segment = /^\/(?:(?:atom|rss)\/)?u\/([^/]+)/.exec(url.pathname)?.[1];
  if (!segment) return null;
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

/** Les termes du forum passent **en tête**, comme `withArtistTag` place le nom
 *  de l'artiste : `MixesService.parseTags` tronque à 10 tags, donc ajoutés en
 *  queue ils seraient les premiers perdus sur un mix qui en porte déjà 10 — et
 *  « Radio » est précisément ce que la synchronisation apporte de neuf.
 *
 *  Les tags sont mis en minuscules à l'enregistrement : la comparaison l'ignore
 *  aussi, sinon « Boogie » et « boogie » feraient deux tags que la base
 *  fondrait ensuite en un seul, sans dire lequel a gagné. */
function ajouterTermes(tags: string[], termes: string[]): string[] {
  const vus = new Set(termes.map((t) => t.toLowerCase()));
  const restants = tags.filter((t) => !vus.has(t.toLowerCase()));
  return [...termes, ...restants];
}

@Injectable()
export class MusiquesIncongruesImporter implements SourceImporter {
  readonly name = 'musiques-incongrues';

  constructor(
    private readonly flarum: FlarumClient,
    private readonly mixcloud: MixcloudImporter,
    private readonly soundcloud: SoundcloudImporter,
  ) {}

  matches(url: URL): boolean {
    return isDiscussionUrl(url) || forumMember(url) !== null;
  }

  /** Une discussion, c'est un mix. Un membre, c'est la liste des mix qu'il a
   *  annoncés. `/t/musique` reste dehors : elle appartient à tout le monde, pas
   *  à un compte. */
  async resolve(url: URL): Promise<MixImport | SourceItem[]> {
    const pseudo = forumMember(url);
    if (pseudo !== null) return this.listerMembre(pseudo);

    const [, , segment] = url.pathname.split('/');
    // Le slug porte l'id en préfixe : « 15617-japanese-… ».
    const id = (segment ?? '').split('-')[0];
    if (!id) {
      throw new BadRequestException('Adresse de discussion invalide');
    }
    return this.importItem(id);
  }

  /** Les sujets que le membre a ouverts avec un lecteur dont on sait tirer un
   *  mix. Bandcamp n'en est pas : il n'y a rien à écouter depuis Tambouille. */
  private async listerMembre(pseudo: string): Promise<SourceItem[]> {
    const discussions = await this.flarum.listByAuthor(pseudo, '-createdAt');
    const items = discussions
      .filter((discussion) => extractEmbed(discussion.contentHtml))
      .map((discussion) => ({
        ref: encodeRef(this.name, `${discussion.id} ${pseudo}`),
        title: discussion.title,
        publishedAt: discussion.createdAt || undefined,
        pageUrl: discussion.pageUrl,
        collectionLabel: pseudo,
      }));
    if (!items.length) {
      throw new NotFoundException(
        'Ce membre du forum n’a ouvert aucun sujet récent avec un lecteur Mixcloud ou SoundCloud',
      );
    }
    return items;
  }

  /** `value` est l'id de la discussion, suivi du pseudo attendu quand elle vient
   *  de la liste d'un membre. Le forum a déjà rendu dans une telle liste les
   *  sujets d'un autre (voir `IncongruesSyncService`) : la lecture par
   *  identifiant, elle, fait foi, et on la fait de toute façon. */
  async importItem(value: string): Promise<MixImport> {
    const [, id, pseudo] = /^(\S+)(?: (.+))?$/.exec(value) ?? [];
    if (!id) throw new BadRequestException('Référence de source invalide');

    const discussion = await this.flarum.getDiscussion(id);
    if (
      pseudo &&
      discussion.authorUsername?.toLowerCase() !== pseudo.toLowerCase()
    ) {
      throw new BadRequestException(
        `Ce sujet n’a pas été ouvert par ${pseudo}`,
      );
    }
    return this.importDiscussion(discussion);
  }

  /** Le même import, à partir d'une discussion déjà en main.
   *
   *  `listByAuthor` rapporte le premier message de chaque discussion : la
   *  synchronisation entre par ici pour ne pas repayer un `getDiscussion` par
   *  discussion afin de relire un `contentHtml` qu'elle tient déjà. */
  async importDiscussion(discussion: FlarumDiscussion): Promise<MixImport> {
    const embed = extractEmbed(discussion.contentHtml);

    if (!embed) {
      throw new BadRequestException(
        'Ce message ne contient pas de lecteur Mixcloud ou SoundCloud. ' +
          'Les albums Bandcamp et les vidéos ne sont pas des mix.',
      );
    }

    const importe =
      embed.kind === 'mixcloud'
        ? await this.mixcloud.importItem(embed.ref)
        : await this.soundcloud.importItem(embed.ref);

    return {
      ...importe,
      // La page qui publie ce mix est celle du forum, pas celle du délégué.
      // C'est elle qui ne bougera pas si Mixcloud réhéberge son audio, et
      // c'est le second critère de `MixesService.findBySource`.
      sourcePageUrl: discussion.pageUrl,
      tags: ajouterTermes(importe.tags, discussion.termNames),
    };
  }
}
