/**
 * Remplit la colonne `durationSec` des mix qui n'en ont pas.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * À BLANC PAR DÉFAUT. Rien n'est écrit sans `--apply`.
 * ────────────────────────────────────────────────────────────────────────────
 *
 * ── D'où vient la durée ────────────────────────────────────────────────────
 *
 *   Mixcloud   Son API la donne.
 *   mp3        L'en-tête du fichier l'annonce, qu'il soit sur R2 ou ailleurs.
 *              À défaut, un débit constant la donne avec le poids du fichier.
 *
 * Aucun mp3 n'est téléchargé en entier : quelques extraits suffisent.
 *
 * SoundCloud ne la publie pas. Ces mix ressortent dans le rapport, comme un
 * fichier à débit variable sans en-tête : sa durée serait devinée.
 *
 * La commande de production est dans `backend/README.md`.
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client';
import {
  audioOffset,
  mp3DurationSec,
  mp3SteadyBitrate,
} from '../common/mp3-duration';
import { safeFetch } from '../common/safe-fetch';
import { getRangeFromR2 } from '../common/upload.utils';
import { MixcloudService } from '../mixcloud/mixcloud.service';
import { fitDuration } from '../mixes/mix-entry';

const USAGE = 'Usage : backfill-durations [--apply]';

const FETCH_TIMEOUT_MS = 15_000;
/** L'en-tête d'une étiquette ID3, qui dit où commence le son. */
const ID3_HEADER_BYTES = 10;
/** De quoi lire des dizaines de trames, au débit le plus haut. */
const SAMPLE_BYTES = 32 * 1024;
/** Où vérifier que le débit n'a pas changé depuis le début du fichier. */
const CHECKPOINTS = [0.25, 0.5, 0.75, 0.95];

interface Options {
  apply: boolean;
  help: boolean;
}

function parseArgs(argv: string[]): Options {
  const options: Options = { apply: false, help: false };
  for (const arg of argv) {
    if (arg === '--apply') options.apply = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else throw new Error(`Argument inconnu : ${arg}`);
  }
  return options;
}

/** Lit un extrait d'un fichier. `size` est le poids du fichier entier. */
type ReadRange = (
  start: number,
  length: number,
) => Promise<{ bytes: Buffer; size?: number }>;

const fromUrl =
  (url: string): ReadRange =>
  async (start, length) => {
    const { body, totalBytes } = await safeFetch(url, {
      maxBytes: length,
      timeoutMs: FETCH_TIMEOUT_MS,
      range: { start, length },
    });
    return { bytes: body, size: totalBytes };
  };

async function measureMp3(read: ReadRange): Promise<number | undefined> {
  const { bytes: first, size } = await read(0, ID3_HEADER_BYTES);
  if (!size) return undefined;
  // L'étiquette peut porter une pochette de plusieurs Mio : on la saute.
  const start = audioOffset(first);
  if (start >= size) return undefined;
  const { bytes: head } = await read(start, SAMPLE_BYTES);
  const announced = mp3DurationSec(head);
  if (announced) return announced;

  const samples = [head];
  for (const point of CHECKPOINTS) {
    const at = start + Math.floor((size - start) * point);
    samples.push((await read(at, SAMPLE_BYTES)).bytes);
  }
  const bitrate = mp3SteadyBitrate(samples);
  return bitrate && ((size - start) * 8) / bitrate;
}

interface Row {
  title: string;
  audioUrl: string | null;
  sourceType: string | null;
  sourceRef: string | null;
}

async function findDuration(
  mix: Row,
  mixcloud: MixcloudService,
): Promise<number | null> {
  const { audioUrl, sourceType, sourceRef } = mix;
  let seconds: number | undefined;
  if (audioUrl) {
    seconds = await measureMp3((start, length) =>
      getRangeFromR2(audioUrl, start, length),
    );
  } else if (sourceRef && sourceType === 'mixcloud') {
    seconds = (await mixcloud.getCloudcast(sourceRef)).audioLengthSec;
  } else if (sourceRef && sourceType === 'remote') {
    seconds = await measureMp3(fromUrl(sourceRef));
  }
  return fitDuration(seconds);
}

/** « 1:02:03 », pour comparer d'un coup d'œil avec le lecteur. */
function clock(seconds: number): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = two(seconds % 60);
  return hours ? `${hours}:${two(minutes)}:${rest}` : `${minutes}:${rest}`;
}

export async function main(): Promise<void> {
  let options: Options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`${(err as Error).message}\n${USAGE}`);
    process.exitCode = 2;
    return;
  }

  if (options.help) {
    console.log(USAGE);
    return;
  }

  if (!options.apply) {
    console.log('À BLANC — rien ne sera écrit. Ajouter --apply pour agir.\n');
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  try {
    // Seules les durées vides sont reprises : le script est relançable.
    const mixes = await prisma.mix.findMany({
      where: { durationSec: null },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        title: true,
        audioUrl: true,
        sourceType: true,
        sourceRef: true,
      },
    });
    const mixcloud = new MixcloudService();
    const unknown: Row[] = [];
    let found = 0;
    let failed = 0;

    for (const mix of mixes) {
      try {
        const durationSec = await findDuration(mix, mixcloud);
        if (durationSec === null) {
          unknown.push(mix);
          continue;
        }
        if (options.apply) {
          await prisma.mix.update({
            where: { id: mix.id },
            data: { durationSec },
          });
        }
        found++;
        console.log(
          `  ${clock(durationSec)}${options.apply ? '' : '  [à blanc]'}   ← ${mix.title}`,
        );
      } catch (err) {
        // Un fichier injoignable n'arrête pas les autres : on relance ensuite.
        failed++;
        console.error(`  ÉCHEC ${mix.title} : ${String(err)}`);
      }
    }

    if (unknown.length > 0) {
      console.log('\nSans durée retrouvée :');
      for (const mix of unknown) {
        console.log(`  ${mix.title}\n    ${mix.audioUrl ?? mix.sourceRef}`);
      }
    }
    console.log(
      `\n${found} durées posées, ${unknown.length} introuvables, ` +
        `${failed} en échec, sur ${mixes.length} mix à reprendre`,
    );
    process.exitCode = failed > 0 ? 1 : 0;
  } finally {
    await prisma.$disconnect();
  }
}

// Le fichier est aussi importé par son test, qui ne doit pas ouvrir de connexion.
if (require.main === module) {
  void main();
}
