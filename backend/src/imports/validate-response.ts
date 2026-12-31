import { BadGatewayException, Logger } from '@nestjs/common';
import { z } from 'zod';

const logger = new Logger('ReponseTierce');

/** Au-delà, le journal n'apprend plus rien : une liste dont chaque entrée a
 *  changé de forme donnerait une ligne par entrée. */
const MAX_ECARTS = 5;

/** Un texte que la source peut taire, ou rendre à `null`. */
export const texteFacultatif = z.string().nullish();

/** « files.3.name (invalid_type) » : où la réponse s'écarte, et comment.
 *  Jamais la valeur reçue, qui vient d'un tiers. */
function decrire(issue: z.core.$ZodIssue): string {
  return `${issue.path.join('.') || 'racine'} (${issue.code})`;
}

/**
 * Vérifie une réponse tierce, déjà lue en JSON, contre un schéma `zod`. Rend
 * la donnée typée, réduite aux champs déclarés, ou lève une 502 qui nomme la
 * source ; le champ fautif part dans le journal, pour qui doit réparer.
 *
 * `source` se lit après « Réponse inattendue » : « depuis LYL Radio »,
 * « du forum ».
 */
export function validateResponse<S extends z.ZodType>(
  schema: S,
  payload: unknown,
  source: string,
): z.output<S> {
  const resultat = schema.safeParse(payload);
  if (resultat.success) return resultat.data;

  const message = `Réponse inattendue ${source}`;
  const { issues } = resultat.error;
  const reste = issues.length - MAX_ECARTS;
  logger.warn(
    `${message} : ${issues.slice(0, MAX_ECARTS).map(decrire).join(' ; ')}` +
      (reste > 0 ? ` ; et ${reste} de plus` : ''),
  );
  throw new BadGatewayException(message);
}
