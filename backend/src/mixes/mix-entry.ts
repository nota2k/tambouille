import { BadRequestException } from '@nestjs/common';
import { adresseHttps } from '../common/zod-dto';
import type { MixImport } from '../imports/source-importer';
import type { CreateMixDto } from './dto/create-mix.dto';
import { sourceRefLisible } from './dto/source-ref.constraint';
import { MIX_LIMITS } from './mix-limits';

interface TracklistEntryInput {
  artist: string;
  title: string;
  timecodeSec: number;
}

/**
 * Un mix prêt à être enregistré, d'où qu'il vienne.
 *
 * Deux portes y mènent. `fromForm` reçoit ce que la personne a saisi, déjà
 * contrôlé par le DTO. `fromImport` reçoit ce qu'une source publie, et le ramène
 * dans les mêmes bornes : un titre trop long est un mix qu'on veut, pas une
 * erreur. Sans ces bornes, le mix ne pourrait plus être modifié : le formulaire
 * renverrait un champ que personne n'a touché.
 */
export interface MixEntry {
  title: string;
  description?: string;
  artist: string | null;
  tags: string[];
  tracklist: TracklistEntryInput[];
  audioUrl: string | null;
  coverUrl?: string;
  sourceType: string | null;
  sourceRef: string | null;
  sourcePageUrl: string | null;
  durationSec: number | null;
  publishedAt?: string;
}

/** Ce qu'un import sait d'un mix. Une archive a son fichier, et pas de source. */
type Imported = Pick<MixImport, 'title' | 'tags' | 'tracklist'> &
  Partial<MixImport>;

export function fromForm(
  dto: CreateMixDto,
  files: { audioUrl?: string; coverUrl?: string },
): MixEntry {
  return {
    title: dto.title,
    description: dto.description,
    // Des espaces seuls valent une absence.
    artist: dto.artist?.trim() || null,
    tags: parseTags(dto.tags),
    tracklist: parseTracklist(dto.tracklist),
    audioUrl: files.audioUrl || null,
    coverUrl: files.coverUrl,
    sourceType: dto.sourceType || null,
    sourceRef: dto.sourceRef || null,
    sourcePageUrl: dto.sourcePageUrl?.trim() || null,
    durationSec: dto.durationSec ?? null,
    publishedAt: dto.publishedAt,
  };
}

export function fromImport(imp: Imported, audioUrl?: string): MixEntry {
  return {
    title: fitTitle(imp.title),
    description: imp.description?.slice(0, MIX_LIMITS.description),
    artist: imp.artist?.trim().slice(0, MIX_LIMITS.artist) || null,
    tags: parseTags(joinTags(imp.tags)),
    tracklist: cleanTracklist(imp.tracklist),
    audioUrl: audioUrl || null,
    sourceType: imp.sourceType || null,
    sourceRef: imp.sourceRef || null,
    sourcePageUrl: fitPage(imp.sourcePageUrl),
    durationSec: fitDuration(imp.durationSec),
    publishedAt: imp.publishedAt,
  };
}

export function fitTitle(title: string): string {
  return title.trim().slice(0, MIX_LIMITS.title).trim() || 'Sans titre';
}

/** Une page illisible se perd sans dommage : le mix s'écoute quand même. */
function fitPage(page?: string): string | null {
  const read = adresseHttps.max(MIX_LIMITS.url).safeParse(page);
  return read.success ? read.data : null;
}

/** Une durée absurde vaut une durée inconnue, que le site sait afficher. */
export function fitDuration(seconds?: number): number | null {
  const rounded = Math.round(seconds ?? 0);
  return rounded >= 1 && rounded <= MIX_LIMITS.durationSec ? rounded : null;
}

/** La coupe se fait entre deux tags : une moitié de mot n'en est pas un. */
function joinTags(tags: string[]): string {
  let joined = '';
  for (const tag of tags) {
    const longer = joined ? `${joined},${tag}` : tag;
    if (longer.length > MIX_LIMITS.tags) break;
    joined = longer;
  }
  return joined;
}

export function parseTags(tags?: string): string[] {
  if (!tags) return [];
  return Array.from(
    new Set(
      tags
        .split(',')
        .map((tag) => tag.trim().toLowerCase())
        .filter(Boolean),
    ),
  ).slice(0, 10);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function parseTracklist(tracklist?: string): TracklistEntryInput[] {
  if (!tracklist) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(tracklist);
  } catch {
    throw new BadRequestException('tracklist must be valid JSON');
  }
  return cleanTracklist(raw);
}

