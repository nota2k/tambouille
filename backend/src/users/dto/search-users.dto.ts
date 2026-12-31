import { z } from 'zod';
import { entierParDefaut, zodDto } from '../../common/zod-dto';

export class SearchUsersDto extends zodDto(
  z.strictObject({
    q: z.string().min(2),
    limit: entierParDefaut(5, 1, 20),
  }),
) {}
