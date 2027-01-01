/**
 * La place qu'ont les traits décoratifs, et la taille qui les y fait tenir.
 *
 * Les pages les plus larges posent leur contenu dans une colonne de 1280 pixels,
 * ou de 1900 à partir de 1600 pixels de fenêtre (`max-w-[1280px]
 * min-[1600px]:max-w-[1900px]`). Ces trois nombres suivent ces classes : les
 * changer là-bas demande de les changer ici.
 */
const COLUMN = 1280
const WIDE_COLUMN = 1900
const WIDE_FROM = 1600

/** La moitié du `px-4` de la colonne : l'autre moitié sépare le trait du texte. */
const INNER_GAP = 8

/** En dessous, un trait réduit ne se lit plus comme un trait : on n'en met pas. */
export const MIN_MARGIN = 40

/**
 * `viewport` est `window.innerWidth`, que lisent les media queries. `available`
 * est la largeur sans la barre de défilement, où la colonne est centrée.
 */
export function sideMargin(viewport: number, available: number): number {
  const column = viewport >= WIDE_FROM ? WIDE_COLUMN : COLUMN
  return Math.max(0, (available - column) / 2) + INNER_GAP
}

/** La largeur à l'écran d'un dessin tourné. `ratio` est sa largeur sur sa hauteur. */
export function rotatedWidth(height: number, ratio: number, degrees: number): number {
  const angle = (degrees * Math.PI) / 180
  return height * (ratio * Math.abs(Math.cos(angle)) + Math.abs(Math.sin(angle)))
}

/** La hauteur voulue, réduite s'il le faut pour que le dessin tourné tienne dans `room`. */
export function fittedHeight(height: number, ratio: number, degrees: number, room: number) {
  return Math.min(height, room / rotatedWidth(1, ratio, degrees))
}
