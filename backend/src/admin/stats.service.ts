import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ADMIN_MIX_SELECT, type AdminMixRow } from './admin-mixes.service';
import { parisMonths } from './paris-months';

const RECENT_MS = 30 * 24 * 60 * 60 * 1000;
const MONTHS = 12;
const TOP = 10;

interface Count {
  total: number;
  recent: number;
}

interface TopUser {
  id: string;
  username: string | null;
  displayName: string;
  avatarUrl: string | null;
  mixesCount: number;
  plays: number;
}

export interface AdminStats {
  asOf: string;
  totals: {
    users: Count;
    mixes: Count;
    playlists: Count;
    comments: Count;
    favorites: Count;
    plays: number;
    recentListeners: number;
    mixesWithoutCover: number;
  };
  /** Douze mois, du plus ancien au mois en cours. */
  months: { month: string; mixes: number; users: number }[];
  topMixes: AdminMixRow[];
  topUsers: TopUser[];
}

interface MonthCount {
  month: string;
  count: number;
}

const byMonth = (rows: MonthCount[]) =>
  new Map(rows.map(({ month, count }) => [month, count]));

/** Les chiffres de l'accueil du backoffice, calculés à chaque visite. */
@Injectable()
export class StatsService {
  constructor(private readonly prisma: PrismaService) {}

  async read(now = new Date()): Promise<AdminStats> {
    const since = new Date(now.getTime() - RECENT_MS);
    const [totals, months, topMixes, topUsers] = await Promise.all([
      this.totals(since),
      this.months(now),
      this.topMixes(),
      this.topUsers(),
    ]);
    return { asOf: now.toISOString(), totals, months, topMixes, topUsers };
  }

  private async totals(since: Date): Promise<AdminStats['totals']> {
    const recent = { where: { createdAt: { gte: since } } };
    const count = async (
      total: Promise<number>,
      added: Promise<number>,
    ): Promise<Count> => {
      const [all, last] = await Promise.all([total, added]);
      return { total: all, recent: last };
    };
    const { user, mix, playlist, comment, favorite, playHistory } = this.prisma;

    const [
      users,
      mixes,
      playlists,
      comments,
      favorites,
      plays,
      listeners,
      mixesWithoutCover,
    ] = await Promise.all([
      count(user.count(), user.count(recent)),
      count(mix.count(), mix.count(recent)),
      count(playlist.count(), playlist.count(recent)),
      count(comment.count(), comment.count(recent)),
      count(favorite.count(), favorite.count(recent)),
      mix.aggregate({ _sum: { playsCount: true } }),
      // Un groupe par compte : chacun ne pèse qu'une fois, quel que soit le
      // nombre de mix écoutés.
      playHistory.groupBy({
        by: ['userId'],
        where: { playedAt: { gte: since } },
      }),
      mix.count({ where: { coverUrl: null } }),
    ]);

    return {
      users,
      mixes,
      playlists,
      comments,
      favorites,
      plays: plays._sum.playsCount ?? 0,
      recentListeners: listeners.length,
      mixesWithoutCover,
    };
  }

  private async months(now: Date): Promise<AdminStats['months']> {
    // En SQL : les colonnes sont en temps universel sans fuseau. Deux requêtes
    // écrites en entier, un nom de table ne se passant pas en paramètre.
    const [mixRows, userRows] = await Promise.all([
      this.prisma.$queryRaw<MonthCount[]>`
        SELECT to_char("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Paris', 'YYYY-MM') AS month,
               count(*)::int AS count
        FROM mixes
        GROUP BY month`,
      this.prisma.$queryRaw<MonthCount[]>`
        SELECT to_char("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Paris', 'YYYY-MM') AS month,
               count(*)::int AS count
        FROM users
        GROUP BY month`,
    ]);
    const mixes = byMonth(mixRows);
    const users = byMonth(userRows);
    return parisMonths(now, MONTHS).map((month) => ({
      month,
      mixes: mixes.get(month) ?? 0,
      users: users.get(month) ?? 0,
    }));
  }

  private topMixes(): Promise<AdminMixRow[]> {
    return this.prisma.mix.findMany({
      where: { playsCount: { gt: 0 } },
      select: ADMIN_MIX_SELECT,
      orderBy: [{ playsCount: 'desc' }, { id: 'asc' }],
      take: TOP,
    });
  }

  /** Partir des mix écarte d'office les comptes qui n'en ont pas. */
  private async topUsers(): Promise<TopUser[]> {
    const groups = await this.prisma.mix.groupBy({
      by: ['userId'],
      _count: { id: true },
      _sum: { playsCount: true },
      orderBy: [{ _count: { id: 'desc' } }, { userId: 'asc' }],
      take: TOP,
    });
    const users = await this.prisma.user.findMany({
      where: { id: { in: groups.map(({ userId }) => userId) } },
      select: {
        id: true,
        username: true,
        displayName: true,
        avatarUrl: true,
      },
    });
    const byId = new Map(users.map((user) => [user.id, user]));
    return groups.flatMap(({ userId, _count, _sum }) => {
      const user = byId.get(userId);
      // Un compte supprimé entre les deux lectures n'a plus de ligne.
      if (!user) return [];
      return [{ ...user, mixesCount: _count.id, plays: _sum.playsCount ?? 0 }];
    });
  }
}
