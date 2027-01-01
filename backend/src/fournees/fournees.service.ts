import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Fournee, Prisma } from '../../generated/prisma/client';
import { parisDay } from '../common/paris-day';
import { buildMixInclude, toMixResponse } from '../mixes/mixes.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreateFourneeDto,
  UpdateFourneeDto,
} from './dto/save-fournee.dto';
import { type FourneeContent, publicationIssues } from './fournee-rules';

/** En deçà, le bandeau ne tient pas : l'accueil s'en passe. */
const MIN_SHOWN_MIXES = 3;

const UNKNOWN_MIX = "mixIds : un des mix n'existe plus";

type Status = 'draft' | 'published' | 'paused';

/** Les mix d'une fournée, dans l'ordre choisi. */
function withMixes(currentUserId?: string) {
  return {
    mixes: {
      orderBy: { position: 'asc' as const },
      select: { mix: buildMixInclude(currentUserId) },
    },
  };
}

type Row = Prisma.FourneeGetPayload<{
  include: ReturnType<typeof withMixes>;
}>;

const toDay = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null;

/** `undefined` laisse la colonne telle quelle, `null` la vide. */
const toDate = (day: string | null | undefined) =>
  day && new Date(`${day}T00:00:00.000Z`);

/** Ce que le bandeau affiche, commun aux réponses publiques et d'administration. */
function toBanner(row: Fournee) {
  return {
    number: row.number,
    layout: row.layout as FourneeContent['layout'],
    title: row.title,
    period: row.period,
    color: row.color,
    inverted: row.inverted,
    curator: row.curator,
    intro: row.intro,
  };
}

const toContent = (row: Row): FourneeContent => ({
  ...toBanner(row),
  startsOn: toDay(row.startsOn),
  endsOn: toDay(row.endsOn),
  mixIds: row.mixes.map(({ mix }) => mix.id),
});

const toAdmin = (row: Row) => ({
  id: row.id,
  status: row.status as Status,
  ...toBanner(row),
  startsOn: toDay(row.startsOn),
  endsOn: toDay(row.endsOn),
  mixes: row.mixes.map(({ mix }) => toMixResponse(mix)),
});

function assertPublishable(content: FourneeContent): void {
  const issues = publicationIssues(content);
  if (issues.length > 0) throw new BadRequestException(issues);
}

function assertAllFound(found: number, mixIds: string[]): void {
  if (found !== mixIds.length) throw new BadRequestException([UNKNOWN_MIX]);
}

/** Les refus de la base qu'une saisie peut provoquer. */
function explain(error: unknown): never {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'P2002') {
    throw new ConflictException('number : ce numéro est déjà pris');
  }
  // Un mix supprimé entre la vérification et l'écriture.
  if (code === 'P2003') throw new BadRequestException([UNKNOWN_MIX]);
  throw error;
}

const notFound = () => new NotFoundException('Fournée introuvable');

/** La sélection éditoriale de l'accueil. */
@Injectable()
export class FourneesService {
  constructor(private readonly prisma: PrismaService) {}

  /** La fournée publiée qui couvre le jour de Paris. */
  async current(currentUserId?: string, now = new Date()) {
    const day = parisDay(now);
    const row = await this.prisma.fournee.findFirst({
      where: {
        status: 'published',
        startsOn: { lte: day },
        endsOn: { gte: day },
      },
      orderBy: [{ startsOn: 'desc' }, { number: 'desc' }],
      include: withMixes(currentUserId),
    });
    // Trop peu de mix : elle ne cède pas pour autant la place à la précédente.
    return {
      fournee:
        row && row.mixes.length >= MIN_SHOWN_MIXES
          ? {
              ...toBanner(row),
              mixes: row.mixes.map(({ mix }) => toMixResponse(mix)),
            }
          : null,
    };
  }

  async list() {
    const rows = await this.prisma.fournee.findMany({
      orderBy: { number: 'desc' },
      include: withMixes(),
    });
    return { items: rows.map(toAdmin) };
  }

  async findOne(id: string) {
    return toAdmin(await this.read(this.prisma, id));
  }

