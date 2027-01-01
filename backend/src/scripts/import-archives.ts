/**
 * Import d'archives audio dans une playlist : lit un manifeste, prend chaque
 * fichier là où il est rangé, l'envoie sur R2 et crée le mix.
 *
 * À BLANC PAR DÉFAUT. Rien n'est écrit sans `--apply`.
 *
 * Il écrit sur R2 et en base sans passer par l'API : plus de la moitié des
 * archives du Secret dépassent les 250 Mio qu'un dépôt accepte.
 *
 * Reprenable : un épisode déjà présent dans la playlist, même titre et même date,
 * est sauté. Mode d'emploi dans `backend/README.md`.
 */
import 'dotenv/config';
import { createReadStream } from 'fs';
import { readFile, stat } from 'fs/promises';
import { join } from 'path';
import { Readable } from 'stream';
import type { ReadableStream } from 'stream/web';
import { z } from 'zod';
import { PlaylistsService } from '../playlists/playlists.service';
import { stripHtml } from '../common/strip-html';
import { putStreamToR2 } from '../common/upload.utils';
import { FlarumClient, FORUM_ORIGIN } from '../imports/flarum.client';
import { CoverImportService } from '../mixes/cover-import.service';
import { findAccount } from '../users/account-by-name';
import { fitTitle, fromImport } from '../mixes/mix-entry';
import { MixesService } from '../mixes/mixes.service';
import { PrismaService } from '../prisma/prisma.service';
import { R2FileStore } from '../stored-files/r2-file-store';
import { StoredFilesService } from '../stored-files/stored-files.service';

export const USAGE =
  'Usage : import-archives --manifest=FICHIER --source=DOSSIER|URL --user=COMPTE --playlist=TITRE [--limit=N] [--apply]';

/** Bornes du formulaire : au-delà, le mix ne pourrait plus être modifié. */
const TITRE_MAX = 120;
const DESCRIPTION_MAX = 2000;

const episodeSchema = z.strictObject({
  /** Un nom, jamais un chemin : il est joint à `--source`. */
  file: z.string().regex(/^[^/\\]+\.mp3$/i),
  /** Sert quand le forum ne donne pas de titre commençant par la playlist. */
  title: z.string().min(1).max(TITRE_MAX),
  publishedAt: z.iso.date().optional(),
  /** Le message du forum qui présente l'épisode : `<discussion>/<numéro>`. */
  post: z
    .string()
    .regex(/^\d+\/\d+$/)
    .optional(),
});
export const manifestSchema = z.array(episodeSchema).min(1);
type Episode = z.infer<typeof episodeSchema>;

export interface Options {
  manifest: string;
  source: string;
  user: string;
  playlist: string;
  limit: number | null;
  apply: boolean;
}

export function parseArgs(argv: string[]): Options {
  const valeurs: Record<string, string> = {};
  let apply = false;
  for (const arg of argv) {
    const trouve =
      /^--(manifest|source|user|playlist|channel|limit)=(.+)$/.exec(arg);
    if (arg === '--apply') apply = true;
    // `--channel` : le nom d'avant la fusion, dans des commandes déjà données.
    else if (trouve) {
      valeurs[trouve[1] === 'channel' ? 'playlist' : trouve[1]] = trouve[2];
    } else throw new Error(`Argument inconnu : ${arg}`);
  }
  for (const nom of ['manifest', 'source', 'user', 'playlist']) {
    if (!valeurs[nom]) throw new Error(`--${nom} est obligatoire`);
  }
  const limit = valeurs.limit === undefined ? null : Number(valeurs.limit);
  if (limit !== null && (!Number.isInteger(limit) || limit < 1)) {
    throw new Error('--limit attend un nombre entier positif');
  }
  const { manifest, source, user, playlist } = valeurs;
  // Le mot de passe du dossier part dans chaque requête.
  if (source.startsWith('http://')) throw new Error('--source exige https');
  return { manifest, source, user, playlist, limit, apply };
}

interface Message {
  title?: string;
  description: string;
  tracklist: { artist: string; title: string; timecodeSec: number }[];
}

