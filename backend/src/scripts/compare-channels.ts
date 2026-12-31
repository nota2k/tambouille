/**
 * Dit si tout ce que les chaînes contenaient se retrouve dans les playlists.
 *
 * Ne modifie rien. À lancer juste après la mise en ligne de la fusion : pendant
 * quelques secondes, l'ancien code a pu écrire dans l'ancien modèle après la
 * copie. Lancé plus tard, il signale aussi ce que les comptes ont retiré depuis.
 *
 * Sort en erreur au premier écart. La migration qui supprime l'ancien modèle ne
 * s'écrit qu'après une comparaison sans écart.
 */
import 'dotenv/config';
import { PrismaService } from '../prisma/prisma.service';

export interface Ecart {
  quoi: string;
  id: string;
}

export function comparer(prisma: PrismaService): Promise<Ecart[]> {
  return prisma.$queryRaw<Ecart[]>`
    SELECT 'chaîne absente' AS quoi, c."id" AS id FROM "channels" c
    WHERE NOT EXISTS (SELECT 1 FROM "playlists" p WHERE p."id" = c."id")
    UNION ALL
    SELECT 'mix hors de sa playlist', m."id" FROM "mixes" m
    WHERE m."channelId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "playlist_items" i
      WHERE i."playlistId" = m."channelId" AND i."mixId" = m."id")
    UNION ALL
    SELECT 'abonnement absent', f."userId" || ' → ' || f."channelId" FROM "channel_follows" f
    WHERE NOT EXISTS (
      SELECT 1 FROM "playlist_follows" pf
      WHERE pf."userId" = f."userId" AND pf."playlistId" = f."channelId")
    UNION ALL
    SELECT 'source absente', s."channelId" FROM "channel_sources" s
    WHERE NOT EXISTS (
      SELECT 1 FROM "playlist_sources" ps WHERE ps."playlistId" = s."channelId")
    UNION ALL
    SELECT 'épisode absent du registre', s."channelId" || ' ' || r."ref"
    FROM "channel_source_items" r
    JOIN "channel_sources" s ON s."id" = r."channelSourceId"
    WHERE NOT EXISTS (
      SELECT 1 FROM "playlist_source_items" pr
      JOIN "playlist_sources" ps ON ps."id" = pr."playlistSourceId"
      WHERE ps."playlistId" = s."channelId" AND pr."ref" = r."ref")
    UNION ALL
    SELECT 'playlist sans adresse lisible', p."id" FROM "playlists" p
    WHERE p."slug" IS NULL
    UNION ALL
    SELECT 'auteur mal noté', i."id" FROM "playlist_items" i
    JOIN "playlists" p ON p."id" = i."playlistId"
    JOIN "mixes" m ON m."id" = i."mixId"
    WHERE i."byOwner" <> (p."userId" = m."userId")
  `;
}

export async function main(): Promise<void> {
  const prisma = new PrismaService();
  try {
    const ecarts = await comparer(prisma);
    for (const { quoi, id } of ecarts) console.log(`  ${quoi} : ${id}`);
    console.log(ecarts.length ? `\n${ecarts.length} écarts` : 'Aucun écart');
    process.exitCode = ecarts.length ? 1 : 0;
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  void main();
}
