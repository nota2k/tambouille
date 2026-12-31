import { z } from 'zod';
import { zodDto } from '../../common/zod-dto';

export class CreatePlaylistDto extends zodDto(
  z.strictObject({
    title: z.string().min(1).max(120),
    description: z.string().max(2000).optional(),
  }),
) {}
