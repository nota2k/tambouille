import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import type { FourneesService as Fournees } from '../src/fournees/fournees.service';
import type { PrismaService as Prisma } from '../src/prisma/prisma.service';

/**
 * La reprise des fournées n'existe que dans sa migration : on la prouve sur une
 * base, préparée comme la production avant elle. Comme `menu.e2e-spec.ts`, la
 * suite crée sa propre base.
 */
const MIGRATIONS = join(__dirname, '../prisma/migrations');
const FOURNEES = '20270102000000_fournees';
const BASE = `tambouille_fournees_e2e_${process.pid}`;

// Les mix des trois fournées, moins `souvenir-des-sequelles` : il manque exprès.
const SLUGS = [
  'maladresse-ris-de-veau',
  'pronto-pyrolyse',
  'antimythes',
  'tabouiedire',
  'tumeur-belge-dj-pute-acier-2015',
  'total-eclipse-of-the-fun-by-dj-holowestcaust',
  'passages-pas-sages',
  'go-go-america-want-9',
  'want-12',
  'extatic-london-dancefloor-want-13',
  'welcome-to-our-new-galaxy-want-06',
];

const INTRO_HIVER =
  'Il fait noir à 16 h et ça nous va. Cinq mix pour la saison creuse : drone lent, deux heures de dub sous la pluie, et un set enregistré dans une cave à 3 h du matin sans public.';

