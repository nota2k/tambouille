import { z } from 'zod';
import { entierParDefaut, zodDto } from '../../common/zod-dto';

/** Un texte de recherche ou un identifiant. PostgreSQL refuse le caractère
 *  nul : sans ce contrôle, il ressortirait en erreur 500. */
const filterText = z
  .string()
  .max(100)
  .refine((value) => !value.includes('\0'), { error: 'caractère nul interdit' })
  .optional();

export class QueryAdminMixesDto extends zodDto(
  z.strictObject({
    q: filterText,
    userId: filterText,
    cover: z.enum(['none']).optional(),
    sort: z.enum(['recent', 'title', 'plays']).optional(),
    page: entierParDefaut(1, 1),
  }),
) {}

export class QueryAdminUsersDto extends zodDto(
  z.strictObject({
    q: filterText,
    sort: z.enum(['recent', 'name', 'mixes']).optional(),
    page: entierParDefaut(1, 1),
  }),
) {}
