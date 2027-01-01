import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lancerScript } from '../../test/script-harness';

const buckets = vi.hoisted((): Record<string, [string, number][]> => ({}));

/** Un fichier par page, pour que la pagination soit toujours parcourue. */
vi.mock('@aws-sdk/client-s3', () => ({
  ListObjectsV2Command: vi.fn(function (input: unknown) {
    return { input };
  }),
  S3Client: vi.fn(function () {
    return {
      send: ({
        input,
      }: {
        input: { Bucket: string; ContinuationToken?: string };
      }) => {
        const files = buckets[input.Bucket];
        if (!files) return Promise.reject(new Error('AccessDenied'));
        const index = Number(input.ContinuationToken ?? 0);
        const more = index + 1 < files.length;
        return Promise.resolve({
          Contents: files
            .slice(index, index + 1)
            .map(([Key, Size]) => ({ Key, Size })),
          IsTruncated: more,
          NextContinuationToken: more ? String(index + 1) : undefined,
        });
      },
    };
  }),
}));

import { main } from './compare-buckets';

describe('compare-buckets', () => {
  beforeEach(() => {
    for (const side of ['SOURCE', 'TARGET']) {
      vi.stubEnv(`${side}_R2_ACCOUNT_ID`, 'compte');
      vi.stubEnv(`${side}_R2_ACCESS_KEY_ID`, 'cle');
      vi.stubEnv(`${side}_R2_SECRET_ACCESS_KEY`, 'secret');
    }
    vi.stubEnv('SOURCE_R2_BUCKET_NAME', 'ancien');
    vi.stubEnv('TARGET_R2_BUCKET_NAME', 'nouveau');
    buckets.ancien = [
      ['audio/1.mp3', 10],
      ['covers/1.webp', 5],
    ];
    buckets.nouveau = [...buckets.ancien];
  });
  afterEach(() => vi.unstubAllEnvs());

  it('réussit quand tout est à l’arrivée, même avec un dépôt de plus', async () => {
    buckets.nouveau.push(['audio/2.mp3', 20]);
    const { sortie, code } = await lancerScript(main, []);
    expect(sortie).toContain('ancien : 2 fichiers');
    expect(sortie).toContain('0 absents, 0 différents, 1 seulement');
    expect(code).toBe(0);
  });

  it('nomme un fichier absent et un fichier tronqué, et échoue', async () => {
    buckets.ancien.push(['audio/3.mp3', 30]);
    buckets.nouveau = [
      ['audio/1.mp3', 4],
      ['covers/1.webp', 5],
    ];
    const { sortie, code } = await lancerScript(main, []);
    expect(sortie).toContain('absent     audio/3.mp3');
    expect(sortie).toContain('différent  audio/1.mp3  10 octets, puis 4');
    expect(code).toBe(1);
  });

  it('ne prend pas un bucket de départ vide pour un succès', async () => {
    buckets.ancien = [];
    const { erreurs, code } = await lancerScript(main, []);
    expect(erreurs).toContain('vide');
    expect(code).toBe(1);
  });

  it('échoue quand un bucket refuse l’accès', async () => {
    delete buckets.nouveau;
    const { erreurs, code } = await lancerScript(main, []);
    expect(erreurs).toContain('AccessDenied');
    expect(code).toBe(1);
  });

  it('nomme les variables absentes sans rien lire', async () => {
    vi.stubEnv('TARGET_R2_ACCOUNT_ID', '');
    const { erreurs, code } = await lancerScript(main, []);
    expect(erreurs).toBe('Variables absentes : TARGET_R2_ACCOUNT_ID');
    expect(code).toBe(2);
  });
});
