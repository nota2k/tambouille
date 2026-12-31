import { BadRequestException } from '@nestjs/common';
import { canonicalUrl, VeilleResolver } from './veille.resolver';

jest.mock('../common/safe-fetch', () => ({ safeFetch: jest.fn() }));
import { safeFetch } from '../common/safe-fetch';

const fetchMock = safeFetch as jest.Mock;

describe('canonicalUrl', () => {
  it.each([
    ['https://Ouiedire.net/Feed/', 'https://ouiedire.net/Feed'],
    // La query est conservée : elle désigne la ressource. Le fragment part,
    // lui, parce qu'il n'est jamais envoyé au serveur.
    ['https://ouiedire.net/feed?x=1#a', 'https://ouiedire.net/feed?x=1'],
    // Le cas qui motivait la correction : sans sa query, ce flux n'existe pas.
    [
      'https://www.youtube.com/feeds/videos.xml?channel_id=UCabc',
      'https://www.youtube.com/feeds/videos.xml?channel_id=UCabc',
    ],
    ['https://blog.test/?feed=rss2', 'https://blog.test?feed=rss2'],
    ['https://x.test/feed#top', 'https://x.test/feed'],
    ['https://ouiedire.net', 'https://ouiedire.net'],
    ['https://ouiedire.net./feed', 'https://ouiedire.net/feed'],
    ['https://x.test//feed', 'https://x.test/feed'],
    ['https://x.test/feed//', 'https://x.test/feed'],
    ['https://x.test:8443/feed', 'https://x.test:8443/feed'],
    ['https://X.test.:8443/feed', 'https://x.test:8443/feed'],
    ['https://x.test:443/feed', 'https://x.test/feed'],
  ])('%s → %s', (raw, expected) => {
    expect(canonicalUrl(raw)).toBe(expected);
  });

  it('distingue deux flux qui ne diffèrent que par leur query', () => {
    // Sur beaucoup de CMS, `?feed=rss2` et `?feed=atom` sont deux flux
    // distincts du même site. Les confondre ferait suivre l'un en croyant
    // suivre l'autre, et la contrainte d'unicité refuserait le second.
    expect(canonicalUrl('https://blog.test/?feed=rss2')).not.toBe(
      canonicalUrl('https://blog.test/?feed=atom'),
    );
  });

  it('refuse ce qui n’est pas une URL https', () => {
    expect(() => canonicalUrl('pas une url')).toThrow(BadRequestException);
    expect(() => canonicalUrl('http://ouiedire.net')).toThrow(
      BadRequestException,
    );
  });

  it.each([
    'https://Ouiedire.net/Feed/',
    'https://ouiedire.net/feed?x=1#a',
    'https://ouiedire.net',
    'https://ouiedire.net./feed',
    'https://x.test//feed',
    'https://x.test/feed//',
    'https://x.test:8443/feed',
    'https://www.youtube.com/feeds/videos.xml?channel_id=UCabc',
    'https://blog.test/feed/?a=1&b=2',
  ])('est idempotente sur %s', (raw) => {
    const once = canonicalUrl(raw);
    expect(canonicalUrl(once)).toBe(once);
  });
});

