import { z } from 'zod';
import { entierParDefaut, zodDto } from '../../common/zod-dto';

export class QueryPlaylistsDto extends zodDto(
  z.strictObject({
    page: entierParDefaut(1, 1),
    limit: entierParDefaut(20, 1, 50),
  }),
) {}
