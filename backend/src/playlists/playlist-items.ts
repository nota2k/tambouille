import type { Prisma } from '../../generated/prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

/**
 * Exécute `work` en tenant la ligne de la playlist. Ajouter, déplacer et changer
 * d'ordre lisent des positions avant d'en écrire : à deux en même temps, elles
 * s'écraseraient.
 */
export function withPlaylistLock<T>(
  prisma: PrismaService,
  playlistId: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM playlists WHERE id = ${playlistId} FOR UPDATE`;
    return work(tx);
  });
}

/** Ajoute un mix à la fin. Déjà là, il ne bouge pas et garde sa date d'ajout. */
export async function appendMix(
  prisma: PrismaService,
  playlistId: string,
  mixId: string,
  byOwner: boolean,
): Promise<void> {
  await withPlaylistLock(prisma, playlistId, async (tx) => {
    const last = await tx.playlistItem.findFirst({
      where: { playlistId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    await tx.playlistItem.upsert({
      where: { playlistId_mixId: { playlistId, mixId } },
      create: {
        playlistId,
        mixId,
        byOwner,
        position: (last?.position ?? -1) + 1,
      },
      update: {},
    });
  });
}

/** Réécrit les positions dans l'ordre reçu, en une requête. */
export async function renumber(
  tx: Prisma.TransactionClient,
  playlistId: string,
  mixIds: string[],
): Promise<void> {
  await tx.$executeRaw`
    UPDATE "playlist_items" i SET "position" = o.rang - 1
    FROM unnest(${mixIds}::text[]) WITH ORDINALITY AS o("mixId", rang)
    WHERE i."playlistId" = ${playlistId} AND i."mixId" = o."mixId"
  `;
}
