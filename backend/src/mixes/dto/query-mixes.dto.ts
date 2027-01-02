import { z } from 'zod';
import { entier, entierParDefaut, zodDto } from '../../common/zod-dto';

export class QueryMixesDto extends zodDto(
  z.strictObject({
    q: z.string().optional(),
    tag: z.string().optional(),
    tags: z.string().optional(),
    username: z.string().optional(),
    /**
     * Le nom exact d'un artiste ou d'une radio, sans égard à la casse — ce que
     * porte le lien posé sur ce nom. Distinct de `q`, qui cherche partout et
     * ramènerait aussi les mix qui ne font que le citer.
     */
    artist: z.string().optional(),
    /**
     * `oldest` existe pour la collection, qui l'offrait déjà — mais en inversant
     * le tableau déjà chargé. Sur une page de vingt-cinq, cette inversion aurait
     * rendu « le plus ancien des vingt-cinq plus récents », ce qui n'est pas ce
     * que le libellé promet.
     */
    sort: z.enum(['recent', 'oldest', 'plays']).optional(),
    /**
     * Ne garder que les mix déposés depuis tant de jours.
     *
     * Existe pour le mix mis en avant sur l'accueil, qui est « le plus écouté du
     * dernier mois » : la fenêtre doit être appliquée AVANT le tri, donc en base.
     * La calculer côté client reviendrait à trier les dix mix déjà chargés, et à
     * manquer le bon dès qu'il en paraît plus de dix dans le mois.
     *
     * Plafonné à un an : au-delà, la fenêtre ne filtre plus rien sur ce
     * catalogue, et un entier libre venu de l'URL n'a pas à voyager jusqu'à
     * Prisma.
     */
    sinceDays: entier(1, 365).optional(),
    /** `1` : retirer les mix écoutés par le compte connecté. Sans effet sans compte. */
    unlistened: z.literal('1').optional(),
    page: entierParDefaut(1, 1),
    limit: entierParDefaut(20, 1, 50),
  }),
) {}
