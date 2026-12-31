import { XMLParser } from 'fast-xml-parser';
import { stripHtml } from '../common/strip-html';
import { MAX_ITEMS_PER_SOURCE, type VeilleItem } from './veille.types';

type XmlNode = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  // Un titre fait de chiffres reste un titre.
  parseTagValue: false,
  parseAttributeValue: false,
});

function asNodes(value: unknown): XmlNode[] {
  const list: unknown[] = Array.isArray(value) ? value : [value];
  return list.filter(
    (node): node is XmlNode => typeof node === 'object' && node !== null,
  );
}

/** Une balise sans attribut est une chaîne, avec attributs un objet. */
function text(value: unknown): string {
  if (typeof value === 'string') return stripHtml(value);
  const content = asNodes(value)[0]?.['#text'];
  return typeof content === 'string' ? stripHtml(content) : '';
}

function httpsAttribute(node: XmlNode, name: string): string | undefined {
  const value = node[`@_${name}`];
  return typeof value === 'string' && value.startsWith('https://')
    ? value
    : undefined;
}

/** Un `<link>` sans `rel` vaut `alternate`, c'est la règle d'Atom. */
function pageLink(entry: XmlNode): string | undefined {
  const link = asNodes(entry.link).find(
    (node) => (node['@_rel'] ?? 'alternate') === 'alternate',
  );
  return link && httpsAttribute(link, 'href');
}

/** La vignette que YouTube range dans `<media:group>`. */
function thumbnail(entry: XmlNode): string | undefined {
  const media = asNodes(entry['media:group'])[0] ?? entry;
  const node = asNodes(media['media:thumbnail'])[0];
  return node && httpsAttribute(node, 'url');
}

/**
 * Les entrées d'un flux Atom, ou `null` si le document n'en est pas un.
 *
 * Contrairement à l'importeur de podcasts, rien n'exige ici de fichier audio :
 * la veille affiche un lien, elle ne lit pas la musique.
 */
export function parseAtom(
  xml: string,
): { label: string; items: VeilleItem[] } | null {
  // La lecture tente aussi des pages HTML : on ne les donne pas à l'analyseur.
  // La première balise suffit à trancher : `<?xml` et `<!--` ne commencent pas
  // par une lettre. Ne pas décrire tout le prologue dans l'expression : sur un
  // document hostile, elle bloquerait le serveur.
  if (/<[a-z][^\s/>]*/i.exec(xml)?.[0] !== '<feed') return null;

  let document: XmlNode;
  try {
    document = parser.parse(xml) as XmlNode;
  } catch {
    return null;
  }
  const feed = asNodes(document.feed)[0];
  if (!feed) return null;

  const items: VeilleItem[] = [];
  for (const entry of asNodes(feed.entry)) {
    const pageUrl = pageLink(entry);
    if (!pageUrl) continue;
    items.push({
      title: text(entry.title) || 'Sans titre',
      pageUrl,
      coverUrl: thumbnail(entry),
      publishedAt: text(entry.published) || text(entry.updated) || undefined,
    });
  }
  return {
    label: text(feed.title),
    items: items.slice(0, MAX_ITEMS_PER_SOURCE),
  };
}
