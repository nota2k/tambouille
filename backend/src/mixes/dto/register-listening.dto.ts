import { z } from 'zod';
import { zodDto } from '../../common/zod-dto';

/**
 * Le temps joué depuis le dernier envoi. Le lecteur envoie chaque minute : deux
 * minutes laissent de la marge à un onglet ralenti, sans qu'un seul appel
 * suffise à rendre un mix écouté.
 */
export class RegisterListeningDto extends zodDto(
  z.strictObject({
    seconds: z.int().min(1).max(120),
  }),
) {}
