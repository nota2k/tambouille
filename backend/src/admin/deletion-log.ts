import type { Logger } from '@nestjs/common';

/**
 * La trace d'une suppression faite par le backoffice. Le journal du serveur la
 * date, et elle ne porte jamais d'adresse mail.
 */
export function logDeletion(
  logger: Logger,
  {
    adminId,
    kind,
    id,
    owner,
  }: { adminId: string; kind: 'mix' | 'compte'; id: string; owner: string },
): void {
  logger.log(
    `suppression admin=${adminId} nature=${kind} id=${id} titulaire=${owner}`,
  );
}
