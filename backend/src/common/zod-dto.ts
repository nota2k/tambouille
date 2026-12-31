import { z } from 'zod';

/** Une classe de requête dont la forme est un schéma `zod`. */
export interface ZodDtoClass<S extends z.ZodType = z.ZodType> {
  new (): z.output<S>;
  readonly schema: S;
}

/**
 * Fait d'un schéma une classe, à étendre pour nommer un DTO :
 *
 *     export class LoginDto extends zodDto(z.strictObject({ … })) {}
 *
 * Une classe et non un simple type, parce que Nest ne connaît à l'exécution que
 * la classe du paramètre : c'est par elle que `ZodValidationPipe` retrouve le
 * schéma, sans que le contrôleur ait à le répéter.
 */
export function zodDto<S extends z.ZodObject>(schema: S): ZodDtoClass<S> {
  return class {
    static readonly schema = schema;
  } as unknown as ZodDtoClass<S>;
}

/** Un entier qui peut arriver en texte : une query string et un corps multipart
 *  ne transportent que ça. */
export function entier(min: number, max?: number) {
  const nombre = z.int().min(min);
  return z.preprocess(
    (value) => (typeof value === 'string' ? Number(value) : value),
    max === undefined ? nombre : nombre.max(max),
  );
}

/** `optional` par-dessus `default` : la valeur par défaut s'applique, et le type
 *  laisse les services être appelés sans elle. */
export function entierParDefaut(defaut: number, min: number, max?: number) {
  return entier(min, max).default(defaut).optional();
}

/**
 * Une adresse mail. Plus large que `z.email()`, qui refuse les accents et des
 * signes permis (`&`, `!`…) : un compte déjà inscrit avec une telle adresse ne
 * pourrait plus demander un nouveau mot de passe.
 */
export const courriel = z
  .string()
  .max(254)
  .regex(
    /^(?!\.)(?!.*\.\.)(?!.*\.@)[^\s@"<>(),:;\\[\]]{1,64}@(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+(?:xn--[a-z0-9-]+|\p{L}{2,})$/iu,
    { error: 'adresse mail invalide' },
  );

/** Une adresse https rendue telle quelle dans un `:href` : ni autre protocole,
 *  ni nom d'hôte sans point (`localhost`). */
export const adresseHttps = z
  .url({ protocol: /^https$/, hostname: /[^.]\.[^.]/ })
  .regex(/^https:\/\/[^\s<>]+$/i, { error: 'adresse https invalide' });
