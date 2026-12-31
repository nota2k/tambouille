/**
 * La pochette d'une chaîne : la sienne, ou celle de son mix le plus récemment
 * paru qui en ait une. Partagé par la page, le flux et l'aperçu, qui doivent
 * montrer la même image.
 */
export const CHANNEL_COVER_SELECT = {
  coverUrl: true,
  mixes: {
    where: { coverUrl: { not: null } },
    orderBy: { publishedAt: 'desc' as const },
    take: 1,
    select: { coverUrl: true },
  },
} as const;

export function channelCover(channel: {
  coverUrl: string | null;
  mixes: { coverUrl: string | null }[];
}): string | null {
  return channel.coverUrl ?? channel.mixes[0]?.coverUrl ?? null;
}

/** L'adresse publique d'une chaîne. */
export function channelPageUrl(
  site: string,
  username: string | null,
  slug: string,
): string {
  return `${site}/chaines/${encodeURIComponent(username ?? '')}/${encodeURIComponent(slug)}`;
}
