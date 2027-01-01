import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { requireAccount } from '../users/account-by-name';
import { playlistPageUrl, profilePageUrl } from '../common/public-address';
import { publicMediaUrl } from '../common/audio-source';
import { MAX_FOURNEE_NUMBER } from '../fournees/dto/save-fournee.dto';
import { itemsOrderBy, playlistCover } from '../playlists/playlist-public';
import type { FeedContext } from './feed.context';
import {
  FEED_MIX_SELECT,
  NOTICE_LECTURE_SUR_LE_SITE,
  toFeedItem,
  type FeedMix,
} from './feed.items';
import type { FeedChannel } from './feed.types';

/**
 * Un flux de podcast n'est pas une archive : passé quelques dizaines
 * d'épisodes, les clients tronquent d'eux-mêmes et la charge utile grossit pour
 * personne. Le site en compte des milliers.
 */
export const FEED_MAX_ITEMS = 50;

@Injectable()
export class FeedsService {
  constructor(private readonly prisma: PrismaService) {}

  async site(context: FeedContext): Promise<FeedChannel> {
    const mixes = await this.prisma.mix.findMany({
      select: FEED_MIX_SELECT,
      orderBy: { createdAt: 'desc' },
      take: FEED_MAX_ITEMS,
    });

    return this.channel(context, mixes, {
      title: 'Tambouille',
      description: 'Les derniers mix publiés sur Tambouille.',
      link: `${context.site}/`,
    });
  }

  async user(username: string, context: FeedContext): Promise<FeedChannel> {
    const user = await requireAccount(this.prisma, username, {
      select: {
        id: true,
        username: true,
        displayName: true,
        bio: true,
        avatarUrl: true,
      },
    });

    const mixes = await this.prisma.mix.findMany({
      where: { userId: user.id },
      select: FEED_MIX_SELECT,
      orderBy: { createdAt: 'desc' },
      take: FEED_MAX_ITEMS,
    });

    return this.channel(context, mixes, {
      title: `${user.displayName} sur Tambouille`,
      description: user.bio?.trim() || `Les mix de ${user.displayName}.`,
      link: profilePageUrl(context.site, user.username ?? username),
      // L'avatar est une clé d'objet, comme toute colonne média : un flux
      // n'admet que des URL absolues.
      imageUrl: user.avatarUrl && publicMediaUrl(user.avatarUrl, context.bases),
    });
  }

  /**
   * Le flux d'une playlist, dans son ordre à elle. Par date, il est daté sur la
   * parution : un épisode de 2015 déposé aujourd'hui n'y passe pas pour une
   * nouveauté. À la main, il garde les derniers AJOUTS : prendre les premières
   * positions en cacherait tout mix ajouté au-delà de la cinquantième.
   */
  async playlist(id: string, context: FeedContext): Promise<FeedChannel> {
    const playlist = await this.prisma.playlist.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        slug: true,
        description: true,
        coverUrl: true,
        order: true,
        user: { select: { username: true, displayName: true } },
      },
    });
    if (!playlist) {
      throw new NotFoundException("Cette playlist n'existe pas");
    }

    const byDate = playlist.order === 'date';
    const items = await this.prisma.playlistItem.findMany({
      where: { playlistId: id },
      orderBy: byDate
        ? itemsOrderBy('date')
        : [{ addedAt: 'desc' }, { position: 'desc' }],
      take: FEED_MAX_ITEMS,
      select: {
        position: true,
        mix: { select: { ...FEED_MIX_SELECT, publishedAt: true } },
      },
    });
    if (!byDate) items.sort((a, b) => a.position - b.position);
    const mixes = items.map((item) => item.mix);
    const cover = await playlistCover(this.prisma, playlist);

    return {
      ...this.channel(context, mixes, {
        title: playlist.title,
        description:
          playlist.description?.trim() ||
          `Une playlist de ${playlist.user.displayName}.`,
        link: playlistPageUrl(context.site, playlist),
        imageUrl: cover && publicMediaUrl(cover, context.bases),
      }),
      items: mixes.map((mix) =>
        toFeedItem(mix, context, byDate ? mix.publishedAt : mix.createdAt),
      ),
    };
  }

  /**
   * Une fournée publiée est servie quelles que soient ses dates, et même en
   * veille : des abonnés détiennent son adresse. Seul un brouillon n'existe pas
   * pour eux.
   */
  async fournee(numero: number, context: FeedContext): Promise<FeedChannel> {
    // Hors de ces bornes, aucune fournée n'existe. Un nombre trop grand pour la
    // colonne ferait échouer la requête au lieu de ne rien trouver.
    if (numero < 1 || numero > MAX_FOURNEE_NUMBER) {
      throw new NotFoundException('Fournée not found');
    }

    const fournee = await this.prisma.fournee.findFirst({
      where: { number: numero, status: { not: 'draft' } },
      select: {
        number: true,
        title: true,
        period: true,
        intro: true,
        mixes: {
          orderBy: { position: 'asc' },
          take: FEED_MAX_ITEMS,
          select: { mix: { select: FEED_MIX_SELECT } },
        },
      },
    });
    if (!fournee) {
      throw new NotFoundException('Fournée not found');
    }

    const mixes = fournee.mixes.map((item) => item.mix);
    return this.channel(context, mixes, {
      title: `La fournée n°${fournee.number} — ${fournee.title}`,
      description: [fournee.period, fournee.intro].filter(Boolean).join('\n\n'),
      // La fournée n'a pas de page à elle : elle s'affiche en bandeau d'accueil.
      link: `${context.site}/`,
    });
  }

  /** L'assemblage commun : la notice tient dans un seul endroit. */
  private channel(
    context: FeedContext,
    mixes: FeedMix[],
    meta: {
      title: string;
      description: string;
      link: string;
      imageUrl?: string | null;
    },
  ): FeedChannel {
    return {
      title: meta.title,
      description: `${meta.description}\n\n${NOTICE_LECTURE_SUR_LE_SITE}`,
      link: meta.link,
      selfUrl: context.selfUrl,
      ...(meta.imageUrl && { imageUrl: meta.imageUrl }),
      items: mixes.map((mix) => toFeedItem(mix, context)),
    };
  }
}
