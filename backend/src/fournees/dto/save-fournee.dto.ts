import { z } from 'zod';
import { zodDto } from '../../common/zod-dto';

const day = z.iso.date().nullable();

/**
 * La forme seule : ce qu'exige la publication est dans `fournee-rules.ts`, un
 * brouillon pouvant rester incomplet.
 */
const fields = z.strictObject({
  number: z.int().min(1).max(9999),
  layout: z.enum(['large', 'tall']).optional(),
  title: z.string().max(80).optional(),
  period: z.string().max(60).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i, { error: 'une couleur #RRGGBB' })
    .optional(),
  inverted: z.boolean().optional(),
  curator: z.string().max(50).optional(),
  intro: z.string().max(600).optional(),
  startsOn: day.optional(),
  endsOn: day.optional(),
  mixIds: z
    .array(z.string())
    .max(10)
    .refine((ids) => new Set(ids).size === ids.length, {
      error: "mixIds : un mix ne figure qu'une fois",
    })
    .optional(),
});

export class CreateFourneeDto extends zodDto(fields) {}

/** Un champ omis ne change pas. */
export class UpdateFourneeDto extends zodDto(fields.partial()) {}
