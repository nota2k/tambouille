import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import type { MenuService as Menu } from '../src/mixes/menu.service';
import type { PrismaService as Prisma } from '../src/prisma/prisma.service';

/**
 * Ce qui, dans le menu, ne se prouve que sur une base : l'unicité quand deux
 * visites arrivent ensemble, l'historique, et le regroupement des dépôts.
 * Comme `playlists.e2e-spec.ts`, la suite crée sa propre base.
 */
const MIGRATIONS = join(__dirname, '../prisma/migrations');
const BASE = `tambouille_menu_e2e_${process.pid}`;

describe('Menu du jour, sur une vraie base (e2e)', () => {
  const origine = process.env.DATABASE_URL!;
  let admin: Client;
  let db: Client;
  let prisma: Prisma;
  let menu: Menu;

  async function deposer(id: string, userId: string, date: string) {
    await db.query(
      `INSERT INTO mixes (id, title, slug, "userId", "createdAt", "updatedAt", "playsCount")
       VALUES ($1, $1, $1, $2, $3, $3, 7)`,
      [id, userId, date],
    );
  }
  async function ranger(mixId: string, playlistId: string, byOwner = true) {
    await db.query(
      `INSERT INTO playlist_items (id, position, "playlistId", "mixId", "byOwner")
       VALUES ($1 || $2, 0, $2, $1, $3)`,
      [mixId, playlistId, byOwner],
    );
  }
  const servis = async (jour: string) =>
    (await menu.findToday(undefined, new Date(jour))).items.map(({ id }) => id);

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

    for (const id of ['pierrot', 'nelly'])
      await db.query(
        `INSERT INTO users (id, email, username, "displayName", "updatedAt")
         VALUES ($1, $1 || '@test', $1, $1, now())`,
        [id],
      );
    for (const [id, order] of [
      ['emission', 'date'],
      ['selection', 'manual'],
    ])
      await db.query(
        `INSERT INTO playlists (id, title, slug, "order", "updatedAt", "userId")
         VALUES ($1, $1, $1, $2, now(), 'pierrot')`,
        [id, order],
      );
    // Un import de vingt épisodes, qui commence après tout le reste.
    for (let n = 10; n < 30; n++) {
      await deposer(`e${n}`, 'pierrot', `2026-12-31T20:${n}:00`);
      await ranger(`e${n}`, 'emission');
    }
    await deposer('p1', 'pierrot', '2026-12-31T19:00:00');
    // Une sélection à la main ne fait pas une émission.
    await ranger('p1', 'selection');
    await deposer('n1', 'nelly', '2026-12-31T18:00:00');
    // De part et d'autre de minuit à Paris, le même jour en temps universel.
    await deposer('n2', 'nelly', '2026-12-30T22:59:00');
    await deposer('n3', 'nelly', '2026-12-30T23:01:00');
    for (let n = 4; n < 8; n++)
      await deposer(`n${n}`, 'nelly', `2026-01-0${n}T12:00:00`);

    /* eslint-disable @typescript-eslint/no-require-imports */
    const { PrismaService } =
      require('../src/prisma/prisma.service') as typeof import('../src/prisma/prisma.service');
    const { MenuService } =
      require('../src/mixes/menu.service') as typeof import('../src/mixes/menu.service');
    /* eslint-enable @typescript-eslint/no-require-imports */
    prisma = new PrismaService();
    menu = new MenuService(prisma);
  }, 60_000);

  afterAll(async () => {
    process.env.DATABASE_URL = origine;
    await prisma?.$disconnect();
    await db?.end();
    await admin?.query(`DROP DATABASE IF EXISTS ${BASE}`);
    await admin?.end();
  });

  it('sert un seul menu à dix visites simultanées, puis toute la journée', async () => {
    const menus = await Promise.all(
      Array.from({ length: 10 }, () => servis('2027-01-01T08:00:00Z')),
    );
    expect(new Set(menus.map(String)).size).toBe(1);
    expect(menus[0]).toHaveLength(6);
    expect(menus[0].filter((id) => id.startsWith('n'))).toHaveLength(3);
    // Un nouveau mix n'y change rien, et le menu tient jusqu'à minuit à Paris.
    await deposer('p2', 'pierrot', '2026-01-01T12:00:00');
    expect(await servis('2027-01-01T22:59:00Z')).toEqual(menus[0]);
    const { rows } = await db.query<{ playsBefore: number }>(
      `SELECT DISTINCT "playsBefore" FROM menu_items`,
    );
    expect(rows).toEqual([{ playsBefore: 7 }]);
  });

  it('change à minuit à Paris, et sert d’abord ce qui n’est pas passé', async () => {
    const hier = await servis('2027-01-01T12:00:00Z');
    const demain = await servis('2027-01-01T23:00:00Z');
    // Sept mix à Nelly, trois par jour : les six premiers passages diffèrent.
    const deNelly = [...hier, ...demain].filter((id) => id.startsWith('n'));
    expect(new Set(deNelly).size).toBe(6);
    const surlendemain = await servis('2027-01-02T23:00:00Z');
    const reste = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7'].find(
      (id) => !deNelly.includes(id),
    );
    expect(surlendemain).toContain(reste);
  });

  it('retire un mix supprimé sans le remplacer', async () => {
    const [une, suivant] = await servis('2027-01-01T12:00:00Z');
    await db.query(`DELETE FROM mixes WHERE id = $1`, [une]);
    const reste = await servis('2027-01-01T12:00:00Z');
    expect(reste).toHaveLength(5);
    expect(reste[0]).toBe(suivant);
  });

  it('sert un mix au hasard sans toucher à l’historique', async () => {
    const compter = () => prisma.menuItem.count();
    const avant = await compter();
    const { mix } = await menu.findRandom('nelly');
    expect(mix).toMatchObject({ isFavorited: false });
    expect(await compter()).toBe(avant);
  });

  it('groupe les dépôts par compte, émission et jour à Paris', async () => {
    // Repartir du catalogue entier : un test a supprimé un mix.
    await db.query(`DELETE FROM mixes`);
    for (let n = 10; n < 30; n++) {
      await deposer(`e${n}`, 'pierrot', `2026-12-31T20:${n}:00`);
      await ranger(`e${n}`, 'emission');
    }
    await deposer('p1', 'pierrot', '2026-12-31T19:00:00');
    await deposer('n1', 'nelly', '2026-12-31T18:00:00');
    await deposer('n3', 'nelly', '2026-12-30T23:01:00');
    await deposer('n2', 'nelly', '2026-12-30T22:59:00');
    for (const n of [4, 5, 6]) {
      await deposer(`n${n}`, 'nelly', `2026-01-0${n}T12:00:00`);
    }
    const { items } = await menu.listArrivals();
    expect(
      items.map(({ count, mix }) => [mix.id, count, mix.playlist?.id ?? null]),
    ).toEqual([
      ['e29', 20, 'emission'],
      ['p1', 1, null],
      // n3 est du 31 à Paris, comme n1 ; n2 du 30.
      ['n1', 2, null],
      ['n2', 1, null],
      ['n6', 1, null],
    ]);
  });
});
