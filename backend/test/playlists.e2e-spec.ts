import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import type { MixesService as Mixes } from '../src/mixes/mixes.service';
import type { PlaylistsService as Playlists } from '../src/playlists/playlists.service';
import type { PrismaService as Prisma } from '../src/prisma/prisma.service';
import { MemoryFileStore, storedFilesOn } from './memory-file-store';

/**
 * Ce qui, dans les playlists, n'est vrai que dans la base : la copie des
 * chaînes, les ordres, les positions sous concurrence, et le fil des
 * abonnements. Un double de Prisma n'en prouverait rien.
 *
 * La suite crée sa propre base et y passe les migrations du dépôt : la CI lui
 * donne un PostgreSQL vide, et une base de développement n'est pas touchée.
 */
const FUSION = '20261231210000_playlists_absorbent_les_chaines';
const MIGRATIONS = join(__dirname, '../prisma/migrations');
const BASE = `tambouille_e2e_${process.pid}`;

const jour = (n: number) =>
  new Date(Date.UTC(2026, 0, n)).toISOString().replace('Z', '');

describe('Playlists, sur une vraie base (e2e)', () => {
  const origine = process.env.DATABASE_URL!;
  let admin: Client;
  let db: Client;
  let prisma: Prisma;
  let playlists: Playlists;
  let mixes: Mixes;

  const migrer = (nom: string) =>
    db.query(readFileSync(join(MIGRATIONS, nom, 'migration.sql'), 'utf8'));

  async function deposer(id: string, userId: string, chaine: string | null) {
    const n = Number(id.slice(1));
    // Parus à rebours de leur dépôt : les deux dates ne se confondent pas.
    await db.query(
      `INSERT INTO mixes (id, title, slug, "userId", "createdAt", "updatedAt", "publishedAt", "channelId")
       VALUES ($1, $1, $1, $2, $3, $3, $4, $5)`,
      [id, userId, jour(100 + n), jour(100 - n), chaine],
    );
  }

  const ordre = async (id: string, params = {}) =>
    (await playlists.listMixes(id, params)).items.map((mix) => mix.id);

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
    const noms = readdirSync(MIGRATIONS)
      .filter((nom) => /^\d/.test(nom))
      .sort();
    for (const nom of noms.filter((n) => n < FUSION)) await migrer(nom);

    // ── Le site d'avant la fusion ──
    for (const id of ['pierrot', 'nelly', 'tiers'])
      await db.query(
        `INSERT INTO users (id, email, username, "displayName", "updatedAt")
         VALUES ($1, $1 || '@test', $1, $1, now())`,
        [id],
      );
    await db.query(
      `INSERT INTO channels (id, title, slug, "updatedAt", "userId")
       VALUES ('ch', 'Nuits blanches', 'nuits-blanches', now(), 'pierrot')`,
    );
    for (const n of [1, 2, 3]) await deposer(`m${n}`, 'pierrot', 'ch');
    for (const n of [4, 5]) await deposer(`m${n}`, 'pierrot', null);
    await deposer('m6', 'nelly', null);
    await db.query(
      `INSERT INTO channel_follows ("userId", "channelId") VALUES ('nelly', 'ch');
       INSERT INTO channel_sources (id, "channelId", url, label)
       VALUES ('src', 'ch', 'https://radio.test/rss', 'Radio');
       INSERT INTO channel_source_items (id, "channelSourceId", ref, status, "updatedAt")
       VALUES ('it', 'src', 'e1', 'imported', now());
       INSERT INTO playlists (id, title, "updatedAt", "userId")
       VALUES ('pl', 'Nuits blanches', now(), 'pierrot');
       INSERT INTO playlist_items (id, position, "playlistId", "mixId")
       VALUES ('i1', 0, 'pl', 'm6'), ('i2', 1, 'pl', 'm4');`,
    );

    await migrer(FUSION);
    // Le travail d'un script, retiré depuis : les slugs se calculent hors du SQL.
    await db.query(
      `UPDATE playlists SET slug = 'nuits-blanches-2' WHERE id = 'pl'`,
    );
    // Dont la suppression de l'ancien modèle : la suite la prouve sans perte.
    for (const nom of noms.filter((n) => n > FUSION)) await migrer(nom);

    // Après `DATABASE_URL` : `upload.utils` lit aussi les siennes à l'import.
    const { PrismaService } = await import('../src/prisma/prisma.service.js');
    const { PlaylistsService } =
      await import('../src/playlists/playlists.service.js');
    const { MixesService } = await import('../src/mixes/mixes.service.js');
    prisma = new PrismaService();
    playlists = new PlaylistsService(prisma, storedFilesOn(prisma));
    mixes = new MixesService(prisma, {} as never, storedFilesOn(prisma));
  }, 60_000);

  afterAll(async () => {
    process.env.DATABASE_URL = origine;
    await prisma?.$disconnect();
    await db?.end();
    await admin?.query(`DROP DATABASE IF EXISTS ${BASE}`);
    await admin?.end();
  });

  it('copie les chaînes sans rien perdre', async () => {
    const chaine = await playlists.findBySlug(
      'pierrot',
      'nuits-blanches',
      'nelly',
    );
    expect(chaine).toMatchObject({
      id: 'ch',
      order: 'date',
      mixesCount: 3,
      followersCount: 1,
      isFollowing: true,
      source: { label: 'Radio' },
    });
    expect(
      await prisma.playlistSourceItem.findMany({ select: { ref: true } }),
    ).toEqual([{ ref: 'e1' }]);
    // m1 est paru le dernier, et déposé le premier.
    expect(await ordre('ch')).toEqual(['m1', 'm2', 'm3']);
  });

  it('laisse à une playlist déjà là son contenu, son ordre et son adresse', async () => {
    expect(await playlists.findOne('pl')).toMatchObject({
      slug: 'nuits-blanches-2',
      order: 'manual',
    });
    expect(await ordre('pl')).toEqual(['m6', 'm4']);
  });

  it('ne nomme sur un mix que la playlist par date de son auteur', async () => {
    const nommee = async (id: string) =>
      (await mixes.findOne(id)).playlist?.id ?? null;
    expect(await nommee('m1')).toBe('ch');
    // Dans une playlist manuelle, puis dans celle d'un autre compte.
    expect(await nommee('m4')).toBeNull();
    expect(await nommee('m6')).toBeNull();
    const { id } = await playlists.create('nelly', {
      title: 'Reprises',
      order: 'date',
    });
    await playlists.addMix(id, 'nelly', 'm4');
    expect(await nommee('m4')).toBeNull();
  });

  it('fait remonter un vieux mix ajouté, une seule fois, avec ce qui l’amène', async () => {
    const fil = async () =>
      (await mixes.listFollowingFeed('nelly', {})).items.map(
        ({ id, via }) => `${id} ${via?.id ?? '-'}`,
      );
    // À la bascule, dans l'ordre des dépôts : rien ne remonte.
    expect(await fil()).toEqual(['m3 ch', 'm2 ch', 'm1 ch']);
    await playlists.addMix('ch', 'pierrot', 'm4');
    expect((await fil())[0]).toBe('m4 ch');

    // Suivre aussi le compte ajoute ses autres mix, sans doubler ceux-là.
    await db.query(
      `INSERT INTO follows (id, "followerId", "followingId") VALUES ('f', 'nelly', 'pierrot')`,
    );
    const page = await mixes.listFollowingFeed('nelly', { limit: 2, page: 2 });
    expect(page).toMatchObject({ total: 5, totalPages: 3 });
    expect((await fil()).map((ligne) => ligne.split(' ')[0]).sort()).toEqual([
      'm1',
      'm2',
      'm3',
      'm4',
      'm5',
    ]);
    await playlists.removeMix('ch', 'pierrot', 'm4');
  });

  it('déplace, et garde des positions distinctes quand tout arrive en même temps', async () => {
    const { id } = await playlists.create('tiers', { title: 'Mélange' });
    // En même temps : sans verrou, deux ajouts prendraient la même position.
    await Promise.all(
      ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'].map((mix) =>
        playlists.addMix(id, 'tiers', mix),
      ),
    );
    const avant = await ordre(id);
    await playlists.moveMix(id, 'tiers', avant[4], avant[0]);
    expect(await ordre(id)).toEqual([
      avant[4],
      ...avant.filter((mix) => mix !== avant[4]),
    ]);

    await Promise.all([
      playlists.moveMix(id, 'tiers', 'm1', null),
      playlists.moveMix(id, 'tiers', 'm2', null),
      playlists.moveMix(id, 'tiers', 'm3', 'm6'),
    ]);
    const { rows } = await db.query<{ position: number }>(
      `SELECT position FROM playlist_items WHERE "playlistId" = $1 ORDER BY position`,
      [id],
    );
    expect(rows.map(({ position }) => position)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('fige l’ordre par date au passage à l’ordre manuel', async () => {
    const { id } = await playlists.create('tiers', {
      title: 'Par date',
      order: 'date',
    });
    for (const mix of ['m3', 'm1', 'm2'])
      await playlists.addMix(id, 'tiers', mix);
    expect(await ordre(id, { limit: 2 })).toEqual(['m1', 'm2']);
    await playlists.update(id, 'tiers', { order: 'manual' });
    expect(await ordre(id)).toEqual(['m1', 'm2', 'm3']);
  });

  it('se supprime sans emporter ses mix', async () => {
    await playlists.remove('ch', 'pierrot');
    expect(await prisma.playlistFollow.count()).toBe(0);
    expect(await prisma.playlistSource.count()).toBe(0);
    expect(await prisma.mix.count()).toBe(6);
  });

  it('un compte supprimé emporte ses fichiers, pas ceux des autres', async () => {
    await prisma.mix.update({
      where: { id: 'm1' },
      data: { audioUrl: 'audio/1.mp3', coverUrl: 'covers/1.webp' },
    });
    await prisma.mix.update({
      where: { id: 'm6' },
      data: { audioUrl: 'audio/6.mp3' },
    });
    const store = new MemoryFileStore(
      'audio/1.mp3',
      'covers/1.webp',
      'covers/1-400.webp',
      'audio/6.mp3',
    );
    const files = storedFilesOn(prisma, store);
    await files.eraseUnreferenced(['audio/1.mp3']);
    expect((await files.orphans()).orphans).toEqual([]);

    await files.eraseWithAccount('pierrot', () =>
      prisma.user.delete({ where: { id: 'pierrot' } }),
    );
    expect(await prisma.mix.count()).toBe(1);
    expect(store.keys()).toEqual(['audio/6.mp3']);
  });
});
