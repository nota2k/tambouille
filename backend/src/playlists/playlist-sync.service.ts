import { HttpException, Injectable, Logger } from '@nestjs/common';
import { ImportsService } from '../imports/imports.service';
import type { SourceItem } from '../imports/source-importer';
import { MixesService } from '../mixes/mixes.service';
import { PrismaService } from '../prisma/prisma.service';
import { appendMix } from './playlist-items';
import {
  estAVenir,
  refRecevable,
  UN_SEUL_EPISODE,
} from './playlist-source.service';

const HEURE_MS = 60 * 60 * 1000;

/** Une source est relue une fois par heure au plus, quel que soit le trafic. */
export const REFRESH_INTERVAL_MS = HEURE_MS;
/** Sources lues par passage. Les autres attendent la visite suivante. */
export const MAX_SOURCES_PER_PASS = 10;
/** Épisodes importés par source et par passage. */
export const MAX_ITEMS_PER_PASS = 5;
export const MAX_ATTEMPTS = 5;
/** Au-delà, une réservation est celle d'un processus mort. */
export const RESERVATION_TTL_MS = HEURE_MS;
/** Un épisode daté de plus longtemps avant la liaison est un ancien qui rentre
 *  dans la fenêtre de la source, pas un nouveau. */
export const BACKDATE_TOLERANCE_MS = 7 * 24 * HEURE_MS;

interface LinkedSource {
  id: string;
  url: string;
  linkedAt: Date;
  playlistId: string;
  playlist: { userId: string };
}

const SOURCE_SELECT = {
  id: true,
  url: true,
  linkedAt: true,
  playlistId: true,
  playlist: { select: { userId: true } },
} as const;

/** `P2002` : la contrainte d'unicité a tranché en faveur d'un autre passage. */
function dejaReserve(erreur: unknown): boolean {
  return (erreur as { code?: string } | null)?.code === 'P2002';
}

function messageDe(erreur: unknown): string {
  // Une erreur inattendue peut porter une requête ou un chemin : elle va au
  // journal, pas à l'écran.
  return erreur instanceof HttpException ? erreur.message : 'erreur inattendue';
}

/** Du plus ancien au plus récent. Sans dates, l'inverse de l'ordre reçu : une
 *  source liste ses nouveautés en premier. */
function duPlusAncien(items: SourceItem[]): SourceItem[] {
  const date = (item: SourceItem) => new Date(item.publishedAt ?? '').getTime();
  const inverse = [...items].reverse();
  return inverse.some((item) => Number.isNaN(date(item)))
    ? inverse
    : inverse.sort((a, b) => date(a) - date(b));
}

/**
 * Fait arriver dans les playlists ce que leurs sources publient.
 *
 * Il n'y a pas de planificateur : la relecture pend aux visites. Les deux
 * méthodes publiques se lancent sans être attendues, et ne lèvent jamais.
 */
@Injectable()
export class PlaylistSyncService {
  private readonly logger = new Logger(PlaylistSyncService.name);

