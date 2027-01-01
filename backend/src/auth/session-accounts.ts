import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Dit si le compte d'une session existe encore. Le jeton reste valide jusqu'à
 * son échéance : seule la base sait qu'un compte a été supprimé.
 */
@Injectable()
export class SessionAccounts {
  constructor(private readonly prisma: PrismaService) {}

  async exists(userId: string): Promise<boolean> {
    const account = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    return account !== null;
  }
}
