import { randomUUID } from 'crypto';
import { extname } from 'path';
import { BadRequestException } from '@nestjs/common';
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CopyObjectCommand,
  CreateMultipartUploadCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from '@aws-sdk/client-s3';
import { Logger } from '@nestjs/common';
import { r2KeysOnly } from './r2-keys';
import multerS3 from 'multer-s3';
import type { StorageEngine } from 'multer';
import type { Readable } from 'stream';
import type { Request } from 'express';
import { COVER_MAX_BYTES } from './mime.constants';
import { toWebp, toWebpLargeur } from './image';
import { clesDeVariantes } from './image-variantes';

export {
  AUDIO_MIME_TYPES,
  IMAGE_MIME_TYPES,
  COVER_MAX_BYTES,
  IMAGE_EXTENSIONS,
} from './mime.constants';

/** A file uploaded through r2StorageFor/r2StorageByField carries its R2 object key instead of a local filename. */
export interface UploadedFile extends Express.Multer.File {
  key: string;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing required environment variable: ${name} (needed to configure R2 storage)`,
    );
  }
  return value;
}

const R2_ACCOUNT_ID = requireEnv('R2_ACCOUNT_ID');
const R2_ACCESS_KEY_ID = requireEnv('R2_ACCESS_KEY_ID');
const R2_SECRET_ACCESS_KEY = requireEnv('R2_SECRET_ACCESS_KEY');
const R2_BUCKET_NAME = requireEnv('R2_BUCKET_NAME');

const r2Client = new S3Client({
  region: 'auto',
  endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
  },
});

/**
 * Ce que R2 renverra au navigateur pour chaque objet écrit ici.
 *
 * Un an et `immutable` parce qu'une clé ne désigne jamais deux contenus : elle
 * porte un UUID tiré à chaque envoi (voir `objectKey` juste dessous), et rien
 * ne réécrit un objet en place. Remplacer une pochette produit une clé neuve,
 * donc une URL neuve — le même raisonnement que pour les fichiers empreintés
 * par Vite dans `frontend/public/.htaccess`.
 *
 * Sans cet en-tête, R2 ne renvoyait qu'un `ETag` : le navigateur devait
 * redemander chaque pochette à chaque visite pour s'entendre répondre qu'elle
 * n'avait pas changé, et le cache de Cloudflare répondait `DYNAMIC` faute de
 * savoir combien de temps la garder.
 *
 * Il vaut pour les deux chemins d'écriture — les images converties en WebP et
 * l'audio que multer dépose tel quel — parce qu'un objet mis en cache d'un côté
 * et pas de l'autre n'aurait aucune raison de l'être.
 */
export const R2_CACHE_CONTROL = 'public, max-age=31536000, immutable';

function objectKey(subdir: string, originalname: string): string {
  return `${subdir}/${randomUUID()}${extname(originalname).toLowerCase()}`;
}

/**
 * Stores a buffer the server fetched itself (rather than one multer received)
 * in the same bucket and under the same key scheme as an uploaded file, so the
 * resulting object key is indistinguishable downstream.
 */
export async function putBufferToR2(
  subdir: string,
  body: Buffer,
  contentType: string,
  extension: string,
): Promise<string> {
  const key = `${subdir}/${randomUUID()}${extension}`;
  await r2Client.send(
    new PutObjectCommand({
      Bucket: R2_BUCKET_NAME,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: R2_CACHE_CONTROL,
    }),
  );
  return key;
}

/** R2 exige des parties de même taille, dernière exceptée, de 5 Mio au moins. */
const TAILLE_DE_PARTIE = 16 * 1024 * 1024;

async function* enParties(
  source: AsyncIterable<Uint8Array>,
): AsyncGenerator<Buffer> {
  let morceaux: Uint8Array[] = [];
  let taille = 0;
  for await (const morceau of source) {
    morceaux.push(morceau);
    taille += morceau.length;
    if (taille < TAILLE_DE_PARTIE) continue;
    let tampon = Buffer.concat(morceaux);
    while (tampon.length >= TAILLE_DE_PARTIE) {
      yield tampon.subarray(0, TAILLE_DE_PARTIE);
      tampon = tampon.subarray(TAILLE_DE_PARTIE);
    }
    morceaux = [tampon];
    taille = tampon.length;
  }
  if (taille > 0) yield Buffer.concat(morceaux);
}

/**
 * Écrit un flux de taille connue, sans jamais en tenir plus d'une partie en
 * mémoire. Sert à l'import d'archives, dont les fichiers dépassent ce qu'un
 * dépôt accepte.
 *
 * Un flux plus court ou plus long qu'annoncé est refusé, et l'envoi annulé : un
 * téléchargement coupé donnerait sinon un épisode tronqué, sans erreur.
 */
export async function putStreamToR2(
  subdir: string,
  source: AsyncIterable<Uint8Array>,
  size: number,
  contentType: string,
  extension: string,
): Promise<string> {
  const cible = {
    Bucket: R2_BUCKET_NAME,
    Key: `${subdir}/${randomUUID()}${extension}`,
  };
  const { UploadId } = await r2Client.send(
    new CreateMultipartUploadCommand({
      ...cible,
      ContentType: contentType,
      CacheControl: R2_CACHE_CONTROL,
    }),
  );
  try {
    const Parts: { ETag?: string; PartNumber: number }[] = [];
    let recu = 0;
    for await (const Body of enParties(source)) {
      const PartNumber = Parts.length + 1;
      const { ETag } = await r2Client.send(
        new UploadPartCommand({ ...cible, UploadId, PartNumber, Body }),
      );
      Parts.push({ ETag, PartNumber });
      recu += Body.length;
    }
    if (recu !== size) {
      throw new Error(`Fichier incomplet : ${recu} octets sur ${size}`);
    }
    await r2Client.send(
      new CompleteMultipartUploadCommand({
        ...cible,
        UploadId,
        MultipartUpload: { Parts },
      }),
    );
  } catch (erreur) {
    // Une annulation manquée ne doit pas masquer la vraie cause.
    await r2Client
      .send(new AbortMultipartUploadCommand({ ...cible, UploadId }))
      .catch(() => undefined);
    throw erreur;
  }
  return cible.Key;
}

/**
 * Écrit un tampon à une clé IMPOSÉE, au lieu d'en tirer une au hasard.
 *
 * `putBufferToR2` fabrique la sienne avec un UUID, ce qui est juste pour une
 * image qui arrive. Une variante, elle, n'a pas le droit de choisir : son nom
 * se déduit de celui de l'originale, faute de quoi le frontend ne saurait pas
 * la demander.
 */
export async function putBufferToR2At(
  key: string,
  body: Buffer,
  contentType: string,
): Promise<void> {
  await r2Client.send(
    new PutObjectCommand({
      Bucket: R2_BUCKET_NAME,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: R2_CACHE_CONTROL,
    }),
  );
}

/**
 * Les versions réduites d'une image qui vient d'être écrite.
 *
 * Appelée après l'originale et jamais avant : la clé de base doit exister pour
 * que les variantes aient un nom. Interrompue en cours de route, elle laisse
 * une image servie en pleine taille — c'est-à-dire le comportement d'avant, pas
 * une page cassée.
 *
 * Les échecs sont journalisés et avalés, délibérément. Une variante manquante
 * dégrade le poids d'une page ; une exception ici referait échouer un envoi de
 * mix dont l'audio est déjà sur R2, ce qui coûte infiniment plus cher à la
 * personne qui l'a déposé.
 *
 * Conséquence à connaître : le `srcset` du frontend peut donc désigner un objet
 * absent, et un candidat en 404 n'en fait pas essayer un autre. C'est pourquoi
 * `media.ts` ne construit un `srcset` que pour les clés R2, et pourquoi la
 * reprise de l'existant doit être passée AVANT que le frontend ne s'en serve.
 */
export async function ecrireLesVariantes(
  cleDeBase: string,
  original: Buffer,
): Promise<string[]> {
  const ecrites: string[] = [];

  for (const cle of clesDeVariantes(cleDeBase)) {
    const largeur = Number(/-(\d+)\.[^.]+$/.exec(cle)?.[1]);
    if (!Number.isFinite(largeur)) continue;
    try {
      const reduite = await toWebpLargeur(original, largeur);
      await putBufferToR2At(cle, reduite.buffer, reduite.contentType);
      ecrites.push(cle);
    } catch (err) {
      storageLogger.warn(`Variante non écrite: ${cle} (${String(err)})`);
    }
  }

  return ecrites;
}

/**
 * Range une image : convertie en WebP, puis déclinée en variantes.
 *
 * Les variantes sont tirées du tampon D'ORIGINE et non de l'image convertie :
 * réduire un WebP à qualité 82 le réencoderait une seconde fois, pour un
 * résultat plus terne à poids égal.
 */
export async function putImageToR2(
  subdir: string,
  original: Buffer,
): Promise<string> {
  return (await rangerImage(subdir, original)).key;
}

async function rangerImage(subdir: string, original: Buffer) {
  const image = await toWebp(original, subdir);
  const key = await putBufferToR2(
    subdir,
    image.buffer,
    image.contentType,
    image.extension,
  );
  await ecrireLesVariantes(key, original);
  return { key, image };
}

/**
 * Relit un objet écrit par ce serveur.
 *
 * Sert à la reprise des images existantes (`src/scripts/backfill-webp.ts`), le
 * seul endroit qui ait besoin de redescendre ce qu'on a déjà stocké : le site,
 * lui, sert les objets directement depuis R2 sans passer par l'API.
 */
export async function getBufferFromR2(key: string): Promise<Buffer> {
  const result = await r2Client.send(
    new GetObjectCommand({ Bucket: R2_BUCKET_NAME, Key: key }),
  );
  if (!result.Body) {
    throw new Error(`Objet R2 vide ou absent : ${key}`);
  }
  return Buffer.from(await result.Body.transformToByteArray());
}

/** Un extrait d'un objet, et le poids de l'objet entier. */
export async function getRangeFromR2(
  key: string,
  start: number,
  length: number,
): Promise<{ bytes: Buffer; size: number }> {
  const result = await r2Client.send(
    new GetObjectCommand({
      Bucket: R2_BUCKET_NAME,
      Key: key,
      Range: `bytes=${start}-${start + length - 1}`,
    }),
  );
  const size = Number(result.ContentRange?.split('/')[1]);
  if (!result.Body || !size) {
    throw new Error(`Extrait R2 illisible : ${key}`);
  }
  return {
    bytes: Buffer.from(await result.Body.transformToByteArray()),
    size,
  };
}

/**
 * Les clés du bucket sous un préfixe, page par page.
 *
 * Un générateur et non un tableau : le bucket compte quelques milliers
 * d'objets, et rien n'oblige à les tenir tous en mémoire pour les traiter un
 * par un. `ContinuationToken` est ce que R2 rend quand la page est tronquée —
 * mille clés au plus, comme S3.
 *
 * Sert à la reprise des en-têtes de cache
 * (`src/scripts/backfill-cache-control.ts`), le seul endroit qui ait besoin de
 * savoir ce que le bucket contient : le reste du serveur part toujours d'une
 * clé lue en base.
 */
export async function* listerClesR2(prefixe: string): AsyncGenerator<string> {
  for await (const { key } of listerObjetsR2(prefixe)) yield key;
}

/** Les mêmes, avec le poids et la date d'écriture de chacun. */
export async function* listerObjetsR2(
  prefixe: string,
): AsyncGenerator<{ key: string; bytes: number; modifiedAt: Date }> {
  // La barre oblique est posée ici, donc un appelant qui l'a déjà mise
  // produirait `covers//` — un préfixe qui ne correspond à rien, et une liste
  // vide qu'aucune erreur ne signale. C'est arrivé à `backfill-variantes`, qui
  // se croyait alors devant un bucket vide et réécrivait tout à chaque passage.
  const racine = prefixe.replace(/\/+$/, '');
  let suite: string | undefined;
  do {
    const page = await r2Client.send(
      new ListObjectsV2Command({
        Bucket: R2_BUCKET_NAME,
        Prefix: `${racine}/`,
        ContinuationToken: suite,
      }),
    );
    for (const objet of page.Contents ?? []) {
      if (!objet.Key) continue;
      yield {
        key: objet.Key,
        bytes: objet.Size ?? 0,
        // Sans date, le fichier passe pour neuf : on ne l'effacera pas.
        modifiedAt: objet.LastModified ?? new Date(),
      };
    }
    suite = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (suite);
}

/** Les deux en-têtes qu'un objet porte et que la reprise a besoin de connaître. */
export interface EnTetesR2 {
  cacheControl?: string;
  contentType?: string;
}

export async function enTetesDeR2(key: string): Promise<EnTetesR2> {
  const tete = await r2Client.send(
    new HeadObjectCommand({ Bucket: R2_BUCKET_NAME, Key: key }),
  );
  return { cacheControl: tete.CacheControl, contentType: tete.ContentType };
}

/**
 * Pose `R2_CACHE_CONTROL` sur un objet déjà stocké, sans le retélécharger.
 *
 * `CopyObject` d'une clé vers elle-même : S3 l'autorise précisément quand les
 * métadonnées changent, ce que `MetadataDirective: 'REPLACE'` déclare. C'est
 * ce qui évite de faire redescendre puis remonter des fichiers audio qui se
 * comptent en dizaines de méga-octets.
 *
 * `REPLACE` remplace TOUTES les métadonnées, pas seulement celle qu'on vise :
 * sans redonner `ContentType`, l'objet ressortirait en
 * `application/octet-stream` et le navigateur proposerait de télécharger les
 * pochettes au lieu de les afficher. C'est pour cela que l'appelant le lit
 * d'abord avec `enTetesDeR2`.
 */
export async function poserCacheControlR2(
  key: string,
  contentType: string,
): Promise<void> {
  await r2Client.send(
    new CopyObjectCommand({
      Bucket: R2_BUCKET_NAME,
      Key: key,
      CopySource: `${R2_BUCKET_NAME}/${key}`,
      MetadataDirective: 'REPLACE',
      ContentType: contentType,
      CacheControl: R2_CACHE_CONTROL,
    }),
  );
}

const storageLogger = new Logger('R2Storage');

/**
 * Deletes objects this server wrote. Best-effort by design: it never throws.
 *
 * Callers reach here having already done the thing the user asked for — the
 * row is gone. Raising now would turn a successful deletion into a failed
 * request over an object nobody can see, and the worst case of staying quiet
 * is an unreferenced object, which is exactly what this function exists to
 * reduce.
 *
 * Filtering happens inside rather than at the call site so every caller
 * inherits it, and an empty result issues no request at all.
 */
export async function deleteFromR2(
  keys: readonly (string | null | undefined)[],
): Promise<void> {
  const owned = r2KeysOnly(keys);
  if (owned.length === 0) return;

  // Les variantes partent avec leur originale, et c'est fait ICI plutôt qu'aux
  // quatre endroits qui suppriment une image. Leurs clés se déduisent de la
  // clé de base : un seul endroit sait les construire, donc un seul endroit
  // peut oublier de les effacer — et ce n'est pas un endroit qu'on multiplie.
  //
  // Supprimer une clé absente ne coûte rien sur R2, ce qui rend l'opération
  // sûre pour les images d'avant les variantes comme pour l'audio, dont
  // `clesDeVariantes` ne dérive rien.
  // Sans doublon : le nettoyage donne une image et ses variantes à la fois.
  const avecVariantes = [
    ...new Set([...owned, ...owned.flatMap((cle) => clesDeVariantes(cle))]),
  ];

  // Un compte supprimé peut dépasser ce qu'une seule demande accepte.
  for (let i = 0; i < avecVariantes.length; i += EFFACEMENTS_PAR_DEMANDE) {
    await effacerUnLot(avecVariantes.slice(i, i + EFFACEMENTS_PAR_DEMANDE));
  }
}

/** Le maximum de `DeleteObjects`. */
const EFFACEMENTS_PAR_DEMANDE = 1000;

async function effacerUnLot(cles: string[]): Promise<void> {
  try {
    const result = await r2Client.send(
      new DeleteObjectsCommand({
        Bucket: R2_BUCKET_NAME,
        Delete: { Objects: cles.map((Key) => ({ Key })) },
      }),
    );

    // The batch API reports failures per key instead of rejecting, so a
    // partial failure is only visible here.
    for (const error of result.Errors ?? []) {
      storageLogger.warn(
        `Objet R2 non supprimé: ${error.Key} (${error.Code ?? 'raison inconnue'})`,
      );
    }
  } catch (err) {
    storageLogger.warn(
      `Suppression R2 échouée pour ${cles.join(', ')}: ${String(err)}`,
    );
  }
}

/**
 * Lit un flux en mémoire, sans dépasser un plafond.
 *
 * Une image est petite et doit être entièrement présente pour être convertie —
 * on ne redimensionne pas au fil de l'eau. L'audio, lui, ne passe jamais par
 * ici : il continue d'être streamé vers R2, parce qu'un mix pèse jusqu'à
 * 250 Mo et que les tenir en mémoire mettrait le serveur à genoux à deux
 * dépôts simultanés.
 */
function readUpTo(stream: NodeJS.ReadableStream, max: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    stream.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > max) {
        // `destroy` et pas seulement un reject : sans lui, le client continue
        // d'émettre et la requête reste ouverte jusqu'à son terme.
        (stream as Readable).destroy();
        reject(
          new BadRequestException(
            `Image trop lourde : ${Math.round(max / (1024 * 1024))} Mo maximum`,
          ),
        );
        return;
      }
      chunks.push(chunk);
    });
    stream.on('error', reject);
    stream.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