  /** Le passage général en cours. Évite qu'une salve de visites en ouvre un
   *  par visite ; la garantie, elle, est en base. */
  private passage: Promise<void> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly imports: ImportsService,
    private readonly mixes: MixesService,
  ) {}

  /** Relit les sources qui en ont l'âge, les plus anciennement lues d'abord. */
  refreshDue(): Promise<void> {
    this.passage ??= this.guard(async () => {
      const sources = await this.prisma.playlistSource.findMany({
        where: { fetchedAt: { lt: this.dueBefore() } },
        orderBy: { fetchedAt: 'asc' },
        take: MAX_SOURCES_PER_PASS,
        select: SOURCE_SELECT,
      });
      for (const source of sources) {
        await this.guard(() => this.refresh(source));
      }
    }).finally(() => {
      this.passage = null;
    });
    return this.passage;
  }

  /** La source de cette seule playlist, si elle en a une et qu'elle a l'âge. */
  refreshPlaylist(playlistId: string): Promise<void> {
    return this.guard(async () => {
      const source = await this.prisma.playlistSource.findUnique({
        where: { playlistId },
        select: SOURCE_SELECT,
      });
      if (source) await this.refresh(source);
    });
  }

  private async guard(travail: () => Promise<void>): Promise<void> {
    try {
      await travail();
    } catch (erreur) {
      this.logger.warn(`Relecture interrompue : ${String(erreur)}`);
    }
  }

  private dueBefore(): Date {
    return new Date(Date.now() - REFRESH_INTERVAL_MS);
  }

  private async refresh(source: LinkedSource): Promise<void> {
    // Avant tout appel sortant. De deux visites simultanées, une seule modifie
    // la ligne ; l'autre n'en trouve plus d'assez ancienne et renonce.
    const { count } = await this.prisma.playlistSource.updateMany({
      where: { id: source.id, fetchedAt: { lt: this.dueBefore() } },
      data: { fetchedAt: new Date() },
    });
    if (count === 0) return;

    let lastError: string | null = null;
    try {
      const resolved = await this.imports.resolve(source.url);
      if (resolved.kind === 'mix') lastError = UN_SEUL_EPISODE;
      else lastError = await this.importNew(source, resolved.items);
    } catch (erreur) {
      this.logger.warn(`${source.url} en échec : ${String(erreur)}`);
      lastError = `La source ne se lit pas : ${messageDe(erreur)}`;
    }
    // `updateMany` : la source a pu être déliée entre-temps.
    await this.prisma.playlistSource.updateMany({
      where: { id: source.id },
      data: { lastError },
    });
  }

  /** Rend la dernière erreur d'épisode, ou `null` si tout est arrivé. */
  private async importNew(
    source: LinkedSource,
    items: SourceItem[],
  ): Promise<string | null> {
    const registre = await this.prisma.playlistSourceItem.findMany({
      where: { playlistSourceId: source.id },
      select: { ref: true, status: true, attempts: true, updatedAt: true },
    });
    const vus = new Set(registre.map((ligne) => ligne.ref));
    const parRef = new Map(items.map((item) => [item.ref, item]));
    const seuilDeDate = source.linkedAt.getTime() - BACKDATE_TOLERANCE_MS;
    const perime = Date.now() - RESERVATION_TTL_MS;

    const nouveaux = duPlusAncien(
      items.filter(
        (item) =>
          !vus.has(item.ref) &&
          refRecevable(item) &&
          !estAVenir(item) &&
          // `NaN` pour une date absente ou illisible : la comparaison est
          // fausse, et l'épisode compte pour nouveau.
          !(new Date(item.publishedAt ?? '').getTime() < seuilDeDate),
      ),
    ).map((item) => item.ref);
    // Les reprises passent après : un épisode cassé ne retient pas les suivants.
    const reprises = registre
      .filter(
        (ligne) =>
          ligne.attempts < MAX_ATTEMPTS &&
          (ligne.status === 'echec' ||
            (ligne.status === 'en_cours' &&
              ligne.updatedAt.getTime() < perime)),
      )
      .map((ligne) => ligne.ref);

    let derniereErreur: string | null = null;
    const lot = [...new Set([...nouveaux, ...reprises])];
    for (const ref of lot.slice(0, MAX_ITEMS_PER_PASS)) {
      if (!(await this.reserve(source.id, ref, vus.has(ref)))) continue;
      const item = parRef.get(ref);
      let status = 'importe';
      try {
        await this.importOne(source, ref, item);
      } catch (erreur) {
        status = 'echec';
        this.logger.warn(`Épisode ${ref} en échec : ${String(erreur)}`);
        derniereErreur = `« ${item?.title ?? 'Un épisode'} » n’a pas pu être importé : ${messageDe(erreur)}`;
      }
      await this.prisma.playlistSourceItem.updateMany({
        where: { playlistSourceId: source.id, ref },
        data: { status },
      });
    }
    return derniereErreur;
  }

  /** Vrai si ce passage, et lui seul, tient l'épisode. */
  private async reserve(
    playlistSourceId: string,
    ref: string,
    connu: boolean,
  ): Promise<boolean> {
    if (connu) {
      const { count } = await this.prisma.playlistSourceItem.updateMany({
        where: {
          playlistSourceId,
          ref,
          OR: [
            { status: 'echec' },
            {
              status: 'en_cours',
              updatedAt: { lt: new Date(Date.now() - RESERVATION_TTL_MS) },
            },
          ],
        },
        data: { status: 'en_cours', attempts: { increment: 1 } },
      });
      return count === 1;
    }
    try {
      await this.prisma.playlistSourceItem.create({
        data: { playlistSourceId, ref, status: 'en_cours', attempts: 1 },
      });
      return true;
    } catch (erreur) {
      if (dejaReserve(erreur)) return false;
      throw erreur;
    }
  }

  private async importOne(
    source: LinkedSource,
    ref: string,
    item: SourceItem | undefined,
  ): Promise<void> {
    const mix = await this.imports.importItem(ref);
    // Déposé à la main plus tôt, ou créé juste avant un arrêt du serveur : le
    // mix existe, il ne lui manque que sa playlist. Il garde les autres.
    const existant = await this.prisma.mix.findFirst({
      where: { userId: source.playlist.userId, sourceRef: mix.sourceRef },
      select: { id: true },
    });
    if (existant) {
      await appendMix(this.prisma, source.playlistId, existant.id, true);
      return;
    }
    await this.mixes.createFromImport(
      source.playlist.userId,
      { ...mix, publishedAt: mix.publishedAt ?? item?.publishedAt },
      source.playlistId,
    );
  }
}
