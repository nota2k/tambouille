/** Le nombre de mix que chaque gabarit du bandeau sait montrer. */
export const MIXES_BY_LAYOUT = { large: 4, tall: 5 } as const;

const IN_WORDS = { large: 'quatre', tall: 'cinq' } as const;

export interface FourneeContent {
  number: number;
  layout: keyof typeof MIXES_BY_LAYOUT;
  title: string;
  period: string;
  color: string;
  inverted: boolean;
  curator: string;
  intro: string;
  /** `AAAA-MM-JJ` : un jour, sans heure ni fuseau. */
  startsOn: string | null;
  endsOn: string | null;
  mixIds: string[];
}

/** Une ligne « champ : phrase » par règle non tenue, vide si tout est en ordre. */
export function publicationIssues(f: FourneeContent): string[] {
  const issues: string[] = [];
  for (const field of ['title', 'period', 'curator', 'intro'] as const) {
    if (!f[field].trim()) issues.push(`${field} : à remplir`);
  }
  for (const field of ['startsOn', 'endsOn'] as const) {
    if (!f[field]) issues.push(`${field} : à remplir`);
  }
  // Des jours au même format se comparent comme des textes.
  if (f.startsOn && f.endsOn && f.endsOn < f.startsOn) {
    issues.push('endsOn : la fin tombe avant le début');
  }
  if (f.mixIds.length !== MIXES_BY_LAYOUT[f.layout]) {
    issues.push(`mixIds : il faut ${IN_WORDS[f.layout]} mix pour ce gabarit`);
  }
  return issues;
}