describe('VeilleResolver', () => {
  let bandcamp: { matches: jest.Mock; read: jest.Mock };
  let imports: { resolve: jest.Mock; importerFor: jest.Mock };
  let forum: { matches: jest.Mock; read: jest.Mock };
  let resolver: VeilleResolver;

  beforeEach(() => {
    fetchMock.mockReset();
    forum = { matches: jest.fn().mockReturnValue(false), read: jest.fn() };
    bandcamp = { matches: jest.fn().mockReturnValue(false), read: jest.fn() };
    // Par défaut le fourre-tout réclame l'URL, comme `PodcastImporter` le fait
    // réellement pour toute adresse https : ça garde le sens des tests qui ne
    // s'intéressent pas à cette distinction.
    imports = {
      resolve: jest.fn(),
      importerFor: jest.fn().mockReturnValue({ name: 'podcast' }),
    };
    resolver = new VeilleResolver(
      bandcamp as never,
      imports as never,
      forum as never,
    );
  });

  it('passe la main à Bandcamp quand l’hôte est le sien', async () => {
    bandcamp.matches.mockReturnValue(true);
    bandcamp.read.mockResolvedValue({
      resolver: 'bandcamp',
      label: 'Mind Records',
      url: 'https://mind.bandcamp.com/music',
      items: [{ title: 'A', pageUrl: 'https://mind.bandcamp.com/album/a' }],
    });

    const resolved = await resolver.resolve('https://mind.bandcamp.com/');

    expect(resolved.resolver).toBe('bandcamp');
    expect(imports.resolve).not.toHaveBeenCalled();
  });

  it('convertit la liste d’un importeur existant en items de veille', async () => {
    imports.resolve.mockResolvedValue({
      kind: 'list',
      items: [
        {
          ref: 'mixcloud:/nota/a/',
          title: 'Un mix',
          coverUrl: 'https://img.test/a.jpg',
          publishedAt: '2026-01-01T00:00:00Z',
          pageUrl: 'https://www.mixcloud.com/nota/a/',
        },
      ],
    });

    const resolved = await resolver.resolve('https://www.mixcloud.com/nota/');

    expect(resolved.items).toEqual([
      {
        title: 'Un mix',
        pageUrl: 'https://www.mixcloud.com/nota/a/',
        coverUrl: 'https://img.test/a.jpg',
        publishedAt: '2026-01-01T00:00:00Z',
      },
    ]);
  });

  it('écarte les items sans adresse de page plutôt que d’afficher un lien mort', async () => {
    imports.resolve.mockResolvedValue({
      kind: 'list',
      items: [
        { ref: 'a', title: 'Sans page' },
        { ref: 'b', title: 'Avec page', pageUrl: 'https://ok.test/b' },
      ],
    });

    const resolved = await resolver.resolve('https://ok.test/liste');

    expect(resolved.items).toHaveLength(1);
    expect(resolved.items[0].title).toBe('Avec page');
  });

  it('refuse une adresse qui ne désigne qu’un seul mix', async () => {
    imports.resolve.mockResolvedValue({
      kind: 'mix',
      mix: { title: 'Un mix' },
    });

    await expect(
      resolver.resolve('https://ouiedire.net/emission/ailleurs-331'),
    ).rejects.toThrow(/un seul mix/i);
  });

  it('retrouve le flux déclaré dans le HTML quand rien d’autre ne marche', async () => {
    imports.resolve
      .mockRejectedValueOnce(new BadRequestException('Lien non reconnu'))
      .mockResolvedValueOnce({
        kind: 'list',
        items: [{ ref: 'a', title: 'Épisode', pageUrl: 'https://blog.test/1' }],
      });
    fetchMock.mockResolvedValue({
      body: Buffer.from(
        '<html><head><link rel="alternate" type="application/rss+xml" href="/rss.xml"></head></html>',
      ),
    });

    const resolved = await resolver.resolve('https://blog.test/');

    expect(imports.resolve).toHaveBeenLastCalledWith(
      'https://blog.test/rss.xml',
    );
    expect(resolved.url).toBe('https://blog.test/rss.xml');
    expect(resolved.items).toHaveLength(1);
  });

  it('passe la main au forum pour l’adresse d’un membre', async () => {
    forum.matches.mockReturnValue(true);
    forum.read.mockResolvedValue({ resolver: 'musiques-incongrues' });

    const resolved = await resolver.resolve(
      'https://www.musiques-incongrues.net/atom/u/mbertier/posts',
    );

    expect(resolved.resolver).toBe('musiques-incongrues');
    expect(imports.resolve).not.toHaveBeenCalled();
  });

  const ATOM =
    '<feed xmlns="http://www.w3.org/2005/Atom"><title>Une chaîne</title>' +
    '<entry><title>Un set</title><link href="https://x.test/1"/></entry></feed>';

  it('suit un flux Atom, que les importeurs ne lisent pas', async () => {
    imports.resolve.mockRejectedValue(new BadRequestException('Non reconnu'));
    fetchMock.mockResolvedValue({ body: Buffer.from(ATOM) });
    const url = 'https://www.youtube.com/feeds/videos.xml?channel_id=UCabc';

    await expect(resolver.resolve(url)).resolves.toMatchObject({
      resolver: 'atom',
      label: 'Une chaîne',
      url,
      items: [{ title: 'Un set', pageUrl: 'https://x.test/1' }],
    });
  });

  it('suit le flux Atom que déclare une page', async () => {
    imports.resolve.mockRejectedValue(new BadRequestException('Non reconnu'));
    fetchMock
      .mockResolvedValueOnce({
        body: Buffer.from(
          '<html><link rel="alternate" type="application/atom+xml" href="/atom.xml"></html>',
        ),
      })
      .mockResolvedValueOnce({ body: Buffer.from(ATOM) });

    const resolved = await resolver.resolve('https://blog.test/');

    expect(resolved.url).toBe('https://blog.test/atom.xml');
    expect(resolved.items).toHaveLength(1);
  });

  it('dit quoi donner quand aucun maillon ne trouve de liste', async () => {
    imports.resolve.mockRejectedValue(
      new BadRequestException('Lien non reconnu'),
    );
    fetchMock.mockResolvedValue({ body: Buffer.from('<html></html>') });

    await expect(resolver.resolve('https://rien.test/')).rejects.toThrow(
      /page d’un artiste, d’un label/i,
    );
  });

  it('remonte tel quel le message d’un importeur spécifique, sans tenter l’autodétection', async () => {
    // Quand l'importeur qui réclame l'URL n'est pas le fourre-tout, son
    // message est autoritaire : par exemple SoundCloud qui explique qu'une
    // page de compte ne se liste pas. L'avaler pour retomber sur
    // l'autodétection remplacerait ce message précis par le générique de fin
    // de chaîne — pire pour l'utilisateur, pas mieux.
    imports.importerFor.mockReturnValue({ name: 'soundcloud' });
    imports.resolve.mockRejectedValue(
      new BadRequestException(
        "SoundCloud ne permet pas de lister les pistes d'un compte. Colle l'adresse d'une piste ou d'un set.",
      ),
    );

    await expect(
      resolver.resolve('https://soundcloud.com/un-compte'),
    ).rejects.toThrow(/colle l'adresse d'une piste ou d'un set/i);

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
