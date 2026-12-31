import { z } from 'zod';
import { zodDto } from '../../common/zod-dto';

export class MoveMixDto extends zodDto(
  z.strictObject({
    /** Le mix devant lequel se placer, ou `null` pour finir la playlist. */
    before: z.uuid().nullable(),
  }),
) {}
