import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasswordResetService } from './password-reset.service';
import {
  monterControleurs,
  USER_ID,
  type Client,
} from '../../test/http-harness';

const INSCRIPTION = {
  email: 'nelly@example.test',
  username: 'nelly',
  password: 'motdepasse123',
  displayName: 'Nelly',
};

describe('AuthController', () => {
  let client: Client;
  const auth = {
    register: vi.fn(),
    login: vi.fn(),
    loginWithGoogle: vi.fn(),
    linkGoogle: vi.fn(),
    loginWithKeycloak: vi.fn(),
    linkKeycloak: vi.fn(),
    me: vi.fn(),
    setUsername: vi.fn(),
    setPassword: vi.fn(),
  };
  const reset = { forgot: vi.fn(), reset: vi.fn() };

  beforeAll(async () => {
    client = await monterControleurs(
      [AuthController],
      [
        { provide: AuthService, useValue: auth },
        { provide: PasswordResetService, useValue: reset },
      ],
    );
  });
  afterAll(() => client.fermer());
  beforeEach(() => {
    for (const double of [...Object.values(auth), ...Object.values(reset)]) {
      double.mockReset().mockResolvedValue({ ok: true });
    }
  });

  it('inscrit un compte', async () => {
    await client
      .anonyme('post', '/auth/register')
      .send(INSCRIPTION)
      .expect(201, { ok: true });
    expect(auth.register).toHaveBeenCalledWith(INSCRIPTION);
  });

  it.each([
    ['une adresse invalide', { email: 'pas-une-adresse' }],
    ['un pseudo trop court', { username: 'ab' }],
    ['un pseudo avec une espace', { username: 'ne lly' }],
    ['un mot de passe trop court', { password: 'court' }],
    // bcrypt ignore tout ce qui dépasse 72 octets.
    ['un mot de passe trop long', { password: 'x'.repeat(73) }],
    ['un nom affiché vide', { displayName: '' }],
    ['un champ que le formulaire n’envoie pas', { role: 'admin' }],
  ])('refuse une inscription avec %s', async (_cas, champ) => {
    await client
      .anonyme('post', '/auth/register')
      .send({ ...INSCRIPTION, ...champ })
      .expect(400);
    expect(auth.register).not.toHaveBeenCalled();
  });

  it('connecte en 200, pas en 201 : aucune ressource n’est créée', async () => {
    const dto = { emailOrUsername: 'nelly', password: 'motdepasse123' };
    await client.anonyme('post', '/auth/login').send(dto).expect(200);
    expect(auth.login).toHaveBeenCalledWith(dto);
  });

  it.each([
    ['/auth/google', auth.loginWithGoogle],
    ['/auth/oidc', auth.loginWithKeycloak],
  ])('%s ouvre une session avec le jeton reçu', async (url, methode) => {
    await client.anonyme('post', url).send({ idToken: 'jeton' }).expect(200);
    expect(methode).toHaveBeenCalledWith('jeton');

    await client.anonyme('post', url).send({ idToken: '' }).expect(400);
  });

  // La session est ce qui prouve que l'appelant possède le compte auquel
  // l'identité externe se rattache.
  it.each([
    ['/auth/google/link', auth.linkGoogle],
    ['/auth/oidc/link', auth.linkKeycloak],
  ])('%s rattache au compte de la session', async (url, methode) => {
    await client.anonyme('post', url).send({ idToken: 'jeton' }).expect(401);
    expect(methode).not.toHaveBeenCalled();

    await client.connecte('post', url).send({ idToken: 'jeton' }).expect(200);
    expect(methode).toHaveBeenCalledWith(USER_ID, 'jeton');
  });

  it('rend le compte de la session', async () => {
    await client.anonyme('get', '/auth/me').expect(401);
    await client.connecte('get', '/auth/me').expect(200);
    expect(auth.me).toHaveBeenCalledWith(USER_ID);
  });

  it('refuse un jeton de session falsifié', async () => {
    await client
      .anonyme('get', '/auth/me')
      .set('Authorization', 'Bearer eyJhbGciOiJIUzI1NiJ9.e30.faux')
      .expect(401);
  });

  it('choisit un pseudo, aux mêmes règles qu’à l’inscription', async () => {
    await client
      .anonyme('post', '/auth/username')
      .send({ username: 'nelly' })
      .expect(401);
    await client
      .connecte('post', '/auth/username')
      .send({ username: 'ne/lly' })
      .expect(400);
    await client
      .connecte('post', '/auth/username')
      .send({ username: 'nelly' })
      .expect(200);
    expect(auth.setUsername).toHaveBeenCalledTimes(1);
    expect(auth.setUsername).toHaveBeenCalledWith(USER_ID, 'nelly');
  });

  it('pose un mot de passe sur le compte de la session', async () => {
    await client
      .anonyme('post', '/auth/password')
      .send({ password: 'motdepasse123' })
      .expect(401);
    await client
      .connecte('post', '/auth/password')
      .send({ password: 'court' })
      .expect(400);
    await client
      .connecte('post', '/auth/password')
      .send({ password: 'motdepasse123' })
      .expect(200);
    expect(auth.setPassword).toHaveBeenCalledTimes(1);
    expect(auth.setPassword).toHaveBeenCalledWith(USER_ID, 'motdepasse123');
  });

  // Un corps ou un code différent pour une adresse connue ferait du formulaire
  // un moyen de découvrir qui a un compte.
  it('répond 204 sans corps à toute demande de réinitialisation', async () => {
    const reponse = await client
      .anonyme('post', '/auth/password/forgot')
      .send({ email: 'inconnue@example.test' })
      .expect(204);
    expect(reponse.text).toBe('');
    expect(reset.forgot).toHaveBeenCalledWith(
      'inconnue@example.test',
      expect.any(String),
    );
  });

  it('réinitialise sans ouvrir de session', async () => {
    await client
      .anonyme('post', '/auth/password/reset')
      .send({ token: 't', password: 'court' })
      .expect(400);
    const reponse = await client
      .anonyme('post', '/auth/password/reset')
      .send({ token: 't', password: 'motdepasse123' })
      .expect(204);
    expect(reponse.text).toBe('');
    expect(reset.reset).toHaveBeenCalledTimes(1);
    expect(reset.reset).toHaveBeenCalledWith('t', 'motdepasse123');
  });
});
