/**
 * Donne ou retire à un compte le droit d'administrer Tambouille. Aucune route ne
 * le fait : il faut un accès au serveur.
 *
 *     npm run admin:set -- nota2k
 *     npm run admin:set -- nota2k --revoke
 *     node dist/src/scripts/set-admin.js nota2k   # en production
 */
import 'dotenv/config';
import { PrismaService } from '../prisma/prisma.service';
import { findAccount } from '../users/account-by-name';

export const USAGE = 'Usage : set-admin <compte> [--revoke]';

export async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const names = args.filter((arg) => !arg.startsWith('-'));
  // Une faute de frappe sur `--revoke` ne doit pas donner le droit à la place.
  if (
    names.length !== 1 ||
    args.some((arg) => arg.startsWith('-') && arg !== '--revoke')
  ) {
    console.error(USAGE);
    process.exitCode = 2;
    return;
  }
  const isAdmin = !args.includes('--revoke');

  const prisma = new PrismaService();
  try {
    const account = await findAccount(prisma, names[0], {
      select: { id: true, username: true },
    });
    if (!account) {
      console.error(`Compte introuvable : ${names[0]}`);
      process.exitCode = 1;
      return;
    }
    await prisma.user.update({
      where: { id: account.id },
      data: { isAdmin },
    });
    console.log(
      `${account.username} ${isAdmin ? 'peut' : 'ne peut plus'} administrer Tambouille`,
    );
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
