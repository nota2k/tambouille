import { z } from 'zod';
import { courriel, zodDto } from '../../common/zod-dto';

export class ForgotPasswordDto extends zodDto(
  z.strictObject({
    email: courriel,
  }),
) {}
