import { z } from 'zod';
import { entierParDefaut, zodDto } from '../../common/zod-dto';

export class QueryAdminMixesDto extends zodDto(
  z.strictObject({
    q: z.string().optional(),
    userId: z.string().optional(),
    cover: z.enum(['none']).optional(),
    sort: z.enum(['recent', 'title', 'plays']).optional(),
    page: entierParDefaut(1, 1),
  }),
) {}