  async create({ mixIds = [], startsOn, endsOn, ...fields }: CreateFourneeDto) {
    // Sans verrou : ses lignes restent invisibles à une suppression, qui ne
    // peut donc rien attendre d'elle en retour.
    const found = await this.prisma.mix.count({
      where: { id: { in: mixIds } },
    });
    assertAllFound(found, mixIds);
    const row = await this.prisma.fournee
      .create({
        data: {
          ...fields,
          startsOn: toDate(startsOn),
          endsOn: toDate(endsOn),
          mixes: {
            create: mixIds.map((mixId, position) => ({ mixId, position })),
          },
        },
        include: withMixes(),
      })
      .catch(explain);
    return toAdmin(row);
  }

  update(id: string, dto: UpdateFourneeDto) {
    return this.locked(id, async (tx, row) => {
      const { mixIds, startsOn, endsOn, ...fields } = dto;
      // Avant toute écriture : voir `lockMixes`.
      if (mixIds) await this.lockMixes(tx, mixIds);
      // Hors brouillon, chaque enregistrement tient toutes les règles, champs
      // déjà en base compris.
      if (row.status !== 'draft') {
        // Des abonnés détiennent l'adresse du flux, qui porte le numéro.
        if (dto.number !== undefined && dto.number !== row.number) {
          throw new BadRequestException([
            'number : figé depuis la première publication',
          ]);
        }
        assertPublishable({ ...toContent(row), ...dto });
      }
      if (mixIds) {
        await tx.fourneeMix.deleteMany({ where: { fourneeId: id } });
        await tx.fourneeMix.createMany({
          data: mixIds.map((mixId, position) => ({
            fourneeId: id,
            mixId,
            position,
          })),
        });
      }
      return tx.fournee.update({
        where: { id },
        data: {
          ...fields,
          startsOn: toDate(startsOn),
          endsOn: toDate(endsOn),
        },
        include: withMixes(),
      });
    });
  }

  publish(id: string) {
    return this.locked(id, (tx, row) => {
      assertPublishable(toContent(row));
      return this.setStatus(tx, id, 'published');
    });
  }

  pause(id: string) {
    return this.locked(id, async (tx, row) => {
      if (row.status === 'draft') {
        throw new ConflictException('Un brouillon ne se met pas en veille');
      }
      return row.status === 'paused' ? row : this.setStatus(tx, id, 'paused');
    });
  }

  async remove(id: string) {
    // L'état est une condition de l'écriture : une publication simultanée ne
    // peut pas passer entre la lecture et la suppression.
    const { count } = await this.prisma.fournee.deleteMany({
      where: { id, status: 'draft' },
    });
    if (count === 0) {
      await this.read(this.prisma, id);
      throw new ConflictException('Seul un brouillon se supprime');
    }
  }

  /**
   * Lit puis écrit une fournée en tenant sa ligne : sans quoi une publication
   * et un enregistrement simultanés pourraient mettre en ligne une fournée que
   * chacun croyait en ordre.
   */
  private async locked(
    id: string,
    write: (tx: Prisma.TransactionClient, row: Row) => Promise<Row>,
  ) {
    const row = await this.prisma
      .$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "fournees" WHERE "id" = ${id} FOR UPDATE`;
        return write(tx, await this.read(tx, id));
      })
      .catch(explain);
    return toAdmin(row);
  }

  private async read(db: Prisma.TransactionClient, id: string) {
    const row = await db.fournee.findUnique({
      where: { id },
      include: withMixes(),
    });
    if (!row) throw notFound();
    return row;
  }

  private setStatus(tx: Prisma.TransactionClient, id: string, status: Status) {
    return tx.fournee.update({
      where: { id },
      data: { status },
      include: withMixes(),
    });
  }

  /**
   * Retient les mix cités jusqu'à la fin de la transaction. La suppression d'un
   * mix le verrouille, puis ses lignes de `fournee_mixes`. Prises dans l'autre
   * ordre ici, les deux écritures s'interbloquent, et la suppression échoue.
   */
  private async lockMixes(tx: Prisma.TransactionClient, mixIds: string[]) {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "mixes" WHERE "id" = ANY(${mixIds}::text[])
      ORDER BY "id" FOR KEY SHARE`;
    assertAllFound(locked.length, mixIds);
  }
}