/**
 * Le moteur de stockage : les images sont converties en WebP au passage, tout
 * le reste va sur R2 tel quel.
 *
 * Un dépôt de mix porte les deux dans la même requête — l'audio et la pochette
 * — d'où cet aiguillage par fichier plutôt que par route. Ce qui n'est pas une
 * image est délégué à `multer-s3`, inchangé.
 *
 * Le plafond de taille appliqué aux images est celui d'une pochette, plus
 * strict que la limite de la requête : celle-ci vaut 250 Mo sur le dépôt d'un
 * mix, ce qui n'a de sens que pour l'audio.
 */
function r2Storage(subdirFor: (file: Express.Multer.File) => string) {
  const passthrough = multerS3({
    s3: r2Client,
    bucket: R2_BUCKET_NAME,
    contentType: (req, file, callback) =>
      multerS3.AUTO_CONTENT_TYPE(req, file, callback),
    cacheControl: R2_CACHE_CONTROL,
    key: (_req, file, callback) => {
      callback(null, objectKey(subdirFor(file), file.originalname));
    },
  });

  const engine: StorageEngine = {
    _handleFile(request, file, callback) {
      if (!file.mimetype.startsWith('image/')) {
        passthrough._handleFile(request, file, callback);
        return;
      }

      const subdir = subdirFor(file);
      void readUpTo(file.stream, COVER_MAX_BYTES)
        .then(async (original) => {
          const { key, image } = await rangerImage(subdir, original);
          // La forme que multer-s3 rend, pour que rien en aval ne sache par
          // quel chemin le fichier est passé.
          callback(null, {
            key,
            bucket: R2_BUCKET_NAME,
            size: image.buffer.length,
            contentType: image.contentType,
          } as Partial<Express.MulterS3.File>);
        })
        .catch((err: Error) => callback(err));
    },

    _removeFile(request, file, callback) {
      // Appelé quand multer abandonne la requête — un autre fichier refusé,
      // par exemple. Sans cela, l'objet déjà écrit resterait sur R2 sans que
      // rien ne le référence.
      const key = (file as UploadedFile).key;
      if (!file.mimetype.startsWith('image/')) {
        passthrough._removeFile(request, file, callback);
        return;
      }
      void deleteFromR2([key]).then(() => callback(null));
    },
  };

  return engine;
}

