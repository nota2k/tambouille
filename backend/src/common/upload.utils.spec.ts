import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * `upload.utils` reads four R2_* variables and builds an S3 client the moment
 * it is imported. Both are neutralised here: the variables are set to
 * throwaway values, and the SDK is mocked, so nothing reaches the network and
 * no credentials are needed.
 */
import { Readable } from 'stream';
import type { StorageEngine } from 'multer';
import { BadRequestException } from '@nestjs/common';
import multerS3Factory from 'multer-s3';
import sharp from 'sharp';
import { COVER_MAX_BYTES } from './mime.constants';
import { callArg } from '../../test/mock-calls';

vi.hoisted(() => {
  process.env.R2_ACCOUNT_ID = 'test-account';
  process.env.R2_ACCESS_KEY_ID = 'test-key';
  process.env.R2_SECRET_ACCESS_KEY = 'test-secret';
  process.env.R2_BUCKET_NAME = 'test-bucket';
});

const send = vi.hoisted(() => vi.fn());

vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: vi.fn().mockImplementation(function () {
    return { send };
  }),
  ...Object.fromEntries(
    [
      'CreateMultipartUpload',
      'UploadPart',
      'CompleteMultipartUpload',
      'AbortMultipartUpload',
    ].map((nom) => [
      `${nom}Command`,
      vi.fn().mockImplementation(function (input: unknown) {
        return { nom, input };
      }),
    ]),
  ),
  PutObjectCommand: vi.fn().mockImplementation(function (input: unknown) {
    return { input };
  }),
  DeleteObjectsCommand: vi.fn().mockImplementation(function (input: unknown) {
    return { input };
  }),
  CopyObjectCommand: vi.fn().mockImplementation(function (input: unknown) {
    return { input };
  }),
  HeadObjectCommand: vi.fn().mockImplementation(function (input: unknown) {
    return { input };
  }),
  GetObjectCommand: vi.fn().mockImplementation(function (input: unknown) {
    return { input };
  }),
  ListObjectsV2Command: vi.fn().mockImplementation(function (input: unknown) {
    return { input };
  }),
}));

/**
 * `multer-s3` est remplacé par un double : le moteur ne s'en sert plus que
 * pour ce qui n'est pas une image, et ce test veut vérifier que la délégation
 * a bien lieu — pas ce que la bibliothèque en fait ensuite.
 */
const passthroughHandle = vi.hoisted(() => vi.fn());
const passthroughRemove = vi.hoisted(() => vi.fn());

vi.mock('multer-s3', () => {
  const factory = vi.fn(() => ({
    _handleFile: passthroughHandle,
    _removeFile: passthroughRemove,
  }));
  return {
    __esModule: true,
    default: Object.assign(factory, { AUTO_CONTENT_TYPE: vi.fn() }),
  };
});

import {
  deleteFromR2,
  r2StorageFor,
  r2StorageByField,
  listerClesR2,
  poserCacheControlR2,
  ecrireLesVariantes,
  enTetesDeR2,
  fileFilterByField,
  fileFilterFor,
  getBufferFromR2,
  getRangeFromR2,
} from './upload.utils';

