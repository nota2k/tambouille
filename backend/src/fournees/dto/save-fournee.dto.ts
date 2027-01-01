import { z } from 'zod';
import { zodDto } from '../../common/zod-dto';

export const MAX_FOURNEE_NUMBER = 9999;

// PostgreSQL refuse l'an zéro. Avant 2000, c'est de toute façon une faute.
const day = z.iso
  .date()
  .regex(/^[2-9]/, { error: 'une année à partir de 2000' })
  .nullable();

// PostgreSQL refuse le caractère nul dans un texte.
const mixId = z.string().refine((id) => !id.includes('\0'), {
  error: 'mixIds : identifiant invalide',
});

/**
 * La forme seule : ce qu'exige la publication est dans `fournee-rules.ts`, un
 * brouillon pouvant rester incomplet.
 */
const fields = z.strictObject({
  number: z.int().min(1).max(MAX_FOURNEE_NUMBER),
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
    .array(mixId)
    .max(10)
    .refine((ids) => new Set(ids).size === ids.length, {
      error: "mixIds : un mix ne figure qu'une fois",
    })
    .optional(),
});

export class CreateFourneeDto extends zodDto(fields) {}

/** Un champ omis ne change pas. */
export class UpdateFourneeDto extends zodDto(fields.partial()) {}
