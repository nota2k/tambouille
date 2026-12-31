import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

vi.mock('../common/upload.utils', () => ({}));

import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';
import { monterControleurs, type Client } from '../../test/http-harness';

describe('ImportsController', () => {
  let client: Client;
  const service = { resolve: vi.fn(), importItem: vi.fn() };

  beforeAll(async () => {
    client = await monterControleurs(
      [ImportsController],
      [{ provide: ImportsService, useValue: service }],
    );
  });
  afterAll(() => client.fermer());
  beforeEach(() => {
    service.resolve.mockReset().mockResolvedValue({ ok: true });
    service.importItem.mockReset().mockResolvedValue({ ok: true });
  });

  it.each([
    // Un mot seul est un pseudo Mixcloud, l'usage d'avant les autres sources.
    ['Notamusic', 'https://www.mixcloud.com/Notamusic/'],
    ['  Notamusic ', 'https://www.mixcloud.com/Notamusic/'],
    ['https://lyl.live/episode/x', 'https://lyl.live/episode/x'],
    ['lyl.live/episode/x', 'lyl.live/episode/x'],
  ])('résout « %s » en %s', async (saisie, attendu) => {
    await client
      .connecte('post', '/imports/resolve')
      .send({ url: saisie })
      .expect(201);
    expect(service.resolve).toHaveBeenCalledWith(attendu);
  });

  it('importe un élément par sa référence', async () => {
    await client
      .connecte('post', '/imports/item')
      .send({ ref: 'lyl:x' })
      .expect(201, { ok: true });
    expect(service.importItem).toHaveBeenCalledWith('lyl:x');
  });

  it('borne la longueur de ce qu’on lui donne à chercher', async () => {
    const long = 'x'.repeat(2049);
    await client
      .connecte('post', '/imports/resolve')
      .send({ url: long })
      .expect(400);
    await client
      .connecte('post', '/imports/item')
      .send({ ref: long })
      .expect(400);
  });

  it('exige une session : ces routes font sortir le serveur sur le réseau', async () => {
    await client.anonyme('post', '/imports/resolve').expect(401);
    await client.anonyme('post', '/imports/item').expect(401);
  });
});
