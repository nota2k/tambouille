/**
 * Les adresses publiques du site, telles que les flux, les aperçus et le plan
 * du site les donnent. Une page n'a qu'une adresse : elle s'écrit ici.
 */

/** Ce qu'il faut lire d'un mix ou d'une playlist pour écrire son adresse. */
export const ADDRESS_SELECT = {
  id: true,
  slug: true,
  user: { select: { username: true } },
} as const;

interface Addressed {
  id: string;
  slug: string;
  user: { username: string | null };
}

/**
 * Par identifiant quand le compte n'a pas encore de nom : un compte créé par
 * Google n'en a pas tant qu'il n'en a pas choisi un. Cette page se lit des
 * deux façons, alors que `/mixes/null/<slug>` ne mènerait nulle part.
 */
function pageUrl(base: string, { id, slug, user }: Addressed): string {
  return user.username
    ? `${base}/${encodeURIComponent(user.username)}/${encodeURIComponent(slug)}`
    : `${base}/${id}`;
}

export function mixPageUrl(site: string, mix: Addressed): string {
  return pageUrl(`${site}/mixes`, mix);
}

export function playlistPageUrl(site: string, playlist: Addressed): string {
  return pageUrl(`${site}/playlists`, playlist);
}

/** Un compte sans nom n'a pas de page : à écarter avant d'appeler. */
export function profilePageUrl(site: string, username: string): string {
  return `${site}/users/${encodeURIComponent(username)}`;
}
