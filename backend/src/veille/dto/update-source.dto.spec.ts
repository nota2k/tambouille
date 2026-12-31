import { describe, expect, it } from 'vitest';
import { UpdateSourceDto } from './update-source.dto';

describe('UpdateSourceDto — label (P2)', () => {
  it('refuse un label qui n’est qu’une chaîne d’espaces', () => {
    // `min(1)` seul ne coupe pas les espaces : une chaîne d'espaces a une
    // longueur non nulle et passerait la validation sans le `trim`.
    const { error } = UpdateSourceDto.schema.safeParse({ label: '   ' });

    expect(error?.issues.some((e) => e.path[0] === 'label')).toBe(true);
  });

  it('coupe les espaces autour d’un label valide avant de le stocker', () => {
    expect(UpdateSourceDto.schema.parse({ label: '  Nota  ' }).label).toBe(
      'Nota',
    );
  });
});