describe('deleteFromR2', () => {
  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue({ Deleted: [], Errors: [] });
  });

  it('sends both keys in a single batched request', async () => {
    await deleteFromR2(['audio/a.mp3', 'covers/b.jpg']);

    expect(send).toHaveBeenCalledTimes(1);
    expect((callArg(send) as { input: unknown }).input).toMatchObject({
      Bucket: 'test-bucket',
      Delete: {
        Objects: [
          { Key: 'audio/a.mp3' },
          { Key: 'covers/b.jpg' },
          // Les variantes partent avec leur originale.
          { Key: 'covers/b-400.jpg' },
          { Key: 'covers/b-800.jpg' },
        ],
      },
    });
  });

  it("ne dérive aucune variante d'une clé audio", async () => {
    // `mixes.service` supprime l'audio et la pochette dans le même appel. Une
    // largeur dérivée d'un mp3 désignerait un objet qui n'existe pas — au
    // mieux inutile, au pire visant autre chose. C'est la raison d'être de
    // `repertoireImage`, et elle se vérifie ici plutôt qu'incidemment.
    await deleteFromR2(['audio/a.mp3']);

    const { input } = callArg(send) as {
      input: { Delete: { Objects: { Key: string }[] } };
    };
    expect(input.Delete.Objects).toEqual([{ Key: 'audio/a.mp3' }]);
  });

  it('coupe en plusieurs demandes au-delà de mille fichiers', async () => {
    await deleteFromR2(Array.from({ length: 1001 }, (_, i) => `audio/${i}`));
    const tailles = (
      send.mock.calls as [{ input: { Delete: { Objects: unknown[] } } }][]
    ).map(([{ input }]) => input.Delete.Objects.length);
    expect(tailles).toEqual([1000, 1]);
  });

  it('sends nothing at all when no key survives filtering', async () => {
    await deleteFromR2([null, undefined, '/uploads/covers/old.jpg']);
    expect(send).not.toHaveBeenCalled();
  });

  it('sends nothing for a mix whose audio lives at its source', async () => {
    await deleteFromR2([null, null]);
    expect(send).not.toHaveBeenCalled();
  });

  it('resolves when R2 rejects the request', async () => {
    send.mockRejectedValue(new Error('network down'));
    await expect(deleteFromR2(['covers/b.jpg'])).resolves.toBeUndefined();
  });

  it('resolves when R2 reports per-key errors', async () => {
    send.mockResolvedValue({
      Deleted: [],
      Errors: [{ Key: 'covers/b.jpg', Code: 'AccessDenied' }],
    });
    await expect(deleteFromR2(['covers/b.jpg'])).resolves.toBeUndefined();
  });
});

