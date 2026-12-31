import { z } from 'zod';
import { courriel, zodDto } from '../../common/zod-dto';

export class RegisterDto extends zodDto(
  z.strictObject({
    email: courriel,
    username: z
      .string()
      .min(3)
      .max(30)
      .regex(/^[a-zA-Z0-9_.-]+$/, {
        error: 'lettres, chiffres, points, tirets et tirets bas uniquement',
      }),
    password: z.string().min(8).max(72),
    displayName: z.string().min(1).max(50),
  }),
) {}
