import {
  type ArgumentMetadata,
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  type PipeTransform,
} from '@nestjs/common';
import { z } from 'zod';
import type { ZodDtoClass } from './zod-dto';

const { localeError } = z.locales.fr();

function schemaDe(metatype: unknown): z.ZodType | undefined {
  return typeof metatype === 'function' && 'schema' in metatype
    ? (metatype as unknown as ZodDtoClass).schema
    : undefined;
}

/** Les longueurs sont les refus qu'un visiteur voit le plus (inscription, mot de
 *  passe) : on les dit plus simplement que la traduction de `zod`. */
function phrase(issue: z.core.$ZodIssue): string {
  if (issue.code === 'too_small' && issue.origin === 'string') {
    return `${issue.minimum} caractère(s) au minimum`;
  }
  if (issue.code === 'too_big' && issue.origin === 'string') {
    return `${issue.maximum} caractère(s) au maximum`;
  }
  return issue.message;
}

function decrire(issue: z.core.$ZodIssue): string[] {
  if (issue.code === 'unrecognized_keys') {
    return issue.keys.map((cle) => `${cle} : champ inconnu`);
  }
  // Une règle écrite à la main (`refine`) porte déjà une phrase entière.
  if (issue.code === 'custom' || issue.path.length === 0) {
    return [issue.message];
  }
  return [`${issue.path.join('.')} : ${phrase(issue)}`];
}

/**
 * Valide les entrées de l'API contre le schéma de leur DTO (voir `zodDto`), et
 * répond 400 avec une ligne par écart, la forme que lit déjà le frontend.
 *
 * Un corps, ou une query string entière, dont le DTO n'a pas de schéma est une
 * erreur de programmation : la requête est refusée plutôt que transmise sans
 * contrôle.
 */
@Injectable()
export class ZodValidationPipe implements PipeTransform {
  transform(value: unknown, { type, metatype, data }: ArgumentMetadata) {
    if (type === 'custom') return value;

    const schema = schemaDe(metatype);
    if (!schema) {
      // `@Param('id')`, `@Query('ref')` : une valeur isolée. Répétée dans
      // l'adresse, elle arrive en tableau là où le code attend une chaîne.
      if (data && type !== 'body') {
        if (metatype !== String || value === undefined) return value;
        return Array.isArray(value) ? value.join(',') : value;
      }
      throw new InternalServerErrorException(
        `Aucun schéma pour valider cette requête (${type})`,
      );
    }

    // Une requête sans corps arrive à `undefined` : c'est un objet vide, à qui
    // il manquera ses champs obligatoires s'il en a.
    const resultat = schema.safeParse(value ?? {}, { error: localeError });
    if (!resultat.success) {
      throw new BadRequestException(resultat.error.issues.flatMap(decrire));
    }
    return resultat.data;
  }
}
