import { NestFactory } from '@nestjs/core';

/**
 * Les tests unitaires prouvent le contrôle ; celui-ci prouve que `main.ts`
 * l'appelle, et avant de construire l'application.
 */
describe("Contrôle de l'environnement au démarrage (e2e)", () => {
  const saved = { ...process.env };

  afterEach(() => {
    process.env = { ...saved };
  });

  it("refuse de démarrer avec le JWT_SECRET d'exemple", () => {
    process.env.DATABASE_URL = 'postgresql://u:p@127.0.0.1:1/x';
    process.env.JWT_SECRET = 'change-me-in-production';
    // `upload.utils.ts` les exige dès l'import.
    process.env.R2_ACCOUNT_ID = 'test';
    process.env.R2_ACCESS_KEY_ID = 'test';
    process.env.R2_SECRET_ACCESS_KEY = 'test';
    process.env.R2_BUCKET_NAME = 'test';
    // Sans le contrôle, l'import démarrerait vraiment l'API.
    const create = jest
      .spyOn(NestFactory, 'create')
      .mockReturnValue(new Promise(() => undefined));

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    expect((): unknown => require('../src/main')).toThrow(
      'JWT_SECRET : garde la valeur publique',
    );
    expect(create).not.toHaveBeenCalled();
  });
});
