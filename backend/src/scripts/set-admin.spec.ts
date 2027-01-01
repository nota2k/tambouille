import { beforeEach, describe, expect, it, vi } from 'vitest';
import { lancerScript } from '../../test/script-harness';

const prisma = vi.hoisted(() => ({
  user: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
  $disconnect: vi.fn(),
}));
vi.mock('../prisma/prisma.service', () => ({
  PrismaService: vi.fn(function () {
    return prisma;
  }),
}));

import { main } from './set-admin';

const USAGE = 'Usage : set-admin <compte> [--revoke]';

describe('set-admin', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    prisma.user.findUnique.mockImplementation(
      ({ where }: { where: { username: string } }) =>
        Promise.resolve(
          where.username === 'nota2k' ? { id: 'u1', username: 'nota2k' } : null,
        ),
    );
    prisma.user.findFirst.mockResolvedValue(null);
  });

  it('donne le droit', async () => {
    const { sortie, code } = await lancerScript(main, ['nota2k']);
    expect(sortie).toContain('nota2k peut administrer Tambouille');
    expect(code).toBe(0);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { isAdmin: true },
    });
    expect(prisma.$disconnect).toHaveBeenCalled();
  });

  it('le retire avec --revoke', async () => {
    const { sortie } = await lancerScript(main, ['nota2k', '--revoke']);
    expect(sortie).toContain('nota2k ne peut plus administrer Tambouille');
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { isAdmin: false },
    });
  });

  it('signale un compte introuvable', async () => {
    expect(await lancerScript(main, ['inconnu'])).toMatchObject({
      code: 1,
      erreurs: 'Compte introuvable : inconnu',
    });
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it.each([
    [[]],
    [['--revoke']],
    [['nota2k', '--revok']],
    [['nota2k', 'autre']],
  ])('refuse les arguments %j', async (argv) => {
    expect(await lancerScript(main, argv)).toMatchObject({
      code: 2,
      erreurs: USAGE,
    });
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('rend 1 sur une panne', async () => {
    prisma.user.update.mockRejectedValue(new Error('base coupée'));
    const { erreurs, code } = await lancerScript(main, ['nota2k']);
    expect(erreurs).toContain('base coupée');
    expect(code).toBe(1);
  });
});
