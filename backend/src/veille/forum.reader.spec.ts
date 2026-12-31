import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FlarumClient } from '../imports/flarum.client';
import { ForumReader, forumMember } from './forum.reader';

vi.mock('../common/safe-fetch', () => ({ safeFetch: vi.fn() }));
import { safeFetch } from '../common/safe-fetch';

const fetchMock = safeFetch as Mock;
const FORUM = 'https://www.musiques-incongrues.net';

describe('forumMember', () => {
  it.each([
    [`${FORUM}/atom/u/mbertier/posts`, 'mbertier'],
    [`${FORUM}/rss/u/mbertier/posts`, 'mbertier'],
    [`${FORUM}/u/mbertier`, 'mbertier'],
    [`${FORUM}/u/mbertier/discussions`, 'mbertier'],
    ['https://musiques-incongrues.net/u/a%20b', 'a b'],
    [`${FORUM}/u/%E0`, null],
    [`${FORUM}/atom/discussions`, null],
    [`${FORUM}/d/15617-japanese-synth-pop`, null],
    ['https://ailleurs.test/u/mbertier', null],
  ])('%s → %s', (url, expected) => {
    expect(forumMember(new URL(url))).toBe(expected);
  });
});

/** Le vrai client, sur la vraie réponse gelée du forum : 24 discussions de
 *  `nota`, dont la première porte un lecteur Mixcloud. */
describe('ForumReader', () => {
  const liste = readFileSync(
    join(__dirname, '../imports/__fixtures__/mi-author-nota.json'),
    'utf8',
  );
  const url = new URL(`${FORUM}/atom/u/nota/posts`);
  let auteurs: Record<string, string>;

  beforeEach(() => {
    auteurs = {};
    fetchMock.mockReset();
    fetchMock.mockImplementation((endpoint: string) => {
      const id = /\/api\/discussions\/(\d+)/.exec(endpoint)?.[1];
      const body = id
        ? JSON.stringify({
            data: {
              type: 'discussions',
              id,
              relationships: { user: { data: { type: 'users', id: '1' } } },
            },
            included: [
              {
                type: 'users',
                id: '1',
                attributes: { username: auteurs[id] ?? 'Nota' },
              },
            ],
          })
        : liste;
      return Promise.resolve({ body: Buffer.from(body) });
    });
  });

  const read = () => new ForumReader(new FlarumClient()).read(url);

  it('ne garde que les sujets avec un lecteur, les plus récents d’abord', async () => {
    const source = await read();

    expect(source).toMatchObject({
      resolver: 'musiques-incongrues',
      label: 'nota',
      url: `${FORUM}/u/nota`,
    });
    expect(source.items).toHaveLength(10);
    expect(source.items[0]).toEqual({
      title: 'Japanese Synth Pop / Boogie / Electro Mix',
      pageUrl: `${FORUM}/d/15617-japanese-synth-pop-boogie-electro-mix`,
      publishedAt: '2026-07-02T15:41:13+00:00',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('sort=-createdAt'),
      expect.anything(),
    );
    // La liste, puis la seule relecture du premier sujet.
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('écarte un sujet que la relecture donne à un autre membre', async () => {
    auteurs['15617'] = 'quelquun-dautre';

    const source = await read();

    expect(source.items[0].title).not.toBe(
      'Japanese Synth Pop / Boogie / Electro Mix',
    );
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('dit pourquoi un membre sans musique ne se suit pas', async () => {
    fetchMock.mockResolvedValue({ body: Buffer.from('{"data":[]}') });

    await expect(read()).rejects.toThrow(/aucun sujet récent avec un lecteur/i);
  });
});
