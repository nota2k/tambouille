import { z } from 'zod';
import { zodDto } from '../../common/zod-dto';

export class UpdateChannelDto extends zodDto(
  z.strictObject({
    title: z.string().trim().min(1).max(120).optional(),
    description: z.string().max(2000).optional(),
  }),
) {}
