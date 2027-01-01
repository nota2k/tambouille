import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Réserve une route aux administrateurs. Toujours après `JwtAuthGuard`, qui pose
 * la session.
 *
 * Le droit se relit en base à chaque appel, jamais dans le jeton : le retirer
 * doit prendre effet sans attendre que la session expire.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context
      .switchToHttp()
      .getRequest<{ user: { userId: string } }>();
    const account = await this.prisma.user.findUnique({
      where: { id: user.userId },
      select: { isAdmin: true },
    });
    if (!account?.isAdmin) {
      throw new ForbiddenException('Réservé aux administrateurs');
    }
    return true;
  }
}
