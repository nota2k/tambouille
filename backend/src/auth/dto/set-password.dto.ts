import { z } from 'zod';
import { zodDto } from '../../common/zod-dto';

export class SetPasswordDto extends zodDto(
  z.strictObject({
    password: z.string().min(8).max(72),
  }),
) {}
