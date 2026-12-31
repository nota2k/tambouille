import { z } from 'zod';
import { zodDto } from '../../common/zod-dto';

export class SetUsernameDto extends zodDto(
  z.strictObject({
    username: z
      .string()
      .min(3)
      .max(30)
      .regex(/^[a-zA-Z0-9_.-]+$/, {
        error: 'lettres, chiffres, points, tirets et tirets bas uniquement',
      }),
  }),
) {}
