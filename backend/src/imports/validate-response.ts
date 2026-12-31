import { BadGatewayException, Logger } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync, type ValidationError } from 'class-validator';

const logger = new Logger('ReponseTierce');

/** Au-delà, le journal n'apprend plus rien : une liste dont chaque entrée a
 *  changé de forme donnerait une ligne par entrée. */
const MAX_ECARTS = 5;

/** « files.3.name (isString) » : où la réponse s'écarte, et de quelle règle.
 *  Jamais la valeur reçue, qui vient d'un tiers. */
function ecarts(errors: ValidationError[], parent = ''): string[] {
  return errors.flatMap((error) => {
    const chemin = `${parent}${error.property}`;
    const regles = Object.keys(error.constraints ?? {});
    return [
      ...(regles.length > 0 ? [`${chemin} (${regles.join(', ')})`] : []),
      ...ecarts(error.children ?? [], `${chemin}.`),
    ];
  });
}

/**
 * Vérifie une réponse tierce, déjà lue en JSON, contre une classe
 * `class-validator`. Rend l'instance typée, ou lève une 502 qui nomme la
 * source ; le champ fautif part dans le journal, pour qui doit réparer.
 *
 * `source` se lit après « Réponse inattendue » : « depuis LYL Radio »,
 * « du forum ».
 */
export function validateResponse<T extends object>(
  schema: new () => T,
  payload: unknown,
  source: string,
): T {
  const message = `Réponse inattendue ${source}`;
  if (
    typeof payload !== 'object' ||
    payload === null ||
    Array.isArray(payload)
  ) {
    logger.warn(`${message} : la racine n'est pas un objet`);
    throw new BadGatewayException(message);
  }

  const instance = plainToInstance(schema, payload);
  const trouves = ecarts(validateSync(instance));
  if (trouves.length > 0) {
    const reste = trouves.length - MAX_ECARTS;
    logger.warn(
      `${message} : ${trouves.slice(0, MAX_ECARTS).join(' ; ')}` +
        (reste > 0 ? ` ; et ${reste} de plus` : ''),
    );
    throw new BadGatewayException(message);
  }
  return instance;
}
