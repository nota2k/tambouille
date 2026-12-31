import type { PrismaService } from '../prisma/prisma.service';

/** Ce que la colonne `order` admet. */
export const PLAYLIST_ORDERS = ['manual', 'date'] as const;
export type PlaylistOrder = (typeof PLAYLIST_ORDERS)[number];

/**
 * L'ordre dans lequel une playlist se lit. Les dernières clés départagent : sans
 * elles, un mix pourrait sortir sur deux pages et un autre sur aucune.
 */
export function itemsOrderBy(order: string) {
  return order === 'date'
    ? [{ mix: { publishedAt: 'desc' as const } }, { mixId: 'desc' as const }]
    : [
        { position: 'asc' as const },
        { addedAt: 'asc' as const },
        { id: 'asc' as const },
      ];
}

/** Assez pour la mosaïque. */
const MOSAIC_SIZE = 4;

/**
 * Les pochettes des premiers mix de chaque playlist, dans son ordre à elle.
 *
 * Partagé par la page, le flux et l'aperçu, qui doivent montrer la même image.
 * En SQL : l'ordre varie d'une ligne à l'autre, ce qu'un `include` ne sait pas
 * dire, et une requête par playlist en ferait cinquante par page.
 */
export async function mosaicCovers(
  prisma: PrismaService,
  playlistIds: string[],
): Promise<Map<string, string[]>> {
  const covers = new Map<string, string[]>();
  if (playlistIds.length === 0) return covers;
  const rows = await prisma.$queryRaw<
    { playlistId: string; coverUrl: string }[]
  >`
    SELECT "playlistId", "coverUrl" FROM (
      SELECT i."playlistId", m."coverUrl", row_number() OVER (
        PARTITION BY i."playlistId"
        ORDER BY
          CASE WHEN p."order" = 'date' THEN m."publishedAt" END DESC,
          CASE WHEN p."order" = 'date' THEN m."id" END DESC,
          i."position", i."addedAt", i."id"
      ) AS rang
      FROM "playlist_items" i
      JOIN "playlists" p ON p."id" = i."playlistId"
      JOIN "mixes" m ON m."id" = i."mixId"
      WHERE i."playlistId" = ANY(${playlistIds}) AND m."coverUrl" IS NOT NULL
    ) classes
    WHERE rang <= ${MOSAIC_SIZE}
    ORDER BY "playlistId", rang
  `;
  for (const { playlistId, coverUrl } of rows) {
    covers.set(playlistId, [...(covers.get(playlistId) ?? []), coverUrl]);
  }
  return covers;
}

/** L'image unique d'une playlist : sa pochette, ou celle de son premier mix. */
export async function playlistCover(
  prisma: PrismaService,
  playlist: { id: string; coverUrl: string | null },
): Promise<string | null> {
  if (playlist.coverUrl) return playlist.coverUrl;
  const covers = await mosaicCovers(prisma, [playlist.id]);
  return covers.get(playlist.id)?.[0] ?? null;
}

/**
 * L'adresse publique d'une playlist. Par identifiant quand il lui manque un
 * slug, ou un nom à son compte : la page se lit des deux façons.
 */
export function playlistPageUrl(
  site: string,
  playlist: {
    id: string;
    slug: string | null;
    user: { username: string | null };
  },
): string {
  const { id, slug, user } = playlist;
  return slug && user.username
    ? `${site}/playlists/${encodeURIComponent(user.username)}/${encodeURIComponent(slug)}`
    : `${site}/playlists/${id}`;
}
