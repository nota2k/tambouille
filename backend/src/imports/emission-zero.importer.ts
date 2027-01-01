import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { safeFetch } from '../common/safe-fetch';
import { stripHtml } from '../common/strip-html';
import { parseTrackLabel } from './brain.importer';
import {
  encodeRef,
  type MixImport,
  type SourceImporter,
  type SourceItem,
} from './source-importer';

const PAGE_MAX_BYTES = 2 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 15_000;

const HOSTS = ['emissionzero.be', 'www.emissionzero.be'];
const SITE = 'https://emissionzero.be/';

/** L'émission est son propre artiste, comme The Brain Radioshow. */
const ARTISTE = 'Emission Zéro';

/** « Artiste – Titre » : le site écrit tantôt un tiret, tantôt un demi-cadratin. */
const SEPARATEUR = /\s[-–—]\s/u;

export interface ZeroEpisode {
  number: number;
  /** L'ancre telle que la page l'écrit : `emission07`, `emission98`. */
  anchor: string;
  audioUrl: string;
  publishedAt: string;
  description: string;
  tracklist: { artist: string; title: string; timecodeSec: number }[];
}

/**
 * Tout le site tient sur sa page d'accueil : une émission n'a pas de page à
 * elle, mais son bloc porte un identifiant. `/#emission98` est donc son adresse.
 */
export function isSiteUrl(url: URL): boolean {
  return (
    HOSTS.includes(url.hostname.toLowerCase()) &&
    /^\/(index\.html)?$/i.test(url.pathname)
  );
}

/** Les lignes d'un bloc. Le site écrit `<br />`, mais aussi `</br>`. */
function lignes(html: string): string[] {
  return html
    .split(/<\/?br\s*\/?>/i)
    .map((ligne) => stripHtml(ligne).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/**
 * Ce qui précède le premier morceau présente l'émission : « (INVITE: DJ NEW
 * SMILE) ». Une mention entre parenthèses peut contenir un tiret, et n'est pas
 * un morceau pour autant.
 */
function parseLignes(html: string) {
  const toutes = lignes(html);
  const premier = toutes.findIndex(
    (ligne) => SEPARATEUR.test(ligne) && !/^\(.*\)$/.test(ligne),
  );
  const debut = premier < 0 ? toutes.length : premier;
  return {
    description: toutes.slice(0, debut).join('\n'),
    // Le site ne donne aucun minutage. Zéro pour tous garde l'ordre de la page.
    tracklist: toutes
      .slice(debut)
      .map((ligne) => ({ ...parseTrackLabel(ligne), timecodeSec: 0 })),
  };
}

export function parseSitePage(html: string): ZeroEpisode[] {
  const episodes: ZeroEpisode[] = [];
  for (const [, anchor, bloc] of html.matchAll(
    /<div\b[^>]*\bid=["'](emission\d+)["'][^>]*>([\s\S]*?)<\/div>/gi,
  )) {
    // La date vient du nom du fichier : celle du titre est fausse pour la 69.
    const audio =
      /href=["'][^"']*\/(emissions\/[^"'/]+_(\d{2})-(\d{2})-(\d{4})\.mp3)["']/i.exec(
        bloc,
      );
    const titre = /<u>[\s\S]*?<\/u>/i.exec(bloc);
    if (!audio || !titre) continue;
    const [, chemin, jour, mois, annee] = audio;
    episodes.push({
      number: Number(anchor.replace(/\D/g, '')),
      anchor,
      // La page donne des liens en http, que le lecteur refuse. Le même fichier
      // répond en https.
      audioUrl: new URL(chemin, SITE).toString(),
      publishedAt: `${annee}-${mois}-${jour}`,
      ...parseLignes(bloc.slice(titre.index + titre[0].length)),
    });
  }
  return episodes;
}

function titleOf(episode: ZeroEpisode): string {
  return `${ARTISTE} n°${episode.number}`;
}

@Injectable()
export class EmissionZeroImporter implements SourceImporter {
  readonly name = 'emission-zero';

  matches(url: URL): boolean {
    return isSiteUrl(url);
  }

  /** L'ancre d'une émission donne un mix ; la page seule, la liste. */
  async resolve(url: URL): Promise<MixImport | SourceItem[]> {
    if (/^#emission/i.test(url.hash)) {
      return this.importItem(url.hash.slice('#emission'.length));
    }
    return (await this.readSite()).map((episode) => ({
      ref: encodeRef(this.name, String(episode.number)),
      title: titleOf(episode),
      publishedAt: episode.publishedAt,
      pageUrl: `${SITE}#${episode.anchor}`,
      collectionLabel: ARTISTE,
    }));
  }

  async importItem(value: string): Promise<MixImport> {
    if (!/^\d+$/.test(value)) {
      throw new BadRequestException('Référence Emission Zéro invalide');
    }
    const episode = (await this.readSite()).find(
      ({ number }) => number === Number(value),
    );
    if (!episode) {
      throw new NotFoundException(
        "Cette émission n'est pas sur le site d'Emission Zéro",
      );
    }
    return {
      title: titleOf(episode),
      description: episode.description,
      tags: [],
      artist: ARTISTE,
      tracklist: episode.tracklist,
      sourceType: 'remote',
      sourceRef: episode.audioUrl,
      sourceLabel: ARTISTE,
      sourcePageUrl: `${SITE}#${episode.anchor}`,
      publishedAt: episode.publishedAt,
    };
  }

  private async readSite(): Promise<ZeroEpisode[]> {
    const { body } = await safeFetch(SITE, {
      maxBytes: PAGE_MAX_BYTES,
      timeoutMs: FETCH_TIMEOUT_MS,
      accept: 'text/html',
    });
    const episodes = parseSitePage(body.toString('utf8'));
    if (episodes.length === 0) {
      throw new NotFoundException(
        "Aucune émission lisible sur le site d'Emission Zéro",
      );
    }
    return episodes;
  }
}
