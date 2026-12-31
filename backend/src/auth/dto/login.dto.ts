import { z } from 'zod';
import { zodDto } from '../../common/zod-dto';

export class LoginDto extends zodDto(
  z.strictObject({
    emailOrUsername: z.string(),
    password: z.string(),
  }),
) {}
