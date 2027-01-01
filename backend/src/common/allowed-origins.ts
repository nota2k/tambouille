/**
 * Les origines que l'API admet en CORS : le site, et le backoffice quand il est
 * servi depuis son propre domaine.
 */
export function allowedOrigins(env: NodeJS.ProcessEnv): string[] {
  const origins = [env.FRONTEND_URL ?? 'http://localhost:5173'];
  // Une origine n'a jamais de barre finale : recopiée d'une barre d'adresse,
  // elle ne correspondrait à aucune requête.
  const admin = env.ADMIN_URL?.replace(/\/$/, '');
  if (admin) origins.push(admin);
  return origins;
}
