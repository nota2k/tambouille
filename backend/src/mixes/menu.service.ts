import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { parisDay } from '../common/paris-day';
import { type Candidate, drawMixes } from './draw';
import { listenedBy } from './listening';
import { buildMixInclude, toMixResponse } from './mixes.service';

const MENU_SIZE = 6;
const ARRIVALS_SIZE = 5;

/** L'émission du mix `m`, la même que nomme `buildMixInclude`. */
const SHOW_OF_MIX = Prisma.sql`LEFT JOIN LATERAL (
  SELECT i."playlistId" FROM "playlist_items" i
  JOIN "playlists" p ON p."id" = i."playlistId"
  WHERE i."mixId" = m."id" AND i."byOwner" AND p."order" = 'date'
  ORDER BY i."addedAt" LIMIT 1
) show ON true`;

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === 'P2002';
}

/** Ce que l'accueil propose d'écouter, et ce qu'il annonce. */
@Injectable()
export class MenuService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Les mix du jour, le premier étant celui à la une. La première visite du
   * jour tire le menu et l'enregistre : rien d'autre ne tourne à minuit.
   */
  async findToday(currentUserId?: string, now = new Date()) {
    const day = parisDay(now);
    const menu = await this.read(day, currentUserId);
    if (menu.length > 0) return { items: menu };
    await this.draw(day);
    return { items: await this.read(day, currentUserId) };
  }

  /**
   * Un mix du catalogue, avec la même égalité que le menu, sans rien
   * enregistrer. Un compte connecté ne retombe pas sur un mix qu'il vient
   * d'écouter, sauf s'il les a tous écoutés : la lecture ne doit pas s'arrêter.
   */
  async findRandom(currentUserId?: string) {
    const [catalogue, listened] = await Promise.all([
      this.candidates(),
      this.listenedMixIds(currentUserId),
    ]);
    const unlistened = catalogue.filter(({ id }) => !listened.has(id));
    const candidates = unlistened.length > 0 ? unlistened : catalogue;
    // L'historique des menus ne compte pas ici : tout mix peut sortir.
    const [id] = drawMixes(
      candidates.map((mix) => ({ ...mix, lastServed: null })),
      1,
    );
    const mix = id
      ? await this.prisma.mix.findUnique({
          where: { id },
          ...buildMixInclude(currentUserId),
        })
      : null;
    return { mix: mix && toMixResponse(mix) };
  }

  /**
   * Les derniers dépôts, ceux d'un même jour, d'un même compte et d'une même
   * émission n'en faisant qu'un. Groupés en base : un import de deux cents mix
   * cacherait sinon tout ce qui le précède. `mix` est le plus récent du groupe.
   */
  async listArrivals() {
    const groups = await this.prisma.$queryRaw<
      { mixId: string; count: number }[]
    >`
      SELECT (array_agg(m."id" ORDER BY m."createdAt" DESC, m."id"))[1] AS "mixId",
             count(*)::int AS "count"
      FROM "mixes" m
      ${SHOW_OF_MIX}
      GROUP BY m."userId", show."playlistId",
               (m."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Paris')::date
      ORDER BY max(m."createdAt") DESC, "mixId"
      LIMIT ${ARRIVALS_SIZE}
    `;
    const mixes = await this.prisma.mix.findMany({
      where: { id: { in: groups.map(({ mixId }) => mixId) } },
      ...buildMixInclude(),
    });
    const mixById = new Map(mixes.map((mix) => [mix.id, mix]));
    return {
      items: groups.flatMap(({ mixId, count }) => {
        // Supprimé entre les deux requêtes.
        const mix = mixById.get(mixId);
        return mix ? [{ count, mix: toMixResponse(mix) }] : [];
      }),
    };
  }

  private async read(day: Date, currentUserId?: string) {
    const items = await this.prisma.menuItem.findMany({
      where: { day },
      orderBy: { position: 'asc' },
      select: { mix: buildMixInclude(currentUserId) },
    });
    return items.map(({ mix }) => toMixResponse(mix));
  }

  private async draw(day: Date): Promise<void> {
    const candidates = await this.candidates();
    const plays = new Map(candidates.map((mix) => [mix.id, mix.playsCount]));
    const drawn = drawMixes(candidates, MENU_SIZE);
    try {
      await this.prisma.menuItem.createMany({
        data: drawn.map((mixId, position) => ({
          day,
          position,
          mixId,
          playsBefore: plays.get(mixId)!,
        })),
      });
    } catch (error) {
      // Un autre visiteur a tiré le menu entre-temps : c'est le sien qui vaut.
      if (!isUniqueViolation(error)) throw error;
    }
  }

  private async listenedMixIds(userId?: string): Promise<Set<string>> {
    if (!userId) return new Set();
    const lines = await this.prisma.playHistory.findMany({
      where: listenedBy(userId),
      select: { mixId: true },
    });
    return new Set(lines.map(({ mixId }) => mixId));
  }

  /** Tout le catalogue, avec le dernier passage de chaque mix au menu. */
  private candidates() {
    return this.prisma.$queryRaw<(Candidate & { playsCount: number })[]>`
      SELECT m."id", m."userId", m."playsCount", show."playlistId" AS "showId",
             served."rank" AS "lastServed"
      FROM "mixes" m
      ${SHOW_OF_MIX}
      LEFT JOIN (
        SELECT "mixId", max(("day" - DATE '2026-01-01') * 100 + "position")::int AS "rank"
        FROM "menu_items" GROUP BY "mixId"
      ) served ON served."mixId" = m."id"
    `;
  }
}
