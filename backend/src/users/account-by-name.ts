import { NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

type Shape = Pick<Prisma.UserDefaultArgs, 'select' | 'include'>;

/**
 * Le filtre « ce nom, à la casse près ».
 *
 * Prisma compare sans casse avec `ILIKE`, où `_`, `%` et `\` sont des jokers.
 * Or `_` est permis dans un nom de compte : sans échappement, `jean_b`
 * désignerait aussi `jeanXb`.
 */
export function sameName(name: string) {
  return {
    equals: name.replace(/[\\%_]/g, '\\$&'),
    mode: 'insensitive' as const,
  };
}

/**
 * Le compte que désigne un nom public, ou `null`.
 *
 * La casse ne compte pas : une adresse recopiée à la main ne doit pas échouer
 * sur une majuscule. Le nom exact passe d'abord. Il profite de l'index, et il
 * départage deux comptes anciens que seule la casse distingue.
 */
export async function findAccount<T extends Shape>(
  prisma: PrismaService,
  name: string,
  shape: T,
): Promise<Prisma.UserGetPayload<T> | null> {
  const found =
    (await prisma.user.findUnique({ where: { username: name }, ...shape })) ??
    (await prisma.user.findFirst({
      where: { username: sameName(name) },
      // Sans ordre, deux lectures de la même adresse pourraient diverger.
      orderBy: { createdAt: 'asc' },
      ...shape,
    }));
  return found as Prisma.UserGetPayload<T> | null;
}

/** Comme `findAccount`, mais répond 404 quand le nom ne désigne personne. */
export async function requireAccount<T extends Shape>(
  prisma: PrismaService,
  name: string,
  shape: T,
): Promise<Prisma.UserGetPayload<T>> {
  const account = await findAccount(prisma, name, shape);
  if (!account) throw new NotFoundException('Compte introuvable');
  return account;
}
