import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import type { MenuService as Menu } from '../src/mixes/menu.service';
import type { MixesService as Mixes } from '../src/mixes/mixes.service';
import type { PrismaService as Prisma } from '../src/prisma/prisma.service';

/**
 * Le statut « écouté » se joue entre plusieurs requêtes : ce qui compte est ce
 * que la base retient, envois simultanés compris. Comme `menu.e2e-spec.ts`, la
 * suite crée sa propre base.
 */
const MIGRATIONS = join(__dirname, '../prisma/migrations');
const BASE = `tambouille_listening_e2e_${process.pid}`;
const MINUTE = 60;
const HOUR_MS = 60 * 60 * 1000;

describe('Mix écoutés, sur une vraie base (e2e)', () => {
  const origine = process.env.DATABASE_URL!;
  let admin: Client;
  let db: Client;
  let prisma: Prisma;
  let mixes: Mixes;
  let menu: Menu;

  async function deposer(id: string, durationSec: number | null) {
    await db.query(
      `INSERT INTO mixes (id, title, slug, "userId", "updatedAt", "durationSec", tags)
       VALUES ($1, $1, $1, 'pierrot', now(), $2, '{dub}')`,
      [id, durationSec],
    );
  }
  /** Joue `minutes`, par envois d'une minute comme le fait le lecteur. */
  async function ecouter(mixId: string, minutes: number, userId = 'nelly') {
    for (let n = 0; n < minutes; n++)
      await mixes.registerListening(mixId, MINUTE, userId);
  }
  /** Recule la date où le mix est devenu écouté. */
  const vieillir = (mixId: string, hours: number) =>
    prisma.playHistory.updateMany({
      where: { mixId },
      data: { listenedAt: new Date(Date.now() - hours * HOUR_MS) },
    });
  const ecoute = async (mixId: string, userId?: string) =>
    (await mixes.findOne(mixId, userId)).isListened;

  beforeAll(async () => {
    admin = new Client({ connectionString: origine });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${BASE}`);
    const url = new URL(origine);
    url.pathname = `/${BASE}`;
    process.env.DATABASE_URL = url.toString();
    for (const nom of ['ACCOUNT_ID', 'ACCESS_KEY_ID', 'SECRET_ACCESS_KEY'])
      process.env[`R2_${nom}`] ??= 'test';
    process.env.R2_BUCKET_NAME ??= 'test';

    db = new Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    for (const nom of readdirSync(MIGRATIONS)
      .filter((nom) => /^\d/.test(nom))
      .sort())
      await db.query(
        readFileSync(join(MIGRATIONS, nom, 'migration.sql'), 'utf8'),
      );
    for (const id of ['pierrot', 'nelly', 'tristan'])
      await db.query(
        `INSERT INTO users (id, email, username, "displayName", "updatedAt")
         VALUES ($1, $1 || '@test', $1, $1, now())`,
        [id],
      );

    const { PrismaService } = await import('../src/prisma/prisma.service.js');
    const { MixesService } = await import('../src/mixes/mixes.service.js');
    const { MenuService } = await import('../src/mixes/menu.service.js');
    prisma = new PrismaService();
    mixes = new MixesService(prisma, {} as never, {} as never);
    menu = new MenuService(prisma);
  }, 60_000);

  afterAll(async () => {
    process.env.DATABASE_URL = origine;
    await prisma?.$disconnect();
    await db?.end();
    await admin?.query(`DROP DATABASE IF EXISTS ${BASE}`);
    await admin?.end();
  });

  beforeEach(async () => {
    await db.query(`DELETE FROM mixes`);
    await deposer('long', 20 * MINUTE);
    await deposer('autre', 20 * MINUTE);
  });

  it('est écouté au-delà de la moitié, d’une séance à l’autre', async () => {
    await ecouter('long', 10);
    expect(await ecoute('long', 'nelly')).toBe(false);
    await mixes.registerPlay('long', 'nelly');
    await mixes.registerListening('long', 1, 'nelly');
    expect(await ecoute('long', 'nelly')).toBe(true);
  });

  it('demande dix minutes quand la durée est inconnue', async () => {
    await deposer('inconnu', null);
    await ecouter('inconnu', 9);
    expect(await ecoute('inconnu', 'nelly')).toBe(false);
    await ecouter('inconnu', 1);
    expect(await ecoute('inconnu', 'nelly')).toBe(true);
  });

  it('additionne des envois simultanés sans en perdre', async () => {
    await Promise.all(Array.from({ length: 11 }, () => ecouter('long', 1)));
    const line = await prisma.playHistory.findFirstOrThrow();
    expect(line.playedSec).toBe(11 * MINUTE);
    expect(line.listenedAt).not.toBeNull();
  });

  it('ne le dit ni à un autre compte, ni à un visiteur', async () => {
    await ecouter('long', 11);
    expect(await ecoute('long', 'tristan')).toBe(false);
    expect(await ecoute('long')).toBe(false);
  });

  it('ne compte pas un lancement d’avant cette fonction', async () => {
    await mixes.registerPlay('long', 'nelly');
    expect(await ecoute('long', 'nelly')).toBe(false);
  });

  it('s’efface après 24 heures, et le temps repart de zéro', async () => {
    await ecouter('long', 11);
    await vieillir('long', 23);
    expect(await ecoute('long', 'nelly')).toBe(true);
    await vieillir('long', 24);
    expect(await ecoute('long', 'nelly')).toBe(false);

    await ecouter('long', 10);
    expect(await ecoute('long', 'nelly')).toBe(false);
    await ecouter('long', 1);
    expect(await ecoute('long', 'nelly')).toBe(true);
  });

  it('ne repousse pas l’échéance quand on réécoute', async () => {
    await ecouter('long', 11);
    await vieillir('long', 20);
    const before = await prisma.playHistory.findFirstOrThrow();
    await ecouter('long', 20);
    const after = await prisma.playHistory.findFirstOrThrow();
    expect(after.listenedAt).toEqual(before.listenedAt);
  });

  it('n’est jamais tiré au hasard, tant qu’il en reste d’autres', async () => {
    await ecouter('long', 11);
    for (let n = 0; n < 20; n++)
      expect((await menu.findRandom('nelly')).mix?.id).toBe('autre');

    const anonymous = new Set<string | undefined>();
    for (let n = 0; n < 60; n++)
      anonymous.add((await menu.findRandom()).mix?.id);
    expect(anonymous).toEqual(new Set(['long', 'autre']));
  });

  it('revient au tirage quand tout est écouté, ou après 24 heures', async () => {
    await ecouter('long', 11);
    await ecouter('autre', 11);
    expect((await menu.findRandom('nelly')).mix).toMatchObject({
      isListened: true,
    });

    await vieillir('long', 24);
    expect((await menu.findRandom('nelly')).mix?.id).toBe('long');
  });

  it('sort de la liste filtrée, total et tags compris', async () => {
    await ecouter('long', 11);
    const query = { unlistened: '1' as const, tags: 'dub' };
    const filtered = await mixes.findAll(query, 'nelly');
    expect(filtered.items.map(({ id }) => id)).toEqual(['autre']);
    expect(filtered.total).toBe(1);

    expect((await mixes.findAll({}, 'nelly')).total).toBe(2);
    // Sans compte, le filtre n'a rien à retirer.
    expect((await mixes.findAll(query)).total).toBe(2);
  });

  it('s’efface avec le compte', async () => {
    await ecouter('long', 11, 'tristan');
    await db.query(`DELETE FROM users WHERE id = 'tristan'`);
    expect(await prisma.playHistory.count()).toBe(0);
  });
});
