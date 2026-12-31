import { KEY_PATTERN as MIXCLOUD_KEY_PATTERN } from '../../mixcloud/mixcloud.service';
import { isIP } from 'node:net';

/**
 * `sourceRef` means two different things depending on `sourceType`, so it
 * cannot be checked by one regex. Validation dispatches on the sibling field.
 *
 * The remote branch does not resolve DNS — validators are synchronous, and a
 * lookup here would make every create wait on the network. It refuses a
 * literal IP address outright: no legitimate podcast or archive serves audio
 * from a bare address, so allowing them would only buy a way to point every
 * visitor's browser at an arbitrary host.
 */
export function sourceRefValide(
  value: string,
  sourceType: string | undefined,
): boolean {
  if (sourceType === 'mixcloud') return MIXCLOUD_KEY_PATTERN.test(value);

  if (sourceType === 'remote') {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return false;
    }
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (isIP(host)) return false;
    return true;
  }

  // `sourceRef` est ici l'URL de page SoundCloud, rendue verbatim dans un
  // `:href` par `MixDetailView` — Vue ne filtre pas les hrefs. La contrainte
  // doit donc refuser tout ce qui n'est pas une adresse https sur le
  // domaine SoundCloud, `javascript:` compris.
  if (sourceType === 'soundcloud') {
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:') return false;
      const host = url.hostname.toLowerCase();
      return host === 'soundcloud.com' || host.endsWith('.soundcloud.com');
    } catch {
      return false;
    }
  }

  return false;
}

/** La règle, posée sur le DTO entier puisqu'elle lit deux champs. Une référence
 *  vide passe : c'est au service de nommer le vrai problème. */
export function sourceRefLisible(dto: {
  sourceType?: string;
  sourceRef?: string;
}): boolean {
  return !dto.sourceRef || sourceRefValide(dto.sourceRef, dto.sourceType);
}

export const SOURCE_REF_INVALIDE = {
  path: ['sourceRef'],
  error: 'sourceRef is not valid for this sourceType',
};
