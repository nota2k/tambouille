import { z } from 'zod';
import { adresseHttps, zodDto } from '../../common/zod-dto';

export class LinkSourceDto extends zodDto(
  z.strictObject({
    /** Affichée à tous sur la page de la playlist, dans un `href`. */
    url: adresseHttps.max(2048),
  }),
) {}
