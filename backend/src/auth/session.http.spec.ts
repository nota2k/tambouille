import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import {
  monterControleurs,
  USER_ID,
  type Client,
} from '../../test/http-harness';
import { PrismaService } from '../prisma/prisma.service';
import { OptionalUserId } from './decorators/current-user.decorator';
import { AdminGuard } from './guards/admin.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from './guards/optional-jwt-auth.guard';
import { SessionAccounts } from './session-accounts';

@Controller('essai')
class EssaiController {
  @Get('session')
  @UseGuards(JwtAuthGuard)
  session() {
    return { ok: true };
  }

  @Get('facultative')
  @UseGuards(OptionalJwtAuthGuard)
  facultative(@OptionalUserId() userId?: string) {
    return { userId: userId ?? null };
  }

  @Get('admin')
  @UseGuards(JwtAuthGuard, AdminGuard)
  admin() {
    return { ok: true };
  }
}

describe('Session', () => {
  let client: Client;
  const accounts = { exists: vi.fn() };
  const prisma = { user: { findUnique: vi.fn() } };

  beforeAll(async () => {
    client = await monterControleurs(
      [EssaiController],
      [
        { provide: SessionAccounts, useValue: accounts },
        { provide: PrismaService, useValue: prisma },
      ],
    );
  });
  afterAll(() => client.fermer());
  beforeEach(() => {
    accounts.exists.mockReset();
    prisma.user.findUnique.mockReset();
  });

  describe('compte supprimé', () => {
    beforeEach(() => {
      accounts.exists.mockResolvedValue(false);
    });

    it('ferme la route qui exige une session', async () => {
      await client.connecte('get', '/essai/session').expect(401);
      expect(accounts.exists).toHaveBeenCalledWith(USER_ID);
    });

    it('vaut un visiteur là où la session est facultative', async () => {
      const reponse = await client
        .connecte('get', '/essai/facultative')
        .expect(200);
      expect(reponse.body).toEqual({ userId: null });
    });

    it('n’atteint pas la garde d’administration', async () => {
      await client.connecte('get', '/essai/admin').expect(401);
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
    });
  });

  it('compte ordinaire : le refus d’administrer porte son code', async () => {
    accounts.exists.mockResolvedValue(true);
    prisma.user.findUnique.mockResolvedValue({ isAdmin: false });

    const reponse = await client.connecte('get', '/essai/admin').expect(403);

    expect(reponse.body).toMatchObject({
      message: 'Réservé aux administrateurs',
      code: 'admin_required',
    });
  });
});

describe('SessionAccounts', () => {
  const findUnique = vi.fn();
  const accounts = new SessionAccounts({
    user: { findUnique },
  } as unknown as PrismaService);

  it.each([
    ['un compte présent', { id: USER_ID }, true],
    ['un compte supprimé', null, false],
  ])('répond pour %s', async (_qui, compte, attendu) => {
    findUnique.mockResolvedValue(compte);
    await expect(accounts.exists(USER_ID)).resolves.toBe(attendu);
    expect(findUnique).toHaveBeenLastCalledWith({
      where: { id: USER_ID },
      select: { id: true },
    });
  });
});
