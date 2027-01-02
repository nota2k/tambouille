import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

vi.mock('../common/upload.utils', () => ({
  AUDIO_MIME_TYPES: [],
  IMAGE_MIME_TYPES: [],
  COVER_MAX_BYTES: 0,
  r2StorageFor: () => undefined,
  r2StorageByField: () => undefined,
  fileFilterFor: () => undefined,
  fileFilterByField: () => undefined,
  deleteFromR2: vi.fn(),
}));

import { MenuController } from './menu.controller';
import { MenuService } from './menu.service';
import { MixesController } from './mixes.controller';
import { MixesService } from './mixes.service';
import { StoredFilesService } from '../stored-files/stored-files.service';
import { CoverImportService } from './cover-import.service';
import { MixSourceService } from './mix-source.service';
import { PlaylistSyncService } from '../playlists/playlist-sync.service';
import { IncongruesSyncService } from '../incongrues/incongrues.sync.service';
import {
  monterControleurs,
  USER_ID,
  type Client,
} from '../../test/http-harness';

/** Ce que le DTO remplit quand l'adresse ne dit rien. */
const DEFAUTS = { page: 1, limit: 20 };

describe('MixesController, par ses routes', () => {
  let client: Client;
  const mixes = {
    findAll: vi.fn(),
    listFavorites: vi.fn(),
    listRecentlyPlayed: vi.fn(),
    listFollowingFeed: vi.fn(),
    findAllTags: vi.fn(),
    findBySource: vi.fn(),
    findBySlug: vi.fn(),
    findOne: vi.fn(),
    resolveAudio: vi.fn(),
    listSuggestions: vi.fn(),
    listByArtist: vi.fn(),
    registerPlay: vi.fn(),
    registerListening: vi.fn(),
    addFavorite: vi.fn(),
    removeFavorite: vi.fn(),
    remove: vi.fn(),
  };
  const menu = {
    findToday: vi.fn(),
    findRandom: vi.fn(),
    listArrivals: vi.fn(),
  };
  const source = { refetch: vi.fn() };
  const playlistSync = { refreshDue: vi.fn() };
  const incongrues = { syncAllRattrapageHoraire: vi.fn() };

  const r2PublicUrl = process.env.R2_PUBLIC_URL;

  beforeAll(async () => {
    process.env.R2_PUBLIC_URL = 'https://r2.example.test';
    client = await monterControleurs(
      // L'ordre du module : la table des routes en dépend.
      [MenuController, MixesController],
      [
        { provide: MenuService, useValue: menu },
        { provide: StoredFilesService, useValue: {} },
        { provide: MixesService, useValue: mixes },
        { provide: CoverImportService, useValue: {} },
        { provide: MixSourceService, useValue: source },
        { provide: IncongruesSyncService, useValue: incongrues },
        { provide: PlaylistSyncService, useValue: playlistSync },
      ],
    );
  });
  afterAll(async () => {
    await client.fermer();
    if (r2PublicUrl === undefined) delete process.env.R2_PUBLIC_URL;
    else process.env.R2_PUBLIC_URL = r2PublicUrl;
  });
  beforeEach(() => {
    for (const double of [
      ...Object.values(mixes),
      ...Object.values(menu),
      source.refetch,
    ]) {
      double.mockReset().mockResolvedValue({ ok: true });
    }
    incongrues.syncAllRattrapageHoraire.mockReset().mockResolvedValue(0);
  });

  it('sert le catalogue même quand le rattrapage du forum échoue', async () => {
    incongrues.syncAllRattrapageHoraire.mockRejectedValue(new Error('forum'));
    await client.anonyme('get', '/mixes?sort=plays&sinceDays=30').expect(200);
    expect(mixes.findAll).toHaveBeenCalledWith(
      { ...DEFAUTS, sort: 'plays', sinceDays: 30 },
      undefined,
    );
  });

  it('sert les listes de l’accueil, que `:id` ne prend pas', async () => {
    await client.anonyme('get', '/mixes/menu').expect(200);
    await client.connecte('get', '/mixes/menu').expect(200);
    expect(menu.findToday.mock.calls).toEqual([[undefined], [USER_ID]]);
    await client.connecte('get', '/mixes/random').expect(200);
    expect(menu.findRandom).toHaveBeenCalledWith(USER_ID);
    expect(mixes.findOne).not.toHaveBeenCalled();
  });

  it('relève les sources en retard à chaque visite de l’accueil', async () => {
    incongrues.syncAllRattrapageHoraire.mockRejectedValue(new Error('forum'));
    playlistSync.refreshDue.mockClear();
    await client.anonyme('get', '/mixes/arrivals').expect(200);
    expect(menu.listArrivals).toHaveBeenCalled();
    expect(incongrues.syncAllRattrapageHoraire).toHaveBeenCalledTimes(1);
    expect(playlistSync.refreshDue).toHaveBeenCalledTimes(1);
  });

  it.each(['sort=hasard', 'sinceDays=366', 'limit=51'])(
    'refuse le catalogue avec ?%s',
    async (parametre) => {
      await client.anonyme('get', `/mixes?${parametre}`).expect(400);
    },
  );

  it.each([
    ['/mixes/me/favorites', mixes.listFavorites],
    ['/mixes/me/recent', mixes.listRecentlyPlayed],
    ['/mixes/feed/following', mixes.listFollowingFeed],
  ])('%s ne sert que la session', async (url, methode) => {
    await client.anonyme('get', url).expect(401);
    await client.connecte('get', url).expect(200);
    expect(methode).toHaveBeenCalledWith(USER_ID, DEFAUTS);
  });

  it('ne prend ni « tags » ni « by-source » pour un identifiant', async () => {
    await client.anonyme('get', '/mixes/tags?username=nota').expect(200);
    expect(mixes.findAllTags).toHaveBeenCalledWith('nota');

    // Enveloppé : un `null` nu partirait en corps vide.
    mixes.findBySource.mockResolvedValue(null);
    await client
      .connecte('get', '/mixes/by-source?ref=/a/b/')
      .expect(200, { mix: null });
    expect(mixes.findOne).not.toHaveBeenCalled();
  });

  it('distingue l’adresse d’un mix intitulé « audio » de la route audio', async () => {
    await client.anonyme('get', '/mixes/by-slug/nota/audio').expect(200);
    expect(mixes.findBySlug).toHaveBeenCalledWith('nota', 'audio', undefined);
    expect(mixes.resolveAudio).not.toHaveBeenCalled();
  });

  it('montre un mix, et dit qui regarde', async () => {
    await client.connecte('get', '/mixes/m1').expect(200);
    expect(mixes.findOne).toHaveBeenCalledWith('m1', USER_ID);
  });

  it('redirige vers l’audio au lieu de le servir', async () => {
    mixes.resolveAudio.mockResolvedValue({
      url: 'https://r2.example.test/a.mp3',
      statusCode: 302,
    });
    await client
      .anonyme('get', '/mixes/m1/audio')
      .expect(302)
      .expect('Location', 'https://r2.example.test/a.mp3');
  });

  it.each([
    ['suggestions', mixes.listSuggestions],
    ['by-artist', mixes.listByArtist],
  ])('rend trois mixs par défaut sur /%s, douze au plus', async (url, m) => {
    await client.anonyme('get', `/mixes/m1/${url}`).expect(200);
    expect(m).toHaveBeenLastCalledWith('m1', 3, undefined);
    await client.anonyme('get', `/mixes/m1/${url}?limit=12`).expect(200);
    expect(m).toHaveBeenLastCalledWith('m1', 12, undefined);
    await client.anonyme('get', `/mixes/m1/${url}?limit=13`).expect(400);
  });

  it('compte une écoute, avec ou sans session', async () => {
    await client.anonyme('post', '/mixes/m1/play').expect(204);
    expect(mixes.registerPlay).toHaveBeenLastCalledWith('m1', undefined);
    await client.connecte('post', '/mixes/m1/play').expect(204);
    expect(mixes.registerPlay).toHaveBeenLastCalledWith('m1', USER_ID);
  });

  it('retient le temps joué, et laisse passer une session expirée', async () => {
    await client
      .connecte('post', '/mixes/m1/listening')
      .send({ seconds: 60 })
      .expect(204);
    expect(mixes.registerListening).toHaveBeenLastCalledWith('m1', 60, USER_ID);
    // Un 401 ferait déconnecter le lecteur en pleine écoute.
    await client
      .anonyme('post', '/mixes/m1/listening')
      .send({ seconds: 60 })
      .expect(204);
    expect(mixes.registerListening).toHaveBeenLastCalledWith(
      'm1',
      60,
      undefined,
    );
  });

  it.each([0, 121, 1.5, 'x', undefined])(
    'refuse un temps joué de %s',
    async (seconds) => {
      await client
        .connecte('post', '/mixes/m1/listening')
        .send({ seconds })
        .expect(400);
      expect(mixes.registerListening).not.toHaveBeenCalled();
    },
  );

  it('filtre les mix non écoutés', async () => {
    await client.connecte('get', '/mixes?unlistened=1').expect(200);
    expect(mixes.findAll).toHaveBeenCalledWith(
      { ...DEFAUTS, unlistened: '1' },
      USER_ID,
    );
    await client.connecte('get', '/mixes?unlistened=oui').expect(400);
  });

  it('gère les favoris de la session', async () => {
    await client.connecte('post', '/mixes/m1/favorite').expect(204);
    expect(mixes.addFavorite).toHaveBeenCalledWith(USER_ID, 'm1');
    await client.connecte('delete', '/mixes/m1/favorite').expect(204);
    expect(mixes.removeFavorite).toHaveBeenCalledWith(USER_ID, 'm1');
  });

  it('relit la source et supprime au nom de la session', async () => {
    await client.connecte('post', '/mixes/m1/source').expect(200);
    expect(source.refetch).toHaveBeenCalledWith('m1', USER_ID);
    await client.connecte('delete', '/mixes/m1').expect(204);
    expect(mixes.remove).toHaveBeenCalledWith('m1', USER_ID);
  });

  it.each([
    ['get', '/mixes/by-source'],
    ['post', '/mixes'],
    ['patch', '/mixes/m1'],
    ['delete', '/mixes/m1'],
    ['post', '/mixes/m1/source'],
    ['post', '/mixes/m1/favorite'],
    ['delete', '/mixes/m1/favorite'],
  ] as const)('exige une session pour %s %s', async (methode, url) => {
    await client.anonyme(methode, url).expect(401);
  });
});
