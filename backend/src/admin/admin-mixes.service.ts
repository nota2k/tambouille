import { Injectable, Logger } from '@nestjs/common';
import { MixesService } from '../mixes/mixes.service';
import { PrismaService } from '../prisma/prisma.service';
import { logDeletion } from './deletion-log';
import type { QueryAdminMixesDto } from './dto/admin-lists.dto';

const PAGE_SIZE = 25;

export interface AdminMixRow {
  id: string;
  title: string;
  slug: string;
  artist: string | null;
  coverUrl: string | null;
  sourceType: string | null;
  playsCount: number;
  createdAt: Date;
  user: { id: string; username: string | null; displayName: string };
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Les colonnes d'`AdminMixRow`. */
export const ADMIN_MIX_SELECT = {
  id: true,
  title: true,
  slug: true,
  artist: true,
  coverUrl: true,
  sourceType: true,
  playsCount: true,
  createdAt: true,
  user: { select: { id: true, username: true, displayName: true } },
} as const;

const ORDER_BY = {
  recent: { createdAt: 'desc' },
  title: { title: 'asc' },
  plays: { playsCount: 'desc' },
} as const;

@Injectable()
export class AdminMixesService {
  private readonly logger = new Logger(AdminMixesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mixes: MixesService,
  ) {}

  async list({
    q,
    userId,
    cover,
    sort = 'recent',
    page = 1,
  }: QueryAdminMixesDto): Promise<Page<AdminMixRow>> {
    const contains = { contains: q, mode: 'insensitive' as const };
    const where = {
      ...(q ? { OR: [{ title: contains }, { artist: contains }] } : {}),
      ...(userId ? { userId } : {}),
      ...(cover === 'none' ? { coverUrl: null } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.mix.findMany({
        where,
        select: ADMIN_MIX_SELECT,
        // `id` départage les égalités : sans lui, un mix pourrait paraître sur
        // deux pages, ou sur aucune.
        orderBy: [ORDER_BY[sort], { id: 'asc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      this.prisma.mix.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      limit: PAGE_SIZE,
      totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    };
  }

  async findOne(id: string, adminId: string) {
    return this.withFournees(await this.mixes.findOne(id, adminId));
  }

  /** Ajoute les numéros des fournées qui citent ce mix, brouillons compris. */
  async withFournees<T extends { id: string }>(mix: T) {
    const citations = await this.prisma.fourneeMix.findMany({
      where: { mixId: mix.id },
      select: { fournee: { select: { number: true } } },
    });
    const fournees = citations
      .map(({ fournee }) => fournee.number)
      .sort((a, b) => a - b);
    return { ...mix, fournees };
  }

  async remove(id: string, adminId: string): Promise<void> {
    // Le nom se lit avant : une lecture ratée après coup perdrait la trace.
    const before = await this.prisma.mix.findUnique({
      where: { id },
      select: { user: { select: { username: true } } },
    });
    const { userId } = await this.mixes.removeAsAdmin(id);
    logDeletion(this.logger, {
      adminId,
      kind: 'mix',
      id,
      owner: before?.user.username ?? userId,
    });
  }
}
