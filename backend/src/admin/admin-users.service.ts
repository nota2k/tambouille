import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StoredFilesService } from '../stored-files/stored-files.service';
import { UsersService } from '../users/users.service';
import type { Page } from './admin-mixes.service';
import { logDeletion } from './deletion-log';
import type { QueryAdminUsersDto } from './dto/admin-lists.dto';
import type { UpdateAdminUserDto } from './dto/update-admin-user.dto';

const PAGE_SIZE = 25;

export interface AdminUserRow {
  id: string;
  username: string | null;
  displayName: string;
  email: string;
  avatarUrl: string | null;
  isAdmin: boolean;
  createdAt: Date;
  mixesCount: number;
}

export interface AdminUser extends AdminUserRow {
  bio: string | null;
  coverUrl: string | null;
  signIn: ('password' | 'google' | 'member-card')[];
  playlistsCount: number;
  commentsCount: number;
  /** Ce qui partirait avec le compte. */
  deletion: {
    mixes: number;
    playlists: number;
    comments: number;
    fournees: number[];
  };
}

const ROW_COLUMNS = {
  id: true,
  username: true,
  displayName: true,
  email: true,
  avatarUrl: true,
  isAdmin: true,
  createdAt: true,
} as const;

const ROW_SELECT = {
  ...ROW_COLUMNS,
  _count: { select: { mixes: true } },
} as const;

// Les trois colonnes de connexion ne servent qu'à remplir `signIn` : leur
// valeur ne sort jamais.
const USER_SELECT = {
  ...ROW_COLUMNS,
  bio: true,
  coverUrl: true,
  password: true,
  googleId: true,
  keycloakId: true,
  _count: { select: { mixes: true, playlists: true, comments: true } },
} as const;

const ORDER_BY = {
  recent: { createdAt: 'desc' },
  name: { displayName: 'asc' },
  mixes: { mixes: { _count: 'desc' } },
} as const;

/** Les champs d'une ligne, nommés un à un : rien d'autre ne sort. */
function toRow(
  user: Omit<AdminUserRow, 'mixesCount'> & { _count: { mixes: number } },
): AdminUserRow {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    email: user.email,
    avatarUrl: user.avatarUrl,
    isAdmin: user.isAdmin,
    createdAt: user.createdAt,
    mixesCount: user._count.mixes,
  };
}

const notFound = () => new NotFoundException('Compte introuvable');

/**
 * Les comptes vus par un administrateur. Ses propres lectures et sa propre mise
 * à jour : celles du profil refusent un compte sans nom d'utilisateur.
 */
@Injectable()
export class AdminUsersService {
  private readonly logger = new Logger(AdminUsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly storedFiles: StoredFilesService,
  ) {}

  async list({
    q,
    sort = 'recent',
    page = 1,
  }: QueryAdminUsersDto): Promise<Page<AdminUserRow>> {
    const contains = { contains: q, mode: 'insensitive' as const };
    const where = q
      ? {
          OR: [
            { username: contains },
            { displayName: contains },
            { email: contains },
          ],
        }
      : {};

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: ROW_SELECT,
        orderBy: [ORDER_BY[sort], { id: 'asc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      items: users.map(toRow),
      total,
      page,
      limit: PAGE_SIZE,
      totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    };
  }

  async findOne(id: string): Promise<AdminUser> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: USER_SELECT,
    });
    if (!user) throw notFound();

    const [comments, citations] = await Promise.all([
      // La base efface aussi les commentaires des autres sur ses mix, et leurs
      // réponses aux siens.
      this.prisma.comment.count({
        where: {
          OR: [
            { userId: id },
            { mix: { userId: id } },
            { parent: { userId: id } },
          ],
        },
      }),
      this.prisma.fourneeMix.findMany({
        where: { mix: { userId: id } },
        select: { fournee: { select: { number: true } } },
      }),
    ]);

    const signIn: AdminUser['signIn'] = [];
    if (user.password) signIn.push('password');
    if (user.googleId) signIn.push('google');
    if (user.keycloakId) signIn.push('member-card');

    return {
      ...toRow(user),
      bio: user.bio,
      coverUrl: user.coverUrl,
      signIn,
      playlistsCount: user._count.playlists,
      commentsCount: user._count.comments,
      deletion: {
        mixes: user._count.mixes,
        playlists: user._count.playlists,
        comments,
        fournees: [
          ...new Set(citations.map(({ fournee }) => fournee.number)),
        ].sort((a, b) => a - b),
      },
    };
  }

  async update(
    id: string,
    { removeAvatar, removeCover, ...fields }: UpdateAdminUserDto,
  ): Promise<AdminUser> {
    const before = await this.prisma.user.findUnique({
      where: { id },
      select: { avatarUrl: true, coverUrl: true },
    });
    if (!before) throw notFound();

    await this.prisma.user.update({
      where: { id },
      data: {
        ...fields,
        ...(removeAvatar ? { avatarUrl: null } : {}),
        ...(removeCover ? { coverUrl: null } : {}),
      },
      select: { id: true },
    });
    // La base d'abord, le fichier ensuite.
    if (removeAvatar) {
      await this.storedFiles.eraseReplaced(before.avatarUrl, null);
    }
    if (removeCover) {
      await this.storedFiles.eraseReplaced(before.coverUrl, null);
    }
    return this.findOne(id);
  }

  async remove(id: string, adminId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { username: true, isAdmin: true },
    });
    if (!user) throw notFound();
    // Avant tout effacement. Soi-même compris : l'appelant est administrateur.
    if (user.isAdmin) {
      throw new ForbiddenException(
        "Un compte administrateur ne se supprime pas d'ici",
      );
    }

    await this.users.deleteAccount(id);
    logDeletion(this.logger, {
      adminId,
      kind: 'compte',
      id,
      owner: user.username ?? id,
    });
  }
}
