import { describe, expect, it } from 'vitest';
import { mixPageUrl, playlistPageUrl, profilePageUrl } from './public-address';

const SITE = 'https://tambouille.example';
const page = (username: string | null) => ({
  id: 'x1',
  slug: 'été/1',
  user: { username },
});

describe('adresses publiques', () => {
  it('nomment le compte et le slug, encodés', () => {
    expect(mixPageUrl(SITE, page('no ta'))).toBe(
      `${SITE}/mixes/no%20ta/%C3%A9t%C3%A9%2F1`,
    );
    expect(playlistPageUrl(SITE, page('nota'))).toBe(
      `${SITE}/playlists/nota/%C3%A9t%C3%A9%2F1`,
    );
    expect(profilePageUrl(SITE, 'no ta')).toBe(`${SITE}/users/no%20ta`);
  });

  it('retombent sur l’identifiant quand le compte n’a pas de nom', () => {
    expect(mixPageUrl(SITE, page(null))).toBe(`${SITE}/mixes/x1`);
    expect(playlistPageUrl(SITE, page(null))).toBe(`${SITE}/playlists/x1`);
  });
});