/**
 * Le forum a perdu des apostrophes et des « œ » dans les messages de 2020 :
 * « l?été », « au c?ur ». Un vrai point d'interrogation n'est jamais collé
 * entre deux lettres.
 */
function reparer(texte: string): string {
  return texte
    .replace(/(?<=c)\?(?=ur)|(?<=\bv)\?(?=ux)/gi, 'œ')
    .replace(/(?<=\p{L})\?(?=\p{L})/gu, '’');
}

/**
 * Un message du Secret : salutation, présentation, titre, « Avec : », une ligne
 * par morceau avec l'artiste en gras, puis la signature.
 */
export function parseMessage(contentHtml: string): Message {
  const lignes = contentHtml
    .split(/<br\s*\/?>|<\/?p>/i)
    .map((html) => ({ html, texte: stripHtml(html) }))
    .filter(({ texte }) => texte !== '');
  const avec = lignes.findIndex(({ texte }) => /^avec\s*:?$/i.test(texte));
  const avant = avec < 0 ? lignes : lignes.slice(0, avec);
  // Sans « Avec : », rien ne dit quelle ligne est le titre.
  const titre = avec > 0 ? avant.at(-1)?.texte : undefined;

  const tracklist = (avec < 0 ? [] : lignes.slice(avec + 1)).flatMap(
    ({ html }) => {
      const gras = /<(b|strong)>(.*?)<\/\1>\s*:?\s*(.+)$/is.exec(html);
      // Quelques lignes ont perdu leur gras : l'espace avant le deux-points
      // les distingue encore d'une phrase.
      const nu = /^([^:[\]]+?) : (.+)$/.exec(stripHtml(html));
      const [artist, title] = gras ? gras.slice(2) : (nu?.slice(1) ?? []);
      if (!artist || !title) return [];
      return {
        artist: stripHtml(artist).replace(/\s*:$/, ''),
        title: stripHtml(title).replace(/^:\s*/, ''),
        timecodeSec: 0,
      };
    },
  );

  const description = (titre ? avant.slice(0, -1) : avant)
    .map(({ texte }) => texte)
    .filter(
      (t) =>
        !/^(bonjour|salut|hello)\b.{0,25}$/i.test(t) && !/^https?:/.test(t),
    )
    .join('\n\n');

  return {
    title: titre?.slice(0, TITRE_MAX),
    description: reparer(description),
    tracklist,
  };
}

/** Le texte du forum puis l'adresse du message, qui n'est jamais coupée. */
export function describeEpisode(texte: string, post: string): string {
  const lien = `Présentation sur le forum : ${FORUM_ORIGIN}/d/${post}`;
  const corps = texte.slice(0, DESCRIPTION_MAX - lien.length - 2).trim();
  return corps ? `${corps}\n\n${lien}` : lien;
}

interface Audio {
  size: number;
  body: Readable;
}

/** Ouvre un fichier du dossier, local ou WebDAV. */
export async function openAudio(source: string, file: string): Promise<Audio> {
  if (!source.startsWith('https://')) {
    const chemin = join(source, file);
    return { size: (await stat(chemin)).size, body: createReadStream(chemin) };
  }
  const { ARCHIVES_USER = '', ARCHIVES_PASSWORD = '' } = process.env;
  const identite = Buffer.from(`${ARCHIVES_USER}:${ARCHIVES_PASSWORD}`);
  const reponse = await fetch(
    `${source.replace(/\/+$/, '')}/${encodeURIComponent(file)}`,
    { headers: { authorization: `Basic ${identite.toString('base64')}` } },
  );
  const size = Number(reponse.headers.get('content-length'));
  const type = reponse.headers.get('content-type') ?? '';
  // Une page de connexion répond 200 elle aussi, mais en HTML.
  if (!reponse.ok || !reponse.body || !size || type.startsWith('text/')) {
    await reponse.body?.cancel();
    throw new Error(`le dossier répond ${reponse.status} (${type})`);
  }
  return { size, body: Readable.fromWeb(reponse.body as ReadableStream) };
}

