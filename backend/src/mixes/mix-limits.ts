/**
 * Les bornes d'un mix, pour tous les chemins d'entrée. Le formulaire refuse ce
 * qui dépasse, l'import le raccourcit.
 */
export const MIX_LIMITS = {
  title: 120,
  description: 2000,
  artist: 120,
  /** La liste entière, séparée par des virgules. */
  tags: 300,
  url: 2048,
  durationSec: 24 * 3600,
} as const;
