/**
 * Efface les fichiers déposés que plus rien ne désigne : ceux d'un compte
 * supprimé, d'une photo remplacée ou d'un envoi refusé, d'avant le module
 * `stored-files`.
 *
 * À BLANC PAR DÉFAUT. Rien n'est effacé sans `--apply`, et rien ne se rattrape
 * ensuite : lire la liste d'abord.
 *
 *     npm run clean:stored-files
 *     node dist/src/scripts/clean-stored-files.js --apply   # en production
 *
 * `--apply` exige que `FRONTEND_URL` soit celle du site en ligne. Une copie
 * locale peut partager le stockage de la production sans en avoir la base :
 * tous les vrais fichiers y passeraient pour des oublis.
 */
import 'dotenv/config';
import { PrismaService } from '../prisma/prisma.service';
import { R2FileStore } from '../stored-files/r2-file-store';
import { StoredFilesService } from '../stored-files/stored-files.service';

export const USAGE = 'Usage : clean-stored-files [--apply]';

export function isOnline(frontendUrl: string | undefined): boolean {
  if (!frontendUrl || !URL.canParse(frontendUrl)) return false;
  const { protocol, hostname } = new URL(frontendUrl);
  return protocol === 'https:' && hostname !== 'localhost';
}

const mio = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} Mio`;

export async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  if (args.some((arg) => arg !== '--apply')) {
    console.error(USAGE);
    process.exitCode = 2;
    return;
  }
  if (apply && !isOnline(process.env.FRONTEND_URL)) {
    console.error(
      'Refusé : --apply ne marche qu’en production (FRONTEND_URL en https).',
    );
    process.exitCode = 2;
    return;
  }

  const prisma = new PrismaService();
  try {
    const files = new StoredFilesService(prisma, new R2FileStore());
    console.log(`Stockage : ${process.env.R2_BUCKET_NAME}\n`);
    const { orphans, total } = await files.orphans();
    for (const { key, bytes, modifiedAt } of orphans) {
      console.log(
        `  ${key}  ${mio(bytes)}  ${modifiedAt.toISOString().slice(0, 10)}`,
      );
    }
    const weight = orphans.reduce((sum, { bytes }) => sum + bytes, 0);
    console.log(
      `\n${orphans.length} fichiers que rien ne désigne sur ${total}, ${mio(weight)}`,
    );
    if (!apply) {
      console.log('À BLANC — rien n’est effacé. Ajouter --apply pour agir.');
      return;
    }

    await files.erase(orphans.map(({ key }) => key));
    // Un effacement raté ne lève pas : seule une relecture le dit.
    const left = (await files.orphans()).orphans.length;
    console.log(`${orphans.length - left} effacés, ${left} en échec`);
    if (left > 0) process.exitCode = 1;
  } catch (error) {
    console.error(String(error));
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  void main();
}
