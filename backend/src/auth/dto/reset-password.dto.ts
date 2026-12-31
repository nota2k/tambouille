import { z } from 'zod';
import { zodDto } from '../../common/zod-dto';

export class ResetPasswordDto extends zodDto(
  z.strictObject({
    token: z.string().min(1),
    // Identical to `SetPasswordDto` and to registration on purpose: a reset must
    // not be a way to set a password the other two paths would have refused.
    password: z.string().min(8).max(72),
  }),
) {}
