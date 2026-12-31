import { BadRequestException, HttpException, Injectable } from '@nestjs/common';
import { ImportsService } from '../imports/imports.service';
import type { SourceItem } from '../imports/source-importer';
import { PrismaService } from '../prisma/prisma.service';
import { PlaylistsService } from './playlists.service';

/** Sources reliées par compte, toutes playlists confondues. */
export const MAX_SOURCES_PER_USER = 10;

/** Un index Postgres refuse une ligne de plus de 2 704 octets. */
const MAX_REF_BYTES = 2500;

/** Assez petit pour rester sous le nombre de paramètres qu'une requête admet. */
const INSERT_CHUNK = 1000;

export const UN_SEUL_EPISODE =
  'Cette adresse désigne un seul épisode. Donne celle d’une émission, d’un compte ou d’un flux, qui en liste plusieurs.';

export function refRecevable(item: SourceItem): boolean {
  return Buffer.byteLength(item.ref) <= MAX_REF_BYTES;
}

/** Programmé mais pas encore paru : LYL annonce ses émissions à l'avance. */
export function estAVenir(item: SourceItem): boolean {
  return Boolean(
    item.publishedAt && new Date(item.publishedAt).getTime() > Date.now(),
  );
}

/** Relier une playlist à une source, et l'en délier. */
@Injectable()
export class PlaylistSourceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly imports: ImportsService,
    private readonly playlists: PlaylistsService,
  ) {}

  /**
   * Relie, ou relie ailleurs. Tout ce que la source liste déjà entre au
   * registre comme `connu` : la liaison ne crée aucun mix.
   */
  async link(playlistId: string, userId: string, url: string): Promise<void> {
    const { username, password } = new URL(url);
    if (username || password) {
      throw new BadRequestException(
        'Cette adresse contient un identifiant, et elle serait affichée à tous.',
      );
    }
    await this.playlists.requireOwned(playlistId, userId);
    // Avant l'appel sortant : un refus certain n'a pas à le coûter.
    await this.assertUnderCap(this.prisma, playlistId, userId);

    const items = await this.list(url);
    const label =
      items.find((item) => item.collectionLabel)?.collectionLabel ??
      new URL(url).hostname.replace(/^www\./, '');
    const refs = items
      // Ce qui n'est pas encore paru n'est pas « déjà là » : il arrivera.
      .filter((item) => refRecevable(item) && !estAVenir(item))
      .map((item) => item.ref);

    await this.prisma.$transaction(async (tx) => {
      // Deux liaisons simultanées passeraient toutes deux sous le plafond : la
      // ligne du compte les met à la file.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
      await this.assertUnderCap(tx, playlistId, userId);
      await tx.playlistSource.deleteMany({ where: { playlistId } });
      // Un épisode qui arrive seul n'a de place évidente que dans un ordre par
      // date.
      await tx.playlist.update({
        where: { id: playlistId },
        data: { order: 'date' },
      });
      const source = await tx.playlistSource.create({
        data: { playlistId, url, label: label.slice(0, 200) },
        select: { id: true },
      });
      for (let i = 0; i < refs.length; i += INSERT_CHUNK) {
        await tx.playlistSourceItem.createMany({
          data: refs.slice(i, i + INSERT_CHUNK).map((ref) => ({
            playlistSourceId: source.id,
            ref,
            status: 'connu',
          })),
          skipDuplicates: true,
        });
      }
    });
  }

  /** Le registre part avec la source ; les mix déjà arrivés restent. */
  async unlink(playlistId: string, userId: string): Promise<void> {
    await this.playlists.requireOwned(playlistId, userId);
    await this.prisma.playlistSource.deleteMany({ where: { playlistId } });
  }

  private async list(url: string): Promise<SourceItem[]> {
    let resolved: Awaited<ReturnType<ImportsService['resolve']>>;
    try {
      resolved = await this.imports.resolve(url);
    } catch (erreur) {
      throw new BadRequestException(
        erreur instanceof HttpException
          ? erreur.message
          : 'Cette source ne se lit pas',
      );
    }
    if (resolved.kind === 'mix') throw new BadRequestException(UN_SEUL_EPISODE);
    return resolved.items;
  }

  private async assertUnderCap(
    db: Pick<PrismaService, 'playlistSource'>,
    playlistId: string,
    userId: string,
  ): Promise<void> {
    const others = await db.playlistSource.count({
      where: { playlist: { userId }, playlistId: { not: playlistId } },
    });
    if (others >= MAX_SOURCES_PER_USER) {
      throw new BadRequestException(
        `Un compte relie ${MAX_SOURCES_PER_USER} sources au plus`,
      );
    }
  }
}
