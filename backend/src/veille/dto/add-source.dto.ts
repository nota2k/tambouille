import { z } from 'zod';
import { zodDto } from '../../common/zod-dto';

export class AddSourceDto extends zodDto(
  z.strictObject({
    url: z.string().min(1).max(2048),
  }),
) {}
