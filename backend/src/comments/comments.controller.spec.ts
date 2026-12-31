import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { CommentsController } from './comments.controller';
import { MixCommentsController } from './mix-comments.controller';
import { CommentsService } from './comments.service';
import {
  monterControleurs,
  USER_ID,
  type Client,
} from '../../test/http-harness';

describe('Les routes de commentaires', () => {
  let client: Client;
  const service = { list: vi.fn(), create: vi.fn(), remove: vi.fn() };

  beforeAll(async () => {
    client = await monterControleurs(
      [CommentsController, MixCommentsController],
      [{ provide: CommentsService, useValue: service }],
    );
  });
  afterAll(() => client.fermer());
  beforeEach(() => {
    for (const double of Object.values(service)) {
      double.mockReset().mockResolvedValue({ ok: true });
    }
  });

  it('liste sans session, avec une pagination par défaut', async () => {
    await client.anonyme('get', '/mixes/m1/comments').expect(200);
    expect(service.list).toHaveBeenCalledWith('m1', { page: 1, limit: 20 });
  });

  it('lit la pagination comme des nombres, et la plafonne', async () => {
    await client
      .anonyme('get', '/mixes/m1/comments?page=2&limit=50')
      .expect(200);
    expect(service.list).toHaveBeenCalledWith('m1', { page: 2, limit: 50 });

    await client.anonyme('get', '/mixes/m1/comments?limit=51').expect(400);
    await client.anonyme('get', '/mixes/m1/comments?page=0').expect(400);
  });

  it('publie au nom de la session, avec un minutage converti en nombre', async () => {
    await client
      .connecte('post', '/mixes/m1/comments')
      .send({ body: 'Quel morceau !', timecodeSec: '92' })
      .expect(201);
    expect(service.create).toHaveBeenCalledWith('m1', USER_ID, {
      body: 'Quel morceau !',
      timecodeSec: 92,
    });
  });

  it.each([
    ['vide', { body: '' }],
    ['de plus de mille caractères', { body: 'x'.repeat(1001) }],
    ['au minutage négatif', { body: 'ok', timecodeSec: -1 }],
  ])('refuse un commentaire %s', async (_cas, corps) => {
    await client.connecte('post', '/mixes/m1/comments').send(corps).expect(400);
    expect(service.create).not.toHaveBeenCalled();
  });

  it('supprime au nom de la session', async () => {
    await client.connecte('delete', '/comments/c1').expect(204);
    expect(service.remove).toHaveBeenCalledWith('c1', USER_ID);
  });

  it('exige une session pour écrire', async () => {
    await client.anonyme('post', '/mixes/m1/comments').expect(401);
    await client.anonyme('delete', '/comments/c1').expect(401);
  });
});