export function r2StorageFor(subdir: string) {
  return r2Storage(() => subdir);
}

/** Routes each uploaded file into a subdirectory based on its form field name. */
export function r2StorageByField(fieldToSubdir: Record<string, string>) {
  return r2Storage((file) => fieldToSubdir[file.fieldname] ?? 'misc');
}

export function fileFilterFor(allowedMimeTypes: string[]) {
  return (
    _req: Request,
    file: Express.Multer.File,
    callback: (error: Error | null, acceptFile: boolean) => void,
  ) => {
    if (!allowedMimeTypes.includes(file.mimetype)) {
      callback(
        new BadRequestException(`Unsupported file type: ${file.mimetype}`),
        false,
      );
      return;
    }
    callback(null, true);
  };
}

/** Validates each uploaded file's mime type against the allowed list for its form field name. */
export function fileFilterByField(
  fieldToAllowedMimeTypes: Record<string, string[]>,
) {
  return (
    _req: Request,
    file: Express.Multer.File,
    callback: (error: Error | null, acceptFile: boolean) => void,
  ) => {
    const allowed = fieldToAllowedMimeTypes[file.fieldname] ?? [];
    if (!allowed.includes(file.mimetype)) {
      callback(
        new BadRequestException(
          `Unsupported file type for ${file.fieldname}: ${file.mimetype}`,
        ),
        false,
      );
      return;
    }
    callback(null, true);
  };
}
