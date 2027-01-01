import { nextTick, readonly, ref } from 'vue'
import { poserLaPage } from '@/composables/useSmoothScroll'

/**
 * Où poser la page à chaque changement de route.
 *
 * Sans rien, Vue Router ne touche pas au défilement : arriver sur la page d'un
 * mix depuis une liste où l'on avait descendu de deux mille pixels l'ouvrait
 * deux mille pixels plus bas, sur sa tracklist. Le voile rose masquait le
 * déplacement, ce qui rendait l'effet d'autant plus déroutant — la page
 * apparaissait déjà défilée, sans qu'on ait rien fait.
 *
 * ── Pourquoi le routeur ne fait pas le défilement lui-même ─────────────────
 *
 * Rendre une position à Vue Router revient à un `window.scrollTo`, et le site
 * anime son défilement avec Lenis, qui tient sa propre position et la
 * réapplique à chaque frame. Ce que le routeur pose, Lenis peut le reprendre.
 * `positionDeDefilement` rend donc `false` — « ne touche à rien » — et confie
 * la pose à `poserLaPage`, qui passe par Lenis quand il est là.
 */

/** Ce que cette fonction lit d'une route : son fragment, et rien d'autre. */
interface RouteAvecFragment {
  hash: string
}

/** La position que le navigateur a retenue pour une entrée de l'historique. */
interface PositionEnregistree {
  left: number
  top: number
}

/**
 * Le point où poser la page : une hauteur, ou l'ancre à rejoindre.
 *
 * Séparée de la pose pour rester une fonction pure, donc vérifiable sans
 * navigateur ni Lenis — c'est la décision qui porte les règles, la pose n'est
 * qu'un appel.
 *
 * `savedPosition` prime sur tout, ancre comprise : remettre toujours en haut
 * échangerait une gêne contre une autre, en faisant perdre sa place à qui
 * revient à la liste d'où il a pris un mix.
 *
 * Aucun lien du site ne porte d'ancre aujourd'hui, mais un lien partagé peut en
 * porter une : `MixDetailView` reconduit délibérément le fragment quand il
 * réécrit une ancienne adresse. Sans cette branche, la remise en haut
 * annulerait l'ancre au moment même où l'on suit le lien.
 */
export function cibleDeDefilement(
  to: RouteAvecFragment,
  savedPosition: PositionEnregistree | null,
): number | string {
  if (savedPosition) return savedPosition.top
  if (to.hash) return to.hash
  return 0
}

/** Au-delà, la valeur est aberrante : aucune page du site n'est si haute. */
export const MAX_RESERVED_SCROLL = 20_000

/** La hauteur à garder pour `target`, lue du stockage du navigateur donc sans garantie. */
export function scrollToReserve(target: unknown): number {
  if (typeof target !== 'number' || !Number.isFinite(target) || target <= 0) return 0
  return Math.min(target, MAX_RESERVED_SCROLL)
}

const reserved = ref(0)

/**
 * Le défilement que la page affichée doit pouvoir atteindre, zéro en haut.
 *
 * Une vue encore vide doit être au moins aussi haute, plus un écran : sinon la
 * position est rognée, et le bas de page se montre avant d'être chassé. Vue
 * Router consomme la position avant de monter la vue et ne la donne qu'à
 * `scrollBehavior` : c'est donc d'ici qu'elle part.
 */
export const reservedScroll = readonly(reserved)

let keepNext = false

/**
 * Laisse la page où elle est à la prochaine navigation : l'adresse change, mais
 * pas l'écran. Le pendant de `taireLeProchainVoile`, pour la même raison.
 *
 * `false` y renonce, quand cette navigation n'a pas abouti : la suivante ne doit
 * pas en hériter.
 */
export function keepNextScroll(keep = true): void {
  keepNext = keep
}

export async function positionDeDefilement(
  to: RouteAvecFragment,
  from: RouteAvecFragment,
  savedPosition: PositionEnregistree | null,
) {
  if (keepNext) {
    keepNext = false
    return false as const
  }
  const target = cibleDeDefilement(to, savedPosition)
  reserved.value = scrollToReserve(target)
  // La vue prend sa hauteur d'abord, dans la même image.
  await nextTick()
  poserLaPage(target)
  return false as const
}
