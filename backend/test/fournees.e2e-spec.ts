import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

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
});
