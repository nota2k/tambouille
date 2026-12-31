import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { slugUnique } from '../common/slug';
import { deleteFromR2 } from '../common/upload.utils';
import { buildMixInclude, toMixResponse } from '../mixes/mixes.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CreatePlaylistDto } from './dto/create-playlist.dto';
import type { UpdatePlaylistDto } from './dto/update-playlist.dto';
import { appendMix, renumber, withPlaylistLock } from './playlist-items';
import { itemsOrderBy, mosaicCovers } from './playlist-public';

const PLAYLIST_SELECT = {
  id: true,
  title: true,
  slug: true,
  description: true,
  coverUrl: true,
  order: true,
  createdAt: true,
  updatedAt: true,
  userId: true,
  user: {
    select: { id: true, username: true, displayName: true, avatarUrl: true },
  },
  _count: { select: { items: true, follows: true } },
} as const;

interface PlaylistRow {
  id: string;
  coverUrl: string | null;
  _count: { items: number; follows: number };
}

interface Page {
  page?: number;
  limit?: number;
}

const INTROUVABLE = "Cette playlist n'existe pas";

@Injectable()
export class PlaylistsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: CreatePlaylistDto, coverUrl?: string) {
    const playlist = await this.prisma.playlist.create({
      data: {
        userId,
        title: dto.title,
        slug: await this.freeSlug(userId, dto.title),
        description: dto.description?.trim() || null,
        order: dto.order,
        coverUrl,
      },
      select: PLAYLIST_SELECT,
    });
    return this.toResponse(playlist);
  }

  /**
   * The caller's playlists, newest first. Deliberately unpaginated: the add-to-playlist
   * menu must show every playlist, and a paginated one could hide the wanted entry.
   * When `mixId` is given, each playlist reports whether it already holds that mix.
   */
  async listMine(userId: string, mixId?: string) {
    const playlists = await this.toResponses(
      await this.prisma.playlist.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: PLAYLIST_SELECT,
      }),
    );
    if (!mixId) return playlists;

    const rows = await this.prisma.playlistItem.findMany({
      where: { mixId, playlist: { userId } },
      select: { playlistId: true },
    });
    const holdingMix = new Set(rows.map((row) => row.playlistId));
    return playlists.map((playlist) => ({
      ...playlist,
      containsMix: holdingMix.has(playlist.id),
    }));
  }

  findOne(id: string, currentUserId?: string) {
    return this.findWhere({ id }, currentUserId);
  }

  findBySlug(username: string, slug: string, currentUserId?: string) {
    return this.findWhere(
      { slug, user: { username: { equals: username, mode: 'insensitive' } } },
      currentUserId,
    );
  }

  /** Les mix d'une playlist, dans son ordre à elle. */
  async listMixes(id: string, query: Page, currentUserId?: string) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const playlist = await this.prisma.playlist.findUnique({
      where: { id },
      select: { order: true, _count: { select: { items: true } } },
    });
    if (!playlist) throw new NotFoundException(INTROUVABLE);

    const items = await this.prisma.playlistItem.findMany({
      where: { playlistId: id },
      orderBy: itemsOrderBy(playlist.order),
      skip: (page - 1) * limit,
      take: limit,
      select: { mix: buildMixInclude(currentUserId) },
    });
    const total = playlist._count.items;
    return {
      items: items.map((item) => toMixResponse(item.mix)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async listByUsername(username: string, query: Page, currentUserId?: string) {
    const userId = await this.requireUser(username);
    return this.paginate({ userId }, query, currentUserId);
  }

  async listFollowedBy(username: string, query: Page, currentUserId?: string) {
    const userId = await this.requireUser(username);
    return this.paginate(
      { follows: { some: { userId } } },
      query,
      currentUserId,
    );
  }

  async update(
    id: string,
    userId: string,
    dto: UpdatePlaylistDto,
    coverUrl?: string,
  ) {
    let previous: { coverUrl: string | null };
    try {
      previous = await this.requireOwned(id, userId);
      if (dto.order) await this.changeOrder(id, dto.order);
    } catch (erreur) {
      // Le fichier est écrit avant que la route ne s'exécute : refusée, elle le
      // laisserait sur R2 sans que rien ne le désigne.
      await deleteFromR2([coverUrl]);
      throw erreur;
    }
    // Le slug ne bouge pas : l'adresse est partagée.
    const playlist = await this.prisma.playlist.update({
      where: { id },
      data: {
        title: dto.title,
        description:
          dto.description === undefined
            ? undefined
            : dto.description.trim() || null,
        coverUrl,
      },
      select: PLAYLIST_SELECT,
    });
    if (coverUrl) await deleteFromR2([previous.coverUrl]);
    return this.toResponse(playlist);
  }

  /** Les mix restent : seule leur appartenance part avec la playlist. */
  async remove(id: string, userId: string): Promise<void> {
    const { coverUrl } = await this.requireOwned(id, userId);
    await this.prisma.playlist.delete({ where: { id } });
    await deleteFromR2([coverUrl]);
  }

  /** Idempotent: adding a mix already in the playlist succeeds without creating a duplicate. */
  async addMix(playlistId: string, userId: string, mixId: string) {
    await this.requireOwned(playlistId, userId);
    const mix = await this.prisma.mix.findUnique({
      where: { id: mixId },
      select: { userId: true },
    });
    if (!mix) {
      throw new NotFoundException('Mix not found');
    }
    await appendMix(this.prisma, playlistId, mixId, mix.userId === userId);
  }

  /** Idempotent: removing a mix that is not in the playlist is a no-op. */
  async removeMix(playlistId: string, userId: string, mixId: string) {
    await this.requireOwned(playlistId, userId);
    await this.prisma.playlistItem.deleteMany({ where: { playlistId, mixId } });
  }

  /**
   * Place un mix devant un autre, ou en dernier. Dit par rapport à un voisin et
   * non par un rang : la page qui le demande n'a pas forcément toute la liste.
   */
  async moveMix(
    playlistId: string,
    userId: string,
    mixId: string,
    before: string | null,
  ): Promise<void> {
    await this.requireOwned(playlistId, userId);
    await withPlaylistLock(this.prisma, playlistId, async (tx) => {
      const playlist = await tx.playlist.findUniqueOrThrow({
        where: { id: playlistId },
        select: {
          order: true,
          items: { orderBy: itemsOrderBy('manual'), select: { mixId: true } },
        },
      });
      if (playlist.order !== 'manual') {
        throw new BadRequestException(
          'Cette playlist est rangée par date : passe-la d’abord en ordre manuel',
        );
      }
      const ids = playlist.items.map((item) => item.mixId);
      if (!ids.includes(mixId) || (before && !ids.includes(before))) {
        throw new NotFoundException("Ce mix n'est pas dans la playlist");
      }
      if (before === mixId) return;
      const others = ids.filter((id) => id !== mixId);
      others.splice(before ? others.indexOf(before) : others.length, 0, mixId);
      await renumber(tx, playlistId, others);
    });
  }

  async follow(id: string, userId: string): Promise<void> {
    const playlist = await this.prisma.playlist.findUnique({
      where: { id },
      select: { userId: true },
    });
    if (!playlist) throw new NotFoundException(INTROUVABLE);
    if (playlist.userId === userId) {
      throw new BadRequestException('On ne suit pas sa propre playlist');
    }
    await this.prisma.playlistFollow.upsert({
      where: { userId_playlistId: { userId, playlistId: id } },
      create: { userId, playlistId: id },
      update: {},
    });
  }

  async unfollow(id: string, userId: string): Promise<void> {
    await this.prisma.playlistFollow.deleteMany({
      where: { userId, playlistId: id },
    });
  }

  /** La playlist, si elle est à ce compte — sinon 404 ou 403. */
  async requireOwned(id: string, userId: string) {
    const playlist = await this.prisma.playlist.findUnique({
      where: { id },
      select: { userId: true, coverUrl: true },
    });
    if (!playlist) throw new NotFoundException(INTROUVABLE);
    if (playlist.userId !== userId) {
      throw new ForbiddenException(
        'Cette playlist est celle d’un autre compte',
      );
    }
    return playlist;
  }

  /**
   * De la date au manuel, les positions reprennent l'ordre affiché : rien ne
   * saute à l'écran au moment où l'on gagne le droit de déplacer.
   */
  private async changeOrder(id: string, order: string): Promise<void> {
    await withPlaylistLock(this.prisma, id, async (tx) => {
      const playlist = await tx.playlist.findUniqueOrThrow({
        where: { id },
        select: { order: true, source: { select: { id: true } } },
      });
      if (playlist.order === order) return;
      if (order === 'manual') {
        if (playlist.source) {
          throw new BadRequestException(
            'Une playlist reliée à une source reste par date : délie-la d’abord',
          );
        }
        const items = await tx.playlistItem.findMany({
          where: { playlistId: id },
          orderBy: itemsOrderBy('date'),
          select: { mixId: true },
        });
        await renumber(
          tx,
          id,
          items.map((item) => item.mixId),
        );
      }
      await tx.playlist.update({ where: { id }, data: { order } });
    });
  }

  /**
   * Une playlist sans ses mix, qui se demandent par page. `source` dit à tous
   * d'où viennent les épisodes ; l'état de la dernière lecture ne regarde que
   * le titulaire.
   */
  private async findWhere(
    where:
      | { id: string }
      | {
          slug: string;
          user: { username: { equals: string; mode: 'insensitive' } };
        },
    currentUserId?: string,
  ) {
    const playlist = await this.prisma.playlist.findFirst({
      where,
      select: {
        ...PLAYLIST_SELECT,
        // Sans compte, aucune ligne ne porte l'identifiant vide.
        follows: {
          where: { userId: currentUserId ?? '' },
          select: { userId: true },
        },
        source: {
          select: { label: true, url: true, fetchedAt: true, lastError: true },
        },
      },
    });
    if (!playlist) throw new NotFoundException(INTROUVABLE);

    const { source, follows, ...rest } = playlist;
    const isOwner = currentUserId === playlist.userId;
    return {
      ...(await this.toResponse(rest)),
      isFollowing: follows.length > 0,
      source:
        source && isOwner
          ? source
          : source && { label: source.label, url: source.url },
    };
  }

  private freeSlug(userId: string, title: string): Promise<string> {
    return slugUnique(
      title,
      async (slug) =>
        (await this.prisma.playlist.findUnique({
          where: { userId_slug: { userId, slug } },
          select: { id: true },
        })) !== null,
      'playlist',
    );
  }

  private async requireUser(username: string): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { username },
      select: { id: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return user.id;
  }

  private async paginate(
    where: { userId: string } | { follows: { some: { userId: string } } },
    query: Page,
    currentUserId?: string,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const [rows, total] = await Promise.all([
      this.prisma.playlist.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          ...PLAYLIST_SELECT,
          follows: {
            where: { userId: currentUserId ?? '' },
            select: { userId: true },
          },
        },
      }),
      this.prisma.playlist.count({ where }),
    ]);
    const playlists = await this.toResponses(rows);
    return {
      items: playlists.map(({ follows, ...playlist }) => ({
        ...playlist,
        isFollowing: follows.length > 0,
      })),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  private async toResponse<P extends PlaylistRow>(playlist: P) {
    return (await this.toResponses([playlist]))[0];
  }

  /** `coverUrls` : la pochette de la playlist, seule, ou de quoi en composer une. */
  private async toResponses<P extends PlaylistRow>(playlists: P[]) {
    const mosaics = await mosaicCovers(
      this.prisma,
      playlists
        .filter((p) => !p.coverUrl && p._count.items > 0)
        .map((p) => p.id),
    );
    return playlists.map(({ _count, ...playlist }) => ({
      ...playlist,
      coverUrls: playlist.coverUrl
        ? [playlist.coverUrl]
        : (mosaics.get(playlist.id) ?? []),
      mixesCount: _count.items,
      followersCount: _count.follows,
    }));
  }
}
