import { describe, expect, it } from 'vitest';
import { allowedOrigins } from './allowed-origins';

describe('allowedOrigins', () => {
  it('sans configuration, n’admet que le serveur de développement', () => {
    expect(allowedOrigins({})).toEqual(['http://localhost:5173']);
  });

  it('admet le site', () => {
    expect(allowedOrigins({ FRONTEND_URL: 'https://a.test' })).toEqual([
      'https://a.test',
    ]);
  });

  it('ajoute le backoffice, sans sa barre finale', () => {
    expect(
      allowedOrigins({
        FRONTEND_URL: 'https://a.test',
        ADMIN_URL: 'https://b.test/',
      }),
    ).toEqual(['https://a.test', 'https://b.test']);
  });

  it('ignore une adresse de backoffice vide', () => {
    expect(
      allowedOrigins({ FRONTEND_URL: 'https://a.test', ADMIN_URL: '' }),
    ).toEqual(['https://a.test']);
  });
});
