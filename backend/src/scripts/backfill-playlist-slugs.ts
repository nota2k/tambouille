/**
 * Donne une adresse lisible aux playlists d'avant la fusion avec les chaînes.
 *
 * À BLANC PAR DÉFAUT. Rien n'est écrit sans `--apply`.
 *
 * À lancer après la mise en ligne : en attendant, ces playlists se lisent par
 * leur identifiant. Le slug se calcule ici et non dans la migration, pour les
 * raisons données dans `backfill-slugs.ts`. Une chaîne garde le sien ; la
 * playlist de même titre reçoit un suffixe. Relançable.
 */
import 'dotenv/config';
import { slugUnique } from '../common/slug';
import { PrismaService } from '../prisma/prisma.service';
import { parseArgs } from './backfill-slugs';

export const USAGE = 'Usage : backfill-playlist-slugs [--apply]';

export async function backfill(
  prisma: PrismaService,
  apply: boolean,
): Promise<number> {
  const playlists = await prisma.playlist.findMany({
    orderBy: { createdAt: 'asc' },
    select: { id: true, title: true, slug: true, userId: true },
  });
  // En mémoire : à blanc, la base ne sait pas ce que la ligne d'avant a pris.
  const cle = (userId: string, slug: string) => `${userId}/${slug}`;
  const pris = new Set(
    playlists.flatMap(({ userId, slug }) => (slug ? cle(userId, slug) : [])),
  );
  let poses = 0;
  for (const { id, title, slug: deja, userId } of playlists) {
    if (deja) continue;
    const slug = await slugUnique(
      title,
      (candidat) => Promise.resolve(pris.has(cle(userId, candidat))),
      'playlist',
    );
    pris.add(cle(userId, slug));
    console.log(`  ${slug}${apply ? '' : '  [à blanc]'}   ← ${title}`);
    if (apply) {
      await prisma.playlist.update({ where: { id }, data: { slug } });
    }
    poses++;
  }
  console.log(`\n${poses} slugs posés, ${playlists.length - poses} déjà là`);
  return poses;
}

export async function main(): Promise<void> {
  let options: ReturnType<typeof parseArgs>;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (erreur) {
    console.error(`${(erreur as Error).message}\n${USAGE}`);
    process.exitCode = 2;
    return;
  }
  if (options.help) {
    console.log(USAGE);
    return;
  }
  const prisma = new PrismaService();
  try {
    await backfill(prisma, options.apply);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  void main();
}
