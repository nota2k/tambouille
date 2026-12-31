jest.mock('../common/upload.utils', () => ({
  deleteFromR2: jest.fn(),
}));

import { PlaylistsController } from './playlists.controller';
import { PlaylistsService } from './playlists.service';
import {
  monterControleurs,
  USER_ID,
  type Client,
} from '../../test/http-harness';

const MIX_ID = '7b0f2c1e-3a55-4d0e-9a61-0c5e8f0f4b11';

describe('PlaylistsController', () => {
  let client: Client;
  const service = {
    listMine: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    addMix: jest.fn(),
    removeMix: jest.fn(),
  };

  beforeAll(async () => {
    client = await monterControleurs(
      [PlaylistsController],
      [{ provide: PlaylistsService, useValue: service }],
    );
  });
  afterAll(() => client.fermer());
  beforeEach(() => {
    for (const double of Object.values(service)) {
      double.mockReset().mockResolvedValue({ ok: true });
    }
  });

  it('ne prend pas « me » pour un identifiant de playlist', async () => {
    await client
      .connecte('get', `/playlists/me?mixId=${MIX_ID}`)
      .expect(200, { ok: true });
    expect(service.listMine).toHaveBeenCalledWith(USER_ID, MIX_ID);
    expect(service.findOne).not.toHaveBeenCalled();
  });

  it('refuse un `mixId` qui n’est pas un UUID', async () => {
    await client.connecte('get', '/playlists/me?mixId=1').expect(400);
  });

  it('montre une playlist sans session, et dit qui regarde quand il y en a une', async () => {
    await client.anonyme('get', '/playlists/p1').expect(200);
    expect(service.findOne).toHaveBeenLastCalledWith('p1', undefined);

    await client.connecte('get', '/playlists/p1').expect(200);
    expect(service.findOne).toHaveBeenLastCalledWith('p1', USER_ID);
  });

  it('crée une playlist au nom de la session', async () => {
    await client
      .connecte('post', '/playlists')
      .send({ title: 'Nuit' })
      .expect(201);
    expect(service.create).toHaveBeenCalledWith(USER_ID, { title: 'Nuit' });

    await client.connecte('post', '/playlists').send({ title: '' }).expect(400);
  });

  it('modifie et supprime en passant le compte de la session', async () => {
    await client
      .connecte('patch', '/playlists/p1')
      .send({ description: 'à écouter tard' })
      .expect(200);
    expect(service.update).toHaveBeenCalledWith('p1', USER_ID, {
      description: 'à écouter tard',
    });

    await client.connecte('delete', '/playlists/p1').expect(204);
    expect(service.remove).toHaveBeenCalledWith('p1', USER_ID);
  });

  it('ajoute et retire un mix', async () => {
    await client
      .connecte('post', '/playlists/p1/mixes')
      .send({ mixId: MIX_ID })
      .expect(204);
    expect(service.addMix).toHaveBeenCalledWith('p1', USER_ID, MIX_ID);

    await client
      .connecte('delete', `/playlists/p1/mixes/${MIX_ID}`)
      .expect(204);
    expect(service.removeMix).toHaveBeenCalledWith('p1', USER_ID, MIX_ID);
  });

  it.each([
    ['get', '/playlists/me'],
    ['post', '/playlists'],
    ['patch', '/playlists/p1'],
    ['delete', '/playlists/p1'],
    ['post', '/playlists/p1/mixes'],
    ['delete', '/playlists/p1/mixes/m1'],
  ] as const)('exige une session pour %s %s', async (methode, url) => {
    await client.anonyme(methode, url).expect(401);
  });
});
