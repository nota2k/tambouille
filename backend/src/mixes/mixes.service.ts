import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { deleteFromR2 } from '../common/upload.utils';
import { audioSourceFor, type MediaBases } from '../common/audio-source';
import { slugUnique } from '../common/slug';
import { dateDeParution } from '../common/date-de-parution';
import { CreateMixDto } from './dto/create-mix.dto';
import { UpdateMixDto } from './dto/update-mix.dto';
import { QueryMixesDto } from './dto/query-mixes.dto';
import { CoverImportService } from './cover-import.service';
import type { MixImport } from '../imports/source-importer';

function parseTags(tags?: string): string[] {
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

/** Les tags d'un import, en la chaîne que le DTO transporte, bornée à ses
 *  `@MaxLength(300)`. La coupe se fait entre deux tags et jamais au milieu de
 *  l'un d'eux : `parseTags` en tronque déjà 10, ce qui suffit à tenir la borne
 *  dans tous les cas réels — cette découpe est le filet pour les autres. */
function joindreTags(tags: string[]): string {
  let chaine = '';
  for (const tag of tags) {
    const candidat = chaine ? `${chaine},${tag}` : tag;
    if (candidat.length > 300) break;
    chaine = candidat;
  }
  return chaine;
}

interface TracklistEntryInput {
  artist: string;
  title: string;
  timecodeSec: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseTracklist(tracklist?: string): TracklistEntryInput[] {
  if (!tracklist) return [];

  let raw: unknown;
  try {
    raw = JSON.parse(tracklist);
  } catch {
    throw new BadRequestException('tracklist must be valid JSON');
  }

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
 * that, so the rule lives here — the single door every write goes through.
 *
 * Three states are refusable and each gets its own message, because each is
 * something a caller can genuinely ask for: with no source the mix is
 * unplayable; with both it is ambiguous about which the player should use;
 * with half a pair it names a player engine with nothing to hand it.
 *
 * Exported so `MixesController` can reject a hopeless create *before* it
 * imports a cover into R2, which nothing in this codebase can delete. That
 * early call is a cheap gate in front of this rule, never a replacement for
 * it: this remains the guarantee for every caller, including later ones.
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

/** Mix include shape. When `currentUserId` is set, also fetches whether that user favorited each mix. */
/**
 * Le filtre d'une liste de mix — recherche, tags, compte, fraîcheur.
 *
 * Partagé par le catalogue et par les favoris, qui doivent répondre pareil : un
 * même terme cherché dans deux onglets voisins ne peut pas y avoir deux sens.
 */
export function filtreDeMix(query: QueryMixesDto) {
  return {
    AND: [
      query.q
        ? {
            OR: [
              { title: { contains: query.q, mode: 'insensitive' as const } },
              {
                description: {
                  contains: query.q,
                  mode: 'insensitive' as const,
                },
              },
              { artist: { contains: query.q, mode: 'insensitive' as const } },
              // Les tags aussi : la collection cherchait « titre OU tag » côté
              // client, et passer la recherche au serveur sans cette ligne
              // aurait retiré la moitié de ce qu'elle trouvait. `has` est une
              // égalité exacte — c'est ce que fait une pastille de tag, qu'on
              // clique ou qu'on recopie.
              { tags: { has: query.q.trim().toLowerCase() } },
            ],
          }
        : {},
      query.tags
        ? {
            tags: {
              hasEvery: query.tags
                .split(',')
                .map((t) => t.trim().toLowerCase())
                .filter(Boolean),
            },
          }
        : query.tag
          ? { tags: { has: query.tag.toLowerCase() } }
          : {},
      query.username ? { user: { username: query.username } } : {},
      // La fenêtre de fraîcheur. `Date.now()` est lu à chaque requête, donc
      // la borne glisse avec le temps plutôt que d'être figée au démarrage.
      query.sinceDays
        ? {
            createdAt: {
              gte: new Date(Date.now() - query.sinceDays * 24 * 60 * 60 * 1000),
            },
          }
        : {},
    ],
  };
}

/** Le tri d'une liste de mix, partagé par le catalogue et par les favoris. */
export function orderByPour(sort: 'recent' | 'oldest' | 'plays' | undefined) {
  if (sort === 'plays') return { playsCount: 'desc' as const };
  if (sort === 'oldest') return { createdAt: 'asc' as const };
  return { createdAt: 'desc' as const };
}

export function buildMixInclude(currentUserId?: string) {
  return {
    include: {
      user: {
        select: {
          id: true,
          username: true,
          displayName: true,
          avatarUrl: true,
        },
      },
      tracklist: {
        orderBy: { timecodeSec: 'asc' as const },
      },
      // Une seule, et toujours du même compte : son adresse se lit avec `user`.
      // En ordre manuel, une playlist est une sélection personnelle ; par date,
      // une émission, et c'est elle que la page du mix nomme.
      playlistItems: {
        where: { byOwner: true, playlist: { order: 'date' } },
        orderBy: { addedAt: 'asc' as const },
        take: 1,
        select: {
          playlist: { select: { id: true, title: true, slug: true } },
        },
      },
      _count: { select: { favorites: true, comments: true } },
      ...(currentUserId
        ? {
            favorites: {
              where: { userId: currentUserId },
              select: { id: true },
            },
          }
        : {}),
    },
  } as const;
}

/** The relations `buildMixInclude` adds, which never leave the API as they are. */
interface MixRelations {
  _count?: { favorites: number; comments: number };
  favorites?: { id: string }[];
  playlistItems?: {
    playlist: { id: string; title: string; slug: string | null };
  }[];
}

/** Flattens the raw Prisma include (`_count`, `favorites`, `playlistItems`) into public fields. */
export function toMixResponse<T extends MixRelations>(mix: T) {
  const { _count, favorites, playlistItems, ...rest } = mix;
  return {
    ...rest,
    playlist: playlistItems?.[0]?.playlist ?? null,
    favoritesCount: _count?.favorites ?? 0,
    commentsCount: _count?.comments ?? 0,
    isFavorited: Array.isArray(favorites) && favorites.length > 0,
  };
}

@Injectable()
export class MixesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly coverImport: CoverImportService,
  ) {}

  /**
   * Les tags employés, tous comptes confondus ou pour un seul.
   *
   * Le filtre par compte sert la liste déroulante de la collection : elle était
   * dérivée des mix chargés, donc paginée à vingt-cinq elle n'aurait plus
   * proposé qu'une partie des tags de la personne — sans que rien ne dise que
   * les autres existent.
   *
   * Deux requêtes distinctes plutôt qu'un `WHERE` conditionnel interpolé :
   * `$queryRaw` n'accepte pas un fragment de SQL comme paramètre, et le
   * construire par concaténation ouvrirait une injection là où il n'y en a pas.
   */
  async findAllTags(username?: string): Promise<string[]> {
    const rows = username
      ? await this.prisma.$queryRaw<{ tag: string }[]>`
          SELECT DISTINCT unnest(m.tags) AS tag
          FROM "mixes" m
          JOIN "users" u ON u.id = m."userId"
          WHERE u.username = ${username}
          ORDER BY tag
        `
      : await this.prisma.$queryRaw<{ tag: string }[]>`
          SELECT DISTINCT unnest(tags) AS tag FROM "mixes" ORDER BY tag
        `;
    return rows.map((r) => r.tag);
  }

  async create(
    userId: string,
    dto: CreateMixDto,
    files: { audioUrl?: string; coverUrl?: string },
    importedAutomatically = false,
  ) {
    const audioUrl = files.audioUrl || null;
    const sourceType = dto.sourceType || null;
    const sourceRef = dto.sourceRef || null;
    const sourcePageUrl = dto.sourcePageUrl?.trim() || null;
    assertExactlyOneAudioSource(audioUrl, sourceType, sourceRef);
    assertSourcePageHasASource(sourceRef, sourcePageUrl);
    await this.assertOwnPlaylist(userId, dto.playlistId);

    const mix = await this.prisma.mix.create({
      data: {
        title: dto.title,
        slug: await this.slugLibrePour(userId, dto.title),
        description: dto.description,
        // Normalisé à NULL plutôt qu'à une chaîne vide : `UploadView` n'envoie
        // le champ que non vide, mais un import peut fournir des espaces
        // seuls, et la colonne doit rester dans le même état que si rien
        // n'avait été donné.
        artist: dto.artist?.trim() || null,
        tags: parseTags(dto.tags),
        audioUrl,
        sourceType,
        sourceRef,
        sourcePageUrl,
        // Archive.org reports each file's length and an RSS item carries
        // <itunes:duration>, so an imported mix knows its own duration where an
        // uploaded one does not (nothing probes the file server-side). This is
        // what lights up "1 h 12 · 18 morceaux" in the feed.
        durationSec: dto.durationSec ?? null,
        coverUrl: files.coverUrl,
        // `undefined` laisse le défaut de la base : la date de dépôt.
        publishedAt: dateDeParution(dto.publishedAt),
        importedAutomatically,
        userId,
        // Dans la même écriture : un mix ne paraît jamais hors de la playlist
        // demandée, fût-ce un instant.
        playlistItems: dto.playlistId
          ? {
              create: {
                playlistId: dto.playlistId,
                position: await this.nextPosition(dto.playlistId),
                byOwner: true,
              },
            }
          : undefined,
        tracklist: { create: parseTracklist(dto.tracklist) },
      },
      ...buildMixInclude(userId),
    });
    return toMixResponse(mix);
  }

  /**
   * Crée un mix depuis un `MixImport`, sans passer par le formulaire.
   *
   * `CreateMixDto` n'est appliqué qu'aux requêtes HTTP : ce chemin appelle le
   * service directement, donc aucun `ValidationPipe` ne le protège. Les
   * contraintes du DTO sont donc reproduites ici, pas supposées.
   *
   * `playlistId` n'est donné que par la source reliée d'une playlist, et marque le
   * mix comme arrivé seul : il ne bloquera pas les autres comptes.
   */
  async createFromImport(userId: string, imp: MixImport, playlistId?: string) {
    const coverUrl = await this.coverImport.resolveCoverUrl(
      undefined,
      imp.coverSourceUrl,
    );

    return this.create(
      userId,
      {
        // `@MaxLength(120)` côté DTO. Tronqué plutôt que refusé : un titre long
        // est un mix qu'on veut, pas une erreur à remonter.
        title: imp.title.slice(0, 120),
        // Mêmes bornes que le DTO : `@MaxLength(2000)` et `@MaxLength(120)`.
        // Un champ qui les dépasse ici passerait quand même — rien ne valide ce
        // chemin —, mais le mix deviendrait INÉDITABLE : le `PATCH` suivant
        // renverrait la main sur un champ que la personne n'a pas touché.
        description: imp.description?.slice(0, 2000),
        artist: imp.artist?.slice(0, 120),
        // Le DTO transporte les tags en chaîne séparée par des virgules et la
        // tracklist en JSON : c'est `parseTags` et `parseTracklist` qui les
        // relisent, et ils n'acceptent que cette forme. La chaîne est bornée à
        // `@MaxLength(300)` par découpe sur la virgule, jamais au milieu d'un
        // tag : une moitié de mot n'est pas un tag qu'on veut garder.
        tags: joindreTags(imp.tags),
        tracklist: JSON.stringify(imp.tracklist),
        sourceType: imp.sourceType,
        sourceRef: imp.sourceRef,
        sourcePageUrl: imp.sourcePageUrl,
        durationSec: imp.durationSec,
        publishedAt: imp.publishedAt,
        playlistId,
      },
      { coverUrl },
      playlistId !== undefined,
    );
  }

  /**
   * Le slug de ce titre, décliné jusqu'à en trouver un que ce compte n'utilise
   * pas. L'unicité n'est pas globale : deux personnes peuvent publier « mix 57 ».
   *
   * L'index unique `(userId, slug)` reste l'autorité — deux créations
   * simultanées sous le même titre passeraient toutes deux cette vérification.
   * C'est un cas assez improbable, et assez bien rattrapé par l'erreur de
   * contrainte, pour ne pas justifier un verrou.
   */
  private slugLibrePour(userId: string, titre: string): Promise<string> {
    return slugUnique(titre, async (slug) => {
      const existe = await this.prisma.mix.findFirst({
        where: { userId, slug },
        select: { id: true },
      });
      return existe !== null;
    });
  }

  async findAll(query: QueryMixesDto, currentUserId?: string) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where = filtreDeMix(query);

    const orderBy = orderByPour(query.sort);

    const [items, total] = await Promise.all([
      this.prisma.mix.findMany({
        where,
        ...buildMixInclude(currentUserId),
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.mix.count({ where }),
    ]);

    return {
      items: items.map(toMixResponse),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  /**
   * Un mix par son compte et son slug : la requête que sert chaque page de mix
   * depuis que l'adresse est `/mixes/<compte>/<slug>`.
   *
   * L'username est comparé sans égard à la casse, comme partout ailleurs où il
   * est lu depuis une URL : une adresse recopiée à la main ne doit pas échouer
   * sur une majuscule.
   */
  async findBySlug(username: string, slug: string, currentUserId?: string) {
    const mix = await this.prisma.mix.findFirst({
      where: {
        slug,
        user: { username: { equals: username, mode: 'insensitive' } },
      },
      ...buildMixInclude(currentUserId),
    });
    if (!mix) {
      throw new NotFoundException('Mix not found');
    }
    return toMixResponse(mix);
  }

  /**
   * Le mix déjà en base pour cette source, s'il y en a un.
   *
   * Sert au contrôle de doublon du formulaire d'import : la même émission
   * réimportée une seconde fois produisait deux mix identiques, que rien ne
   * rapprochait ensuite.
   *
   * Deux critères, et non un seul. `sourceRef` désigne le fichier ou la clé du
   * cloudcast, et c'est l'identité la plus sûre — mais elle change si la source
   * réhéberge son audio. `sourcePageUrl` désigne la page de l'émission, qui
   * elle ne bouge pas. Un mix trouvé par l'un ou l'autre est un doublon.
   *
   * Rend `null` plutôt que de lever : ne rien trouver est le cas NORMAL, celui
   * d'un premier import, pas une erreur.
   *
   * Un mix arrivé seul par la source d'une chaîne ne compte que pour son propre
   * compte : relayer une émission ne doit pas empêcher son auteur de la publier.
   */
  async findBySource(ref?: string, pageUrl?: string, userId?: string) {
    const criteres = [
      ref ? { sourceRef: ref } : null,
      pageUrl ? { sourcePageUrl: pageUrl } : null,
    ].filter((c) => c !== null);

    // Sans critère, `OR: []` ne filtre RIEN chez Prisma : la requête rendrait
    // le premier mix du catalogue et le formulaire annoncerait un doublon à
    // tout le monde.
    if (!criteres.length) return null;

    const mix = await this.prisma.mix.findFirst({
      where: {
        AND: [
          { OR: criteres },
          {
            OR: [
              { importedAutomatically: false },
              ...(userId ? [{ userId }] : []),
            ],
          },
        ],
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        title: true,
        slug: true,
        // La pochette part avec le reste : l'encart qui annonce le doublon la
        // montre, et c'est elle qui le rend reconnaissable d'un coup d'œil —
        // plus vite qu'un titre qu'on doit lire pour le reconnaître.
        coverUrl: true,
        createdAt: true,
        user: { select: { username: true, displayName: true } },
      },
    });

    return mix;
  }

  async findOne(id: string, currentUserId?: string) {
    const mix = await this.prisma.mix.findUnique({
      where: { id },
      ...buildMixInclude(currentUserId),
    });
    if (!mix) {
      throw new NotFoundException('Mix not found');
    }
    return toMixResponse(mix);
  }

  /**
   * Résout l'audio d'un mix vers son emplacement réel, pour la redirection que
   * les `enclosure` des flux pointent.
   *
   * Un mix dont l'audio n'est pas adressable — Mixcloud, qui n'expose qu'un
   * lecteur embarqué — est un 404 et non une redirection vers sa page : aucune
   * `enclosure` ne mène ici, et rendre du HTML à un client qui attend un
   * fichier casserait son téléchargement au lieu de le laisser indisponible.
   */
  async resolveAudio(id: string, bases: MediaBases) {
    const mix = await this.prisma.mix.findUnique({
      where: { id },
      select: { audioUrl: true, sourceType: true, sourceRef: true },
    });
    if (!mix) {
      throw new NotFoundException('Mix not found');
    }

    const source = audioSourceFor(mix, bases);
    if (!source) {
      throw new NotFoundException('Mix has no downloadable audio');
    }

    return { url: source.url, statusCode: 302 };
  }

  /**
   * Le mix existe et appartient à ce compte — sinon 404 ou 403.
   *
   * Appelé par le contrôleur AVANT d'importer une pochette distante : rien ne
   * supprime un objet R2, donc une pochette importée pour une modification
   * refusée resterait orpheline, et n'importe quel compte pourrait remplir le
   * stockage en boucle. `update` refait le contrôle : il reste sûr appelé seul.
   */
  async assertCanEdit(id: string, userId: string): Promise<void> {
    const mix = await this.prisma.mix.findUnique({
      where: { id },
      select: { userId: true },
    });
    if (!mix) {
      throw new NotFoundException('Mix not found');
    }
    if (mix.userId !== userId) {
      throw new ForbiddenException('You can only edit your own mixes');
    }
  }

  /**
   * La playlist existe et appartient à ce compte — sinon 404 ou 403. Sans
   * playlist demandée, il n'y a rien à vérifier.
   *
   * Comme `assertCanEdit`, le contrôleur l'appelle avant d'importer une
   * pochette, et le service la refait.
   */
  async assertOwnPlaylist(userId: string, playlistId?: string): Promise<void> {
    if (!playlistId) return;
    const playlist = await this.prisma.playlist.findUnique({
      where: { id: playlistId },
      select: { userId: true },
    });
    if (!playlist) throw new NotFoundException("Cette playlist n'existe pas");
    if (playlist.userId !== userId) {
      throw new ForbiddenException(
        'Cette playlist est celle d’un autre compte',
      );
    }
  }

  /** Deux dépôts simultanés peuvent recevoir la même : la date d'ajout les
   *  départage à la lecture. */
  private async nextPosition(playlistId: string): Promise<number> {
    const last = await this.prisma.playlistItem.findFirst({
      where: { playlistId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    return (last?.position ?? -1) + 1;
  }

  async update(
    id: string,
    userId: string,
    dto: UpdateMixDto,
    coverUrl?: string,
  ) {
    const mix = await this.prisma.mix.findUnique({ where: { id } });
    if (!mix) {
      throw new NotFoundException('Mix not found');
    }
    if (mix.userId !== userId) {
      throw new ForbiddenException('You can only edit your own mixes');
    }

    const data: Record<string, unknown> = {};
    // Le titre change, le slug non : c'est une omission délibérée. Recalculer
    // l'adresse à chaque correction de titre casserait les liens déjà partagés,
    // et une faute de frappe rectifiée en vaut rarement le prix.
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.description !== undefined) data.description = dto.description;
    // Vide ou fait d'espaces vaut effacement : `EditMixView` envoie toujours
    // le champ, y compris vide — sans ce `trim() || null`, une chaîne vide
    // resterait stockée telle quelle plutôt que de vider la colonne.
    if (dto.artist !== undefined) data.artist = dto.artist.trim() || null;
    if (dto.tags !== undefined) data.tags = parseTags(dto.tags);
    if (coverUrl !== undefined) data.coverUrl = coverUrl;
    if (dto.tracklist !== undefined) {
      data.tracklist = {
        deleteMany: {},
        create: parseTracklist(dto.tracklist),
      };
    }

    // Update never touches `audioUrl` — this route accepts no audio upload —
    // so the rule is checked against the state the write would leave behind.
    // That refuses both conversions, which are out of scope, while still
    // letting a remotely-hosted mix correct a mistyped reference.
    if (dto.sourceType !== undefined || dto.sourceRef !== undefined) {
      const sourceType = (dto.sourceType ?? mix.sourceType) || null;
      const sourceRef = (dto.sourceRef ?? mix.sourceRef) || null;
      assertExactlyOneAudioSource(mix.audioUrl, sourceType, sourceRef);
      data.sourceType = sourceType;
      data.sourceRef = sourceRef;
    }

    // Vide vaut effacement, comme pour `artist`. La source à laquelle la page
    // doit s'attacher est celle que cette mise à jour laisse derrière elle, et
    // non celle d'avant : corriger les deux d'un coup doit rester possible.
    if (dto.sourcePageUrl !== undefined) {
      const sourcePageUrl = dto.sourcePageUrl.trim() || null;
      assertSourcePageHasASource(
        (data.sourceRef as string | null | undefined) ?? mix.sourceRef,
        sourcePageUrl,
      );
      data.sourcePageUrl = sourcePageUrl;
    }

    const updated = await this.prisma.mix.update({
      where: { id },
      data,
      ...buildMixInclude(userId),
    });

    // Replacing a cover left the previous one on R2 forever. Same ordering as
    // `remove`: the write lands first, so a mix never points at an object that
    // has already been deleted.
    //
    // The identity check cannot fire today — multer mints a fresh uuid per
    // upload — but the cost of being wrong here is destroying the cover that
    // was just installed, which is worth one comparison.
    if (coverUrl !== undefined && mix.coverUrl && mix.coverUrl !== coverUrl) {
      await deleteFromR2([mix.coverUrl]).catch(() => undefined);
    }

    return toMixResponse(updated);
  }

  async remove(id: string, userId: string) {
    const mix = await this.prisma.mix.findUnique({ where: { id } });
    if (!mix) {
      throw new NotFoundException('Mix not found');
    }
    if (mix.userId !== userId) {
      throw new ForbiddenException('You can only delete your own mixes');
    }

    // Avant la suppression : si celle-ci échoue, la trace reste sans effet,
    // car le mix existe encore et la synchronisation le reconnaît déjà.
    if (mix.sourcePageUrl) {
      await this.prisma.deletedSource.upsert({
        where: {
          userId_sourcePageUrl: { userId, sourcePageUrl: mix.sourcePageUrl },
        },
        create: { userId, sourcePageUrl: mix.sourcePageUrl },
        update: {},
      });
    }

    await this.prisma.mix.delete({ where: { id } });

    // The row goes first on purpose. Deleting from R2 first and then failing on
    // the row would leave a mix that still exists with dead audio and a dead
    // cover — visible breakage, worse than an orphan nobody sees. This way the
    // worst case is what already happens today.
    //
    // `sourceRef` is absent from this list and must stay absent: it is a URL on
    // somebody else's host, never something this server stored.
    //
    // `deleteFromR2` already swallows its own failures, so the catch is not a
    // reachable path today — it is here so that the guarantee the caller cares
    // about, "my delete worked", stays true locally rather than depending on a
    // promise made in another module. A future edit there cannot turn a
    // successful deletion into a failed request from here.
    await deleteFromR2([mix.audioUrl, mix.coverUrl]).catch(() => undefined);
  }

  /**
   * "Les auditeurs de ce mix ont aussi écouté…" — du filtrage collaboratif orienté objet,
   * ancré sur le mix affiché.
   *
   * On part des co-auditeurs (les utilisateurs qui ont ce mix dans leur historique), puis
   * on classe leurs autres écoutes par nombre de co-auditeurs distincts. `PlayHistory` est
   * unique sur (userId, mixId), donc compter les lignes compte bien des personnes et non
   * des lectures répétées : un utilisateur qui réécoute vingt fois ne pèse pas vingt voix.
   *
   * Le signal est souvent nul — mix récent, personne connecté au moment de l'écoute — et
   * une section vide en bas de chaque page ne rend service à personne. On complète donc
   * par les mixs partageant au moins un tag, du plus récent au plus ancien. Le complément
   * n'est jamais mélangé au score : il vient après, en remplissage.
   *
   * Le visiteur connecté ne se voit pas proposer ce qu'il a déjà écouté, ni ses propres
   * écoutes comme signal — sinon son propre historique se recommanderait lui-même.
   */
  async listSuggestions(id: string, limit: number, currentUserId?: string) {
    const mix = await this.prisma.mix.findUnique({
      where: { id },
      select: { id: true, tags: true },
    });
    if (!mix) {
      throw new NotFoundException('Mix not found');
    }

    // Ce que le visiteur a déjà écouté n'est pas une suggestion. Le mix affiché en fait
    // partie d'office, qu'il soit connecté ou non.
    const excludedIds = new Set<string>([id]);
    if (currentUserId) {
      const own = await this.prisma.playHistory.findMany({
        where: { userId: currentUserId },
        select: { mixId: true },
      });
      own.forEach((play) => excludedIds.add(play.mixId));
    }

    const coListeners = await this.prisma.playHistory.findMany({
      where: {
        mixId: id,
        ...(currentUserId ? { userId: { not: currentUserId } } : {}),
      },
      select: { userId: true },
      // Borne de sécurité : sur un mix très écouté, la liste des co-auditeurs ne doit pas
      // devenir un `IN (...)` de plusieurs milliers d'identifiants. Les plus récents
      // suffisent largement à un classement de trois cartes.
      orderBy: { playedAt: 'desc' },
      take: 500,
    });
    const coListenerIds = coListeners.map((play) => play.userId);

    const ranked = coListenerIds.length
      ? await this.prisma.playHistory.groupBy({
          by: ['mixId'],
          where: {
            userId: { in: coListenerIds },
            mixId: { notIn: Array.from(excludedIds) },
          },
          _count: { userId: true },
          orderBy: { _count: { userId: 'desc' } },
          take: limit,
        })
      : [];

    const orderedIds = ranked.map((row) => row.mixId);
    orderedIds.forEach((mixId) => excludedIds.add(mixId));

    /**
     * Complète la liste avec les mixs les plus récents répondant à `where`, sans jamais
     * reprendre un identifiant déjà retenu. Ne fait rien si le compte est atteint : chaque
     * palier ne comble que ce qui manque, et n'interroge la base que s'il reste des places.
     */
    const fill = async (where: Record<string, unknown>, skip: Set<string>) => {
      if (orderedIds.length >= limit) return;
      const rows = await this.prisma.mix.findMany({
        where: { ...where, id: { notIn: Array.from(skip) } },
        select: { id: true },
        orderBy: { createdAt: 'desc' },
        take: limit - orderedIds.length,
      });
      for (const row of rows) {
        orderedIds.push(row.id);
        excludedIds.add(row.id);
      }
    };

    // Paliers de repli, du plus proche du mix au plus générique. Ils existent parce que le
    // signal collaboratif est nul tant que peu de gens ont écouté : sans eux, la section
    // disparaît précisément chez l'utilisateur le plus actif, dont l'historique vide les
    // candidats un à un. Aucun ne se mélange au classement, ils viennent après.
    if (mix.tags.length) {
      await fill({ tags: { hasSome: mix.tags } }, excludedIds);
    }
    await fill({}, excludedIds);

    // Dernier recours : réécouter est normal en musique, et une carte déjà entendue vaut
    // mieux qu'une section vide. Seul le mix affiché reste exclu — se proposer lui-même
    // n'aurait aucun sens.
    if (orderedIds.length < limit) {
      await fill({}, new Set<string>([id, ...orderedIds]));
    }

    if (orderedIds.length === 0) {
      return { items: [] };
    }

    const items = await this.prisma.mix.findMany({
      where: { id: { in: orderedIds } },
      ...buildMixInclude(currentUserId),
    });

    // `findMany` avec un `in` ne garantit aucun ordre : on réapplique celui du classement,
    // sinon le score calculé plus haut ne se voit nulle part.
    const byId = new Map(items.map((item) => [item.id, item]));
    return {
      items: orderedIds
        .map((mixId) => byId.get(mixId))
        .filter((item): item is (typeof items)[number] => item !== undefined)
        .map(toMixResponse),
    };
  }

  /**
   * Les autres mixs du même artiste, du plus récent au plus ancien.
   *
   * « Le même artiste » se lit comme la page le montre, c'est-à-dire comme
   * `mixCredit` côté frontend : quand la colonne `artist` est remplie, c'est
   * elle qui nomme l'artiste, et deux mixs importés de sources différentes se
   * retrouvent par ce nom — la comparaison ignore la casse parce que chaque
   * source écrit le sien à sa façon. Quand elle est vide, l'artiste *est* le
   * compte, et ce sont les autres mixs qu'il a déposés lui-même.
   *
   * Ce second cas garde `artist: null` dans son filtre, et ce n'est pas un
   * détail : un compte qui importe le mix de quelqu'un d'autre ne l'a pas
   * signé, et le faire figurer ici attribuerait au compte une œuvre qui n'est
   * pas la sienne — exactement ce que la colonne `artist` sert à distinguer.
   *
   * Aucun repli, contrairement aux suggestions : une section vide vaut mieux
   * qu'une section qui ment sur ce qu'elle annonce.
   */
  async listByArtist(id: string, limit: number, currentUserId?: string) {
    const mix = await this.prisma.mix.findUnique({
      where: { id },
      select: { id: true, artist: true, userId: true },
    });
    if (!mix) {
      throw new NotFoundException('Mix not found');
    }

    // Un artiste réduit à des espaces vaut pas d'artiste : le champ est libre
    // dans le formulaire, et `mixCredit` tranche déjà pareil à l'affichage.
    const artiste = mix.artist?.trim();
    const meme = artiste
      ? { artist: { equals: artiste, mode: 'insensitive' as const } }
      : { userId: mix.userId, artist: null };

    const items = await this.prisma.mix.findMany({
      where: { ...meme, id: { not: id } },
      orderBy: { createdAt: 'desc' },
      take: limit,
      ...buildMixInclude(currentUserId),
    });

    return { items: items.map(toMixResponse) };
  }

  /**
   * `playsCount` counts plays that happened *on Tambouille*. A remotely-hosted mix is
   * streamed by the host — that is the whole point of importing one — and its play count
   * lives there, which is why the UI never shows one for it. Counting those plays anyway
   * would leave an invisible number ranking `sort=plays` and the following feed, so the
   * increment is skipped here rather than in the client: the endpoint is public, and the
   * rule has to hold whatever any client does with it.
   *
   * The listen still enters the user's own play history. That list is "what did *I* play
   * recently", a personal trail rather than a public score, and dropping Mixcloud mixes
   * from it would only make it lie about the user's own listening.
   */
  async registerPlay(id: string, userId?: string) {
    const mix = await this.prisma.mix.findUnique({
      where: { id },
      select: { sourceType: true },
    });
    if (!mix) {
      throw new NotFoundException('Mix not found');
    }

    if (!mix.sourceType) {
      await this.prisma.mix.update({
        where: { id },
        data: { playsCount: { increment: 1 } },
      });
    }

    if (userId) {
      await this.prisma.playHistory.upsert({
        where: { userId_mixId: { userId, mixId: id } },
        create: { userId, mixId: id },
        update: { playedAt: new Date() },
      });
    }
  }

  async listRecentlyPlayed(userId: string, query: QueryMixesDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where = { userId };

    const [plays, total] = await Promise.all([
      this.prisma.playHistory.findMany({
        where,
        orderBy: { playedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: { mix: { include: buildMixInclude(userId).include } },
      }),
      this.prisma.playHistory.count({ where }),
    ]);

    return {
      items: plays.map((play) => toMixResponse(play.mix)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  /**
   * Ce que les comptes et les playlists suivis ont fait paraître, du plus
   * récemment arrivé au plus ancien.
   *
   * Un mix arrive par son dépôt, si son compte est suivi, et par son ajout à une
   * playlist suivie. Il ne sort qu'une fois, à la plus récente de ces dates, avec
   * dans `via` la playlist qui l'amène. En SQL, parce que Prisma ne sait pas
   * trier sur la plus grande de deux dates prises dans deux tables.
   *
   * Jamais par `playsCount` : un classement y enterrerait un mix tout neuf sous
   * un ancien.
   */
  async listFollowingFeed(userId: string, query: QueryMixesDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [arrivals, [{ total }]] = await Promise.all([
      this.prisma.$queryRaw<{ mixId: string; playlistId: string | null }[]>`
        SELECT "mixId", "playlistId" FROM (
          SELECT DISTINCT ON ("mixId") "mixId", "playlistId", "date" FROM (
            SELECT m."id" AS "mixId", NULL AS "playlistId", m."createdAt" AS "date"
            FROM "follows" f
            JOIN "mixes" m ON m."userId" = f."followingId"
            WHERE f."followerId" = ${userId}
            UNION ALL
            SELECT i."mixId", i."playlistId", i."addedAt"
            FROM "playlist_follows" pf
            JOIN "playlist_items" i ON i."playlistId" = pf."playlistId"
            WHERE pf."userId" = ${userId}
          ) toutes
          ORDER BY "mixId", "date" DESC, "playlistId"
        ) uniques
        ORDER BY "date" DESC, "mixId"
        LIMIT ${limit} OFFSET ${(page - 1) * limit}
      `,
      this.prisma.$queryRaw<{ total: number }[]>`
        SELECT count(*)::int AS total FROM (
          SELECT m."id" FROM "follows" f
          JOIN "mixes" m ON m."userId" = f."followingId"
          WHERE f."followerId" = ${userId}
          UNION
          SELECT i."mixId" FROM "playlist_follows" pf
          JOIN "playlist_items" i ON i."playlistId" = pf."playlistId"
          WHERE pf."userId" = ${userId}
        ) uniques
      `,
    ]);

    const playlistIds = arrivals.flatMap(({ playlistId }) => playlistId ?? []);
    const [mixes, playlists] = await Promise.all([
      this.prisma.mix.findMany({
        where: { id: { in: arrivals.map(({ mixId }) => mixId) } },
        ...buildMixInclude(userId),
      }),
      this.prisma.playlist.findMany({
        where: { id: { in: playlistIds } },
        select: {
          id: true,
          title: true,
          slug: true,
          user: { select: { username: true } },
        },
      }),
    ]);
    const mixById = new Map(mixes.map((mix) => [mix.id, mix]));
    const playlistById = new Map(playlists.map((p) => [p.id, p]));

    return {
      items: arrivals.flatMap(({ mixId, playlistId }) => {
        // Supprimé entre les deux requêtes.
        const mix = mixById.get(mixId);
        if (!mix) return [];
        return {
          ...toMixResponse(mix),
          via: (playlistId && playlistById.get(playlistId)) || null,
        };
      }),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async addFavorite(userId: string, mixId: string) {
    const mix = await this.prisma.mix.findUnique({ where: { id: mixId } });
    if (!mix) {
      throw new NotFoundException('Mix not found');
    }
    await this.prisma.favorite.upsert({
      where: { userId_mixId: { userId, mixId } },
      create: { userId, mixId },
      update: {},
    });
  }

  async removeFavorite(userId: string, mixId: string) {
    await this.prisma.favorite.deleteMany({ where: { userId, mixId } });
  }

  /**
   * Les favoris d'un compte, filtrés et triés comme le catalogue.
   *
   * `q`, `tag` et `sort` étaient acceptés par le DTO et IGNORÉS ici : la
   * collection les appliquait après coup, sur ce qu'elle avait chargé. Tant
   * qu'elle chargeait tout, cela revenait au même ; paginée, la recherche
   * n'aurait plus porté que sur la page affichée — un mix absent de l'écran
   * n'aurait pas été trouvé, sans que rien ne le dise.
   *
   * Le tri porte sur le MIX et non sur la date de mise en favori : c'est ce que
   * les libellés « plus récent » et « plus ancien » annoncent, et ce que fait
   * déjà l'onglet voisin.
   */
  async listFavorites(userId: string, query: QueryMixesDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where = { userId, mix: filtreDeMix(query) };

    const [favorites, total] = await Promise.all([
      this.prisma.favorite.findMany({
        where,
        orderBy: { mix: orderByPour(query.sort) },
        skip: (page - 1) * limit,
        take: limit,
        include: { mix: { include: buildMixInclude(userId).include } },
      }),
      this.prisma.favorite.count({ where }),
    ]);

    return {
      items: favorites.map((favorite) => toMixResponse(favorite.mix)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }
}
