import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { parse } from 'dotenv';
import { checkEnv } from './check-env';

const VALID = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/x',
  JWT_SECRET: 'un-secret-bien-a-nous',
};

describe('checkEnv', () => {
  it('accepte les deux variables obligatoires seules', () => {
    // Ni SMTP, ni Keycloak, ni R2_PUBLIC_URL : leur absence ne doit pas
    // empêcher l'API de démarrer.
    expect(() => checkEnv(VALID)).not.toThrow();
  });

  it.each(['DATABASE_URL', 'JWT_SECRET'])('refuse %s absente', (name) => {
    expect(() => checkEnv({ ...VALID, [name]: undefined })).toThrow(
      `${name} : absente`,
    );
  });

  it.each(['DATABASE_URL', 'JWT_SECRET'])('refuse %s vide', (name) => {
    expect(() => checkEnv({ ...VALID, [name]: '  ' })).toThrow(
      `${name} : vide`,
    );
  });

  it('refuse le JWT_SECRET livré dans .env.example', () => {
    // Lu dans le fichier : changer l'exemple sans changer le contrôle
    // laisserait passer la nouvelle valeur publique.
    const example = parse(
      readFileSync(join(__dirname, '../../.env.example'), 'utf8'),
    );
    expect(() =>
      checkEnv({ ...VALID, JWT_SECRET: example.JWT_SECRET }),
    ).toThrow('JWT_SECRET : garde la valeur publique');
  });

  it.each(['3000', '1', '65535', ''])('accepte PORT=%j', (PORT) => {
    expect(() => checkEnv({ ...VALID, PORT })).not.toThrow();
  });

  it.each(['abc', '0', '65536', '-1', '30.5', '3000 '])(
    'refuse PORT=%j',
    (PORT) => {
      expect(() => checkEnv({ ...VALID, PORT })).toThrow('PORT : doit être');
    },
  );

  it('nomme tous les défauts d’un coup, sans citer de valeur', () => {
    let message = '';
    try {
      checkEnv({ JWT_SECRET: 'change-me-in-production', PORT: 'port-fautif' });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('DATABASE_URL');
    expect(message).toContain('JWT_SECRET');
    expect(message).toContain('PORT');
    expect(message).not.toContain('port-fautif');
    expect(message).not.toContain('change-me-in-production');
  });
});
