import { BadGatewayException, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { safeFetch } from '../common/safe-fetch';
import { texteFacultatif, validateResponse } from './validate-response';

export const FORUM_ORIGIN = 'https://www.musiques-incongrues.net';

const API_MAX_BYTES = 4 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;

/** Ce qu'une discussion du forum apporte, une fois le premier message rattaché. */
export interface FlarumDiscussion {
  id: string;
  title: string;
  createdAt: string;
  pageUrl: string;
  contentHtml: string;
  /** Tous les termes de taxonomie, toutes taxonomies confondues.
   *
   *  L'API ne dit pas à quelle taxonomie chaque terme appartient — la relation
   *  n'est lisible que dans le payload HTML de la page. On rend donc les noms
   *  bruts : l'appelant les verse dans les tags, où un nom d'émission et un nom
   *  de personne ont la même valeur. */
  termNames: string[];
  /** Absent des réponses qui n'incluent pas la relation `user` (`listByAuthor`,
   *  `getDiscussion`) — seule `listRecentDiscussions` la demande, pour croiser
   *  l'auteur avec les comptes vérifiés sans requête supplémentaire. */
  authorUsername?: string;
}

/** Un message du forum, avec l'auteur que la réponse a rattaché.
 *
 *  `authorUsername` est optionnel parce que le forum peut ne pas rattacher la
 *  relation (message d'un compte supprimé) : l'appelant qui en fait une
 *  décision d'autorisation doit alors refuser, jamais supposer. */
export interface FlarumPost {
  id: string;
  contentHtml: string;
  createdAt: string;
  authorUsername?: string;
}

function versQueryString(params: Record<string, string>): string {
  return Object.entries(params)
    .map(
      ([cle, valeur]) =>
        `${encodeURIComponent(cle)}=${encodeURIComponent(valeur)}`,
    )
    .join('&');
}

/** Le forum est en PHP, qui rend un objet vide en `[]`. */
function objetPhp<T extends z.ZodRawShape>(forme: T) {
  return z.preprocess(
    (value) => (Array.isArray(value) && value.length === 0 ? {} : value),
    z.object(forme).nullish(),
  );
}

/** Le lien d'une relation JSON:API vers une ressource de `included`. */
const reference = z.object({ id: z.string() });
const relationSimple = z.object({ data: reference.nullish() }).nullish();
const relationMultiple = z
  .object({ data: z.array(reference).nullish() })
  .nullish();

const jsonApiRessource = z.object({
  type: z.string(),
  id: z.string(),
  /** Les attributs que ce client lit, tous types de ressource confondus. Aucun
   *  n'est obligatoire : chaque type n'en porte qu'une partie. */
  attributes: objetPhp({
    title: texteFacultatif,
    slug: texteFacultatif,
    createdAt: texteFacultatif,
    contentHtml: texteFacultatif,
    username: texteFacultatif,
    name: texteFacultatif,
    /** Une chaîne sur une réponse de profil, mais une liste ou un objet sur un
     *  message d'événement (renommage, changement de tag). */
    content: z.unknown().optional(),
  }),
  relationships: objetPhp({
    user: relationSimple,
    firstPost: relationSimple,
    taxonomyTerms: relationMultiple,
  }),
});

const included = z.array(jsonApiRessource).nullish();

/** `/api/discussions`, `/api/posts` : `data` est une liste. */
const jsonApiListe = z.object({ data: z.array(jsonApiRessource), included });

/** `/api/discussions/<id>`, `/api/users/<id>` : `data` est une ressource. */
const jsonApiFiche = z.object({ data: jsonApiRessource.nullish(), included });

type JsonApiRessource = z.infer<typeof jsonApiRessource>;

/** Les ressources rattachées, retrouvées par « type:id ». */
function indexer(
  included: JsonApiRessource[] | null | undefined,
): Map<string, JsonApiRessource> {
  return new Map((included ?? []).map((r) => [`${r.type}:${r.id}`, r]));
}

/**
 * Lecture de l'API JSON publique de Flarum. Aucune authentification : tout ce
 * qui est lu ici est déjà public sur le forum.
 */
@Injectable()
export class FlarumClient {
  /** Au plus 50 discussions. Sans `sort`, le forum classe par dernière réponse :
   *  qui veut les plus récemment ouvertes doit le demander. */
  async listByAuthor(
    username: string,
    sort?: '-createdAt',
  ): Promise<FlarumDiscussion[]> {
    // `URLSearchParams` encode l'espace en `+`, pas en `%20` : correct pour
    // un corps de formulaire, pas pour l'URL qu'on construit ici. On encode
    // donc chaque paire à la main pour obtenir la même forme que les
    // exemples `curl` du forum.
    const params = versQueryString({
      'filter[author]': username,
      'page[limit]': '50',
      // `user` est demandé pour que l'appelant puisse contrôler l'auteur
      // lui-même. Le filtre dit ce qu'il rend ; seule la relation dit ce que
      // c'est vraiment, et c'est elle qui décide de l'attribution.
      include: 'firstPost,taxonomyTerms,user',
      ...(sort ? { sort } : {}),
    });
    return this.lireListe(`${FORUM_ORIGIN}/api/discussions?${params}`);
  }

  /**
   * Les messages les plus récents d'un auteur, pour la vérification de
   * possession de compte : le membre publie un jeton quelque part sur le
   * forum, et c'est parmi ces messages qu'on le cherche.
   *
   * `limit` par défaut à 20 : assez pour que le membre ne soit pas obligé de
   * vérifier dans la seconde qui suit sa publication, assez peu pour que la
   * requête reste légère.
   */
  async listPostsByAuthor(username: string, limit = 20): Promise<FlarumPost[]> {
    const params = versQueryString({
      'filter[author]': username,
      'page[limit]': String(limit),
      // Le tri par défaut de Flarum est chronologique CROISSANT : sans ce
      // paramètre, on lirait les messages les plus anciens de l'auteur et
      // jamais celui qu'il vient de publier pour la preuve.
      sort: '-createdAt',
      // L'auteur voyage avec chaque message parce que l'appelant en fait une
      // décision d'autorisation : `filter[author]` accepte une liste séparée
      // par des virgules, donc le filtre seul ne dit PAS que tous les messages
      // rendus sont d'un même auteur.
      include: 'user',
    });
    const document = await this.lireJson(
      `${FORUM_ORIGIN}/api/posts?${params}`,
      jsonApiListe,
    );

    const inclus = indexer(document.included);

    return document.data.map((brute) => {
      const auteurId = brute.relationships?.user?.data?.id;
      const auteur = auteurId ? inclus.get(`users:${auteurId}`) : undefined;
      return {
        id: brute.id,
        contentHtml: brute.attributes?.contentHtml ?? '',
        createdAt: brute.attributes?.createdAt ?? '',
        authorUsername: auteur
          ? (auteur.attributes?.username ?? '')
          : undefined,
      };
    });
  }

  /**
   * L'identifiant numérique d'un membre, à partir de son pseudo.
   *
   * Détour obligé : en anonyme, `/api/users` en liste répond 403 et
   * `/api/users/<pseudo>` répond 404 — seul `/api/users/<id>` est ouvert. Un
   * message de l'auteur porte la relation `user`, donc son identifiant.
   *
   * Le pseudo rendu est comparé à celui demandé plutôt que fait confiance au
   * filtre : `filter[author]` accepte une liste séparée par des virgules, et
   * prendre l'identifiant d'un autre membre pour celui demandé donnerait la
   * preuve d'autrui.
   *
   * `null` quand l'auteur n'a aucun message — ce n'est pas une panne, juste
   * un membre dont on ne peut pas atteindre le profil par ce chemin.
   */
  async findUserId(username: string): Promise<string | null> {
    const params = versQueryString({
      'filter[author]': username,
      'page[limit]': '1',
      include: 'user',
    });
    const document = await this.lireJson(
      `${FORUM_ORIGIN}/api/posts?${params}`,
      jsonApiListe,
    );

    const recherche = username.trim().toLowerCase();
    for (const r of document.included ?? []) {
      if (
        r.type === 'users' &&
        (r.attributes?.username ?? '').toLowerCase() === recherche
      ) {
        return r.id;
      }
    }
    return null;
  }

  /**
   * Le contenu des champs de profil d'un membre, tels que l'extension
   * Masquerade les expose.
   *
   * Rendus bruts et sans distinction de champ : l'appelant y cherche son
   * jeton. Viser un identifiant de champ précis casserait le jour où les
   * champs sont réordonnés ou recréés, et ne servirait pas un membre qui se
   * tromperait de case.
   *
   * Une liste vide couvre trois cas qui ne sont pas des pannes : aucun champ
   * rempli, champ non public, extension absente.
   */
  async readProfileAnswers(userId: string): Promise<string[]> {
    const params = versQueryString({ include: 'masqueradeAnswers' });
    const document = await this.lireJson(
      `${FORUM_ORIGIN}/api/users/${encodeURIComponent(userId)}?${params}`,
      jsonApiFiche,
    );

    return (document.included ?? [])
      .filter((r) => r.type === 'masquerade-answer')
      .map((r) => r.attributes?.content)
      .map((content) => (typeof content === 'string' ? content : ''));
  }

  /**
   * Les discussions les plus récentes du forum, toutes tous auteurs
   * confondus — la sonnerie du webhook s'en sert pour ne lire le forum
   * qu'une fois, quel que soit le nombre de comptes liés, puis croise
   * `authorUsername` avec ses comptes vérifiés côté appelant.
   *
   * `limit` par défaut à 10 : la sonnerie se déclenche à chaque post, il n'y
   * a donc jamais besoin de remonter plus loin que ce qui vient de paraître.
   */
  async listRecentDiscussions(limit = 10): Promise<FlarumDiscussion[]> {
    const params = versQueryString({
      sort: '-createdAt',
      'page[limit]': String(limit),
      include: 'firstPost,user',
    });
    return this.lireListe(`${FORUM_ORIGIN}/api/discussions?${params}`);
  }

  async getDiscussion(id: string): Promise<FlarumDiscussion> {
    // `user` est demandé parce que cette lecture sert de source INDÉPENDANTE
    // pour confirmer l'attribution : une liste filtrée peut rendre les
    // discussions d'un autre en les attribuant au pseudo demandé, la lecture
    // par identifiant non.
    const params = versQueryString({
      include: 'firstPost,taxonomyTerms,user',
    });
    const document = await this.lireJson(
      `${FORUM_ORIGIN}/api/discussions/${encodeURIComponent(id)}?${params}`,
      jsonApiFiche,
    );
    if (!document.data) {
      throw new BadGatewayException('Discussion introuvable sur le forum');
    }
    return this.assembler(document.data, indexer(document.included));
  }

  /** Un message par son numéro dans la discussion, celui de l'adresse
   *  `/d/<id>/<numéro>`. */
  async getPost(discussionId: string, number: number): Promise<FlarumPost> {
    const params = versQueryString({
      'filter[discussion]': discussionId,
      'filter[number]': String(number),
      include: 'user',
    });
    const document = await this.lireJson(
      `${FORUM_ORIGIN}/api/posts?${params}`,
      jsonApiListe,
    );
    // Un filtre que le forum ignorerait rendrait d'autres messages : un seul
    // est attendu, et rien n'est deviné au-delà.
    if (document.data.length !== 1) {
      throw new BadGatewayException(
        `Message ${discussionId}/${number} introuvable sur le forum`,
      );
    }
    const [brute] = document.data;
    const auteurId = brute.relationships?.user?.data?.id;
    return {
      id: brute.id,
      contentHtml: brute.attributes?.contentHtml ?? '',
      createdAt: brute.attributes?.createdAt ?? '',
      authorUsername:
        indexer(document.included).get(`users:${auteurId}`)?.attributes
          ?.username ?? undefined,
    };
  }

  /** Une réponse JSON:API du forum, lue et analysée. Factorisée parce que
   *  quatre points d'entrée en ont besoin, et qu'une copie de plus serait une
   *  copie de plus où la gestion d'erreur peut diverger. */
  private async lireJson<S extends z.ZodType>(
    endpoint: string,
    schema: S,
  ): Promise<z.output<S>> {
    const { body } = await safeFetch(endpoint, {
      maxBytes: API_MAX_BYTES,
      timeoutMs: FETCH_TIMEOUT_MS,
      accept: 'application/json',
    });

    let parsed: unknown;
    try {
      parsed = JSON.parse(body.toString('utf8'));
    } catch {
      throw new BadGatewayException('Réponse illisible du forum');
    }
    return validateResponse(schema, parsed, 'du forum');
  }

  private async lireListe(endpoint: string): Promise<FlarumDiscussion[]> {
    const document = await this.lireJson(endpoint, jsonApiListe);
    const inclus = indexer(document.included);
    return document.data.map((brute) => this.assembler(brute, inclus));
  }

  private assembler(
    brute: JsonApiRessource,
    inclus: Map<string, JsonApiRessource>,
  ): FlarumDiscussion {
    const attrs = brute.attributes;
    const premierId = brute.relationships?.firstPost?.data?.id;
    const premier = premierId ? inclus.get(`posts:${premierId}`) : undefined;

    const termes = brute.relationships?.taxonomyTerms?.data ?? [];

    // Absent quand la réponse n'inclut pas la relation `user` (`listByAuthor`,
    // `getDiscussion`) : seule `listRecentDiscussions` la demande.
    const auteurId = brute.relationships?.user?.data?.id;
    const auteur = auteurId ? inclus.get(`users:${auteurId}`) : undefined;

    return {
      id: brute.id,
      title: attrs?.title ?? '',
      createdAt: attrs?.createdAt ?? '',
      // Le slug porte déjà l'id en préfixe (« 15617-japanese-… ») : c'est
      // l'adresse que le forum publie, et celle qu'on veut voir en base.
      pageUrl: `${FORUM_ORIGIN}/d/${attrs?.slug ?? brute.id}`,
      contentHtml: premier?.attributes?.contentHtml ?? '',
      termNames: termes
        .map((t) => inclus.get(`flamarkt-taxonomy-terms:${t.id}`))
        .map((r) => r?.attributes?.name ?? '')
        .filter(Boolean),
      authorUsername: auteur ? (auteur.attributes?.username ?? '') : undefined,
    };
  }
}
