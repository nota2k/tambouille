import { z } from 'zod';
import { zodDto } from '../../common/zod-dto';

/** Ce qu'un administrateur corrige sur un compte. Ni l'adresse, ni le nom
 *  d'utilisateur, ni le droit d'administrer. */
export class UpdateAdminUserDto extends zodDto(
  z.strictObject({
    // Rogné avant d'être mesuré : des espaces ne font pas un nom.
    displayName: z.string().trim().min(1).max(50).optional(),
    bio: z.string().max(280).optional(),
    removeAvatar: z.literal(true).optional(),
    removeCover: z.literal(true).optional(),
  }),
) {}