describe('r2Storage', () => {
  /** Ce que multer passe au moteur : un flux, et ce que le client a déclaré. */
  function uploadOf(stream: Readable, mimetype: string, fieldname = 'cover') {
    return {
      fieldname,
      originalname: 'pochette.jpg',
      mimetype,
      stream,
    } as unknown as Express.Multer.File;
  }

  function handle(engine: StorageEngine, file: Express.Multer.File) {
    return new Promise<Partial<Express.MulterS3.File>>((resolve, reject) => {
      engine._handleFile({} as never, file, (error, info) => {
        if (error) reject(error as Error);
        else resolve(info as Partial<Express.MulterS3.File>);
      });
    });
  }

  function jpeg(width = 900, height = 900) {
    return sharp({
      create: {
        width,
        height,
        channels: 3,
        background: { r: 10, g: 200, b: 120 },
      },
    })
      .jpeg()
      .toBuffer();
  }

  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue({});
    passthroughHandle.mockReset();
    passthroughRemove.mockReset();
  });

  it('stocke une image en WebP, sous une clé qui le dit', async () => {
    const info = await handle(
      r2StorageFor('covers'),
      uploadOf(Readable.from(await jpeg()), 'image/jpeg'),
    );

    expect(info.key).toMatch(/^covers\/[0-9a-f-]+\.webp$/);
    expect(info.contentType).toBe('image/webp');

    const { input: put } = callArg(send) as {
      input: { Key: string; ContentType: string; Body: Buffer };
    };
    expect(put.ContentType).toBe('image/webp');
    expect((await sharp(put.Body).metadata()).format).toBe('webp');
  });

  /**
   * Les deux tests qui suivent tiennent le `Cache-Control`.
   *
   * Il ne se voit nulle part ailleurs : ni dans la réponse d'un test, ni dans
   * la page, ni dans l'objet rendu par multer. Sans eux, le retirer par
   * inadvertance ne casserait rien de visible — les images continueraient de
   * s'afficher, simplement retéléchargées à chaque visite. Ils portent donc la
   * valeur en clair, pour qu'une modification de la constante soit un choix et
   * non un effet de bord.
   */
  const CACHE_ATTENDU = 'public, max-age=31536000, immutable';

  it("pose le Cache-Control sur les images qu'il convertit", async () => {
    await handle(
      r2StorageFor('covers'),
      uploadOf(Readable.from(await jpeg()), 'image/jpeg'),
    );

    // Typé à la lecture plutôt qu'indexé sur un `any`, comme le font les tests
    // voisins : inutile d'ajouter une entorse de plus au lint.
    const [[commande]] = send.mock.calls as [
      [{ input: { CacheControl: string } }],
    ];
    expect(commande.input.CacheControl).toBe(CACHE_ATTENDU);
  });

  it("pose le même Cache-Control sur ce qu'il ne convertit pas", () => {
    const multerS3 = vi.mocked(multerS3Factory);
    multerS3.mockClear();

    r2StorageFor('audio');

    // L'audio ne passe pas par `PutObjectCommand` mais par multer-s3, à qui la
    // valeur est remise à la construction du moteur.
    expect(multerS3).toHaveBeenCalledWith(
      expect.objectContaining({ cacheControl: CACHE_ATTENDU }),
    );
  });

  it('range chaque champ dans son répertoire', async () => {
    const engine = r2StorageByField({ audio: 'audio', cover: 'covers' });
    const info = await handle(
      engine,
      uploadOf(Readable.from(await jpeg()), 'image/png', 'cover'),
    );

    expect(info.key).toMatch(/^covers\//);
  });

  it('laisse l’audio à multer-s3, qui le streame sans le charger en mémoire', () => {
    const engine = r2StorageByField({ audio: 'audio', cover: 'covers' });
    const file = uploadOf(
      Readable.from(Buffer.alloc(8)),
      'audio/mpeg',
      'audio',
    );

    engine._handleFile({} as never, file, () => {});

    expect(passthroughHandle).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
  });

  it('refuse une image au-delà du plafond des pochettes, sans rien écrire', async () => {
    const trop = Readable.from(Buffer.alloc(COVER_MAX_BYTES + 1024));

    await expect(
      handle(r2StorageFor('covers'), uploadOf(trop, 'image/jpeg')),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(send).not.toHaveBeenCalled();
  });

  it('refuse un fichier qui se déclare image sans en être une', async () => {
    await expect(
      handle(
        r2StorageFor('covers'),
        uploadOf(Readable.from(Buffer.from('PAS UNE IMAGE')), 'image/jpeg'),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('efface l’objet déjà écrit quand multer abandonne la requête', async () => {
    const engine = r2StorageFor('covers');
    const file = {
      mimetype: 'image/jpeg',
      key: 'covers/abc.webp',
    } as unknown as Express.Multer.File;

    await new Promise<void>((resolve) => {
      engine._removeFile({} as never, file, () => resolve());
    });

    expect((callArg(send) as { input: unknown }).input).toMatchObject({
      Delete: {
        Objects: [
          { Key: 'covers/abc.webp' },
          // L'objet abandonné emporte ses variantes : sans cela, un envoi
          // interrompu laisserait deux images que plus rien ne référence.
          { Key: 'covers/abc-400.webp' },
          { Key: 'covers/abc-800.webp' },
        ],
      },
    });
  });
});

describe('listerClesR2', () => {
  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue({
      Contents: [{ Key: 'covers/a.webp' }],
      IsTruncated: false,
    });
  });

  async function prefixeEnvoye(argument: string): Promise<unknown> {
    // On ne consomme que pour déclencher la requête.
    await listerClesR2(argument).next();
    return (callArg(send) as { input: { Prefix: string } }).input.Prefix;
  }

  it('pose la barre oblique quand elle manque', async () => {
    await expect(prefixeEnvoye('covers')).resolves.toBe('covers/');
  });

  it("ne la double pas quand l'appelant l'a déjà mise", async () => {
    // `covers//` ne correspond à rien : la liste revient vide et RIEN ne le
    // signale. `backfill-variantes` s'est ainsi cru devant un bucket vide et
    // réécrivait toutes les variantes à chaque passage, au lieu de reprendre.
    await expect(prefixeEnvoye('covers/')).resolves.toBe('covers/');
  });
});

describe('poserCacheControlR2', () => {
  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue({});
  });

  /**
   * Le piège de `MetadataDirective: 'REPLACE'` : il efface TOUTES les
   * métadonnées, pas seulement celle qu'on vise. Un `ContentType` oublié ferait
   * ressortir l'objet en `application/octet-stream`, et le navigateur
   * proposerait de télécharger les pochettes au lieu de les afficher. Ce test
   * est là pour que cet oubli ne passe pas.
   */
  it('copie la clé sur elle-même et redonne le Content-Type', async () => {
    await poserCacheControlR2('audio/abc.mp3', 'audio/mpeg');

    const [[commande]] = send.mock.calls as [
      [{ input: Record<string, unknown> }],
    ];
    expect(commande.input).toMatchObject({
      Bucket: 'test-bucket',
      Key: 'audio/abc.mp3',
      CopySource: 'test-bucket/audio/abc.mp3',
      MetadataDirective: 'REPLACE',
      ContentType: 'audio/mpeg',
      CacheControl: 'public, max-age=31536000, immutable',
    });
  });
});

