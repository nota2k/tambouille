import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { slugUnique } from '../common/slug';
import { deleteFromR2 } from '../common/upload.utils';
import { buildMixInclude, toMixResponse } from '../mixes/mixes.service';
import { CHANNEL_COVER_SELECT, channelCover } from './channel-public';
import type { CreateChannelDto } from './dto/create-channel.dto';
import type { UpdateChannelDto } from './dto/update-channel.dto';

const CHANNEL_SELECT = {
  id: true,
  title: true,
  slug: true,
  description: true,
  createdAt: true,
  user: {
    select: { id: true, username: true, displayName: true, avatarUrl: true },
  },
  _count: { select: { mixes: true, follows: true } },
  ...CHANNEL_COVER_SELECT,
} as const;

function toChannelResponse<
  C extends {
    coverUrl: string | null;
    mixes: { coverUrl: string | null }[];
    _count: { mixes: number; follows: number };
  },
>(channel: C) {
  const { _count, mixes, ...rest } = channel;
  return {
    ...rest,
    coverUrl: channelCover({ coverUrl: channel.coverUrl, mixes }),
    mixesCount: _count.mixes,
    followersCount: _count.follows,
  };
}

interface Page {
  page?: number;
  limit?: number;
}

@Injectable()
export class ChannelsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: CreateChannelDto, coverUrl?: string) {
    const slug = await slugUnique(
      dto.title,
      async (candidat) =>
        (await this.prisma.channel.findUnique({
          where: { userId_slug: { userId, slug: candidat } },
          select: { id: true },
        })) !== null,
      'chaine',
    );
    const channel = await this.prisma.channel.create({
      data: {
        userId,
        title: dto.title,
        slug,
        description: dto.description?.trim() || null,
        coverUrl,
      },
      select: CHANNEL_SELECT,
    });
    return toChannelResponse(channel);
  }

  /**
   * Une chaîne par son adresse. `source` dit à tous d'où viennent les épisodes ;
   * l'état de la dernière lecture ne regarde que le titulaire.
   */
  async findBySlug(username: string, slug: string, currentUserId?: string) {
    const channel = await this.prisma.channel.findFirst({
      where: {
        slug,
        user: { username: { equals: username, mode: 'insensitive' } },
      },
      select: {
        ...CHANNEL_SELECT,
        source: {
          select: { label: true, url: true, fetchedAt: true, lastError: true },
        },
      },
    });
    if (!channel) throw new NotFoundException("Cette chaîne n'existe pas");

    const { source, ...rest } = channel;
    const isOwner = currentUserId === channel.user.id;
    const follow =
      currentUserId && !isOwner
        ? await this.prisma.channelFollow.findUnique({
            where: {
              userId_channelId: {
                userId: currentUserId,
                channelId: channel.id,
              },
            },
          })
        : null;

    return {
      ...toChannelResponse(rest),
      isFollowing: follow !== null,
      source:
        source && isOwner
          ? source
          : source && { label: source.label, url: source.url },
    };
  }

  /** Les mix d'une chaîne, du plus récemment PARU au plus ancien. */
  async listMixes(id: string, query: Page, currentUserId?: string) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const channel = await this.prisma.channel.findUnique({
      where: { id },
      select: { _count: { select: { mixes: true } } },
    });
    if (!channel) throw new NotFoundException("Cette chaîne n'existe pas");

    const mixes = await this.prisma.mix.findMany({
      where: { channelId: id },
      ...buildMixInclude(currentUserId),
      // L'identifiant départage deux épisodes parus à la même date : sans lui,
      // l'un pourrait sortir sur deux pages et l'autre sur aucune.
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    });
    const total = channel._count.mixes;
    return {
      items: mixes.map(toMixResponse),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  /** De quoi remplir le menu des formulaires de mix : sans page ni pochette. */
  listMine(userId: string) {
    return this.prisma.channel.findMany({
      where: { userId },
      orderBy: { title: 'asc' },
      select: { id: true, title: true, slug: true },
    });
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
    dto: UpdateChannelDto,
    coverUrl?: string,
  ) {
    let previous: { coverUrl: string | null };
    try {
      previous = await this.requireOwned(id, userId);
    } catch (erreur) {
      // Le fichier est écrit avant que la route ne s'exécute : refusée, elle le
      // laisserait sur R2 sans que rien ne le désigne.
      await deleteFromR2([coverUrl]);
      throw erreur;
    }
    // Le slug ne bouge pas : des clients sont abonnés à cette adresse.
    const channel = await this.prisma.channel.update({
      where: { id },
      data: {
        title: dto.title,
        description:
          dto.description === undefined
            ? undefined
            : dto.description.trim() || null,
        coverUrl,
      },
      select: CHANNEL_SELECT,
    });
    if (coverUrl) await deleteFromR2([previous.coverUrl]);
    return toChannelResponse(channel);
  }

  /** Les mix restent, sortis de la chaîne : `onDelete: SetNull` s'en charge. */
  async remove(id: string, userId: string): Promise<void> {
    const { coverUrl } = await this.requireOwned(id, userId);
    await this.prisma.channel.delete({ where: { id } });
    await deleteFromR2([coverUrl]);
  }

  async follow(id: string, userId: string): Promise<void> {
    const channel = await this.prisma.channel.findUnique({
      where: { id },
      select: { userId: true },
    });
    if (!channel) throw new NotFoundException("Cette chaîne n'existe pas");
    if (channel.userId === userId) {
      throw new BadRequestException('On ne suit pas sa propre chaîne');
    }
    await this.prisma.channelFollow.upsert({
      where: { userId_channelId: { userId, channelId: id } },
      create: { userId, channelId: id },
      update: {},
    });
  }

  async unfollow(id: string, userId: string): Promise<void> {
    await this.prisma.channelFollow.deleteMany({
      where: { userId, channelId: id },
    });
  }

  /** La chaîne, si elle est à ce compte — sinon 404 ou 403. */
  async requireOwned(id: string, userId: string) {
    const channel = await this.prisma.channel.findUnique({
      where: { id },
      select: { userId: true, coverUrl: true },
    });
    if (!channel) throw new NotFoundException("Cette chaîne n'existe pas");
    if (channel.userId !== userId) {
      throw new ForbiddenException('Cette chaîne est celle d’un autre compte');
    }
    return channel;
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
    const [channels, total] = await Promise.all([
      this.prisma.channel.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          ...CHANNEL_SELECT,
          source: { select: { label: true, url: true } },
          // Sans compte, aucune ligne ne porte l'identifiant vide.
          follows: {
            where: { userId: currentUserId ?? '' },
            select: { userId: true },
          },
        },
      }),
      this.prisma.channel.count({ where }),
    ]);
    return {
      items: channels.map(({ follows, ...channel }) => ({
        ...toChannelResponse(channel),
        isFollowing: follows.length > 0,
      })),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }
}
