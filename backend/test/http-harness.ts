import {
  type INestApplication,
  type Provider,
  type Type,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { SessionAccounts } from '../src/auth/session-accounts';
import { JwtStrategy } from '../src/auth/strategies/jwt.strategy';
import { ZodValidationPipe } from '../src/common/zod-validation.pipe';

const SECRET = 'secret-de-test';

/** Le compte au nom duquel `Client.connecte` signe ses requêtes. */
export const USER_ID = 'u1';

/**
 * Un contrôleur seul derrière la vraie pile HTTP de Nest : routage, gardes,
 * décorateurs et validation. Les services sont des doubles, et rien ne touche
 * ni la base ni le réseau.
 *
 * Appeler les méthodes du contrôleur directement ne prouverait presque rien :
 * ce qui casse ici, c'est une garde oubliée, une route avalée par `:id` ou un
 * DTO qui laisse passer un champ — autant de choses que seuls les décorateurs
 * portent.
 */
export async function monterControleurs(
  controllers: Type<unknown>[],
  providers: Provider[],
): Promise<Client> {
  process.env.JWT_SECRET = SECRET;
  const module = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
      PassportModule,
      JwtModule.register({ secret: SECRET }),
    ],
    controllers,
    providers: [
      JwtStrategy,
      // Tout jeton signé ici désigne un compte présent. Avant `...providers`,
      // pour qu'un test puisse dire le contraire.
      {
        provide: SessionAccounts,
        useValue: { exists: () => Promise.resolve(true) },
      },
      ...providers,
    ],
  }).compile();

  const app = module.createNestApplication();
  // Le même pipe que `main.ts`.
  app.useGlobalPipes(new ZodValidationPipe());
  await app.init();
  return new Client(app, module.get(JwtService).sign({ sub: USER_ID }));
}

type Methode = 'get' | 'post' | 'put' | 'patch' | 'delete';

export class Client {
  constructor(
    private readonly app: INestApplication,
    private readonly jeton: string,
  ) {}

  /** Une requête sans session. */
  anonyme(methode: Methode, url: string): request.Test {
    return request(this.app.getHttpServer() as never)[methode](url);
  }

  /** La même, portant un jeton valide pour `USER_ID`. */
  connecte(methode: Methode, url: string): request.Test {
    return this.anonyme(methode, url).set(
      'Authorization',
      `Bearer ${this.jeton}`,
    );
  }

  fermer(): Promise<void> {
    return this.app.close();
  }
}
