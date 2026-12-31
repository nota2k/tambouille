import { parseAtom } from './atom';

/** La forme d'un flux de chaîne YouTube, réduite aux balises lues. */
const YOUTUBE = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
 <link rel="self" href="http://www.youtube.com/feeds/videos.xml?channel_id=UCabc"/>
 <title>Une chaîne</title>
 <entry>
  <title>2026</title>
  <link rel="alternate" href="https://www.youtube.com/watch?v=abc"/>
  <published>2026-12-01T10:00:00+00:00</published>
  <updated>2026-12-20T10:00:00+00:00</updated>
  <media:group>
   <media:thumbnail url="https://i1.ytimg.com/vi/abc/hqdefault.jpg" width="480" height="360"/>
  </media:group>
 </entry>
</feed>`;

const feed = (entries: string) => `<feed>${entries}</feed>`;

describe('parseAtom', () => {
  it('lit le titre, la page, la vignette et la date de parution', () => {
    expect(parseAtom(YOUTUBE)).toEqual({
      label: 'Une chaîne',
      items: [
        {
          title: '2026',
          pageUrl: 'https://www.youtube.com/watch?v=abc',
          coverUrl: 'https://i1.ytimg.com/vi/abc/hqdefault.jpg',
          publishedAt: '2026-12-01T10:00:00+00:00',
        },
      ],
    });
  });

  it('préfère le lien de la page aux autres liens de l’entrée', () => {
    const parsed = parseAtom(
      feed(
        '<entry><link rel="edit" href="https://x.test/edit"/><link href="https://x.test/1"/></entry>',
      ),
    );
    expect(parsed?.items[0]).toMatchObject({
      title: 'Sans titre',
      pageUrl: 'https://x.test/1',
    });
  });

  it('lit un titre HTML et retombe sur la date de mise à jour', () => {
    const parsed = parseAtom(
      feed(
        '<entry><title type="html"><![CDATA[<b>Titre</b> &amp; suite]]></title><link href="https://x.test/1"/><updated>2026-01-01T00:00:00Z</updated></entry>',
      ),
    );
    expect(parsed?.items[0]).toMatchObject({
      title: 'Titre & suite',
      publishedAt: '2026-01-01T00:00:00Z',
    });
  });

  it('écarte une entrée sans page en https', () => {
    const parsed = parseAtom(
      feed(
        '<entry><title>a</title></entry><entry><link href="javascript:alert(1)"/></entry>',
      ),
    );
    expect(parsed?.items).toEqual([]);
  });

  it('passe les commentaires placés avant le flux', () => {
    const entry = '<entry><link href="https://x.test/1"/></entry>';
    const parsed = parseAtom(
      `<?xml version="1.0"?><!-- a --><!-- b -->${feed(entry)}`,
    );
    expect(parsed?.items).toHaveLength(1);
  });

  it('écarte vite un document hostile', () => {
    const debut = performance.now();
    expect(parseAtom('<!--' + '--><!--'.repeat(500_000))).toBeNull();
    expect(performance.now() - debut).toBeLessThan(1000);
  });

  it.each(['<html><feed></feed></html>', '<rss><channel/></rss>', '', '<feed'])(
    'rend null pour %p',
    (body) => expect(parseAtom(body)).toBeNull(),
  );
});
