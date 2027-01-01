/**
 * Import de toute une source dans une playlist : lit la liste que rend un
 * importeur (le site d'Emission Zéro, une émission de LYL, un flux) et crée un
 * mix par épisode, du plus ancien au plus récent.
 *
 * À BLANC PAR DÉFAUT. Rien n'est écrit sans `--apply`.
 *
 * L'audio reste chez la source, sauf avec `--copy-audio` : chaque fichier est
 * alors copié sur R2, et le mix survit à la fermeture du site.
 *
 * Reprenable : un épisode que le compte a déjà n'est pas recréé, il rejoint
 * seulement la playlist s'il n'y est pas.
 * Mode d'emploi dans `backend/README.md`.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { readFile } from 'fs/promises';
import { extname } from 'path';
import { Readable } from 'stream';
import { fetch } from 'undici';
import { fetchCover } from '../common/cover-source';
import { mp3DurationSec } from '../common/mp3-duration';
import { createGuardedAgent } from '../common/safe-fetch';
import { putStreamToR2 } from '../common/upload.utils';
import { ImportsModule } from '../imports/imports.module';
import { ImportsService } from '../imports/imports.service';
import type { MixImport, SourceItem } from '../imports/source-importer';
import { CoverImportService } from '../mixes/cover-import.service';
import { fitTitle, fromImport } from '../mixes/mix-entry';
import { MIX_LIMITS } from '../mixes/mix-limits';
import { MixesService } from '../mixes/mixes.service';
import { appendMix } from '../playlists/playlist-items';
import { PlaylistsService } from '../playlists/playlists.service';
import { PrismaService } from '../prisma/prisma.service';
import { R2FileStore } from '../stored-files/r2-file-store';
import { StoredFilesService } from '../stored-files/stored-files.service';
import { findAccount } from '../users/account-by-name';

export const USAGE =
  'Usage : import-source --url=ADRESSE --user=COMPTE --playlist=TITRE [--cover=FICHIER|URL] [--copy-audio] [--limit=N] [--apply]';

export interface Options {
  url: string;
  user: string;
  playlist: string;
  /** La pochette des épisodes qui n'en ont pas, et de la playlist créée. */
  cover: string | null;
  limit: number | null;
  copyAudio: boolean;
  apply: boolean;
}

export function parseArgs(argv: string[]): Options {
  const valeurs: Record<string, string> = {};
  let apply = false;
  let copyAudio = false;
  for (const arg of argv) {
    const trouve = /^--(url|user|playlist|cover|limit)=(.+)$/.exec(arg);
    if (arg === '--apply') apply = true;
    else if (arg === '--copy-audio') copyAudio = true;
    else if (trouve) valeurs[trouve[1]] = trouve[2];
    else throw new Error(`Argument inconnu : ${arg}`);
  }
  for (const nom of ['url', 'user', 'playlist']) {
    if (!valeurs[nom]) throw new Error(`--${nom} est obligatoire`);
  }
  const limit = valeurs.limit === undefined ? null : Number(valeurs.limit);
  if (limit !== null && (!Number.isInteger(limit) || limit < 1)) {
    throw new Error('--limit attend un nombre entier positif');
  }
  const { url, user, playlist } = valeurs;
  const cover = valeurs.cover ?? null;
  return { url, user, playlist, cover, limit, copyAudio, apply };
}

/** Lue une fois, avant tout : une pochette introuvable arrête l'import. */
async function readCover(cover: string): Promise<Buffer> {
  return cover.startsWith('https://')
    ? (await fetchCover(cover)).buffer
    : readFile(cover);
}

interface Audio {
  size: number;
  type: string;
  body: Readable;
}

