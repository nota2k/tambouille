import 'dotenv/config';
import { checkEnv } from '../common/check-env';

/**
 * Le contrôle du démarrage, seul. `deploy/plesk-deploy.sh` le lance depuis le
 * répertoire de l'API avant de rien remplacer : un `.env` que la nouvelle
 * version refuserait arrête le déploiement, et l'ancienne reste en ligne.
 */
export function main(): void {
  try {
    checkEnv(process.env);
    console.log("variables d'environnement : rien à corriger");
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}

if (require.main === module) main();
