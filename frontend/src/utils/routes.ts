import type { RouteLocationNamedRaw } from 'vue-router'
import { mixCredit } from '@/composables/useMixCredit'
import type { AuthorSummary, Mix, PlaylistRef } from '@/types'

/**
 * Où vit un mix, en un seul endroit.
 *
 * L'adresse d'un mix tient désormais en deux paramètres — le compte qui l'a
 * déposé, puis l'identifiant — et douze surfaces la construisaient. Une seule
 * qui oublie l'username produit une URL qui ne résout plus, et le typage ne
 * l'attrape pas : `params` est un dictionnaire libre côté Vue Router.
 *
 * D'où ces fonctions : le seul endroit du code qui connaisse la forme.
 */

/**
 * Le strict nécessaire pour situer un mix.
 *
 * Le couple (compte, slug) et non l'identifiant : c'est lui qui est dans
 * l'adresse. Un slug n'est unique que par compte — deux personnes ont le droit
 * de publier « mix 57 » — donc l'username n'est pas décoratif ici, il fait
 * partie de la désignation.
 */
export type MixLocalisable = Pick<Mix, 'slug'> & { user: Pick<Mix['user'], 'username'> }

/** L'adresse canonique d'un mix. */
export function mixRoute(mix: MixLocalisable): RouteLocationNamedRaw {
  return { name: 'mix-detail', params: { username: mix.user.username, slug: mix.slug } }
}

/** L'adresse de son formulaire d'édition. */
export function mixEditRoute(mix: MixLocalisable): RouteLocationNamedRaw {
  return { name: 'mix-edit', params: { username: mix.user.username, slug: mix.slug } }
}

/** Une playlist se désigne comme un mix : son slug n'est unique que par compte. */
export type PlaylistLocalisable = PlaylistRef & { user: Pick<AuthorSummary, 'username'> }

/** L'adresse publique d'une playlist. */
export function playlistRoute({ slug, user }: PlaylistLocalisable): RouteLocationNamedRaw {
  return { name: 'playlist-detail', params: { username: user.username, slug } }
}

/** L'adresse de son formulaire d'édition. */
export function playlistEditRoute({ slug, user }: PlaylistLocalisable): RouteLocationNamedRaw {
  return { name: 'playlist-edit', params: { username: user.username, slug } }
}

/** Tous les mix rattachés à un artiste ou à une radio : l'accueil, filtré sur ce nom. */
export function artistRoute(artist: string): RouteLocationNamedRaw {
  return { name: 'discover', query: { artiste: artist } }
}

/** Tous les mix qui portent un tag. Plusieurs se cumulent à la virgule : `/?tags=dub,ambient`. */
export function tagRoute(tag: string): RouteLocationNamedRaw {
  return { name: 'discover', query: { tags: tag } }
}

/**
 * Où mène le nom mis en avant sur un mix — le `primary` de `mixCredit`.
 *
 * Un artiste est un champ libre, sans compte derrière lui : il mène à la liste
 * de ses mix. Sans artiste distinct, ce nom est celui du compte, et c'est son
 * profil qui les rassemble déjà.
 */
export function mixCreditRoute(mix: Pick<Mix, 'artist' | 'user'>): RouteLocationNamedRaw {
  const { primary, secondary } = mixCredit(mix)
  return secondary
    ? artistRoute(primary)
    : { name: 'profile', params: { username: mix.user.username } }
}