/**
 * Le rang de chaque morceau, à écrire avec lui. Sans lui, la base rend dans un
 * ordre quelconque les morceaux qui partagent un minutage.
 */
export function withPositions(tracklist: TracklistEntryInput[]) {
  return tracklist.map((entry, position) => ({ ...entry, position }));
}

function cleanTracklist(raw: unknown): TracklistEntryInput[] {
  if (!Array.isArray(raw)) {
    throw new BadRequestException('tracklist must be a JSON array');
  }

  const entries = (raw as unknown[])
    .slice(0, 200)
    .map((entry, index): TracklistEntryInput => {
      if (
        !isRecord(entry) ||
        typeof entry.artist !== 'string' ||
        typeof entry.title !== 'string' ||
        typeof entry.timecodeSec !== 'number'
      ) {
        throw new BadRequestException(
          `Invalid tracklist entry at index ${index}`,
        );
      }
      const artist = entry.artist.trim().slice(0, 200);
      const title = entry.title.trim().slice(0, 200);
      const timecodeSec = Math.max(0, Math.round(entry.timecodeSec));
      // Neither name is required. Imported tracklists carry rows a source left
      // half-filled — "Intro" with nobody to credit — and rejecting the request
      // over one of them lost the entire mix. An absent name is stored as the
      // empty string; the shape of the entry is what is checked above.
      return { artist, title, timecodeSec };
    });

  return entries.sort((a, b) => a.timecodeSec - b.timecodeSec);
}

/**
 * A mix carries exactly one audio source: an R2 object key, or a
 * `sourceType`/`sourceRef` pair naming somewhere else. Prisma cannot express
 * that, so the rule lives here.
 *
 * Three states are refusable and each gets its own message, because each is
 * something a caller can genuinely ask for: with no source the mix is
 * unplayable; with both it is ambiguous about which the player should use;
 * with half a pair it names a player engine with nothing to hand it.
 *
 * `MixesController` calls it too, before it downloads a cover for a create that
 * would be refused anyway. `assertPlayable` remains the guarantee.
 */
export function assertExactlyOneAudioSource(
  audioUrl: string | null,
  sourceType: string | null,
  sourceRef: string | null,
): void {
  if (Boolean(sourceType) !== Boolean(sourceRef)) {
    throw new BadRequestException(
      'A remote source needs both sourceType and sourceRef',
    );
  }
  const hasRemote = Boolean(sourceType);
  if (!audioUrl && !hasRemote) {
    throw new BadRequestException(
      'A mix must have either an audio file or a remote source',
    );
  }
  if (audioUrl && hasRemote) {
    throw new BadRequestException(
      'A mix cannot have both an audio file and a remote source',
    );
  }
}

/**
 * La page d'origine décrit une source ; sans source, elle ne décrit rien.
 *
 * Refusée plutôt que silencieusement ignorée : un appelant qui l'envoie sur un
 * mix déposé à la main s'est trompé de champ, et la laisser tomber sans un mot
 * lui ferait croire qu'elle est enregistrée.
 */
export function assertSourcePageHasASource(
  sourceRef: string | null,
  sourcePageUrl: string | null,
): void {
  if (sourcePageUrl && !sourceRef) {
    throw new BadRequestException('A source page needs a remote source');
  }
}

/**
 * La garantie de tout enregistrement : une source et une seule, que le lecteur
 * sait ouvrir. L'adresse est servie au navigateur de chaque visiteur, donc un
 * import n'a pas droit à plus que le formulaire.
 */
export function assertPlayable(entry: MixEntry): void {
  const { audioUrl, sourceType, sourceRef, sourcePageUrl } = entry;
  assertExactlyOneAudioSource(audioUrl, sourceType, sourceRef);
  assertSourcePageHasASource(sourceRef, sourcePageUrl);
  if (!sourceType || !sourceRef) return;
  if (
    sourceRef.length > MIX_LIMITS.url ||
    !sourceRefLisible({ sourceType, sourceRef })
  ) {
    throw new BadRequestException(
      'La source donne une adresse audio que le site ne sait pas lire',
    );
  }
}
