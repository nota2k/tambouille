import { z } from 'zod';
import { zodDto } from '../../common/zod-dto';

export class UpdateSourceDto extends zodDto(
  z.strictObject({
    // `min(1)` seul laisse passer une chaîne d'espaces : elle a une longueur,
    // juste pas de contenu. Couper avant de valider fait qu'un label vidé par
    // l'utilisateur est traité comme vide, pas comme un texte valide.
    label: z.string().trim().min(1).max(80).optional(),
    position: z.int().min(0).optional(),
  }),
) {}