/** Ouvre le fichier d'un épisode chez sa source, sans le charger en mémoire. */
export async function openAudio(mix: MixImport): Promise<Audio> {
  if (mix.sourceType !== 'remote') {
    throw new Error(`l'audio de ${mix.sourceLabel} ne se copie pas`);
  }
  const reponse = await fetch(mix.sourceRef, {
    // Une redirection mènerait ailleurs que l'adresse vérifiée.
    redirect: 'error',
    dispatcher: createGuardedAgent(),
  });
  const size = Number(reponse.headers.get('content-length'));
  const type = (reponse.headers.get('content-type') ?? '').split(';')[0];
  // Une page d'erreur peut répondre 200, mais en HTML.
  if (!reponse.ok || !reponse.body || !size || !type.startsWith('audio/')) {
    await reponse.body?.cancel();
    throw new Error(`la source répond ${reponse.status} (${type})`);
  }
  return { size, type, body: Readable.fromWeb(reponse.body) };
}

/** De quoi passer une étiquette ID3 et sa pochette. */
const HEAD_BYTES = 1024 * 1024;

/** Laisse passer le flux, et garde son début : la durée s'y lit. */
async function* keepHead(
  source: AsyncIterable<Uint8Array>,
  head: Uint8Array[],
): AsyncGenerator<Uint8Array> {
  let kept = 0;
  for await (const chunk of source) {
    if (kept < HEAD_BYTES) {
      head.push(chunk);
      kept += chunk.length;
    }
    yield chunk;
  }
}

/**
 * Le mix d'un fichier copié. Sans source, il ne peut pas garder la page de
 * l'émission : son adresse passe dans la description, et n'est jamais coupée.
 */
export function copiedEntry(mix: MixImport, audioUrl: string) {
  const lien = mix.sourcePageUrl ? `Source : ${mix.sourcePageUrl}` : '';
  const texte = mix.description
    .slice(0, MIX_LIMITS.description - lien.length - 2)
    .trim();
  return fromImport(
    {
      title: mix.title,
      description: [texte, lien].filter(Boolean).join('\n\n'),
      artist: mix.artist,
      tags: mix.tags,
      tracklist: mix.tracklist,
      durationSec: mix.durationSec,
      publishedAt: mix.publishedAt,
    },
    audioUrl,
  );
}

/** Du plus ancien au plus récent ; sans dates, l'inverse de l'ordre reçu. */
export function duPlusAncien(items: SourceItem[]): SourceItem[] {
  const date = (item: SourceItem) => Date.parse(item.publishedAt ?? '');
  const inverse = [...items].reverse();
  return inverse.some((item) => Number.isNaN(date(item)))
    ? inverse
    : inverse.sort((a, b) => date(a) - date(b));
}

