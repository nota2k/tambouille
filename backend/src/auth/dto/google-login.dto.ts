import { z } from 'zod';
import { zodDto } from '../../common/zod-dto';

export class GoogleLoginDto extends zodDto(
  z.strictObject({
    idToken: z.string().min(1),
  }),
) {}
