import { z } from 'zod';
import { zodDto } from '../../common/zod-dto';

/** La pochette voyage à côté, en fichier : le corps est en multipart. */
export class CreateChannelDto extends zodDto(
  z.strictObject({
    title: z.string().trim().min(1).max(120),
    description: z.string().max(2000).optional(),
  }),
) {}
