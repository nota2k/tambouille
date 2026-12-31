/** Un `<item>` relu par `XMLParser`, avec `@` devant les attributs. */
export interface ParsedItem {
  title?: string;
  link: string;
  description?: string;
  pubDate: string;
  guid: { '#text': string; '@isPermaLink': string };
  enclosure?: { '@url': string; '@type': string; '@length': string };
  'itunes:duration'?: number;
  'itunes:image'?: { '@href': string };
  'media:thumbnail'?: { '@url': string };
}

/** `Item` vaut un seul élément ou une liste, selon le réglage du parseur. */
export interface ParsedChannel<Item> {
  title: string;
  link: string;
  description: string;
  'atom:link': { '@rel': string; '@href': string };
  'itunes:image'?: { '@href': string };
  item: Item;
}

export interface ParsedRss<Item> {
  rss: { '@version': string; channel: ParsedChannel<Item> };
}
