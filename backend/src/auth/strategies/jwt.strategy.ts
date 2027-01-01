import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { SessionAccounts } from '../session-accounts';

export interface JwtPayload {
  sub: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly accounts: SessionAccounts,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET')!,
    });
  }

  // `null` vaut un refus : passport répond 401, et `OptionalJwtAuthGuard` laisse
  // passer un visiteur.
  async validate(payload: JwtPayload) {
    if (!(await this.accounts.exists(payload.sub))) return null;
    return { userId: payload.sub };
  }
}
