import { z } from 'zod';
import { zodDto } from '../../common/zod-dto';

export class AddMixDto extends zodDto(
  z.strictObject({
    mixId: z.uuid(),
  }),
) {}