describe('listerClesR2', () => {
  beforeEach(() => {
    send.mockReset();
  });

  /**
   * Une page tronquée dont le jeton de suite serait ignoré ne rendrait que les
   * mille premières clés, et la reprise sauterait le reste du bucket sans rien
   * signaler. C'est le genre de manque qui ne se voit pas.
   */
  it('suit le jeton de continuation jusqu’à la dernière page', async () => {
    send
      .mockResolvedValueOnce({
        Contents: [{ Key: 'audio/a.mp3' }, { Key: 'audio/b.mp3' }],
        IsTruncated: true,
        NextContinuationToken: 'page-2',
      })
      .mockResolvedValueOnce({
        Contents: [{ Key: 'audio/c.mp3' }],
        IsTruncated: false,
      });

    const cles: string[] = [];
    for await (const cle of listerClesR2('audio')) cles.push(cle);

    expect(cles).toEqual(['audio/a.mp3', 'audio/b.mp3', 'audio/c.mp3']);

    const appels = send.mock.calls as [{ input: Record<string, unknown> }][];
    expect(appels[0]?.[0].input).toMatchObject({
      Prefix: 'audio/',
      ContinuationToken: undefined,
    });
    expect(appels[1]?.[0].input).toMatchObject({ ContinuationToken: 'page-2' });
  });
});

describe('la lecture d’un objet', () => {
  beforeEach(() => send.mockReset());

  it('rend son contenu', async () => {
    send.mockResolvedValue({
      Body: {
        transformToByteArray: () => Promise.resolve(new Uint8Array([1, 2])),
      },
    });
    await expect(getBufferFromR2('covers/a.webp')).resolves.toEqual(
      Buffer.from([1, 2]),
    );
  });

  it('nomme la clé quand l’objet est vide ou absent', async () => {
    send.mockResolvedValue({});
    await expect(getBufferFromR2('covers/a.webp')).rejects.toThrow(
      'covers/a.webp',
    );
  });

  it('ne redescend que l’extrait demandé, et dit le poids du fichier', async () => {
    send.mockResolvedValue({
      ContentRange: 'bytes 10-11/5000',
      Body: {
        transformToByteArray: () => Promise.resolve(new Uint8Array([1, 2])),
      },
    });
    await expect(getRangeFromR2('audio/a.mp3', 10, 2)).resolves.toEqual({
      bytes: Buffer.from([1, 2]),
      size: 5000,
    });
    expect((callArg(send) as { input: unknown }).input).toMatchObject({
      Key: 'audio/a.mp3',
      Range: 'bytes=10-11',
    });
  });

  it('refuse un extrait dont le poids total est inconnu', async () => {
    send.mockResolvedValue({});
    await expect(getRangeFromR2('audio/a.mp3', 0, 2)).rejects.toThrow(
      'audio/a.mp3',
    );
  });

  it('rend les deux en-têtes que la reprise compare', async () => {
    send.mockResolvedValue({
      CacheControl: 'no-cache',
      ContentType: 'image/webp',
    });
    await expect(enTetesDeR2('covers/a.webp')).resolves.toEqual({
      cacheControl: 'no-cache',
      contentType: 'image/webp',
    });
  });
});