async function importer(options: Options) {
  const contexte = await NestFactory.createApplicationContext(ImportsModule, {
    logger: ['error', 'warn'],
  });
  const prisma = new PrismaService();
  const bilan = { importes: 0, sautes: 0, echecs: 0 };
  let octets = 0;
  try {
    const user = await findAccount(prisma, options.user, {
      select: { id: true, username: true },
    });
    if (!user) throw new Error(`Aucun compte « ${options.user} »`);

    const imports = contexte.get(ImportsService);
    const source = await imports.resolve(options.url);
    if (source.kind === 'mix') {
      throw new Error('Cette adresse désigne un seul épisode, pas une liste');
    }
    console.log(`${source.items.length} épisodes dans la source`);

    const cover = options.cover ? await readCover(options.cover) : null;
    const storedFiles = new StoredFilesService(prisma, new R2FileStore());
    // Une copie par mix : effacer l'un ne doit pas ôter la pochette des autres.
    const storeCover = async () =>
      cover ? storedFiles.storeImage('covers', cover) : undefined;
    let playlist: { id: string } | null = await prisma.playlist.findFirst({
      where: { userId: user.id, title: options.playlist },
      select: { id: true },
    });
    if (!playlist) {
      console.log(`Playlist « ${options.playlist} » : à créer`);
      if (options.apply) {
        const playlists = new PlaylistsService(prisma, storedFiles);
        const coverUrl = await storeCover();
        playlist = await storedFiles.eraseOnFailure([coverUrl], () =>
          playlists.create(
            user.id,
            { title: options.playlist, order: 'date' },
            coverUrl,
          ),
        );
      }
    }
    const covers = new CoverImportService(storedFiles);
    const mixes = new MixesService(prisma, covers, storedFiles);

    for (const item of duPlusAncien(source.items)) {
      // `--limit` compte les épisodes traités, pas ceux déjà en place : un
      // second passage avance au lieu de relire les mêmes.
      if (options.limit && bilan.importes + bilan.echecs >= options.limit) {
        break;
      }
      try {
        const lu = await imports.importItem(item.ref);
        const mix = { ...lu, publishedAt: lu.publishedAt ?? item.publishedAt };
        const existant = await prisma.mix.findFirst({
          where: {
            userId: user.id,
            OR: [
              { sourceRef: mix.sourceRef },
              // Copié, un mix n'a plus de source : restent son titre et sa date.
              ...(mix.publishedAt
                ? [
                    {
                      title: fitTitle(mix.title),
                      publishedAt: new Date(mix.publishedAt),
                    },
                  ]
                : []),
            ],
          },
          select: { id: true },
        });
        if (existant) {
          if (options.apply && playlist) {
            await appendMix(prisma, playlist.id, existant.id, true);
          }
          bilan.sautes++;
          continue;
        }
        const audio = options.copyAudio ? await openAudio(mix) : null;
        octets += audio?.size ?? 0;
        console.log(
          `  ${mix.title}, ${mix.publishedAt ?? 'sans date'}, ` +
            `${mix.tracklist.length} morceaux` +
            (audio ? `, ${Math.round(audio.size / 1024 / 1024)} Mio` : ''),
        );
        // À blanc, le fichier est ouvert puis relâché : on sait qu'il répond.
        if (!options.apply || !playlist) audio?.body.destroy();
        else {
          const playlistId = playlist.id;
          const head: Uint8Array[] = [];
          const audioUrl = audio
            ? await putStreamToR2(
                'audio',
                keepHead(audio.body, head),
                audio.size,
                audio.type,
                extname(new URL(mix.sourceRef).pathname).toLowerCase(),
              )
            : undefined;
          const durationSec =
            mix.durationSec ?? mp3DurationSec(Buffer.concat(head));
          const entry = audioUrl
            ? copiedEntry({ ...mix, durationSec }, audioUrl)
            : fromImport(mix);
          const cree = await storedFiles.eraseOnFailure(
            [audioUrl],
            async () => {
              const coverUrl =
                (await covers.resolveCoverUrl(undefined, mix.coverSourceUrl)) ??
                (await storeCover());
              return storedFiles.eraseOnFailure([coverUrl], () =>
                mixes.add(
                  user.id,
                  { ...entry, coverUrl },
                  // Resté chez sa source, il n'empêche personne de la publier.
                  { playlistId, importedAutomatically: !audioUrl },
                ),
              );
            },
          );
          console.log(`    /mixes/${user.username}/${cree.slug}`);
        }
        bilan.importes++;
      } catch (erreur) {
        // Un épisode en échec n'arrête pas les autres : on relance ensuite.
        bilan.echecs++;
        console.error(`  ÉCHEC ${item.title} : ${String(erreur)}`);
      }
    }
  } finally {
    await prisma.$disconnect();
    await contexte.close();
  }
  if (octets) console.log(`\n${(octets / 1e9).toFixed(1)} Go d'audio`);
  return bilan;
}

export async function main(): Promise<void> {
  let options: Options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (erreur) {
    console.error(`${(erreur as Error).message}\n${USAGE}`);
    process.exitCode = 2;
    return;
  }
  if (!options.apply) {
    console.log('À BLANC — rien ne sera écrit. Ajouter --apply pour agir.\n');
  }
  try {
    const bilan = await importer(options);
    console.log(
      `\n${bilan.importes} ${options.apply ? 'importés' : 'à importer'}, ` +
        `${bilan.sautes} déjà en place, ${bilan.echecs} en échec`,
    );
    process.exitCode = bilan.echecs > 0 ? 1 : 0;
  } catch (erreur) {
    console.error(String(erreur));
    process.exitCode = 1;
  }
}

if (require.main === module) {
  void main();
}