describe('Fournées en base, sur une vraie base (e2e)', () => {
  let admin: Client;
  let db: Client;

  const migrer = (nom: string) =>
    db.query(readFileSync(join(MIGRATIONS, nom, 'migration.sql'), 'utf8'));

  const mixDe = async (number: number) => {
    const { rows } = await db.query<{ slug: string }>(
      `SELECT m.slug FROM fournees f
       JOIN fournee_mixes fm ON fm."fourneeId" = f.id
       JOIN mixes m ON m.id = fm."mixId"
       WHERE f.number = $1 ORDER BY fm.position`,
      [number],
    );
    return rows.map(({ slug }) => slug);
  };

  beforeAll(async () => {
    const origine = process.env.DATABASE_URL!;
    admin = new Client({ connectionString: origine });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${BASE}`);
    const url = new URL(origine);
    url.pathname = `/${BASE}`;
    db = new Client({ connectionString: url.toString() });
    await db.connect();

    for (const nom of readdirSync(MIGRATIONS)
      .filter((nom) => /^\d/.test(nom) && nom < FOURNEES)
      .sort())
      await migrer(nom);

    // `Nota2K` : la reprise ne doit pas tenir compte de la casse. `autre`
    // publie le mix manquant : la reprise ne doit pas le prendre chez lui.
    for (const id of ['Nota2K', 'autre'])
      await db.query(
        `INSERT INTO users (id, email, username, "displayName", "updatedAt")
         VALUES ($1, $1 || '@test', $1, $1, now())`,
        [id],
      );
    for (const [userId, slug] of [
      ...SLUGS.map((slug) => ['Nota2K', slug]),
      ['autre', 'souvenir-des-sequelles'],
    ])
      await db.query(
        `INSERT INTO mixes (id, title, slug, "userId", "updatedAt")
         VALUES ($1, $1, $1, $2, now())`,
        [slug, userId],
      );

    await migrer(FOURNEES);
  }, 60_000);

  afterAll(async () => {
    await db?.end();
    await admin?.query(`DROP DATABASE IF EXISTS ${BASE}`);
    await admin?.end();
  });

  it('reprend les fournées 18, 19 et 20 avec leurs mix, dans l’ordre', async () => {
    const lignes = await db.query<{ number: number; status: string }>(
      `SELECT f.number, f.status, f.color, f."startsOn"::text, f."endsOn"::text, array_agg(m.slug ORDER BY fm.position) AS slugs
       FROM fournees f LEFT JOIN fournee_mixes fm ON fm."fourneeId" = f.id LEFT JOIN mixes m ON m.id = fm."mixId"
       GROUP BY f.id ORDER BY f.number`,
    );
    expect(lignes.rows.map(({ number, status }) => [number, status])).toEqual([
      [18, 'paused'],
      [19, 'paused'],
      [20, 'published'],
    ]);
    expect(lignes.rows[2]).toMatchObject({
      color: '#ff37ff',
      startsOn: '2026-11-14',
      endsOn: '2026-12-12',
      slugs: [
        'go-go-america-want-9',
        'want-12',
        'extatic-london-dancefloor-want-13',
        'welcome-to-our-new-galaxy-want-06',
      ],
    });
    // Le mix absent de la base est omis, sans faire échouer la migration.
    expect(await mixDe(18)).toEqual([
      'maladresse-ris-de-veau',
      'pronto-pyrolyse',
      'antimythes',
    ]);
    expect(await mixDe(19)).toEqual([
      'tabouiedire',
      'tumeur-belge-dj-pute-acier-2015',
      'total-eclipse-of-the-fun-by-dj-holowestcaust',
      'passages-pas-sages',
    ]);
  });

  it('recopie les textes des anciens fichiers', async () => {
    const { rows } = await db.query(
      `SELECT id, layout, title, period, color, inverted, curator, intro,
              "startsOn"::text, "endsOn"::text
       FROM fournees ORDER BY number`,
    );
    expect(rows).toEqual([
      {
        id: 'fournee-18',
        layout: 'tall',
        title: 'Nuit de quinze heures',
        period: "Tout l'hiver",
        color: '#2D5FA8',
        inverted: false,
        curator: 'pierrot',
        intro: INTRO_HIVER,
        startsOn: '2025-12-01',
        endsOn: '2027-01-02',
      },
      {
        id: 'fournee-19',
        layout: 'tall',
        title: 'Danser tout droit',
        period: "Tout l'hiver",
        color: '#1D2632',
        inverted: false,
        curator: 'Nelly',
        intro: INTRO_HIVER,
        startsOn: '2025-12-01',
        endsOn: '2027-01-02',
      },
      {
        id: 'fournee-20',
        layout: 'large',
        title: 'I want WANT !',
        period: "Jusqu'au 12 décembre",
        color: '#ff37ff',
        inverted: false,
        curator: 'nota2k',
        intro:
          "On met à l'honneur cette émission qui met la patate avec une petite selection de mix",
        startsOn: '2026-11-14',
        endsOn: '2026-12-12',
      },
    ]);
  });

  it('supprimer un mix le retire de sa fournée', async () => {
    await db.query(`DELETE FROM mixes WHERE slug = 'want-12'`);
    expect(await mixDe(20)).toHaveLength(3);
  });

  it('ne donne le droit d’administrer à aucun compte existant', async () => {
    const { rows } = await db.query(`SELECT DISTINCT "isAdmin" FROM users`);
    expect(rows).toEqual([{ isAdmin: false }]);
  });

  describe('par le service', () => {
    const origine = process.env.DATABASE_URL!;
    const ids = ['a', 'b', 'c', 'd', 'e'];
    let prisma: Prisma;
    let fournees: Fournees;

    const draft = (number: number, startsOn: string, endsOn: string) =>
      fournees.create({
        number,
        title: `n°${number}`,
        period: 'Janvier',
        curator: 'nelly',
        intro: 'Quatre mix.',
        startsOn,
        endsOn,
        mixIds: ids.slice(0, 4),
      });
    const published = async (
      number: number,
      startsOn = '2027-01-04',
      endsOn = '2027-01-31',
    ) => fournees.publish((await draft(number, startsOn, endsOn)).id);
    const shown = async (at: string) =>
      (await fournees.current(undefined, new Date(at))).fournee?.number ?? null;
    const order = async (id: string) =>
      (await fournees.findOne(id)).mixes.map((mix) => mix.id);

    beforeAll(async () => {
      const url = new URL(origine);
      url.pathname = `/${BASE}`;
      process.env.DATABASE_URL = url.toString();
      for (const nom of ['ACCOUNT_ID', 'ACCESS_KEY_ID', 'SECRET_ACCESS_KEY'])
        process.env[`R2_${nom}`] ??= 'test';
      process.env.R2_BUCKET_NAME ??= 'test';
      // Le client Prisma attend le schéma d'aujourd'hui.
      for (const nom of readdirSync(MIGRATIONS)
        .filter((nom) => /^\d/.test(nom) && nom > FOURNEES)
        .sort())
        await migrer(nom);
      for (const id of ids)
        await db.query(
          `INSERT INTO mixes (id, title, slug, "userId", "updatedAt")
           VALUES ($1, $1, $1, 'autre', now())`,
          [id],
        );
      const { PrismaService } = await import('../src/prisma/prisma.service.js');
      const { FourneesService } =
        await import('../src/fournees/fournees.service.js');
      prisma = new PrismaService();
      fournees = new FourneesService(prisma);
    }, 60_000);

    afterAll(async () => {
      process.env.DATABASE_URL = origine;
      await prisma?.$disconnect();
    });

    beforeEach(async () => {
      await db.query(`DELETE FROM fournees WHERE number > 100`);
    });

    it('sort du premier au dernier jour, à l’heure de Paris', async () => {
      await published(101);
      expect(await shown('2027-01-03T22:59:00Z')).toBeNull();
      expect(await shown('2027-01-03T23:00:00Z')).toBe(101);
      expect(await shown('2027-01-31T22:59:00Z')).toBe(101);
      expect(await shown('2027-01-31T23:00:00Z')).toBeNull();
      // Les jours relus sont ceux qu'on a écrits.
      const { items } = await fournees.list();
      expect(items[0]).toMatchObject({
        number: 101,
        startsOn: '2027-01-04',
        endsOn: '2027-01-31',
      });
    });

    it('préfère le début le plus récent, puis le plus grand numéro', async () => {
      await published(103, '2027-01-04');
      await published(102, '2027-01-10');
      expect(await shown('2027-01-15T12:00:00Z')).toBe(102);
      await published(104, '2027-01-10');
      expect(await shown('2027-01-15T12:00:00Z')).toBe(104);
    });

    it('ne sort ni un brouillon ni une fournée en veille', async () => {
      await draft(105, '2027-01-04', '2027-01-31');
      const { id } = await published(106);
      await fournees.pause(id);
      expect(await shown('2027-01-15T12:00:00Z')).toBeNull();
    });

    it('réordonne les mix, et un refus laisse l’ancien ordre', async () => {
      const { id } = await published(107);
      const reversed = ['d', 'c', 'b', 'a'];
      const updated = await fournees.update(id, { mixIds: reversed });
      expect(updated.mixes.map((mix) => mix.id)).toEqual(reversed);
      expect(
        (
          await fournees.current(undefined, new Date('2027-01-15T12:00:00Z'))
        ).fournee?.mixes.map((mix) => mix.id),
      ).toEqual(reversed);
      for (const mixIds of [
        ['a', 'b', 'c'],
        ['a', 'b', 'c', 'parti'],
      ])
        await expect(fournees.update(id, { mixIds })).rejects.toMatchObject({
          status: 400,
        });
      expect(await order(id)).toEqual(reversed);
    });

    it('annule le remplacement des mix quand l’écriture échoue ensuite', async () => {
      const { id } = await draft(121, '2027-01-04', '2027-01-31');
      // Le numéro pris ne se voit qu'à la dernière écriture, mix déjà remplacés.
      await expect(
        fournees.update(id, { number: 20, mixIds: ['e', 'd'] }),
      ).rejects.toMatchObject({ status: 409 });
      expect(await order(id)).toEqual(['a', 'b', 'c', 'd']);
    });

    it('ne bloque pas la suppression d’un mix qu’un enregistrement cite', async () => {
      await db.query(
        `INSERT INTO mixes (id, title, slug, "userId", "updatedAt")
         VALUES ('x', 'x', 'x', 'autre', now())`,
      );
      const { id } = await fournees.create({ number: 122, mixIds: ['x', 'a'] });
      const url = new URL(origine);
      url.pathname = `/${BASE}`;
      const other = new Client({ connectionString: url.toString() });
      await other.connect();
      try {
        await other.query('BEGIN');
        // Le premier verrou que prend la suppression.
        await other.query(`SELECT 1 FROM mixes WHERE id = 'x' FOR UPDATE`);
        const saved = fournees.update(id, { mixIds: ['a', 'x'] }).then(
          () => 'saved',
          (error: { status?: number }) => error.status ?? error,
        );
        // L'enregistrement attend : la suppression peut continuer.
        await expect
          .poll(async () => {
            const { rowCount } = await admin.query(
              `SELECT 1 FROM pg_stat_activity
               WHERE datname = $1 AND wait_event_type = 'Lock'`,
              [BASE],
            );
            return rowCount;
          })
          .toBe(1);
        await other.query(`DELETE FROM mixes WHERE id = 'x'`);
        await other.query('COMMIT');
        expect(await saved).toBe(400);
        expect(await order(id)).toEqual(['a']);
      } finally {
        await other.end();
      }
    });

    it('vide les mix d’un brouillon', async () => {
      const { id } = await draft(123, '2027-01-04', '2027-01-31');
      expect((await fournees.update(id, { mixIds: [] })).mixes).toEqual([]);
    });

    it('traduit les refus de la base', async () => {
      const { id } = await draft(108, '2027-01-04', '2027-01-31');
      await expect(fournees.create({ number: 108 })).rejects.toMatchObject({
        status: 409,
      });
      await expect(fournees.update(id, { number: 20 })).rejects.toMatchObject({
        status: 409,
      });
      // Le code que le service attend quand un mix disparaît avant l'écriture.
      await expect(
        prisma.fourneeMix.create({
          data: { fourneeId: id, mixId: 'parti', position: 9 },
        }),
      ).rejects.toMatchObject({ code: 'P2003' });
    });

    it('ne publie jamais une fournée vidée au même moment', async () => {
      for (let n = 110; n < 120; n++) {
        const { id } = await draft(n, '2027-01-04', '2027-01-31');
        await Promise.allSettled([
          fournees.publish(id),
          fournees.update(id, { title: '' }),
        ]);
        const { status, title } = await fournees.findOne(id);
        expect(status === 'published' && title === '').toBe(false);
      }
    });

    it('garde une fournée en ligne tant qu’il lui reste trois mix', async () => {
      const { id } = await published(109);
      await db.query(`DELETE FROM mixes WHERE id = 'a'`);
      expect(await shown('2027-01-15T12:00:00Z')).toBe(109);
      await expect(
        fournees.update(id, { title: 'Autre' }),
      ).rejects.toMatchObject({ status: 400 });
      // `120`, commencée avant : la place qu'on ne doit pas lui céder.
      await fournees.create({ number: 120 });
      await db.query(
        `UPDATE fournees SET status = 'published', "startsOn" = '2027-01-02',
                "endsOn" = '2027-01-31' WHERE number = 120`,
      );
      await db.query(
        `INSERT INTO fournee_mixes ("fourneeId", "mixId", position)
         SELECT f.id, m.id, row_number() OVER () FROM fournees f, mixes m
         WHERE f.number = 120 AND m.id IN ('c', 'd', 'e')`,
      );
      await db.query(`DELETE FROM mixes WHERE id = 'b'`);
      // La gagnante ne sort plus, et ne cède pas la place.
      expect(
        await fournees.current(undefined, new Date('2027-01-15T12:00:00Z')),
      ).toEqual({ fournee: null });
    });
  });
});