describe('ecrireLesVariantes', () => {
  // Une variante manquante alourdit une page ; une exception ferait échouer un
  // envoi dont l'audio est déjà sur R2.
  it('avale l’échec d’une variante et écrit les autres', async () => {
    const image = await sharp({
      create: { width: 1000, height: 1000, channels: 3, background: '#fff' },
    })
      .jpeg()
      .toBuffer();
    send.mockReset();
    send.mockRejectedValueOnce(new Error('R2 en panne')).mockResolvedValue({});

    await expect(ecrireLesVariantes('covers/a.webp', image)).resolves.toEqual([
      'covers/a-800.webp',
    ]);
  });
});

describe('les filtres de fichiers', () => {
  type Filtre = ReturnType<typeof fileFilterFor>;
  function passer(filtre: Filtre, mimetype: string, fieldname = 'cover') {
    const callback = vi.fn();
    filtre({} as never, { mimetype, fieldname } as never, callback);
    return callback;
  }

  it('fileFilterFor n’accepte que les types annoncés', () => {
    const filtre = fileFilterFor(['image/png']);
    expect(passer(filtre, 'image/png')).toHaveBeenCalledWith(null, true);
    expect(passer(filtre, 'text/html')).toHaveBeenCalledWith(
      expect.any(BadRequestException),
      false,
    );
  });

  it('fileFilterByField juge chaque champ selon sa propre liste', () => {
    const filtre = fileFilterByField({
      audio: ['audio/mpeg'],
      cover: ['image/png'],
    });
    expect(passer(filtre, 'image/png', 'cover')).toHaveBeenCalledWith(
      null,
      true,
    );
    expect(passer(filtre, 'image/png', 'audio')).toHaveBeenCalledWith(
      expect.any(BadRequestException),
      false,
    );
    expect(passer(filtre, 'image/png', 'inconnu')).toHaveBeenCalledWith(
      expect.any(BadRequestException),
      false,
    );
  });
});

describe('putStreamToR2', () => {
  const MIO = 1024 * 1024;
  type Envoi = { nom: string; input: { Body?: Buffer; Key?: string } };
  const envois = () => (send.mock.calls as [Envoi][]).map(([c]) => c);

  beforeEach(() => {
    send.mockReset();
    send.mockResolvedValue({ UploadId: 'u1', ETag: 'e' });
  });

  it('découpe en parties égales, dernière exceptée', async () => {
    const source = Readable.from([
      Buffer.alloc(20 * MIO, 1),
      Buffer.alloc(20 * MIO, 2),
    ]);
    const { putStreamToR2: put } = await import('./upload.utils.js');
    const key = await put('audio', source, 40 * MIO, 'audio/mpeg', '.mp3');

    expect(key).toMatch(/^audio\/[0-9a-f-]+\.mp3$/);
    expect(envois().map((e) => e.nom)).toEqual([
      'CreateMultipartUpload',
      'UploadPart',
      'UploadPart',
      'UploadPart',
      'CompleteMultipartUpload',
    ]);
    expect(
      envois()
        .filter((e) => e.nom === 'UploadPart')
        .map((e) => e.input.Body!.length / MIO),
    ).toEqual([16, 16, 8]);
  });

  it('annule l’envoi d’un fichier arrivé incomplet', async () => {
    const { putStreamToR2: put } = await import('./upload.utils.js');
    await expect(
      put('audio', Readable.from([Buffer.alloc(3)]), 4, 'audio/mpeg', '.mp3'),
    ).rejects.toThrow('3 octets sur 4');
    expect(envois().at(-1)?.nom).toBe('AbortMultipartUpload');
  });
});
