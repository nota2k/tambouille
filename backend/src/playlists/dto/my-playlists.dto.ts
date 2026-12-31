import { z } from 'zod';
import { zodDto } from '../../common/zod-dto';

export class MyPlaylistsDto extends zodDto(
  z.strictObject({
    /** When set, each returned playlist carries `containsMix` for this mix. */
    mixId: z.uuid().optional(),
  }),
) {}
