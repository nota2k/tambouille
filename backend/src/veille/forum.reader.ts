import { Injectable, NotFoundException } from '@nestjs/common';
import {
  FlarumClient,
  FORUM_ORIGIN,
  type FlarumDiscussion,
} from '../imports/flarum.client';
import { MAX_ITEMS_PER_SOURCE, type ResolvedSource } from './veille.types';

const FORUM_HOST = new URL(FORUM_ORIGIN).hostname;

/** Les lecteurs qui font d'un sujet une sortie. YouTube n'en est pas : sur le
 *  forum, une vidéo illustre un message plus souvent qu'elle n'annonce un
 *  disque ou un mix. */
const LECTEUR_MUSICAL =
  /data-s9e-mediaembed="(?:mixcloud|soundcloud|bandcamp)"/;

/** Le pseudo porté par la page d'un membre (`/u/<pseudo>`, quel que soit
 *  l'onglet) ou par l'un de ses flux (`/atom/u/<pseudo>/posts`, `/rss/u/…`). */
export function forumMember(url: URL): string | null {
  const host = url.hostname.toLowerCase();
  if (host !== FORUM_HOST && `www.${host}` !== FORUM_HOST) return null;
  const segment = /^\/(?:(?:atom|rss)\/)?u\/([^/]+)/.exec(url.pathname)?.[1];
  if (!segment) return null;
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

/**
 * Un membre du forum se suit par les sujets qu'il ouvre avec de la musique, pas
 * par ses messages : le profil ne montre qu'une sortie par source, et une
 * simple réponse prendrait sinon la place d'un mix.
 */
@Injectable()
export class ForumReader {
  readonly name = 'musiques-incongrues';

  constructor(private readonly flarum: FlarumClient) {}

  matches(url: URL): boolean {
    return forumMember(url) !== null;
  }

  async read(url: URL): Promise<ResolvedSource> {
    const pseudo = forumMember(url) ?? '';
    const discussions = await this.flarum.listByAuthor(pseudo, '-createdAt');
    const musicales = discussions
      .filter((discussion) => LECTEUR_MUSICAL.test(discussion.contentHtml))
      .slice(0, MAX_ITEMS_PER_SOURCE);

    const confirmees = await this.depuisLaPremiereConfirmee(musicales, pseudo);
    if (!confirmees.length) {
      throw new NotFoundException(
        'Ce membre du forum n’a ouvert aucun sujet récent avec un lecteur Mixcloud, SoundCloud ou Bandcamp',
      );
    }

    return {
      resolver: this.name,
      label: pseudo,
      // La page du membre, quelle que soit l'adresse donnée : son flux et ses
      // onglets désignent la même source.
      url: `${FORUM_ORIGIN}/u/${encodeURIComponent(pseudo)}`,
      items: confirmees.map((discussion) => ({
        title: discussion.title,
        pageUrl: discussion.pageUrl,
        publishedAt: discussion.createdAt || undefined,
      })),
    };
  }

  /** Le forum a déjà rendu, dans une liste filtrée par auteur, les sujets d'un
   *  autre en les lui attribuant (voir `IncongruesSyncService`). Seule la
   *  relecture par identifiant fait foi. On s'arrête au premier sujet confirmé :
   *  c'est le seul que le profil affiche, donc une requête suffit d'ordinaire. */
  private async depuisLaPremiereConfirmee(
    discussions: FlarumDiscussion[],
    pseudo: string,
  ): Promise<FlarumDiscussion[]> {
    for (const [rang, { id }] of discussions.entries()) {
      const { authorUsername } = await this.flarum.getDiscussion(id);
      if (authorUsername?.toLowerCase() === pseudo.toLowerCase()) {
        return discussions.slice(rang);
      }
    }
    return [];
  }
}
