import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { lancerScript } from '../../test/script-harness';
import { main } from './check-env';

describe('check-env', () => {
  const saved = { ...process.env };

  beforeEach(() => {
    process.env.DATABASE_URL = 'postgresql://u:p@localhost:5432/x';
    process.env.JWT_SECRET = 'un-secret-bien-a-nous';
    delete process.env.PORT;
  });

  afterEach(() => {
    process.env = { ...saved };
  });

  const lancer = () => lancerScript(() => Promise.resolve(main()), []);

  it('rend 0 quand l’API pourrait démarrer', async () => {
    expect((await lancer()).code).toBe(0);
  });

  it('rend 1 et nomme la variable sinon', async () => {
    process.env.JWT_SECRET = 'change-me-in-production';
    const { code, erreurs } = await lancer();
    expect(code).toBe(1);
    expect(erreurs).toContain('JWT_SECRET');
  });
});
