jest.mock('../common/upload.utils', () => ({
  deleteFromR2: jest.fn(),
  r2StorageFor: jest.fn().mockReturnValue(undefined),
  fileFilterFor: jest.fn(
    () =>
      (
        _req: unknown,
        file: { mimetype: string },
        callback: (err: null, ok: boolean) => void,
      ) =>
        callback(null, file.mimetype.startsWith('image/')),
  ),
  IMAGE_MIME_TYPES: [],
}));

import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { PlaylistsService } from '../playlists/playlists.service';
import { IncongruesVerificationService } from '../incongrues/incongrues.verification.service';
import {
  monterControleurs,
  USER_ID,
  type Client,
} from '../../test/http-harness';

describe('UsersController, par ses routes', () => {
  let client: Client;
  const users = {
    search: jest.fn(),
    getPublicProfile: jest.fn(),
    listFollowers: jest.fn(),
    listFollowing: jest.fn(),
    follow: jest.fn(),
    unfollow: jest.fn(),
    updateProfile: jest.fn(),
    deleteAccount: jest.fn(),
    updateAvatar: jest.fn(),
    updateCover: jest.fn(),
  };
  const playlists = { listByUsername: jest.fn() };

  beforeAll(async () => {
    client = await monterControleurs(
      [UsersController],
      [
        { provide: UsersService, useValue: users },
        { provide: PlaylistsService, useValue: playlists },
        { provide: IncongruesVerificationService, useValue: {} },
      ],
    );
  });
  afterAll(() => client.fermer());
  beforeEach(() => {
    for (const double of [...Object.values(users), playlists.listByUsername]) {
      double.mockReset().mockResolvedValue({ ok: true });
    }
  });

  it('cherche, sans prendre « search » pour un pseudo', async () => {
    await client.anonyme('get', '/users/search?q=nel').expect(200);
    expect(users.search).toHaveBeenCalledWith({ q: 'nel', limit: 5 });
    expect(users.getPublicProfile).not.toHaveBeenCalled();

    await client.anonyme('get', '/users/search?q=n').expect(400);
    await client.anonyme('get', '/users/search?q=nel&limit=21').expect(400);
  });

  it('montre un profil, et dit qui regarde', async () => {
    await client.anonyme('get', '/users/nota').expect(200);
    expect(users.getPublicProfile).toHaveBeenLastCalledWith('nota', undefined);
    await client.connecte('get', '/users/nota').expect(200);
    expect(users.getPublicProfile).toHaveBeenLastCalledWith('nota', USER_ID);
  });

  it.each([
    ['followers', users.listFollowers],
    ['following', users.listFollowing],
    ['playlists', playlists.listByUsername],
  ])('pagine /users/:username/%s', async (chemin, methode) => {
    await client.anonyme('get', `/users/nota/${chemin}?page=3`).expect(200);
    expect(methode).toHaveBeenCalledWith('nota', { page: 3, limit: 20 });
  });

  it('suit et cesse de suivre au nom de la session', async () => {
    await client.connecte('post', '/users/nota/follow').expect(204);
    expect(users.follow).toHaveBeenCalledWith(USER_ID, 'nota');
    await client.connecte('delete', '/users/nota/follow').expect(204);
    expect(users.unfollow).toHaveBeenCalledWith(USER_ID, 'nota');
  });

  // La faille que la vérification a fermée : ce pseudo ne se pose pas par ici.
  it('refuse `incongruesUsername` dans la mise à jour du profil', async () => {
    await client
      .connecte('patch', '/users/me')
      .send({ incongruesUsername: 'victime' })
      .expect(400);
    expect(users.updateProfile).not.toHaveBeenCalled();
  });

  it('supprime le compte de la session', async () => {
    await client.connecte('delete', '/users/me').expect(204);
    expect(users.deleteAccount).toHaveBeenCalledWith(USER_ID);
  });

  it.each([
    ['avatar', users.updateAvatar],
    ['cover', users.updateCover],
  ])('exige un fichier image pour me/%s', async (champ, methode) => {
    await client.connecte('post', `/users/me/${champ}`).expect(400);
    // Écarté par le filtre : le contrôleur ne voit donc aucun fichier.
    await client
      .connecte('post', `/users/me/${champ}`)
      .attach(champ, Buffer.from('texte'), {
        filename: 'a.txt',
        contentType: 'text/plain',
      })
      .expect(400);
    expect(methode).not.toHaveBeenCalled();

    await client
      .connecte('post', `/users/me/${champ}`)
      .attach(champ, Buffer.from('img'), {
        filename: 'a.png',
        contentType: 'image/png',
      })
      .expect(201);
    expect(methode).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['post', '/users/nota/follow'],
    ['delete', '/users/nota/follow'],
    ['patch', '/users/me'],
    ['delete', '/users/me'],
    ['post', '/users/me/avatar'],
    ['post', '/users/me/cover'],
  ] as const)('exige une session pour %s %s', async (methode, url) => {
    await client.anonyme(methode, url).expect(401);
  });
});