async function importer(options: Options, episodes: Episode[]) {
  const prisma = new PrismaService();
  const storedFiles = new StoredFilesService(prisma, new R2FileStore());
  const bilan = { importes: 0, sautes: 0, echecs: 0 };
  try {
    const user = await findAccount(prisma, options.user, {
      select: { id: true, username: true },
    });
    if (!user) throw new Error(`Aucun compte « ${options.user} »`);

    let playlist: { id: string } | null = await prisma.playlist.findFirst({
      where: { userId: user.id, title: options.playlist },
      select: { id: true },
    });
    if (!playlist) {
      console.log(`Playlist « ${options.playlist} » : à créer`);
      if (options.apply) {
        playlist = await new PlaylistsService(prisma, storedFiles).create(
          user.id,
          {
            title: options.playlist,
            order: 'date',
          },
        );
      }
    }

    const forum = new FlarumClient();
    const mixes = new MixesService(
      prisma,
      new CoverImportService(storedFiles),
      storedFiles,
    );
    for (const episode of episodes) {
      // `--limit` compte les épisodes traités, pas ceux déjà en place : un
      // second passage avance au lieu de relire les mêmes.
      if (options.limit && bilan.importes + bilan.echecs >= options.limit) {
        break;
      }
      try {
        let message: Message | null = null;
        if (episode.post) {
          const [discussion, numero] = episode.post.split('/');
          const post = await forum.getPost(discussion, Number(numero));
          message = parseMessage(post.contentHtml);
        }
        // Certains messages écrivent « Épisode 7.1 », ou l'adresse seule.
        const duForum = message?.title;
        // Raccourci dès ici : c'est le titre enregistré qu'on cherche en base.
        const title = fitTitle(
          duForum?.toLowerCase().startsWith(options.playlist.toLowerCase())
            ? duForum
            : episode.title,
        );
        const publishedAt = episode.publishedAt
          ? new Date(episode.publishedAt)
          : undefined;
        const existe =
          playlist &&
          (await prisma.mix.findFirst({
            where: {
              title,
              publishedAt,
              playlistItems: { some: { playlistId: playlist.id } },
            },
            select: { id: true },
          }));
        if (existe) {
          bilan.sautes++;
          continue;
        }

        const audio = await openAudio(options.source, episode.file);
        console.log(
          `  ${episode.file} → ${title}, ${episode.publishedAt ?? 'sans date'}, ` +
            `${message?.tracklist.length ?? 0} morceaux, ` +
            `${Math.round(audio.size / 1024 / 1024)} Mio`,
        );
        // À blanc, le fichier est ouvert puis relâché : c'est ce qui vérifie le
        // mot de passe et les noms avant le vrai passage.
        if (!options.apply) audio.body.destroy();
        else if (playlist) {
          const audioUrl = await putStreamToR2(
            'audio',
            audio.body,
            audio.size,
            'audio/mpeg',
            '.mp3',
          );
          const mix = await storedFiles.eraseOnFailure([audioUrl], () =>
            mixes.add(
              user.id,
              fromImport(
                {
                  title,
                  description:
                    message && episode.post
                      ? describeEpisode(message.description, episode.post)
                      : undefined,
                  artist: options.playlist,
                  tags: ['radio'],
                  tracklist: message?.tracklist ?? [],
                  publishedAt: episode.publishedAt,
                },
                audioUrl,
              ),
              { playlistId: playlist.id },
            ),
          );
          console.log(`    /mixes/${user.username}/${mix.slug}`);
        }
        bilan.importes++;
      } catch (erreur) {
        // Un fichier en échec n'arrête pas les autres : on relance ensuite.
        bilan.echecs++;
        console.error(`  ÉCHEC ${episode.file} : ${String(erreur)}`);
      }
    }
  } finally {
    await prisma.$disconnect();
  }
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
    const episodes = manifestSchema.parse(
      JSON.parse(await readFile(options.manifest, 'utf8')),
    );
    const bilan = await importer(options, episodes);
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
