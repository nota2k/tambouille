import { z } from 'zod';
import { zodDto } from '../../common/zod-dto';

export class OidcLoginDto extends zodDto(
  z.strictObject({
    idToken: z.string().min(1),
  }),
) {}
