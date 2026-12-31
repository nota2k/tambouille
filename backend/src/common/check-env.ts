import { z } from 'zod';

/**
 * La valeur que `.env.example` donne à `JWT_SECRET`. Elle est publique : qui la
 * connaît signerait une session au nom de n'importe quel membre.
 */
const EXAMPLE_JWT_SECRET = 'change-me-in-production';

const GENERATE_SECRET = `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`;

const required = z.string({ error: 'absente' }).trim().min(1, 'vide');

/**
 * Seulement ce sans quoi l'API ne peut pas tourner. SMTP, Keycloak et
 * `R2_PUBLIC_URL` sont lus au premier usage, et leur absence ne doit jamais
 * empêcher de démarrer : ne pas les ajouter ici (voir `.env.example`).
 */
const envSchema = z.object({
  DATABASE_URL: required,
  JWT_SECRET: required.refine((value) => value !== EXAMPLE_JWT_SECRET, {
    error: `garde la valeur publique de .env.example. En générer une : ${GENERATE_SECRET}`,
  }),
  // Vide vaut absente, comme dans `main.ts`.
  PORT: z
    .string()
    .refine((value) => value === '' || isPort(value), {
      error: 'doit être un entier entre 1 et 65535',
    })
    .optional(),
});

function isPort(value: string): boolean {
  return /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 65535;
}

/**
 * Lève une erreur qui nomme toutes les variables fautives d'un coup, sans
 * jamais citer leur valeur : ce message finit dans des journaux.
 */
export function checkEnv(env: NodeJS.ProcessEnv): void {
  const result = envSchema.safeParse(env);
  if (result.success) return;

  const problems = result.error.issues.map(
    (issue) => `  - ${issue.path.join('.')} : ${issue.message}`,
  );
  throw new Error(
    `Variables d'environnement à corriger (backend/.env) :\n${problems.join('\n')}`,
  );
}
