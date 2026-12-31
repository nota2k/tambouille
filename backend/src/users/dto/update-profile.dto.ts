import { z } from 'zod';
import { zodDto } from '../../common/zod-dto';

export class UpdateProfileDto extends zodDto(
  z.strictObject({
    displayName: z.string().min(1).max(50).optional(),
    bio: z.string().max(280).optional(),
  }),
) {}
