import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import type { PrismaService as Prisma } from '../src/prisma/prisma.service';
import {
  findAccount,
  requireAccount,
  sameName,
} from '../src/users/account-by-name';

/**
 * La casse et les jokers d'`ILIKE` n'existent que dans la base : un double de
 * Prisma n'en prouverait rien.
 */
const MIGRATIONS = join(__dirname, '../prisma/migrations');
const BASE = `tambouille_e2e_noms_${process.pid}`;

describe('Un compte par son nom, sur une vraie base (e2e)', () => {
  const origine = process.env.DATABASE_URL!;
  let admin: Client;
  let prisma: Prisma;

  const trouver = async (nom: string) =>
    (await findAccount(prisma, nom, { select: { username: true } }))?.username;

  beforeAll(async () => {
    admin = new Client({ connectionString: origine });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${BASE}`);
    const url = new URL(origine);
    url.pathname = `/${BASE}`;
    process.env.DATABASE_URL = url.toString();

    const db = new Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    for (const nom of readdirSync(MIGRATIONS)
      .filter((nom) => /^\d/.test(nom))
      .sort())
      await db.query(
        readFileSync(join(MIGRATIONS, nom, 'migration.sql'), 'utf8'),
      );
    // `jeanXb` avant `jean_b` : un joker rendrait le premier venu.
    for (const nom of ['jeanXb', 'jean_b', 'Nelly', 'nelly', 'Lenta-po'])
      await db.query(
        `INSERT INTO users (id, email, username, "displayName", "updatedAt")
         VALUES ($1, $1 || '@test', $1, $1, now())`,
        [nom],
      );
    await db.end();

    const { PrismaService } = await import('../src/prisma/prisma.service.js');
    prisma = new PrismaService();
  }, 60_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    process.env.DATABASE_URL = origine;
    await admin.query(`DROP DATABASE IF EXISTS ${BASE} WITH (FORCE)`);
    await admin.end();
  });

  it('ignore la casse', async () => {
    expect(await trouver('LENTA-PO')).toBe('Lenta-po');
  });

  it('préfère le nom exact quand deux comptes ne diffèrent que par la casse', async () => {
    expect(await trouver('Nelly')).toBe('Nelly');
    expect(await trouver('nelly')).toBe('nelly');
  });

  it('ne prend ni `_` ni `%` pour un joker', async () => {
    expect(await trouver('JEAN_B')).toBe('jean_b');
    expect(await trouver('Lenta_po')).toBeUndefined();
    expect(await trouver('%')).toBeUndefined();
    expect(await trouver('\\')).toBeUndefined();
    // Sans échappement, Prisma rend bien les deux : c'est le piège évité.
    const compter = (username: object) =>
      prisma.user.count({ where: { username } });
    expect(await compter({ equals: 'jean_b', mode: 'insensitive' })).toBe(2);
    expect(await compter(sameName('jean_b'))).toBe(1);
  });

  it('répond 404 quand le nom ne désigne personne', async () => {
    await expect(
      requireAccount(prisma, 'fantome', { select: { id: true } }),
    ).rejects.toMatchObject({ status: 404 });
  });
});
